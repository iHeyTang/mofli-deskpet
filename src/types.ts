import type {
  BodyContactSignal,
  BodyLocomotionSignal,
  CreatureBundle,
  CueSignal,
  HopSignal,
  PetConfig,
  PhysicsImpulse,
  RigConfig,
  SemanticIntent,
  SkinSurfaceStyle,
  SurfaceMark,
} from "@mofli/core";
import type { BloubContourSpec, DeskPropThemeId } from "@mofli/grove";
import type { BodyMaterial } from "@mofli/grove/rigs/bloub";

export interface DeclarativeContourDesign {
  version: 1;
  motion: "mellow" | "spry" | "steady" | "classic";
  shapeSpec: BloubContourSpec;
}

export type BaseSkinId =
  | "mofli-dough"
  | "mofli-bean"
  | "mofli-stone"
  | "bloub-reference";

export type EyeStyle = "solid" | "socket" | "none";

export type DeskPropId =
  | "none"
  | "desk-workstation"
  | "desk-laptop"
  | "desk-tablet"
  | "prop-guitar"
  | "prop-gamepad"
  | "prop-synth"
  | "prop-book"
  | "prop-mug"
  | "prop-mic"
  | "prop-muyu"
  | "prop-camera"
  | "prop-boba"
  | "prop-magic-wand"
  | (string & {});

export type AttachmentParamMap = Record<string, Record<string, number>>;
export type AttachmentColorMap = Record<string, string>;

export interface SavedAppearancePreset {
  id: string;
  name: string;
  skinId: BaseSkinId;
  shape: number | null;
  eyeStyle: EyeStyle;
  bodyColor: string;
  material: BodyMaterial;
  surfaceStyle?: SkinSurfaceStyle | null;
  attachments: string[];
  attachmentParams?: AttachmentParamMap;
  attachmentColors?: AttachmentColorMap;
  design?: DeclarativeContourDesign | null;
  markings?: SurfaceMark[];
  presetRigConfig?: RigConfig;
  customConfig: PetConfig | null;
  customBundle?: CreatureBundle | null;
  createdAt: number;
}

export interface DeskSettings {
  presetId: string;
  skinId: BaseSkinId;
  /** Optional override for Bloub rig body contour (0..10), null uses skin's default */
  shape: number | null;
  /** Optional Mofli 0.5.0 declarative contour design (cloud, onigiri, toast, ghost, cat-mochi, star, etc.) */
  design?: DeclarativeContourDesign | null;
  /** Optional 3D-projected surface markings clipped inside body silhouette */
  markings?: SurfaceMark[];
  /** Optional preset-specific rigConfig face/proportion overrides */
  presetRigConfig?: RigConfig;
  eyeStyle: EyeStyle;
  material: BodyMaterial;
  bodyColor: string;
  /** Optional Mofli 0.6.0 declarative multi-stop body gradient & parametric material sliders */
  surfaceStyle?: SkinSurfaceStyle | null;
  /** Active interactive stage prop on `character.prop` (13 official Mofli 0.5.0 props or "none") */
  propId: DeskPropId;
  /** Visual theme for the mechanical keyboard + mouse workstation */
  deskTheme: DeskPropThemeId;
  /** Uniform prop scale (0.75..1.25), forwarded to the prop's native `size` parameter */
  propSize: number;
  /** Keyboard visibility when `propId === "desk-workstation"` */
  showKeyboard: boolean;
  /** Mouse visibility when `propId === "desk-workstation"` */
  showMouse: boolean;
  /** Enable Mofli native 3D articulated paws (`variants.hands = "paws"`) */
  showPaws: boolean;
  /** Show sculpted floating keycap popups on keyboard / laptop props */
  showKeyLabels: boolean;
  trackGaze: boolean;
  gazeStrength: number;
  /** Enable Mofli 0.5.0 autonomous life (idle glancing, spontaneous prop micro-moments & choreography) */
  autonomousLife: boolean;
  /** Enable Mofli 0.5.0 vector transient cues (hearts, notes, +1 merit badges, milestones, sparkles) */
  visualCues: boolean;
  scale: number;
  idleSleepSeconds: number;
  clickThrough: boolean;
  /** Automatically check for app updates on startup and periodically */
  autoCheckUpdates: boolean;
  /** Enabled Grove wearable attachment IDs (excluding `character.prop`) */
  attachments: string[];
  /** Optional per-attachment parameter overrides (e.g. monocle/glasses size) */
  attachmentParams?: AttachmentParamMap;
  /** Optional per-attachment semantic accent color overrides (e.g. custom eyes / ribbons / tails) */
  attachmentColors?: AttachmentColorMap;
  /** Optional imported PetConfig JSON exported from @mofli/studio */
  customConfig: PetConfig | null;
  /** Optional imported Mofli 0.5.0 pure-JSON CreatureBundle (with inline custom accessories/props) */
  customBundle?: CreatureBundle | null;
  /** User-saved custom appearance presets */
  savedPresets: SavedAppearancePreset[];
}

