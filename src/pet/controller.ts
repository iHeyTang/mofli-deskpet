import {
  PetEngine,
  clamp,
  composeAttachments,
  type AttachmentInstance,
  type PetConfig,
} from "@mofli/core";
import { createSvgRenderer } from "@mofli/core/browser";
import { bloubStates, type BodyMaterial } from "@mofli/grove/rigs/bloub";
import { DeskRenderer } from "../desk/desk-renderer.js";
import { DeskInputSimulator, type DeskSnapshot } from "../desk/input-state.js";
import type { DeskSettings, GlobalInputEvent } from "../types.js";
import {
  buildPetConfig,
  createDeskRegistry,
  parseStudioPetConfig,
  pawPadColorForPreset,
} from "./presets.js";

const STATE_IDLE = bloubStates.find((s) => s.id === "idle")?.index ?? 0;
const STATE_DOZE = bloubStates.find((s) => s.id === "doze-nod")?.index ?? 0;
const STATE_WAKE = bloubStates.find((s) => s.id === "wake-shake")?.index ?? 0;
const STATE_KEY_TAP = bloubStates.find((s) => s.id === "key-tap")?.index ?? 0;
const STATE_SHY = bloubStates.find((s) => s.id === "shy-tuck")?.index ?? STATE_IDLE;

/**
 * Safari / macOS WKWebView has a known bug where <canvas> inside SVG <foreignObject>
 * ignores negative viewBox origins and SVG scaling, while `surfaceMode: "image"` flickers
 * on rapid mouse movement due to async PNG data-URL decoding.
 * Solution (zero changes to @mofli/core): keep `surfaceMode: "canvas"` and synchronously
 * mirror the 3 <foreignObject><canvas> layers into regular HTML <canvas> siblings using
 * exact viewBox percentages, hiding the <foreignObject> nodes from WebKit compositing.
 */
const IS_WEBKIT =
  typeof navigator !== "undefined" &&
  /AppleWebKit/i.test(navigator.userAgent) &&
  !/Chrome|Chromium|Edg/i.test(navigator.userAgent);

interface SurfaceMirrorLayer {
  selector: string;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
}

type PetMode = "idle" | "typing-fast" | "celebrate" | "sleeping" | "waking" | "privacy";

export interface ControllerCallbacks {
  onSnapshot?: (snapshot: DeskSnapshot, mode: PetMode) => void;
  onStartDrag?: () => void;
  onContextMenu?: (x: number, y: number) => void;
}

/**
 * Orchestrates Mofli's PetEngine + createSvgRenderer (completely unmodified @mofli/core)
 * together with the reactive DeskInputSimulator + DeskRenderer (keyboard, mouse, fluffy paws).
 */
export class DeskPetController {
  readonly registry = createDeskRegistry();
  readonly simulator = new DeskInputSimulator();
  private renderer: ReturnType<typeof createSvgRenderer>;
  private deskRenderer: DeskRenderer;
  private engine!: PetEngine;
  private instances: AttachmentInstance[] = [];
  private settings: DeskSettings;
  private callbacks: ControllerCallbacks;

  private stageEl: HTMLElement;
  private petHostEl: HTMLElement;
  private raf = 0;
  private dead = false;
  private paused = false;
  private time = 0;
  private lastMs = 0;
  private mode: PetMode = "idle";
  private modeUntil = 0;
  private lastHudNotify = 0;
  private mirrorLayers: SurfaceMirrorLayer[] = [];
  private osPrivacyActive = false;
  private demoPrivacyTimer: number | null = null;

  // Pointer dragging vs petting distinction
  private pointerId: number | null = null;
  private pointerStart = { x: 0, y: 0 };
  private dragTriggered = false;
  private abort = new AbortController();

  constructor(
    stageEl: HTMLElement,
    petHostEl: HTMLElement,
    deskHostEl: HTMLElement,
    initialSettings: DeskSettings,
    callbacks: ControllerCallbacks = {},
  ) {
    this.stageEl = stageEl;
    this.petHostEl = petHostEl;
    this.settings = structuredClone(initialSettings);
    this.callbacks = callbacks;

    this.renderer = createSvgRenderer(petHostEl, {
      surfaceMode: "canvas",
    });
    this.renderer.svg.style.cssText =
      "position:relative;z-index:2;width:100%;height:100%;display:block;overflow:visible;touch-action:none;user-select:none;";

    if (IS_WEBKIT) {
      this.setupWebKitMirrors(petHostEl);
    }

    this.deskRenderer = new DeskRenderer(deskHostEl);

    this.applySettings(this.settings, true);
    this.bindStagePointerEvents();
    this.raf = requestAnimationFrame(this.tick);
  }

