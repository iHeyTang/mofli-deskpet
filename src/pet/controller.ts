import {
  PetEngine,
  PettingDetector,
  SecondaryMotionSolver,
  clamp,
  composeAttachments,
  resolveHandGuide,
  type AttachmentInstance,
  type MountDynamicsMap,
  type PetConfig,
  type Point,
} from "@mofli/core";
import { createSvgRenderer } from "@mofli/core/browser";
import { resolveKeySignal } from "../desk/os-keycode.js";
import type { DeskSettings, GlobalInputEvent } from "../types.js";
import {
  buildPetConfig,
  createDeskRegistry,
  parseStudioPetConfig,
  resolveDeskPropAttachment,
} from "./presets.js";

export type PetMode = "idle" | "typing-fast" | "sleeping" | "privacy";

export interface TelemetrySnapshot {
  kpm: number;
  sessionKeyCount: number;
  mode: PetMode;
}

export interface ControllerCallbacks {
  onSnapshot?: (snapshot: TelemetrySnapshot, mode: PetMode) => void;
  onStartDrag?: () => void;
  onContextMenu?: (x: number, y: number) => void;
}

/**
 * Thin native Mofli 0.4.0 desktop-pet orchestrator:
 * - Uses @mofli/core PetEngine + SecondaryMotionSolver + PettingDetector + InputActivityTracker
 * - Uses @mofli/core/browser createSvgRenderer (with built-in `webkitMirror: "auto"`)
 * - Uses @mofli/grove 3D articulated paws (`hands: "paws"`) & 11 interactive stage props
 */
export class DeskPetController {
  readonly registry = createDeskRegistry();
  private renderer: ReturnType<typeof createSvgRenderer>;
  private engine!: PetEngine;
  private instances: AttachmentInstance[] = [];
  private springs = new SecondaryMotionSolver();
  private petting = new PettingDetector();
  private lastDynamics: MountDynamicsMap = {};
  private settings: DeskSettings;
  private callbacks: ControllerCallbacks;

  private stageEl: HTMLElement;
  private raf = 0;
  private dead = false;
  private paused = false;
  private time = 0;
  private lastMs = 0;
  private lastActiveAt = 0;
  private manualSleeping = false;
  private mode: PetMode = "idle";
  private lastHudNotify = 0;

  // Lightweight typing telemetry (privacy-safe: timestamps only, zero key values stored)
  private keyTimestamps: number[] = [];
  private sessionKeyCount = 0;
  private lastPointer: Point = { x: 0, y: 0 };

  // Privacy shield (OS secure input / password box + manual demo)
  private osPrivacyActive = false;
  private demoPrivacyActive = false;
  private demoPrivacyTimer: number | null = null;

  // Pointer drag vs tap distinction
  private pointerId: number | null = null;
  private pointerStart = { x: 0, y: 0 };
  private dragTriggered = false;
  private abort = new AbortController();

  constructor(
    stageEl: HTMLElement,
    petHostEl: HTMLElement,
    initialSettings: DeskSettings,
    callbacks: ControllerCallbacks = {},
  ) {
    this.stageEl = stageEl;
    this.settings = structuredClone(initialSettings);
    this.callbacks = callbacks;

    this.renderer = createSvgRenderer(petHostEl, {
      surfaceMode: "canvas",
      webkitMirror: "auto",
    });
    this.renderer.svg.style.cssText =
      "position:relative;z-index:2;width:100%;height:100%;display:block;overflow:visible;touch-action:none;user-select:none;";

    this.applySettings(this.settings, true);
    this.bindStagePointerEvents();
    this.raf = requestAnimationFrame(this.tick);
  }

