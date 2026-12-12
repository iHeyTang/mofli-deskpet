import {
  PetEngine,
  PettingDetector,
  SecondaryMotionSolver,
  SequencePlayer,
  WardrobeController,
  clamp,
  createIdleGlanceState,
  resolveHandGuide,
  resolvePropStates,
  stepIdleGlance,
  type AttachmentInstance,
  type BodyContactSignal,
  type BodyLocomotionSignal,
  type CreatureBundle,
  type CueSignal,
  type HopSignal,
  type MountDynamicsMap,
  type PetCrowdGazeState,
  type PetSequence,
  type PhysicsImpulse,
  type Point,
  type PropStateSignal,
  type PropStateSpec,
  type SemanticIntent,
  type SequenceStep,
} from "@mofli/core";
import { createSvgRenderer } from "@mofli/core/browser";
import { resolveKeySignal } from "../desk/os-keycode.js";
import type {
  CrowdDirective,
  DeskSettings,
  GlobalInputEvent,
  WindowMotionEvent,
} from "../types.js";
import {
  buildAutonomousSequence,
  buildPlayfulShowSequence,
  buildPropInteractionCue,
  formatMilestoneBadge,
  pickPropReactiveState,
} from "./life.js";
import {
  buildPetConfig,
  createDeskRegistry,
  parseImportedCreature,
  resolveDeskPropAttachment,
  resolveSettingsEngine,
} from "./presets.js";
import { registerSyncedVaultIntoRegistry } from "./vault.js";

export type PetMode = "idle" | "typing-fast" | "sleeping" | "privacy";

export interface TelemetrySnapshot {
  kpm: number;
  sessionKeyCount: number;
  mode: PetMode;
}

export interface ControllerCallbacks {
  onSnapshot?: (snapshot: TelemetrySnapshot, mode: PetMode) => void;
  onDragStart?: () => void;
  onDragMove?: (dx: number, dy: number, vxPx: number, vyPx: number) => void;
  onDragEnd?: (vxPx: number, vyPx: number) => void;
  onDoubleClick?: () => void;
  onContextMenu?: (x: number, y: number) => void;
  onPropStateChange?: (activeStateId: string, specs: PropStateSpec[]) => void;
}

/**
 * Native Mofli 0.5.0 desktop-pet orchestrator:
 * - PetEngine (PropStateTracker + BodyPhysicsTracker + CueTracker + InputActivityTracker)
 * - WardrobeController for smooth pop/drop live accessory & prop swaps without restarting time
 * - SequencePlayer for interruptible autonomous idle micro-vignettes & playful shows
 * - Autonomous idle glancing (`stepIdleGlance`) when cursor is stationary
 * - Direct interactive prop clicking (`hitTestAttachment`) + whole-body mochi physics
 */
const GAZE_HOLD_AFTER_STOP_SEC = 4.5;
const GAZE_ENTER_IDLE_SEC = 14.0;
const GAZE_VIGNETTE_IDLE_SEC = 15.0;
const GAZE_IDLE_WAKE_ACCUM = 0.045;
const GAZE_IDLE_PACE_SCALE = 0.42;

const GAZE_IDLE_AMPLITUDE = 0.72;

export class DeskPetController {
  readonly registry = createDeskRegistry();
  private renderer: ReturnType<typeof createSvgRenderer>;
  private engine!: PetEngine;
  private wardrobe = new WardrobeController();
  private springs = new SecondaryMotionSolver();
  private petting = new PettingDetector();
  private sequencePlayer = new SequencePlayer();
  private idleGlance: PetCrowdGazeState = createIdleGlanceState("mofli-deskpet");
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
  private lastPointerMoveAt = -10;
  private lastKeyAt = -10;
  private manualSleeping = false;
  private autoSleeping = false;
  private mode: PetMode = "idle";
  private lastHudNotify = 0;

  // Lightweight typing telemetry (privacy-safe: timestamps only, zero key values stored)
  private keyTimestamps: number[] = [];
  private burstKeyTimestamps: number[] = [];
  private sessionKeyCount = 0;
  private sentenceKeyCount = 0;
  private meritCount = 0;
  private lastPointer: Point = { x: 0, y: 0 };
  private lastCursorGaze: Point = { x: 0, y: 0 };
  private currentLook: Point = { x: 0, y: 0 };
  private gazeMode: "pointer" | "linger" | "idle" = "idle";
  private idleWakeAccum = 0;
  private lastRawPointerMoveAt = -10;

  // Prop state & autonomous life coordination
  private manualPropStateUntil = -10;
  private lastNotifiedPropState = "idle";
  private nextAutonomousAt = 16;
  private autonomousCycle = 0;
  private showCycle = 0;
  private lastPetCueAt = -10;
  private lastPropCueAt = -10;
  private lastEnterCueAt = -10;
  private lastTapCueAt = -10;

  // Privacy shield (OS secure input / password box + manual demo)
  private osPrivacyActive = false;
  private demoPrivacyActive = false;
  private demoPrivacyTimer: number | null = null;

  // Plugin arbitration leases & temporary wardrobe overrides
  private pluginIntentLease: {
    pluginId: string;
    priority: number;
    expiresAt: number;
  } | null = null;
  private pluginPropLease: {
    pluginId: string;
    priority: number;
    expiresAt: number;
  } | null = null;
  private pluginAccessories: Array<{
    pluginId: string;
    attachmentId: string;
    expiresAt: number;
  }> = [];
  private pluginSignals = new Map<string, Map<string, number>>();
  private ambientEnergy = 0;
  private pluginPulseTimers = new Map<string, Set<number>>();

  // Pointer drag vs tap distinction + live 60fps mochi drag physics
  private pointerId: number | null = null;
  private pointerStartScreen = { x: 0, y: 0 };
  private prevDragScreen = { x: 0, y: 0, at: 0 };
  private lastDragVel = { x: 0, y: 0 };
  private lastDragPxVel = { x: 0, y: 0 };
  private dragTriggered = false;
  private stageHovering = false;
  private crowdControlled = false;
  private petSeedId: string;
  private abort = new AbortController();

  constructor(
    stageEl: HTMLElement,
    petHostEl: HTMLElement,
    initialSettings: DeskSettings,
    callbacks: ControllerCallbacks = {},
    petSeedId = "main",
  ) {
    this.stageEl = stageEl;
    this.settings = structuredClone(initialSettings);
    this.callbacks = callbacks;
    this.petSeedId = petSeedId;
    this.idleGlance = createIdleGlanceState(`mofli-${petSeedId}`);

    this.renderer = createSvgRenderer(petHostEl, {
      surfaceMode: "canvas",
      webkitMirror: "auto",
    });
    // Preserve createSvgRenderer's zIndex (3 on WebKit mirror) so eyes & cues layer cleanly above body canvas
    Object.assign(this.renderer.svg.style, {
      width: "100%",
      height: "100%",
      display: "block",
      overflow: "visible",
      touchAction: "none",
      userSelect: "none",
    });

    this.applySettings(this.settings, true);
    this.bindStagePointerEvents();
    this.raf = requestAnimationFrame(this.tick);
  }

  private emitCueIfEnabled(signal: CueSignal) {
    if (!this.settings.visualCues || this.isPrivacyActive()) return;
    try {
      this.engine.emitCue(signal, this.time);
    } catch {
      // Guard against invalid custom cue params
    }
  }

  private interruptSequence() {
    if (this.sequencePlayer.active && this.sequencePlayer.interruptible) {
      this.sequencePlayer.stop();
    }
  }

  private scheduleNextAutonomous(minDelay = 18, maxDelay = 30) {
    const span = maxDelay - minDelay;
    this.nextAutonomousAt = this.time + minDelay + Math.random() * span;
  }

  private dispatchSequenceStep = (
    step: Exclude<SequenceStep, { type: "wait" }>,
    at: number,
  ) => {
    if (step.type === "react") {
      this.engine.react(step.intent, at, step.duration);
    } else if (step.type === "pose") {
      this.engine.setPose(step.pose, at);
    } else if (step.type === "look") {
      this.currentLook = { x: step.point.x, y: step.point.y };
      this.engine.handle({ type: "hover", value: (step.attention ?? 1) > 0 }, at);
      this.engine.handle({ type: "look", value: step.point }, at);
    } else if (step.type === "prop.state") {
      this.engine.setPropState(
        {
          state: step.state,
          intensity: step.intensity,
          tempo: step.tempo,
          duration: step.duration,
        },
        at,
      );
      this.syncPropStateNotification();
    } else if (step.type === "impulse") {
      this.engine.impulse(step, at);
      this.springs.impulse(
        (step.x ?? 0) * 1.9,
        (step.y ?? 0) * 1.9,
        (step.spin ?? 0) * 1.3,
      );
    } else if (step.type === "cue") {
      if (this.settings.visualCues) {
        this.engine.emitCue(step.cue, at);
      }
    }
  };