export interface WindowMotionEvent {
  /** Current clamped logical window top-left X (when returned by Tauri host) */
  x?: number;
  /** Current clamped logical window top-left Y (when returned by Tauri host) */
  y?: number;
  /** Normalized horizontal window drag velocity */
  vx: number;
  /** Normalized vertical window drag velocity */
  vy: number;
  /** Soft-body contact pressure when resting/pressed against a screen edge */
  contact: BodyContactSignal | null;
  /** The window is far enough past an outer edge to park on release. */
  parked?: boolean;
}

export interface DesktopWorkArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CrowdWindowRect {
  id: string;
  x: number;
  y: number;
  size: number;
}

export interface BuddyProfile {
  id: string;
  name: string;
  settings: DeskSettings;
}

export interface CrowdDragSignal {
  id: string;
  phase: "start" | "move" | "end";
  x: number;
  y: number;
  vxPx: number;
  vyPx: number;
  wallContact?: BodyContactSignal | null;
  parked?: boolean;
}

export interface CrowdDirective {
  id: string;
  /** Simultaneous multi-sided soft-body contacts (sandwich squish!) */
  contacts?: BodyContactSignal[];
  /** Autonomous peer-peeking or group-huddle normalized look target */
  gaze?: {
    x: number;
    y: number;
    priority?: boolean;
  } | null;
  /** One-shot jelly physics impulse (collision, bounce, eye-contact hop) */
  impulse?: PhysicsImpulse;
  /** One-shot Mofli 0.6.0 active parabolic hop (crouch -> airborne -> land squash) */
  hop?: HopSignal;
  /** Active host-driven locomotion state */
  locomotion?: BodyLocomotionSignal | null;
  /** One-shot expression reaction (e.g. mutual eye-contact happy spark) */
  react?: {
    intent: SemanticIntent;
    duration?: number;
  };
  /** One-shot transient visual cue (heart, sparkle, burst, star) */
  cue?: CueSignal;
}

export interface BuddyRosterSyncPayload {
  source: string;
  buddies: BuddyProfile[];
}

export interface BuddySettingsSyncPayload {
  source: string;
  petId: string;
  settings: DeskSettings;
}

export type GlobalInputEvent =
  | {
      kind: "key_down";
      code: string;
      os?: "macos" | "windows" | "web";
      keycode?: number;
    }
  | {
      kind: "key_up";
      code: string;
      os?: "macos" | "windows" | "web";
      keycode?: number;
    }
  | {
      kind: "mouse_move";
      /** Normalized global cursor position on active display (-1..1) */
      screenX: number;
      screenY: number;
      /** Cursor position relative to pet window center (-1..1, clamped) */
      relX: number;
      relY: number;
      /** Optional logical desktop cursor X (for accurate per-buddy gaze in multi-pet mode) */
      cursorX?: number;
      /** Optional logical desktop cursor Y (for accurate per-buddy gaze in multi-pet mode) */
      cursorY?: number;
      /** Optional browser viewport clientX/clientY */
      clientX?: number;
      clientY?: number;
    }
  | {
      kind: "mouse_down";
      button: "left" | "right" | "middle";
    }
  | {
      kind: "mouse_up";
      button: "left" | "right" | "middle";
    }
  | {
      kind: "mouse_scroll";
      deltaY: number;
    };

export interface InputPermissionStatus {
  platform: "macos" | "windows" | "web";
  granted: boolean;
  secureInputActive: boolean;
  hookRunning: boolean;
  note?: string;
}

export interface AppMetaInfo {
  version: string;
  updaterConfigured: boolean;
  platform?: "macos" | "windows" | "linux" | "web";
  arch?: string;
}

export type UpdateState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "up-to-date"; checkedAt?: number }
  | {
      kind: "available";
      version: string;
      mode: "auto" | "installer" | "manual";
      body?: string;
      releaseUrl: string;
      downloadUrl: string;
      websiteUrl: string;
      installerUrl?: string;
      assetName?: string;
      assetSizeBytes?: number;
      mirrored?: boolean;
      fallbackReason?: string;
    }
  | {
      kind: "downloading";
      version: string;
      progress: number;
      stage?: "downloading" | "verifying" | "opening";
    }
  | {
      kind: "downloaded";
      version: string;
      fileName: string;
      filePath: string;
      verifiedSha256: boolean;
      reusedExisting: boolean;
      downloadUrl: string;
    }
  | {
      kind: "error";
      message: string;
      fallbackUrl: string;
      websiteUrl: string;
    };

export interface CharacterPreset {
  id: string;
  name: string;
  subtitle: string;
  group: "cat" | "mofli";
  skinId: BaseSkinId;
  shape: number | null;
  design?: DeclarativeContourDesign;
  markings?: readonly SurfaceMark[];
  rigConfig?: RigConfig;
  recommendedPropId?: DeskPropId;
  eyeStyle: EyeStyle;
  bodyColor: string;
  surfaceStyle?: SkinSurfaceStyle;
  attachmentColors?: AttachmentColorMap;
  paperColor: string;
  material: BodyMaterial;
  attachments: readonly string[];
  attachmentParams?: AttachmentParamMap;
}