  private setupWebKitMirrors(petHostEl: HTMLElement) {
    const createLayer = (selector: string, zIndex: number): SurfaceMirrorLayer => {
      const canvas = document.createElement("canvas");
      canvas.className = "surface-mirror";
      canvas.style.cssText = `position:absolute;display:none;pointer-events:none;z-index:${zIndex};`;
      if (zIndex < 2) {
        petHostEl.insertBefore(canvas, this.renderer.svg);
      } else {
        petHostEl.append(canvas);
      }
      return { selector, canvas, ctx: canvas.getContext("2d") };
    };
    this.mirrorLayers = [
      createLayer("[data-mofli-surface-behind]", 0),
      createLayer("[data-mofli-surface]", 1),
      createLayer("[data-mofli-surface-overlay]", 3),
    ];
  }

  private syncWebKitMirrors() {
    if (!this.mirrorLayers.length) return;
    const vbAttr = this.renderer.svg.getAttribute("viewBox");
    if (!vbAttr) return;
    const parts = vbAttr.trim().split(/[\s,]+/).map(Number);
    if (parts.length !== 4 || !parts.every(Number.isFinite)) return;
    const [vx, vy, vw, vh] = parts as [number, number, number, number];
    if (vw <= 0 || vh <= 0) return;

    for (const layer of this.mirrorLayers) {
      const fo = this.renderer.svg.querySelector<SVGForeignObjectElement>(
        layer.selector,
      );
      if (!fo) {
        layer.canvas.style.display = "none";
        continue;
      }
      // Prevent WebKit from compositing the broken <foreignObject> at all
      if (fo.style.display !== "none") fo.style.display = "none";

      const src = fo.querySelector("canvas");
      if (!src || src.width === 0 || src.height === 0 || !layer.ctx) {
        layer.canvas.style.display = "none";
        continue;
      }

      const fx = Number(fo.getAttribute("x") ?? 0);
      const fy = Number(fo.getAttribute("y") ?? 0);
      const fw = Number(fo.getAttribute("width") ?? 0);
      const fh = Number(fo.getAttribute("height") ?? 0);
      if (!Number.isFinite(fx) || !Number.isFinite(fy) || fw <= 0 || fh <= 0) {
        layer.canvas.style.display = "none";
        continue;
      }

      layer.canvas.style.left = `${((fx - vx) / vw) * 100}%`;
      layer.canvas.style.top = `${((fy - vy) / vh) * 100}%`;
      layer.canvas.style.width = `${(fw / vw) * 100}%`;
      layer.canvas.style.height = `${(fh / vh) * 100}%`;
      layer.canvas.style.display = "block";

      if (layer.canvas.width !== src.width || layer.canvas.height !== src.height) {
        layer.canvas.width = src.width;
        layer.canvas.height = src.height;
      }
      layer.ctx.clearRect(0, 0, src.width, src.height);
      layer.ctx.drawImage(src, 0, 0);
    }
  }

  private resolveAndMountConfig(config: PetConfig) {
    const resolved = this.registry.resolve(config);
    this.engine = resolved.engine;
    this.instances = resolved.instances;
    this.mode = "idle";
    this.modeUntil = 0;

    // Sync paw fur color & material to the active pet skin
    const skin = this.engine.getSkin();
    const bodyColor = skin.colors.body ?? "#d97a43";
    const mat =
      (skin.variants?.material as BodyMaterial | undefined) ??
      this.settings.material;
    this.deskRenderer.setStyle(
      bodyColor,
      pawPadColorForPreset(this.settings.presetId),
      mat,
    );
  }

  applySettings(next: DeskSettings, forceRebuild = false) {
    const prev = this.settings;
    this.settings = structuredClone(next);

    const needsEngineRebuild =
      forceRebuild ||
      !this.engine ||
      prev.presetId !== next.presetId ||
      prev.skinId !== next.skinId ||
      prev.shape !== next.shape ||
      prev.eyeStyle !== next.eyeStyle ||
      prev.material !== next.material ||
      prev.bodyColor !== next.bodyColor ||
      prev.attachments.join(",") !== next.attachments.join(",") ||
      JSON.stringify(prev.attachmentParams ?? {}) !==
        JSON.stringify(next.attachmentParams ?? {}) ||
      prev.customConfig !== next.customConfig;

    if (needsEngineRebuild) {
      this.resolveAndMountConfig(buildPetConfig(this.settings));
    }

    this.simulator.configureAccessories(
      this.settings.showKeyboard,
      this.settings.showMouse,
    );
    this.deskRenderer.configure(this.settings);
    this.stageEl.style.setProperty("--pet-scale", String(this.settings.scale));
  }