  private bindStagePointerEvents() {
    const signal = this.abort.signal;

    this.stageEl.addEventListener(
      "pointerenter",
      () => {
        this.stageHovering = true;
      },
      { signal },
    );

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
        this.pointerStartScreen = { x: e.screenX, y: e.screenY };
        this.prevDragScreen = {
          x: e.screenX,
          y: e.screenY,
          at: performance.now() / 1000,
        };
        this.lastDragVel = { x: 0, y: 0 };
        this.lastDragPxVel = { x: 0, y: 0 };
        this.dragTriggered = false;
        try {
          this.stageEl.setPointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic pointer events
        }
        this.interruptSequence();
        this.engine.handle({ type: "press", value: true }, this.time);
        this.markActive(true);
      },
      { signal },
    );

    this.stageEl.addEventListener(
      "pointermove",
      (e) => {
        if (this.pointerId === e.pointerId) {
          const dxTotal = e.screenX - this.pointerStartScreen.x;
          const dyTotal = e.screenY - this.pointerStartScreen.y;
          const dist = Math.hypot(dxTotal, dyTotal);
          if (!this.dragTriggered && dist > 5) {
            this.dragTriggered = true;
            this.engine.handle({ type: "press", value: false }, this.time);
            this.callbacks.onDragStart?.();
          }
          if (this.dragTriggered) {
            const nowSec = performance.now() / 1000;
            const dt = Math.max(0.008, nowSec - this.prevDragScreen.at);
            const scale = Math.max(96, this.stageEl.offsetWidth || 174);
            const dxStep = e.screenX - this.prevDragScreen.x;
            const dyStep = e.screenY - this.prevDragScreen.y;
            const vxPx = clamp(dxStep / dt, -2400, 2400);
            const vyPx = clamp(dyStep / dt, -2400, 2400);
            const vx = clamp((dxStep / scale / dt) * 1.15, -3.6, 3.6);
            const vy = clamp((dyStep / scale / dt) * 1.15, -3.6, 3.6);
            this.prevDragScreen = { x: e.screenX, y: e.screenY, at: nowSec };
            this.lastDragVel = {
              x: this.lastDragVel.x * 0.35 + vx * 0.65,
              y: this.lastDragVel.y * 0.35 + vy * 0.65,
            };
            this.lastDragPxVel = {
              x: this.lastDragPxVel.x * 0.35 + vxPx * 0.65,
              y: this.lastDragPxVel.y * 0.35 + vyPx * 0.65,
            };
            // Immediate zero-latency mochi inertia lean & ear/hat trail while dragging!
            this.engine.feedMotion(
              { vx, vy, angular: clamp(vx * 0.55, -2.6, 2.6) },
              this.time,
            );
            this.springs.impulse(
              clamp(-vx * 0.42, -3.0, 3.0),
              clamp(-vy * 0.42, -3.0, 3.0),
              clamp(-vx * 0.3, -2.2, 2.2),
            );
            this.callbacks.onDragMove?.(dxTotal, dyTotal, vxPx, vyPx);
          }
          return;
        }

        // Gentle petting detection when hovering/stroking over the pet
        const hit = this.renderer.hitTest(e.clientX, e.clientY);
        if (hit && hit.region !== "outside") {
          const stroke = this.petting.feed(
            e.clientX,
            e.clientY,
            performance.now() / 1000,
            hit.point,
          );
          if (stroke) {
            this.interruptSequence();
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
            this.engine.impulse(
              {
                x: stroke.point.x * 0.22,
                y: 0.22 * stroke.intensity,
                squash: 0.28 * stroke.intensity,
              },
              this.time,
            );
            if (this.time - this.lastPetCueAt > 0.9 && stroke.intensity > 0.32) {
              this.lastPetCueAt = this.time;
              this.emitCueIfEnabled({
                kind: "heart",
                count: stroke.intensity > 0.65 ? 2 : 1,
                scale: 0.86,
                duration: 1.05,
              });
            }
          }
        }
      },
      { signal },
    );

    const onRelease = (e: PointerEvent) => {
      if (this.pointerId !== e.pointerId) return;
      this.pointerId = null;
      this.engine.handle({ type: "press", value: false }, this.time);

      if (this.dragTriggered) {
        this.callbacks.onDragEnd?.(this.lastDragPxVel.x, this.lastDragPxVel.y);
        // Release any wall contact (triggers elastic pop-back!) + drop jelly wobble
        if (!this.crowdControlled) {
          this.setEdgeContact(null);
        }
        const speed = Math.hypot(this.lastDragVel.x, this.lastDragVel.y);
        this.engine.impulse(
          {
            x: clamp(this.lastDragVel.x * 0.52, -2.2, 2.2),
            y: clamp(this.lastDragVel.y * 0.52 + 0.35, -2.2, 2.2),
            spin: clamp(this.lastDragVel.x * 0.45, -2.0, 2.0),
            squash: clamp(0.38 + speed * 0.22, 0.38, 0.95),
          },
          this.time,
        );
        this.springs.impulse(
          clamp(this.lastDragVel.x * 0.7, -2.5, 2.5),
          1.4,
          clamp(this.lastDragVel.x * 0.55, -2.0, 2.0),
        );
      }

      if (!this.dragTriggered && e.type === "pointerup") {
        this.interruptSequence();
        this.markActive();

        const attHit = this.renderer.hitTestAttachment(e.clientX, e.clientY);
        const bodyHit = this.renderer.hitTest(e.clientX, e.clientY);

        if (attHit && attHit.mount === "character.prop" && !this.isPrivacyActive()) {
          // Direct click on the interactive stage prop -> trigger prop performance + thematic cue!
          this.springs.impulse(
            attHit.point.x * -1.4,
            2.2,
            attHit.point.x * 0.9,
            "character.prop",
          );
          this.engine.impulse(
            {
              x: clamp(attHit.point.x * -0.4, -1.2, 1.2),
              y: 0.62,
              spin: clamp(attHit.point.x * 0.3, -1.0, 1.0),
              squash: 0.42,
            },
            this.time,
          );
          this.cycleInteractivePropTap(attHit.type);
        } else if (attHit) {
          // Clicked a wearable accessory (hat, glasses, etc.) -> playful local jolt + sparkle
          this.springs.impulse(
            attHit.point.x * -1.3,
            2.0,
            attHit.point.x * 0.85,
            attHit.mount,
          );
          this.engine.impulse(
            {
              x: clamp(attHit.point.x * -0.35, -1.2, 1.2),
              y: 0.55,
              squash: 0.35,
            },
            this.time,
          );
          if (this.time - this.lastTapCueAt > 0.45) {
            this.lastTapCueAt = this.time;
            this.emitCueIfEnabled({
              kind: "sparkle",
              mount: attHit.mount,
              count: 2,
              scale: 0.85,
              duration: 0.9,
            });
          }
        }

        if (!attHit || bodyHit.region !== "outside") {
          const hit =
            bodyHit.region !== "outside"
              ? bodyHit
              : {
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
          this.engine.impulse(
            {
              x: clamp((hit.point.x ?? 0) * -0.45, -1.4, 1.4),
              y: 0.72,
              spin: clamp((hit.point.x ?? 0) * 0.35, -1.2, 1.2),
              squash: 0.45,
            },
            this.time,
          );
          if (!attHit && this.time - this.lastTapCueAt > 0.55) {
            this.lastTapCueAt = this.time;
            this.emitCueIfEnabled({
              kind: hit.region === "crown" ? "heart" : "sparkle",
              count: 2,
              scale: 0.86,
              duration: 0.95,
            });
          }
        }
      }
      this.dragTriggered = false;
    };

    this.stageEl.addEventListener("pointerup", onRelease, { signal });
    this.stageEl.addEventListener("pointercancel", onRelease, { signal });
    this.stageEl.addEventListener("lostpointercapture", onRelease, { signal });
    this.stageEl.addEventListener(
      "pointerleave",
      () => {
        this.stageHovering = false;
        this.petting.reset();
        // Keep engine attention steady when global gaze tracking or autonomous life is active
        // so leaving the pet box never causes an abrupt center-snap glitch.
        if (!this.settings.trackGaze && !this.settings.autonomousLife) {
          this.engine.handle({ type: "hover", value: false }, this.time);
        }
      },
      { signal },
    );

    this.stageEl.addEventListener(
      "dblclick",
      (e) => {
        if (e.button !== 0 || this.dragTriggered) return;
        e.preventDefault();
        this.callbacks.onDoubleClick?.();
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

  private cycleInteractivePropTap(tappedPropId: string) {
    const specs = this.engine.getPropStates();
    const activePropId = tappedPropId || this.settings.propId;
    if (activePropId === "prop-muyu") {
      this.meritCount++;
    }

    let nextStateId = "idle";
    if (specs.length > 0) {
      const current = this.engine.getPropState(this.time, false);
      if (!current.active || current.state === "idle") {
        nextStateId = specs[0]!.id;
      } else {
        const idx = specs.findIndex((s) => s.id === current.state);
        nextStateId = specs[(idx + 1) % specs.length]!.id;
      }
      this.triggerPropState(nextStateId, 3.2);
    }

    const cue = buildPropInteractionCue(activePropId, nextStateId, this.meritCount);
    if (cue) {
      this.emitCueIfEnabled(cue);
      if (activePropId === "prop-muyu" && this.meritCount % 100 === 0) {
        this.emitCueIfEnabled({
          kind: "burst",
          mount: "head.crown",
          count: 3,
          scale: 1.0,
          duration: 1.05,
        });
      }
    }
  }

  private markActive(delayAutonomous = true) {
    this.lastActiveAt = this.time;
    if (delayAutonomous) {
      this.scheduleNextAutonomous(12, 20);
    }
    if (this.manualSleeping || this.autoSleeping) {
      this.manualSleeping = false;
      this.autoSleeping = false;
      this.engine.handle({ type: "wake" }, this.time);
    }
  }

  private isPrivacyActive(): boolean {
    return this.osPrivacyActive || this.demoPrivacyActive;
  }

  private syncPrivacyToEngine() {
    const active = this.isPrivacyActive();
    if (active) {
      this.interruptSequence();
      this.engine.clearPropState(this.time);
      this.manualPropStateUntil = -10;
    }
    this.engine.handle({ type: "privacy", active }, this.time);
    if (active) {
      this.springs.impulse(0, -0.8, 0.25);
      this.engine.impulse({ y: -0.65, squash: 0.4 }, this.time);
      if (this.settings.visualCues) {
        this.engine.emitCue(
          { kind: "sweat", count: 1, scale: 0.9, duration: 1.15 },
          this.time,
        );
      }
    } else {
      this.engine.impulse({ y: -0.45, squash: -0.25 }, this.time);
    }
    this.renderFrame(0);
    this.emitTelemetryNow();
    this.syncPropStateNotification();
  }

  private syncPropStateNotification(force = false) {
    if (!this.engine) return;
    const current = this.engine.getPropState(this.time, false).state;
    if (force || current !== this.lastNotifiedPropState) {
      this.lastNotifiedPropState = current;
      this.callbacks.onPropStateChange?.(current, this.engine.getPropStates());
    }
  }

  private resolvePropInstances(
    baseInstances: readonly AttachmentInstance[],
  ): AttachmentInstance[] {
    const propSize = clamp(this.settings.propSize, 0.75, 1.25);
    const instances: AttachmentInstance[] = baseInstances.map((inst) =>
      inst.attachment.mount === "character.prop"
        ? {
            ...inst,
            parameters: { ...(inst.parameters ?? {}), size: propSize },
          }
        : inst,
    );
    const hasImportedProp = instances.some(
      (inst) => inst.attachment.mount === "character.prop",
    );
    if (!hasImportedProp) {
      const prop = resolveDeskPropAttachment(this.settings);
      if (prop) {
        instances.push({
          id: prop.id,
          attachment: prop,
          parameters: { size: propSize },
        });
      }
    }
    return instances;
  }

  applySettings(next: DeskSettings, forceRebuild = false) {
    const prev = this.settings;
    const prevInlineAtts = JSON.stringify(prev.customBundle?.attachments ?? null);
    const nextInlineAtts = JSON.stringify(next.customBundle?.attachments ?? null);
    const customStructureChanged =
      Boolean(prev.customBundle) !== Boolean(next.customBundle) ||
      Boolean(prev.customConfig) !== Boolean(next.customConfig) ||
      prevInlineAtts !== nextInlineAtts ||
      (prev.customBundle?.config?.skin?.rig ?? null) !==
        (next.customBundle?.config?.skin?.rig ?? null) ||
      (prev.customConfig?.skin?.rig ?? null) !==
        (next.customConfig?.skin?.rig ?? null);
    const customConfigChanged =
      JSON.stringify(prev.customConfig) !== JSON.stringify(next.customConfig) ||
      JSON.stringify(prev.customBundle?.config ?? null) !==
        JSON.stringify(next.customBundle?.config ?? null);

    const bodyChanged =
      customConfigChanged ||
      prev.presetId !== next.presetId ||
      prev.skinId !== next.skinId ||
      prev.shape !== next.shape ||
      JSON.stringify(prev.design ?? null) !== JSON.stringify(next.design ?? null) ||
      JSON.stringify(prev.markings ?? null) !==
        JSON.stringify(next.markings ?? null) ||
      JSON.stringify(prev.presetRigConfig ?? null) !==
        JSON.stringify(next.presetRigConfig ?? null) ||
      JSON.stringify(prev.surfaceStyle ?? null) !==
        JSON.stringify(next.surfaceStyle ?? null) ||
      prev.eyeStyle !== next.eyeStyle ||
      prev.material !== next.material ||
      prev.bodyColor !== next.bodyColor ||
      prev.showPaws !== next.showPaws;

    const propChanged =
      prev.propId !== next.propId ||
      prev.deskTheme !== next.deskTheme ||
      prev.propSize !== next.propSize ||
      prev.showKeyboard !== next.showKeyboard ||
      prev.showMouse !== next.showMouse ||
      prev.showKeyLabels !== next.showKeyLabels;

    const wearablesChanged =
      customConfigChanged ||
      JSON.stringify(prev.attachments) !== JSON.stringify(next.attachments) ||
      JSON.stringify(prev.attachmentParams) !==
        JSON.stringify(next.attachmentParams) ||
      JSON.stringify(prev.attachmentColors ?? null) !==
        JSON.stringify(next.attachmentColors ?? null);

    const dozeChanged = prev.idleSleepSeconds !== next.idleSleepSeconds;
    const lifeTurnedOff = prev.autonomousLife && !next.autonomousLife;
    const cuesTurnedOff = prev.visualCues && !next.visualCues;

    this.settings = structuredClone(next);
    this.stageEl.style.setProperty("--pet-scale", String(this.settings.scale));

    if (lifeTurnedOff && this.sequencePlayer.currentId?.startsWith("auto-")) {
      this.sequencePlayer.stop();
    }
    if (
      this.engine &&
      !next.trackGaze &&
      !next.autonomousLife &&
      (prev.trackGaze || prev.autonomousLife)
    ) {
      this.applyLook(0, 0);
    }
    if (cuesTurnedOff && this.engine) {
      this.engine.clearCues();
    }

    const mustRebuild = !this.engine || forceRebuild || customStructureChanged;

    if (mustRebuild) {
      const resolved = resolveSettingsEngine(this.settings, this.registry);
      const instances = this.resolvePropInstances(resolved.instances);

      this.engine = resolved.engine;
      this.wardrobe = new WardrobeController(instances);
      this.idleGlance = createIdleGlanceState(
        `${resolved.config.skin.id}-${this.petSeedId}`,
      );
      this.engine.setHandGuide(resolveHandGuide(instances));
      this.engine.setPropStates(resolvePropStates(instances));
      this.engine.setIdleDozeAfter(this.settings.idleSleepSeconds, 0);
      this.time = 0;
      this.lastActiveAt = 0;
      this.lastPointerMoveAt = -10;
      this.lastRawPointerMoveAt = -10;
      this.gazeMode = "idle";
      this.idleWakeAccum = 0;
      this.currentLook = { x: 0, y: 0 };
      this.manualSleeping = false;
      this.autoSleeping = false;
      this.manualPropStateUntil = -10;
      this.sequencePlayer.stop();
      this.springs.reset();
      this.scheduleNextAutonomous(6, 9);

      if (this.isPrivacyActive()) {
        this.engine.handle({ type: "privacy", active: true }, this.time);
      }
      this.syncRuntimeSignalsToEngine();
      this.renderFrame(0);
      this.syncPropStateNotification(true);
      return;
    }

    // Seamless zero-blink live updates using Mofli 0.5.0 WardrobeController & engine.setCharacter!
    if (bodyChanged || wearablesChanged || propChanged) {
      try {
        const config = buildPetConfig(this.settings);
        if (bodyChanged) {
          this.engine.setCharacter(
            {
              skin: config.skin,
              rigConfig: config.rigConfig,
              pose: this.engine.getPose(),
            },
            this.time,
            { restart: false },
          );
          this.engine.impulse({ y: -0.45, squash: 0.28 }, this.time);
        }

        if (wearablesChanged || propChanged) {
          const wearableInstances = config.attachments.map(
            (ref) => this.registry.resolveAttachment(ref).instance,
          );
          const nextInstances = this.resolvePropInstances(wearableInstances);
          const transitionStyle = propChanged ? "pop" : "drop";
          const { added, removed } = this.wardrobe.set(
            nextInstances,
            this.time,
            { style: transitionStyle, duration: 0.28 },
          );
          this.engine.setHandGuide(resolveHandGuide(nextInstances));
          this.engine.setPropStates(resolvePropStates(nextInstances));
          if (prev.propId !== next.propId) {
            this.engine.clearPropState(this.time);
            this.manualPropStateUntil = -10;
          }
          if (added.length > 0 || removed.length > 0) {
            this.springs.impulse(0, -1.35, 0);
            this.engine.impulse({ y: 0.35, squash: 0.24 }, this.time);
          }
        }
        if (dozeChanged) {
          this.engine.setIdleDozeAfter(this.settings.idleSleepSeconds, this.time);
        }
        this.renderFrame(0);
        this.syncPropStateNotification(propChanged);
      } catch {
        // Atomic fallback to full rebuild if any hot-swap edge case occurs
        this.applySettings(this.settings, true);
        return;
      }
    } else if (dozeChanged) {
      this.engine.setIdleDozeAfter(this.settings.idleSleepSeconds, this.time);
    }
  }

  importCreatureJson(jsonText: string): {
    bundle: CreatureBundle;
    warnings: string[];
    customAttachmentCount: number;
  } {
    return parseImportedCreature(jsonText, this.registry);
  }

  syncVaultRegistry(): number {
    return registerSyncedVaultIntoRegistry(this.registry);
  }

  clearCustomConfig() {
    this.settings = {
      ...this.settings,
      customConfig: null,
      customBundle: null,
    };
    this.applySettings(this.settings, true);
  }

  getSettings(): DeskSettings {
    return structuredClone(this.settings);
  }

  getMode(): PetMode {
    return this.mode;
  }

  /**
   * Compute horizontal offset (in CSS px) from the pet stage's geometric center
   * to the pet's main body silhouette center (ignoring asymmetric side props like mouse/guitar),
   * so all floating plugin cards and the bottom hover pill visually center on the pet's body.
   */
  getBodyCenterOffsetPx(): number {
    if (!this.engine) return 0;
    try {
      const f = this.engine.sample(this.time, true);
      const vb = f.viewBox ?? { x: -158, y: -158, width: 316, height: 316 };
      const vbMidX = vb.x + vb.width * 0.5;
      let bodyMidX = vbMidX;
      if (f.surface?.contour && f.surface.contour.length >= 3) {
        let minX = Infinity;
        let maxX = -Infinity;
        for (const p of f.surface.contour) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
        }
        if (Number.isFinite(minX) && Number.isFinite(maxX)) {
          bodyMidX = (minX + maxX) * 0.5;
        }
      } else if (f.surface?.center) {
        bodyMidX = f.surface.center.x;
      }
      const stageWidth = this.stageEl.offsetWidth || 174 * this.settings.scale;
      const offsetPx = ((bodyMidX - vbMidX) / Math.max(1, vb.width)) * stageWidth;
      return Math.round(clamp(offsetPx, -24, 24) * 10) / 10;
    } catch {
      return 0;
    }
  }

  isPrivacyShieldActive(): boolean {
    return this.isPrivacyActive();
  }

  getPluginSnapshot() {
    const nowMs = performance.now();
    return {
      kpm: this.computeKpm(nowMs),
      sessionKeyCount: this.sessionKeyCount,
      mode: this.mode,
      privacyActive: this.isPrivacyActive(),
      propId: this.settings.propId,
    };
  }

  private canPluginPreempt(
    lease: { pluginId: string; priority: number; expiresAt: number } | null,
    pluginId: string,
    priority: number,
  ): boolean {
    if (!lease) return true;
    if (this.time >= lease.expiresAt) return true;
    if (lease.pluginId === pluginId) return true;
    return priority >= lease.priority;
  }

  private rebuildWardrobeWithPlugins(transitionStyle: "pop" | "drop" | "fade" = "pop") {
    if (!this.engine) return;
    try {
      const config = buildPetConfig(this.settings);
      const baseWearables = config.attachments.map(
        (ref) => this.registry.resolveAttachment(ref).instance,
      );
      const mergedByMount = new Map<string, AttachmentInstance>();
      for (const inst of baseWearables) {
        mergedByMount.set(inst.attachment.mount, inst);
      }
      for (const override of this.pluginAccessories) {
        try {
          const resolved = this.registry.resolveAttachment({
            id: `plugin-${override.attachmentId}`,
            type: override.attachmentId,
            version: 1,
          });
          mergedByMount.set(
            resolved.instance.attachment.mount,
            resolved.instance,
          );
        } catch {
          // Ignore unknown accessory IDs gracefully
        }
      }
      const nextInstances = this.resolvePropInstances(
        Array.from(mergedByMount.values()),
      );
      this.wardrobe.set(nextInstances, this.time, {
        style: transitionStyle,
        duration: 0.28,
      });
      this.engine.setHandGuide(resolveHandGuide(nextInstances));
      this.engine.setPropStates(resolvePropStates(nextInstances));
    } catch {
      // Guard against invalid custom accessory state
    }
  }

  private pruneExpiredPluginAccessories() {
    if (this.pluginAccessories.length === 0) return;
    const nowMs = performance.now();
    const before = this.pluginAccessories.length;
    this.pluginAccessories = this.pluginAccessories.filter(
      (item) => item.expiresAt > nowMs,
    );
    if (this.pluginAccessories.length !== before) {
      this.rebuildWardrobeWithPlugins("fade");
    }
  }

  private clearPluginPulseTimers(pluginId: string) {
    const timers = this.pluginPulseTimers.get(pluginId);
    if (!timers) return;
    for (const id of timers) {
      window.clearTimeout(id);
    }
    timers.clear();
    this.pluginPulseTimers.delete(pluginId);
  }

  pluginReact(
    pluginId: string,
    intent: SemanticIntent,
    duration = 2.4,
    priority = 40,
  ) {
    if (this.dead || !this.engine || this.isPrivacyActive()) return;
    const clampedPriority = clamp(priority, 0, 100);
    if (this.manualSleeping && clampedPriority < 70) return;
    if (
      !this.canPluginPreempt(this.pluginIntentLease, pluginId, clampedPriority)
    ) {
      return;
    }
    if ((this.manualSleeping || this.autoSleeping) && clampedPriority >= 70) {
      this.manualSleeping = false;
      this.autoSleeping = false;
      this.engine.handle({ type: "wake" }, this.time);
    }
    const clampedDuration = clamp(duration, 0.35, 12);
    this.pluginIntentLease = {
      pluginId,
      priority: clampedPriority,
      expiresAt: this.time + clampedDuration,
    };
    this.markActive(false);
    this.engine.react(intent, this.time, clampedDuration);
  }

  pluginEmitCue(_pluginId: string, cue: CueSignal) {
    if (this.dead || !this.engine || this.isPrivacyActive()) return;
    this.emitCueIfEnabled(cue);
  }

  private syncRuntimeSignalsToEngine() {
    if (!this.engine) return;
    this.engine.clearSignals();
    // Ambient typing/activity energy (drives built-in `signal-antenna` unless a plugin sets `energy`)
    this.engine.setSignal("energy", this.ambientEnergy);
    for (const bucket of this.pluginSignals.values()) {
      for (const [key, val] of bucket.entries()) {
        try {
          this.engine.setSignal(key, val);
        } catch {
          // Ignore invalid signal names/values defensively
        }
      }
    }
  }

  pluginHop(_pluginId: string, signal: HopSignal = {}) {
    if (this.dead || !this.engine || this.isPrivacyActive()) return;
    const clean: HopSignal = {
      ...(signal.dx !== undefined ? { dx: clamp(signal.dx, -1, 1) } : {}),
      ...(signal.height !== undefined
        ? { height: clamp(signal.height, 0.15, 1.5) }
        : {}),
      ...(signal.duration !== undefined
        ? { duration: clamp(signal.duration, 0.22, 1.4) }
        : {}),
      ...(signal.spin !== undefined ? { spin: clamp(signal.spin, -1, 1) } : {}),
    };
    this.markActive(false);
    this.engine.hop(clean, this.time);
    this.springs.impulse(
      clamp((clean.dx ?? 0) * 1.4, -2.2, 2.2),
      clamp(-(clean.height ?? 0.85) * 1.8, -2.6, -0.3),
      clamp((clean.spin ?? 0) * 0.9, -1.6, 1.6),
    );
  }

  pluginSetLocomotion(_pluginId: string, signal: BodyLocomotionSignal | null) {
    if (this.dead || !this.engine || this.isPrivacyActive()) return;
    if (!signal) {
      this.engine.clearLocomotion(this.time);
      return;
    }
    this.engine.setLocomotion(signal, this.time);
  }

  pluginSetSignal(pluginId: string, name: string, value: number) {
    if (this.dead || !this.engine) return;
    const cleanName = name.trim();
    if (!cleanName || typeof value !== "number" || !Number.isFinite(value)) {
      return;
    }
    let bucket = this.pluginSignals.get(pluginId);
    if (!bucket) {
      bucket = new Map();
      this.pluginSignals.set(pluginId, bucket);
    }
    bucket.set(cleanName, value);
    this.syncRuntimeSignalsToEngine();
  }

  pluginClearSignal(pluginId: string, name?: string) {
    const bucket = this.pluginSignals.get(pluginId);
    if (!bucket) return;
    if (name && name.trim()) {
      bucket.delete(name.trim());
      if (bucket.size === 0) this.pluginSignals.delete(pluginId);
    } else {
      this.pluginSignals.delete(pluginId);
    }
    this.syncRuntimeSignalsToEngine();
  }

  pluginImpulse(_pluginId: string, signal: PhysicsImpulse) {
    if (this.dead || !this.engine || this.isPrivacyActive()) return;
    const clamped: PhysicsImpulse = {
      x: signal.x !== undefined ? clamp(signal.x, -2.5, 2.5) : undefined,
      y: signal.y !== undefined ? clamp(signal.y, -2.5, 2.5) : undefined,
      spin: signal.spin !== undefined ? clamp(signal.spin, -2.0, 2.0) : undefined,
      squash:
        signal.squash !== undefined ? clamp(signal.squash, -0.7, 0.7) : undefined,
    };
    this.engine.impulse(clamped, this.time);
    this.springs.impulse(
      clamp((clamped.x ?? 0) * 1.4, -2.8, 2.8),
      clamp((clamped.y ?? 0) * 1.4, -2.8, 2.8),
      clamp((clamped.spin ?? 0) * 1.1, -2.2, 2.2),
    );
  }

  pluginSetPropState(
    pluginId: string,
    signal: PropStateSignal,
    priority = 40,
  ) {
    if (this.dead || !this.engine || this.isPrivacyActive()) return;
    const clampedPriority = clamp(priority, 0, 100);
    if (this.manualSleeping && clampedPriority < 70) return;
    if (
      clampedPriority < 65 &&
      (this.time < this.manualPropStateUntil || this.time - this.lastKeyAt < 1.8)
    ) {
      return;
    }
    if (
      !this.canPluginPreempt(this.pluginPropLease, pluginId, clampedPriority)
    ) {
      return;
    }
    const specs = this.engine.getPropStates();
    if (specs.length === 0) return;

    let resolvedState = signal.state;
    if (
      resolvedState !== "idle" &&
      !specs.some((spec) => spec.id === resolvedState)
    ) {
      const wantBurst =
        resolvedState === "rapid" ||
        resolvedState === "fast" ||
        resolvedState === "burst" ||
        resolvedState === "combo" ||
        (signal.tempo ?? 1) >= 1.25;
      resolvedState =
        pickPropReactiveState(specs, wantBurst ? "burst" : "steady") ??
        specs[0]!.id;
    }

    const duration = clamp(signal.duration ?? 3.0, 0.4, 20);
    this.pluginPropLease = {
      pluginId,
      priority: clampedPriority,
      expiresAt: this.time + duration,
    };
    this.engine.setPropState(
      {
        state: resolvedState,
        intensity: signal.intensity,
        tempo: signal.tempo,
        duration,
      },
      this.time,
    );
    this.syncPropStateNotification();
  }

  pluginClearPropState(pluginId: string) {
    if (this.dead || !this.engine) return;
    if (this.pluginPropLease && this.pluginPropLease.pluginId === pluginId) {
      this.pluginPropLease = null;
      if (this.time >= this.manualPropStateUntil && this.time - this.lastKeyAt > 1.5) {
        this.engine.clearPropState(this.time);
        this.syncPropStateNotification();
      }
    }
  }

  pluginPlaySequence(_pluginId: string, sequence: PetSequence) {
    if (this.dead || !this.engine || this.isPrivacyActive()) return;
    if (this.manualSleeping && (sequence.priority ?? 30) < 70) return;
    if ((this.manualSleeping || this.autoSleeping) && (sequence.priority ?? 30) >= 70) {
      this.manualSleeping = false;
      this.autoSleeping = false;
      this.engine.handle({ type: "wake" }, this.time);
    }
    this.markActive(false);
    this.sequencePlayer.play(sequence, this.time);
  }

  pluginPulseTyping(
    pluginId: string,
    opts?: { count?: number; intervalMs?: number; accent?: "normal" | "confirm" },
  ) {
    if (this.dead || !this.engine || this.isPrivacyActive()) return;
    if (this.manualSleeping || this.time - this.lastKeyAt < 1.4) return;

    const count = clamp(Math.round(opts?.count ?? 4), 1, 14);
    const intervalMs = clamp(Math.round(opts?.intervalMs ?? 125), 75, 450);
    const accent = opts?.accent ?? "normal";
    const keys = [
      "KeyA",
      "KeyS",
      "KeyD",
      "KeyJ",
      "KeyK",
      "KeyF",
      "KeyL",
      "KeyE",
      "KeyI",
      "KeyR",
    ];

    this.clearPluginPulseTimers(pluginId);
    const bucket = new Set<number>();
    this.pluginPulseTimers.set(pluginId, bucket);

    for (let i = 0; i < count; i++) {
      const delay = i * intervalMs;
      const isLast = i === count - 1;
      const code =
        isLast && accent === "confirm"
          ? "Enter"
          : keys[(i + Math.floor(Math.random() * keys.length)) % keys.length]!;
      const tDown = window.setTimeout(() => {
        bucket.delete(tDown);
        if (
          this.dead ||
          this.paused ||
          this.isPrivacyActive() ||
          this.time - this.lastKeyAt < 1.2
        ) {
          return;
        }
        const sigDown = resolveKeySignal({ code, os: "web" }, true, false);
        this.engine.handle({ type: "input.key", ...sigDown }, this.time);
        const dir = sigDown.hand === "left" ? -0.22 : 0.22;
        this.springs.impulse(dir, 0.28, dir * 0.25);

        const tUp = window.setTimeout(() => {
          bucket.delete(tUp);
          if (this.dead || this.paused) return;
          const sigUp = resolveKeySignal({ code, os: "web" }, false, false);
          this.engine.handle({ type: "input.key", ...sigUp }, this.time);
        }, Math.min(72, Math.round(intervalMs * 0.6)));
        bucket.add(tUp);
      }, delay);
      bucket.add(tDown);
    }
  }

  pluginPushAccessory(pluginId: string, attachmentId: string, ttlMs = 15_000) {
    if (this.dead || !this.engine) return;
    const expiresAt = performance.now() + clamp(ttlMs, 1000, 30 * 60_000);
    this.pluginAccessories = this.pluginAccessories.filter(
      (item) =>
        !(item.pluginId === pluginId && item.attachmentId === attachmentId),
    );
    this.pluginAccessories.push({ pluginId, attachmentId, expiresAt });
    this.rebuildWardrobeWithPlugins("pop");
  }

  pluginClearAccessory(pluginId: string, attachmentId?: string) {
    const before = this.pluginAccessories.length;
    this.pluginAccessories = this.pluginAccessories.filter((item) => {
      if (item.pluginId !== pluginId) return true;
      if (attachmentId && item.attachmentId !== attachmentId) return true;
      return false;
    });
    if (this.pluginAccessories.length !== before) {
      this.rebuildWardrobeWithPlugins("fade");
    }
  }

  releasePluginLeases(pluginId: string) {
    this.clearPluginPulseTimers(pluginId);
    if (this.pluginIntentLease?.pluginId === pluginId) {
      this.pluginIntentLease = null;
    }
    this.pluginClearPropState(pluginId);
    this.pluginClearAccessory(pluginId);
    this.pluginClearSignal(pluginId);
  }

  getPropStates(): PropStateSpec[] {
    return this.engine ? this.engine.getPropStates() : [];
  }

  getActivePropStateId(): string {
    return this.engine ? this.engine.getPropState(this.time, false).state : "idle";
  }

  /**
   * Manually trigger or clear an interactive prop state (e.g. from Workshop or direct prop tap).
   */
  triggerPropState(stateId: string, durationSec = 4.2) {
    if (!this.engine || this.isPrivacyActive()) return;
    this.interruptSequence();
    this.markActive();
    if (!stateId || stateId === "idle") {
      this.manualPropStateUntil = -10;
      this.engine.clearPropState(this.time);
    } else {
      this.manualPropStateUntil = this.time + durationSec;
      this.engine.setPropState(
        { state: stateId, duration: durationSec },
        this.time,
      );
      this.engine.impulse({ y: -0.45, squash: 0.25 }, this.time);
    }
    this.renderFrame(0);
    this.syncPropStateNotification(true);
  }

  /**
   * Play a lively choreographed mini-show on demand ("逗逗桌宠").
   */
  playCuteAction() {
    if (!this.engine || this.isPrivacyActive()) return;
    this.markActive();
    const specs = this.engine.getPropStates();
    const seq = buildPlayfulShowSequence(
      this.settings.propId,
      specs,
      this.showCycle++,
      this.settings.visualCues,
    );
    this.sequencePlayer.play(seq, this.time);
    this.renderFrame(0);
  }

  petNow(region: "crown" | "cheek" | "body" = "crown") {
    this.interruptSequence();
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
      { type: "pet", intensity: 0.8, point: { x: 0, y: -0.35 } },
      this.time,
    );
    this.springs.impulse(0, 2.2, 0.6);
    this.engine.impulse({ y: 0.72, squash: 0.52 }, this.time);
    this.emitCueIfEnabled({
      kind: "heart",
      count: 2,
      scale: 0.95,
      duration: 1.15,
    });
    this.renderFrame(0);
  }

  triggerSleepNow() {
    if (this.isPrivacyActive()) return;
    this.interruptSequence();
    this.engine.clearPropState(this.time);
    this.manualPropStateUntil = -10;
    this.manualSleeping = true;
    this.autoSleeping = false;
    this.engine.react("sleep", this.time);
    this.renderFrame(0);
    this.emitTelemetryNow();
    this.syncPropStateNotification();
  }

  wakeUp() {
    this.manualSleeping = false;
    this.autoSleeping = false;
    this.lastActiveAt = this.time;
    this.scheduleNextAutonomous(18, 30);
    this.engine.handle({ type: "wake" }, this.time);
    this.engine.react("happy", this.time, 0.95);
    this.engine.hop({ dx: 0, height: 0.72, duration: 0.52 }, this.time);
    this.springs.impulse(0, -1.55, 0.35);
    this.emitCueIfEnabled({
      kind: "sparkle",
      count: 3,
      scale: 0.92,
      duration: 1.0,
    });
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

  /**
   * Feed desktop window drag inertia & screen-edge soft-body contact from Tauri host.
   */
  feedWindowMotion(ev: WindowMotionEvent) {
    if (this.dead || this.paused || !this.engine) return;
    const speed = Math.hypot(ev.vx, ev.vy);
    if (speed > 0.04) {
      this.interruptSequence();
      this.markActive();
      this.engine.feedMotion(
        {
          vx: clamp(ev.vx, -3.5, 3.5),
          vy: clamp(ev.vy, -3.5, 3.5),
          angular: clamp(ev.vx * 0.55, -2.5, 2.5),
        },
        this.time,
      );
      this.springs.impulse(
        clamp(-ev.vx * 0.35, -3, 3),
        clamp(-ev.vy * 0.35, -3, 3),
        clamp(-ev.vx * 0.25, -2, 2),
      );
    }
    this.setEdgeContact(ev.contact);
  }

  setEdgeContact(contact: BodyContactSignal | null) {
    if (!this.engine) return;
    this.engine.setContact(contact, this.time);
  }

  /**
   * Enable or disable external multi-pet crowd control (`PetCrowdCoordinator`).
   * When enabled, multi-sided contacts (`engine.setContacts`), peer peeking, and
   * mutual eye-contact sparks are orchestrated by the crowd coordinator.
   */
  setCrowdControlled(enabled: boolean) {
    this.crowdControlled = enabled;
    if (!enabled && this.engine) {
      this.engine.setContacts([], this.time);
    }
  }

  setExternalContacts(contacts: readonly BodyContactSignal[]) {
    if (!this.engine) return;
    this.engine.setContacts(contacts, this.time);
  }

  applyCrowdDirective(dir: CrowdDirective) {
    if (this.dead || this.paused || !this.engine) return;

    if (dir.contacts !== undefined) {
      this.engine.setContacts(dir.contacts, this.time);
    }

    if (dir.impulse) {
      this.engine.impulse(dir.impulse, this.time);
      this.springs.impulse(
        clamp((dir.impulse.x ?? 0) * 1.4, -3.2, 3.2),
        clamp((dir.impulse.y ?? 0) * 1.4, -3.2, 3.2),
        clamp((dir.impulse.spin ?? 0) * 1.2, -2.4, 2.4),
      );
    }

    if (dir.hop && !this.isPrivacyActive()) {
      this.engine.hop(dir.hop, this.time);
      this.springs.impulse(
        clamp((dir.hop.dx ?? 0) * 1.2, -2.2, 2.2),
        clamp(-(dir.hop.height ?? 0.75) * 1.6, -2.4, -0.3),
        clamp((dir.hop.spin ?? 0) * 0.8, -1.6, 1.6),
      );
    }

    if (dir.locomotion !== undefined && !this.isPrivacyActive()) {
      this.engine.setLocomotion(dir.locomotion, this.time);
    }

    if (dir.react && !this.isPrivacyActive()) {
      if (this.manualSleeping || this.autoSleeping) {
        this.manualSleeping = false;
        this.autoSleeping = false;
        this.engine.handle({ type: "wake" }, this.time);
      }
      this.engine.react(dir.react.intent, this.time, dir.react.duration);
    }

    if (dir.cue) {
      this.emitCueIfEnabled(dir.cue);
    }

    if (dir.gaze && !this.isPrivacyActive() && !this.manualSleeping && !this.autoSleeping) {
      const pointerIdleForGlance =
        !this.settings.trackGaze ||
        (this.time - this.lastPointerMoveAt > GAZE_ENTER_IDLE_SEC &&
          this.time - this.lastKeyAt > 6.0);
      if (
        dir.gaze.priority ||
        (this.settings.autonomousLife &&
          pointerIdleForGlance &&
          !this.stageHovering &&
          this.pointerId === null &&
          !this.sequencePlayer.active)
      ) {
        this.applyLook(dir.gaze.x, dir.gaze.y);
      }
    }
  }

  private recordKeystroke(nowMs: number) {
    this.sessionKeyCount++;
    this.keyTimestamps.push(nowMs);
    this.burstKeyTimestamps.push(nowMs);
    this.pruneKeyTimestamps(nowMs);
  }

  private pruneKeyTimestamps(nowMs: number) {
    const cutoff = nowMs - 60_000;
    while (this.keyTimestamps.length > 0 && this.keyTimestamps[0]! < cutoff) {
      this.keyTimestamps.shift();
    }
    const burstCutoff = nowMs - 2_200;
    while (
      this.burstKeyTimestamps.length > 0 &&
      this.burstKeyTimestamps[0]! < burstCutoff
    ) {
      this.burstKeyTimestamps.shift();
    }
  }

  private computeKpm(nowMs: number): number {
    this.pruneKeyTimestamps(nowMs);
    const n = this.keyTimestamps.length;
    if (n === 0) return 0;
    const spanMs = Math.max(8_000, nowMs - this.keyTimestamps[0]!);
    return Math.round((n * 60_000) / Math.min(60_000, spanMs));
  }

  private applyLook(x: number, y: number) {
    const nx = clamp(x, -1, 1);
    const ny = clamp(y, -1, 1);
    this.currentLook = { x: nx, y: ny };
    this.engine.handle({ type: "look", value: this.currentLook }, this.time);
  }

  private computeCursorGaze(
    ev: Extract<GlobalInputEvent, { kind: "mouse_move" }>,
  ): Point {
    let localRelX = ev.relX;
    let localRelY = ev.relY;
    if (typeof ev.clientX === "number" && typeof ev.clientY === "number") {
      const rect = this.stageEl.getBoundingClientRect();
      if (rect.width > 10 && rect.height > 10) {
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.44;
        const radX = Math.max(180, window.innerWidth * 0.28);
        const radY = Math.max(160, window.innerHeight * 0.28);
        localRelX = clamp((ev.clientX - cx) / radX, -1, 1);
        localRelY = clamp((ev.clientY - cy) / radY, -1, 1);
      }
    } else if (
      this.petSeedId !== "main" &&
      typeof ev.cursorX === "number" &&
      typeof ev.cursorY === "number" &&
      typeof window.screenX === "number" &&
      window.outerWidth > 0
    ) {
      const rect = this.stageEl.getBoundingClientRect();
      const cx =
        rect.width > 10
          ? window.screenX + rect.left + rect.width * 0.5
          : window.screenX + window.outerWidth * 0.5;
      const cy =
        rect.height > 10
          ? window.screenY + rect.top + rect.height * 0.44
          : window.screenY + window.outerHeight * 0.44;
      const radX = Math.max(240, (window.screen?.availWidth || 1440) * 0.32);
      const radY = Math.max(200, (window.screen?.availHeight || 900) * 0.32);
      localRelX = clamp((ev.cursorX - cx) / radX, -1, 1);
      localRelY = clamp((ev.cursorY - cy) / radY, -1, 1);
    }
    return {
      x: clamp(localRelX * this.settings.gazeStrength, -1, 1),
      y: clamp(localRelY * this.settings.gazeStrength, -1, 1),
    };
  }

  /**
   * Forward pointer telemetry to PetEngine for mouse-paw / click / scroll animations
   * WITHOUT letting `@mofli/core`'s `input.pointer` clobber `state.look` with screen-center coords.
   */
  private sendPointerInputPreserveLook(
    extra: {
      button?: "left" | "right" | "middle";
      pressed?: boolean;
      scroll?: number;
    } = {},
  ) {
    this.engine.handle(
      {
        type: "input.pointer",
        point: this.lastPointer,
        ...extra,
      },
      this.time,
    );
    // Re-assert authoritative gaze at the exact same timestamp so lookAt(time) sees zero jump.
    this.engine.handle({ type: "look", value: this.currentLook }, this.time);
  }

  private enterIdleGlanceSmoothly() {
    if (this.gazeMode === "idle") return;
    this.gazeMode = "idle";
    this.idleWakeAccum = 0;
    // Seed idleGlance from current look (pre-divided by amplitude) for zero discontinuity on handoff
    const sx = clamp(this.currentLook.x / GAZE_IDLE_AMPLITUDE, -0.94, 0.94);
    const sy = clamp(this.currentLook.y / GAZE_IDLE_AMPLITUDE, -0.84, 0.84);
    this.idleGlance.x = sx;
    this.idleGlance.y = sy;
    this.idleGlance.targetX = sx;
    this.idleGlance.targetY = sy;
    this.idleGlance.hold = 1.6 + Math.random() * 1.4;
  }

  private clearCannedPropStateForLiveInput(clearManual = false) {
    if (!this.engine) return;
    if (!clearManual && this.time < this.manualPropStateUntil) return;
    if (clearManual) {
      this.manualPropStateUntil = -10;
    }
    this.pluginPropLease = null;
    if (this.engine.getPropState(this.time, false).active) {
      this.engine.clearPropState(this.time);
      this.syncPropStateNotification();
    }
  }

  private cancelAllPluginPulses() {
    for (const pluginId of Array.from(this.pluginPulseTimers.keys())) {
      this.clearPluginPulseTimers(pluginId);
    }
  }

  feedInput(ev: GlobalInputEvent) {
    if (this.dead || this.paused) return;

    if (ev.kind === "key_down" || ev.kind === "key_up") {
      if (this.isPrivacyActive()) return;
      const pressed = ev.kind === "key_down";
      const signal = resolveKeySignal(ev, pressed, this.settings.showKeyLabels);
      this.engine.handle({ type: "input.key", ...signal }, this.time);

      if (pressed) {
        this.interruptSequence();
        this.cancelAllPluginPulses();
        this.clearCannedPropStateForLiveInput(true);
        this.markActive();
        this.lastKeyAt = this.time;
        const nowMs = performance.now();
        this.recordKeystroke(nowMs);
        const kpm = this.computeKpm(nowMs);

        // Crisp 1:1 elastic feedback per real keystroke (no synthetic loop lag after hands stop)
        if (signal.accent === "confirm" || signal.accent === "space") {
          this.springs.impulse(0, 0.88, 0.16);
          this.engine.impulse(
            {
              y: signal.accent === "confirm" ? 0.36 : 0.22,
              squash: signal.accent === "confirm" ? 0.24 : 0.14,
            },
            this.time,
          );
        } else {
          const dir = signal.hand === "left" ? -0.24 : 0.24;
          this.springs.impulse(dir, 0.28, dir * 0.26);
          this.engine.impulse({ x: dir * 0.11, y: 0.09 }, this.time);
        }

        // Thematic live cues for special props & typing milestones
        if (this.settings.propId === "prop-muyu") {
          this.meritCount++;
          if (this.meritCount % 100 === 0) {
            this.emitCueIfEnabled(
              buildPropInteractionCue("prop-muyu", "frenzy", this.meritCount)!,
            );
            this.emitCueIfEnabled({
              kind: "burst",
              mount: "head.crown",
              count: 3,
              scale: 1.0,
              duration: 1.05,
            });
          } else if (this.meritCount % 4 === 1 && this.time - this.lastPropCueAt > 0.35) {
            this.lastPropCueAt = this.time;
            this.emitCueIfEnabled(
              buildPropInteractionCue("prop-muyu", "calm", this.meritCount)!,
            );
          }
        } else if (
          (this.settings.propId === "prop-guitar" ||
            this.settings.propId === "prop-synth" ||
            this.settings.propId === "prop-mic") &&
          this.time - this.lastPropCueAt > 2.3
        ) {
          this.lastPropCueAt = this.time;
          this.emitCueIfEnabled({
            kind: "note",
            count: kpm >= 170 ? 2 : 1,
            scale: 0.84,
            duration: 1.05,
          });
        } else if (
          this.settings.propId === "prop-magic-wand" &&
          this.time - this.lastPropCueAt > 1.8
        ) {
          this.lastPropCueAt = this.time;
          this.emitCueIfEnabled({
            kind: kpm >= 170 ? "star" : "sparkle",
            mount: "character.prop",
            count: 2,
            scale: 0.88,
            duration: 1.0,
          });
        } else if (
          this.settings.propId === "prop-camera" &&
          this.time - this.lastPropCueAt > 1.9
        ) {
          this.lastPropCueAt = this.time;
          this.emitCueIfEnabled({
            kind: "sparkle",
            mount: "character.prop",
            count: 2,
            scale: 0.88,
            duration: 0.9,
          });
        }

        // Typing milestone celebrations (100!, 200!, 500!, 1K!...)
        const milestone = formatMilestoneBadge(this.sessionKeyCount);
        if (milestone) {
          this.engine.react("happy", this.time, 1.35);
          this.engine.hop(
            { dx: (Math.random() - 0.5) * 0.35, height: 0.95, duration: 0.58 },
            this.time,
          );
          this.emitCueIfEnabled({
            kind: "badge",
            text: milestone,
            mount: "head.crown",
            color: "#37664c",
            scale: 1.08,
            duration: 1.45,
          });
          this.emitCueIfEnabled({
            kind: "star",
            count: 3,
            scale: 0.95,
            duration: 1.2,
          });
        } else if (signal.accent === "confirm") {
          if (
            this.sentenceKeyCount >= 14 &&
            this.time - this.lastEnterCueAt > 8.0
          ) {
            this.lastEnterCueAt = this.time;
            this.emitCueIfEnabled({
              kind: "check",
              count: 1,
              scale: 0.82,
              duration: 0.95,
            });
          }
          this.sentenceKeyCount = 0;
        } else {
          this.sentenceKeyCount++;
        }
      }
      return;
    }

    if (ev.kind === "mouse_move") {
      const nextX = clamp(ev.screenX, -1, 1);
      const nextY = clamp(ev.screenY, -1, 1);
      const delta = Math.hypot(
        nextX - this.lastPointer.x,
        nextY - this.lastPointer.y,
      );
      this.lastPointer = { x: nextX, y: nextY };

      const cursorGaze = this.computeCursorGaze(ev);
      this.lastCursorGaze = cursorGaze;

      if (this.settings.trackGaze) {
        if (this.gazeMode === "idle") {
          // Hysteresis: ignore tiny desk/hand micro-jitters while peacefully idle;
          // re-engage pointer tracking once user makes an intentional cursor move.
          if (this.time - this.lastRawPointerMoveAt > 1.2) {
            this.idleWakeAccum = 0;
          }
          this.lastRawPointerMoveAt = this.time;
          this.idleWakeAccum += delta;
          if (this.idleWakeAccum >= GAZE_IDLE_WAKE_ACCUM) {
            this.gazeMode = "pointer";
            this.idleWakeAccum = 0;
            this.lastPointerMoveAt = this.time;
            if (this.sequencePlayer.currentId?.startsWith("auto-")) {
              this.sequencePlayer.stop();
            }
            this.currentLook = cursorGaze;
          }
        } else {
          // Already engaged ("pointer" or "linger"): track smoothly all the way to a full stop,
          // so the final 1-4px braking frames NEVER snap eyes back to screen center!
          if (delta > 0.0025) {
            this.gazeMode = "pointer";
            this.lastPointerMoveAt = this.time;
            if (this.sequencePlayer.currentId?.startsWith("auto-")) {
              this.sequencePlayer.stop();
            }
          }
          this.currentLook = cursorGaze;
        }
      } else if (!this.settings.autonomousLife) {
        this.currentLook = { x: 0, y: 0 };
      }

      this.sendPointerInputPreserveLook();

      if (delta > 0.022) {
        // Yield any canned prop loop immediately so mouse-hand tracking stays 1:1
        this.clearCannedPropStateForLiveInput(false);
        // Keep pet awake while user uses computer, without starving autonomous life!
        this.markActive(false);
      }
      return;
    }

    if (ev.kind === "mouse_down" || ev.kind === "mouse_up") {
      const pressed = ev.kind === "mouse_down";
      if (pressed && this.settings.trackGaze) {
        this.gazeMode = "pointer";
        this.idleWakeAccum = 0;
        this.lastPointerMoveAt = this.time;
        this.currentLook = this.lastCursorGaze;
      }
      this.sendPointerInputPreserveLook({ button: ev.button, pressed });
      if (pressed) {
        this.clearCannedPropStateForLiveInput(true);
        this.markActive();
        this.springs.impulse(0.22, 0.36, 0.14);
        this.engine.impulse({ y: 0.12, squash: 0.09 }, this.time);
      }
      return;
    }

    if (ev.kind === "mouse_scroll") {
      if (this.settings.trackGaze) {
        this.gazeMode = "pointer";
        this.idleWakeAccum = 0;
        this.lastPointerMoveAt = this.time;
        this.currentLook = this.lastCursorGaze;
      }
      this.clearCannedPropStateForLiveInput(false);
      this.sendPointerInputPreserveLook({
        scroll: clamp(ev.deltaY * 0.38, -1, 1),
      });
      this.markActive();
    }
  }

  private resolveMode(kpm: number): PetMode {
    if (this.isPrivacyActive()) return "privacy";
    const idleSec = this.time - this.lastActiveAt;
    if (
      this.manualSleeping ||
      this.autoSleeping ||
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

  private stepAutonomousLife(dt: number) {
    if (this.isPrivacyActive() || this.manualSleeping) return;

    const idleSec = this.time - this.lastActiveAt;
    const sleepThreshold = this.settings.idleSleepSeconds;
    const quietBuffer =
      sleepThreshold > 0
        ? Math.min(8, Math.max(4, sleepThreshold * 0.16))
        : 0;

    // Reliable auto-sleep trigger decoupled from autonomous look/sequence wakeups
    if (sleepThreshold > 0 && idleSec >= sleepThreshold) {
      if (!this.autoSleeping) {
        this.autoSleeping = true;
        this.sequencePlayer.stop();
        this.engine.clearPropState(this.time);
        this.engine.react("sleep", this.time);
        this.syncPropStateNotification();
      }
      return;
    }

    if (!this.settings.autonomousLife || this.autoSleeping) return;

    // Calm down cleanly right before dozing off
    if (sleepThreshold > 0 && idleSec >= sleepThreshold - quietBuffer) {
      if (this.sequencePlayer.currentId?.startsWith("auto-")) {
        this.sequencePlayer.stop();
      }
      return;
    }

    // 1. Smooth 3-stage gaze lifecycle:
    //    - 0 ~ 4.5s after mouse stops: steadily hold cursor gaze ("pointer")
    //    - 4.5 ~ 14s: gently relax neck halfway toward front ("linger")
    //    - > 14s (and > 6s since last key): seamless handoff into slow, calm idle glances ("idle")
    const sincePointer = this.time - this.lastPointerMoveAt;
    const sinceKey = this.time - this.lastKeyAt;
    const readyForIdleGlance =
      !this.settings.trackGaze ||
      (sincePointer > GAZE_ENTER_IDLE_SEC && sinceKey > 6.0);

    if (
      !this.crowdControlled &&
      !this.stageHovering &&
      this.pointerId === null &&
      !this.sequencePlayer.active
    ) {
      if (readyForIdleGlance) {
        this.enterIdleGlanceSmoothly();
        const g = stepIdleGlance(this.idleGlance, dt * GAZE_IDLE_PACE_SCALE);
        this.applyLook(g.x * GAZE_IDLE_AMPLITUDE, g.y * GAZE_IDLE_AMPLITUDE);
      } else if (
        this.settings.trackGaze &&
        sincePointer > GAZE_HOLD_AFTER_STOP_SEC
      ) {
        this.gazeMode = "linger";
        const relaxX = this.lastCursorGaze.x * 0.42;
        const relaxY = this.lastCursorGaze.y * 0.42;
        const k = 1 - Math.exp(-0.85 * dt);
        const nextX = this.currentLook.x + (relaxX - this.currentLook.x) * k;
        const nextY = this.currentLook.y + (relaxY - this.currentLook.y) * k;
        if (
          Math.hypot(nextX - this.currentLook.x, nextY - this.currentLook.y) >
          0.001
        ) {
          this.applyLook(nextX, nextY);
        }
      }
    }

    // 2. Spontaneous mini-vignettes during quiet companionship (never interrupts typing or active mouse!)
    if (
      !this.sequencePlayer.active &&
      this.time >= this.nextAutonomousAt &&
      sinceKey > 8.0 &&
      (!this.settings.trackGaze || sincePointer > GAZE_VIGNETTE_IDLE_SEC) &&
      this.time > this.manualPropStateUntil &&
      this.pointerId === null
    ) {
      const seq = buildAutonomousSequence(
        this.settings.propId,
        this.engine.getPropStates(),
        this.autonomousCycle++,
        this.settings.visualCues,
      );
      this.sequencePlayer.play(seq, this.time);
      this.scheduleNextAutonomous(18, 30);
    }
  }

  private renderFrame(dt: number) {
    if (this.dead) return;
    const base = this.engine.sample(this.time, false);
    if (dt > 0) {
      this.lastDynamics = this.springs.step(base, dt, false);
    }
    const composed = this.wardrobe.compose(
      base,
      this.time,
      this.lastDynamics,
      false,
    );
    this.renderer.render(composed);
  }

  private stepAmbientEnergySignal(dt: number) {
    if (!this.engine) return;
    // Let plugins own `energy` whenever any plugin explicitly sets it
    for (const bucket of this.pluginSignals.values()) {
      if (bucket.has("energy")) return;
    }
    const sinceKey = this.time - this.lastKeyAt;
    const recentKpm =
      sinceKey < 4.5 ? this.computeKpm(performance.now()) : 0;
    const target =
      this.isPrivacyActive() || this.manualSleeping || this.autoSleeping
        ? 0
        : clamp(recentKpm / 210, 0, 1);
    const rate = target > this.ambientEnergy ? 4.2 : 1.4;
    const next =
      this.ambientEnergy +
      (target - this.ambientEnergy) * (1 - Math.exp(-rate * dt));
    if (Math.abs(next - this.ambientEnergy) > 0.004) {
      this.ambientEnergy = next;
      this.engine.setSignal("energy", this.ambientEnergy);
    }
  }

  private tick = (nowMs: number) => {
    if (this.dead) return;
    const dt = this.lastMs
      ? Math.min(0.05, Math.max(0.001, (nowMs - this.lastMs) / 1000))
      : 0.016;
    this.lastMs = nowMs;

    if (!this.paused) {
      this.time += dt;
      this.pruneExpiredPluginAccessories();
      this.sequencePlayer.advance(this.time, this.dispatchSequenceStep);
      this.stepAutonomousLife(dt);
      this.stepAmbientEnergySignal(dt);
      this.renderFrame(dt);

      if (nowMs - this.lastHudNotify > 260) {
        this.lastHudNotify = nowMs;
        this.emitTelemetryNow();
        this.syncPropStateNotification();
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
    for (const pluginId of Array.from(this.pluginPulseTimers.keys())) {
      this.clearPluginPulseTimers(pluginId);
    }
    this.sequencePlayer.stop();
    this.abort.abort();
    this.renderer.destroy();
  }
}