  private bindStagePointerEvents() {
    const signal = this.abort.signal;

    this.stageEl.addEventListener(
      "pointerdown",
      (e) => {
        if (e.button === 2) {
          e.preventDefault();
          this.callbacks.onContextMenu?.(e.clientX, e.clientY);
          return;
        }
        if (e.button !== 0) return;
        this.pointerId = e.pointerId;
        this.pointerStart = { x: e.clientX, y: e.clientY };
        this.dragTriggered = false;
        try {
          this.stageEl.setPointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic pointer events
        }
        this.engine.handle({ type: "press", value: true }, this.time);
        this.markActive();
      },
      { signal },
    );

    this.stageEl.addEventListener(
      "pointermove",
      (e) => {
        if (this.pointerId === e.pointerId) {
          const dist = Math.hypot(
            e.clientX - this.pointerStart.x,
            e.clientY - this.pointerStart.y,
          );
          if (!this.dragTriggered && dist > 5) {
            this.dragTriggered = true;
            this.engine.handle({ type: "press", value: false }, this.time);
            this.callbacks.onStartDrag?.();
          }
          return;
        }

        // Gentle petting detection when hovering/stroking over the pet
        const hit = this.renderer.hitTest(e.clientX, e.clientY);
        if (hit) {
          const stroke = this.petting.feed(
            e.clientX,
            e.clientY,
            performance.now() / 1000,
            hit.point,
          );
          if (stroke) {
            this.markActive();
            this.engine.handle(
              { type: "pet", intensity: stroke.intensity, point: stroke.point },
              this.time,
            );
            this.springs.impulse(
              stroke.point.x * 0.4,
              0.5 * stroke.intensity,
              stroke.point.x * 0.25,
            );
          }
        }
      },
      { signal },
    );

    const onRelease = (e: PointerEvent) => {
      if (this.pointerId !== e.pointerId) return;
      this.pointerId = null;
      this.engine.handle({ type: "press", value: false }, this.time);

      if (!this.dragTriggered && e.type === "pointerup") {
        this.markActive();
        const hit = this.renderer.hitTest(e.clientX, e.clientY) ?? {
          region: "crown" as const,
          point: { x: 0, y: -0.4 },
        };
        this.engine.handle(
          {
            type: "tap",
            hit,
            at: performance.now() / 1000,
            choice: Math.random(),
          },
          this.time,
        );
        this.springs.impulse(
          (hit.point.x ?? 0) * -1.2,
          2.2,
          (hit.point.x ?? 0) * 0.8,
        );
      }
      this.dragTriggered = false;
    };

    this.stageEl.addEventListener("pointerup", onRelease, { signal });
    this.stageEl.addEventListener("pointercancel", onRelease, { signal });
    this.stageEl.addEventListener("lostpointercapture", onRelease, { signal });
    this.stageEl.addEventListener(
      "pointerleave",
      () => {
        this.petting.reset();
        this.engine.handle({ type: "hover", value: false }, this.time);
      },
      { signal },
    );

    this.stageEl.addEventListener(
      "contextmenu",
      (e) => {
        e.preventDefault();
        this.callbacks.onContextMenu?.(e.clientX, e.clientY);
      },
      { signal },
    );
  }

  private markActive() {
    this.lastActiveAt = this.time;
    if (this.manualSleeping) {
      this.manualSleeping = false;
      this.engine.handle({ type: "wake" }, this.time);
    }
  }

  private isPrivacyActive(): boolean {
    return this.osPrivacyActive || this.demoPrivacyActive;
  }

  private syncPrivacyToEngine() {
    const active = this.isPrivacyActive();
    this.engine.handle({ type: "privacy", active }, this.time);
    if (active) {
      this.springs.impulse(0, -0.8, 0.25);
    }
    this.renderFrame(0);
    this.emitTelemetryNow();
  }