  importStudioJson(jsonText: string): PetConfig {
    const config = parseStudioPetConfig(jsonText, this.registry);
    this.settings = { ...this.settings, customConfig: config };
    this.resolveAndMountConfig(config);
    return config;
  }

  clearCustomConfig() {
    this.settings = { ...this.settings, customConfig: null };
    this.resolveAndMountConfig(buildPetConfig(this.settings));
  }

  feedInput(event: GlobalInputEvent) {
    this.simulator.handle(event);
  }

  setPrivacyShield(active: boolean) {
    this.osPrivacyActive = active;
    if (this.demoPrivacyTimer !== null && active) {
      window.clearTimeout(this.demoPrivacyTimer);
      this.demoPrivacyTimer = null;
    }
    this.simulator.setPrivacyShield(active || this.demoPrivacyTimer !== null);
  }

  triggerPrivacyDemo(durationMs = 3400) {
    if (this.demoPrivacyTimer !== null) {
      window.clearTimeout(this.demoPrivacyTimer);
    }
    this.simulator.setPrivacyShield(true);
    this.demoPrivacyTimer = window.setTimeout(() => {
      this.demoPrivacyTimer = null;
      this.simulator.setPrivacyShield(this.osPrivacyActive);
    }, durationMs);
  }

  triggerSleepNow() {
    this.simulator.setForceIdle(Math.max(this.settings.idleSleepSeconds + 5, 120));
  }

  wakeUp() {
    this.simulator.wakeNow();
  }

  petNow(region: "crown" | "face" | "body" = "crown") {
    this.simulator.wakeNow();
    this.engine.handle(
      {
        type: "tap",
        hit: { region, point: { x: 0, y: region === "crown" ? -0.6 : 0 } },
        at: performance.now() / 1000,
        choice: Math.random(),
      },
      this.time,
    );
  }

  getMode(): PetMode {
    return this.mode;
  }

  private setMode(next: PetMode, stateIndex: number, expression: number, holdSec = 0) {
    if (this.mode === next) return;
    this.mode = next;
    this.modeUntil = this.time + holdSec;
    this.engine.setPose({ state: stateIndex, expression }, this.time);
  }

  private updatePetMode(snapshot: DeskSnapshot) {
    if (snapshot.privacyShield) {
      this.setMode("privacy", STATE_SHY, 13);
      return;
    }
    if (this.mode === "privacy") {
      this.setMode("idle", STATE_IDLE, -1);
      return;
    }

    const sleepThreshold = this.settings.idleSleepSeconds;

    if (this.mode === "sleeping") {
      // Wake up on any real activity
      if (snapshot.idleSeconds < 0.35) {
        this.setMode("waking", STATE_WAKE, 2, 0.75);
      }
      return;
    }

    if (this.mode === "waking") {
      if (this.time >= this.modeUntil) {
        this.setMode("idle", STATE_IDLE, -1);
      }
      return;
    }

    // Enter sleepy doze-nod after configured idle duration
    if (sleepThreshold > 0 && snapshot.idleSeconds >= sleepThreshold) {
      this.setMode("sleeping", STATE_DOZE, 15);
      return;
    }

    // Brief joyful expression on Enter / Space combo slam
    if (snapshot.celebratePulse > 0.45 && this.mode !== "celebrate") {
      this.setMode("celebrate", STATE_IDLE, 4, 0.58);
      return;
    }

    if (this.mode === "celebrate") {
      if (this.time >= this.modeUntil) {
        if (snapshot.typingEnergy > 0.52) {
          this.setMode("typing-fast", STATE_KEY_TAP, 1, 0.6);
        } else {
          this.setMode("idle", STATE_IDLE, -1);
        }
      }
      return;
    }

    // Energetic fast typing switches into focused key-tap cadence
    if (snapshot.typingEnergy > 0.56) {
      this.setMode("typing-fast", STATE_KEY_TAP, 1, 0.55);
      return;
    }

    if (this.mode === "typing-fast" && snapshot.typingEnergy < 0.25 && this.time >= this.modeUntil) {
      this.setMode("idle", STATE_IDLE, -1);
    }
  }

  private bindStagePointerEvents() {
    const signal = this.abort.signal;

    this.stageEl.addEventListener(
      "pointerdown",
      (e) => {
        if (e.button !== 0) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest("[data-ui-interactive]")) return;

        this.pointerId = e.pointerId;
        this.pointerStart = { x: e.clientX, y: e.clientY };
        this.dragTriggered = false;
        this.engine.handle({ type: "press", value: true }, this.time);
      },
      { signal },
    );

    window.addEventListener(
      "pointermove",
      (e) => {
        if (this.pointerId !== e.pointerId) return;
        if (!this.dragTriggered) {
          const dist = Math.hypot(
            e.clientX - this.pointerStart.x,
            e.clientY - this.pointerStart.y,
          );
          if (dist > 6) {
            this.dragTriggered = true;
            this.pointerId = null;
            this.engine.handle({ type: "press", value: false }, this.time);
            this.callbacks.onStartDrag?.();
          }
        }
      },
      { signal },
    );

    const release = (e: PointerEvent) => {
      if (this.pointerId !== e.pointerId) return;
      this.pointerId = null;
      this.engine.handle({ type: "press", value: false }, this.time);
      if (e.type === "pointerup" && !this.dragTriggered) {
        this.simulator.wakeNow();
        const hit = this.renderer.hitTest(e.clientX, e.clientY);
        this.engine.handle(
          {
            type: "tap",
            hit:
              hit.region === "outside"
                ? { region: "body", point: { x: 0, y: 0 } }
                : hit,
            at: performance.now() / 1000,
            choice: Math.random(),
          },
          this.time,
        );
      }
    };

    window.addEventListener("pointerup", release, { signal });
    window.addEventListener("pointercancel", release, { signal });

    this.stageEl.addEventListener(
      "contextmenu",
      (e) => {
        e.preventDefault();
        this.callbacks.onContextMenu?.(e.clientX, e.clientY);
      },
      { signal },
    );
  }

  private tick = (ms: number) => {
    if (this.dead || this.paused) return;
    const dt = this.lastMs ? Math.min((ms - this.lastMs) / 1000, 0.05) : 0.016;
    this.lastMs = ms;
    this.time += dt;

    const snapshot = this.simulator.step(dt);
    this.updatePetMode(snapshot);

    // Feed smoothed global gaze into Mofli's PetEngine (never peek during privacy shield or sleep!)
    if (
      this.settings.trackGaze &&
      this.mode !== "sleeping" &&
      this.mode !== "privacy"
    ) {
      const k = clamp(this.settings.gazeStrength, 0, 1);
      this.engine.handle(
        {
          type: "look",
          value: {
            x: clamp(snapshot.gazeX * k, -1, 1),
            y: clamp(snapshot.gazeY * k, -1, 1),
          },
        },
        this.time,
      );
    } else {
      this.engine.handle({ type: "hover", value: false }, this.time);
    }

    // Subtle physical typing bounce applied to the cat host wrapper (pure CSS transform)
    const pawImpulse = Math.max(snapshot.leftPaw.press, snapshot.rightPaw.press);
    const bounceY =
      this.mode === "sleeping"
        ? 0
        : pawImpulse * 2.1 + snapshot.celebratePulse * -4.2;
    const tiltDeg =
      this.mode === "sleeping"
        ? 0
        : (snapshot.rightPaw.press - snapshot.leftPaw.press) * 1.4;
    this.petHostEl.style.transform = `translate3d(0, ${bounceY.toFixed(2)}px, 0) rotate(${tiltDeg.toFixed(2)}deg)`;

    // Render Mofli frame + attachments at full 60fps (zero modifications to @mofli/core!)
    const baseFrame = this.engine.sample(this.time, false);
    const composed = composeAttachments(baseFrame, this.instances, this.time);
    this.renderer.render(composed);
    if (IS_WEBKIT) {
      this.syncWebKitMirrors();
    }

    // Render desk, keyboard, mouse, and fluffy cat paws
    this.deskRenderer.render(snapshot, this.time, this.mode === "sleeping");

    if (ms - this.lastHudNotify > 180) {
      this.lastHudNotify = ms;
      this.callbacks.onSnapshot?.(snapshot, this.mode);
    }

    this.raf = requestAnimationFrame(this.tick);
  };

  setPaused(paused: boolean) {
    if (this.paused === paused || this.dead) return;
    this.paused = paused;
    if (paused) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    } else {
      this.lastMs = 0;
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.abort.abort();
    for (const layer of this.mirrorLayers) layer.canvas.remove();
    this.mirrorLayers = [];
    this.deskRenderer.destroy();
    this.renderer.destroy();
  }
}