  applySettings(next: DeskSettings, forceRebuild = false) {
    const prev = this.settings;
    const configChanged =
      forceRebuild ||
      prev.presetId !== next.presetId ||
      prev.skinId !== next.skinId ||
      prev.shape !== next.shape ||
      prev.eyeStyle !== next.eyeStyle ||
      prev.material !== next.material ||
      prev.bodyColor !== next.bodyColor ||
      prev.propId !== next.propId ||
      prev.deskTheme !== next.deskTheme ||
      prev.propSize !== next.propSize ||
      prev.showKeyboard !== next.showKeyboard ||
      prev.showMouse !== next.showMouse ||
      prev.showPaws !== next.showPaws ||
      prev.showKeyLabels !== next.showKeyLabels ||
      JSON.stringify(prev.attachments) !== JSON.stringify(next.attachments) ||
      JSON.stringify(prev.attachmentParams) !==
        JSON.stringify(next.attachmentParams) ||
      JSON.stringify(prev.customConfig) !== JSON.stringify(next.customConfig);

    const dozeChanged = prev.idleSleepSeconds !== next.idleSleepSeconds;
    this.settings = structuredClone(next);
    this.stageEl.style.setProperty("--pet-scale", String(this.settings.scale));

    if (configChanged) {
      const config = buildPetConfig(this.settings);
      const resolved = this.registry.resolve(config);
      const instances: AttachmentInstance[] = [...resolved.instances];

      // Attach active Mofli 0.4.0 interactive prop unless custom Studio JSON already specifies one
      const hasImportedProp = instances.some(
        (inst) => inst.attachment.mount === "character.prop",
      );
      if (!hasImportedProp) {
        const prop = resolveDeskPropAttachment(this.settings);
        if (prop) {
          instances.push({
            id: prop.id,
            attachment: prop,
            parameters: { size: clamp(this.settings.propSize, 0.75, 1.25) },
          });
        }
      }

      this.engine = resolved.engine;
      this.instances = instances;
      this.engine.setHandGuide(resolveHandGuide(this.instances));
      this.engine.setIdleDozeAfter(this.settings.idleSleepSeconds, 0);
      this.time = 0;
      this.lastActiveAt = 0;
      this.manualSleeping = false;
      this.springs.reset();

      if (this.isPrivacyActive()) {
        this.engine.handle({ type: "privacy", active: true }, this.time);
      }
      this.renderFrame(0);
    } else if (dozeChanged) {
      this.engine.setIdleDozeAfter(this.settings.idleSleepSeconds, this.time);
    }
  }

  importStudioJson(jsonText: string): PetConfig {
    return parseStudioPetConfig(jsonText, this.registry);
  }

  clearCustomConfig() {
    this.settings = { ...this.settings, customConfig: null };
    this.applySettings(this.settings, true);
  }

  getSettings(): DeskSettings {
    return structuredClone(this.settings);
  }

  getMode(): PetMode {
    return this.mode;
  }

  petNow(region: "crown" | "cheek" | "body" = "crown") {
    this.markActive();
    this.engine.handle(
      {
        type: "tap",
        hit: { region, point: { x: 0, y: region === "crown" ? -0.45 : 0 } },
        at: performance.now() / 1000,
        choice: Math.random(),
      },
      this.time,
    );
    this.engine.handle(
      { type: "pet", intensity: 0.75, point: { x: 0, y: -0.35 } },
      this.time,
    );
    this.springs.impulse(0, 2.2, 0.6);
    this.renderFrame(0);
  }

  triggerSleepNow() {
    if (this.isPrivacyActive()) return;
    this.manualSleeping = true;
    this.engine.react("sleep", this.time);
    this.renderFrame(0);
    this.emitTelemetryNow();
  }

  wakeUp() {
    this.manualSleeping = false;
    this.lastActiveAt = this.time;
    this.engine.handle({ type: "wake" }, this.time);
    this.engine.react("happy", this.time, 0.85);
    this.springs.impulse(0, 1.8, 0.4);
    this.renderFrame(0);
    this.emitTelemetryNow();
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    if (!paused) {
      this.lastMs = performance.now();
      this.renderFrame(0);
    }
  }

  setPrivacyShield(active: boolean) {
    if (this.osPrivacyActive === active) return;
    this.osPrivacyActive = active;
    this.syncPrivacyToEngine();
  }

  triggerPrivacyDemo(durationMs = 3400) {
    if (this.demoPrivacyTimer !== null) {
      window.clearTimeout(this.demoPrivacyTimer);
      this.demoPrivacyTimer = null;
    }
    this.demoPrivacyActive = true;
    this.syncPrivacyToEngine();
    this.demoPrivacyTimer = window.setTimeout(() => {
      this.demoPrivacyTimer = null;
      this.demoPrivacyActive = false;
      this.syncPrivacyToEngine();
    }, durationMs);
  }

  private recordKeystroke(nowMs: number) {
    this.sessionKeyCount++;
    this.keyTimestamps.push(nowMs);
    this.pruneKeyTimestamps(nowMs);
  }

  private pruneKeyTimestamps(nowMs: number) {
    const cutoff = nowMs - 60_000;
    while (this.keyTimestamps.length > 0 && this.keyTimestamps[0]! < cutoff) {
      this.keyTimestamps.shift();
    }
  }

  private computeKpm(nowMs: number): number {
    this.pruneKeyTimestamps(nowMs);
    const n = this.keyTimestamps.length;
    if (n === 0) return 0;
    const spanMs = Math.max(8_000, nowMs - this.keyTimestamps[0]!);
    return Math.round((n * 60_000) / Math.min(60_000, spanMs));
  }

  feedInput(ev: GlobalInputEvent) {
    if (this.dead || this.paused) return;

    if (ev.kind === "key_down" || ev.kind === "key_up") {
      if (this.isPrivacyActive()) return;
      const pressed = ev.kind === "key_down";
      const signal = resolveKeySignal(ev, pressed, this.settings.showKeyLabels);
      this.engine.handle({ type: "input.key", ...signal }, this.time);

      if (pressed) {
        this.markActive();
        this.recordKeystroke(performance.now());
        if (signal.accent === "confirm" || signal.accent === "space") {
          this.springs.impulse(0, 1.35, 0.25);
        } else {
          const dir = signal.hand === "left" ? -0.35 : 0.35;
          this.springs.impulse(dir, 0.45, dir * 0.4);
        }
      }
      return;
    }

    if (ev.kind === "mouse_move") {
      this.lastPointer = {
        x: clamp(ev.screenX, -1, 1),
        y: clamp(ev.screenY, -1, 1),
      };
      this.engine.handle(
        { type: "input.pointer", point: this.lastPointer },
        this.time,
      );
      // Respect user gaze tracking toggle & strength relative to the desktop pet window
      const gazeX = this.settings.trackGaze
        ? clamp(ev.relX * this.settings.gazeStrength, -1, 1)
        : 0;
      const gazeY = this.settings.trackGaze
        ? clamp(ev.relY * this.settings.gazeStrength, -1, 1)
        : 0;
      this.engine.handle(
        { type: "look", value: { x: gazeX, y: gazeY } },
        this.time,
      );
      this.markActive();
      return;
    }

    if (ev.kind === "mouse_down" || ev.kind === "mouse_up") {
      const pressed = ev.kind === "mouse_down";
      this.engine.handle(
        {
          type: "input.pointer",
          point: this.lastPointer,
          button: ev.button,
          pressed,
        },
        this.time,
      );
      if (pressed) {
        this.markActive();
        this.springs.impulse(0.28, 0.5, 0.2);
      }
      return;
    }

    if (ev.kind === "mouse_scroll") {
      this.engine.handle(
        {
          type: "input.pointer",
          point: this.lastPointer,
          scroll: clamp(ev.deltaY * 0.38, -1, 1),
        },
        this.time,
      );
      this.markActive();
    }
  }

  private resolveMode(kpm: number): PetMode {
    if (this.isPrivacyActive()) return "privacy";
    const idleSec = this.time - this.lastActiveAt;
    if (
      this.manualSleeping ||
      (this.settings.idleSleepSeconds > 0 &&
        idleSec >= this.settings.idleSleepSeconds)
    ) {
      return "sleeping";
    }
    if (kpm >= 200) return "typing-fast";
    return "idle";
  }

  private emitTelemetryNow() {
    const nowMs = performance.now();
    const kpm = this.computeKpm(nowMs);
    this.mode = this.resolveMode(kpm);
    this.callbacks.onSnapshot?.(
      {
        kpm,
        sessionKeyCount: this.sessionKeyCount,
        mode: this.mode,
      },
      this.mode,
    );
  }

  private renderFrame(dt: number) {
    if (this.dead) return;
    const base = this.engine.sample(this.time, false);
    if (dt > 0) {
      this.lastDynamics = this.springs.step(base, dt, false);
    }
    const composed = composeAttachments(
      base,
      this.instances,
      this.time,
      this.lastDynamics,
    );
    this.renderer.render(composed);
  }

  private tick = (nowMs: number) => {
    if (this.dead) return;
    const dt = this.lastMs
      ? Math.min(0.05, Math.max(0.001, (nowMs - this.lastMs) / 1000))
      : 0.016;
    this.lastMs = nowMs;

    if (!this.paused) {
      this.time += dt;
      this.renderFrame(dt);

      if (nowMs - this.lastHudNotify > 260) {
        this.lastHudNotify = nowMs;
        this.emitTelemetryNow();
      }
    }

    this.raf = requestAnimationFrame(this.tick);
  };

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    if (this.demoPrivacyTimer !== null) {
      window.clearTimeout(this.demoPrivacyTimer);
      this.demoPrivacyTimer = null;
    }
    this.abort.abort();
    this.renderer.destroy();
  }
}
