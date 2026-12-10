import type { PetConfig } from "@mofli/core";
import type { BodyMaterial } from "@mofli/grove/rigs/bloub";

export type HandSide = "left" | "right" | "both";
export type SpecialKeyKind = "space" | "enter" | "backspace" | "esc" | "modifier";

export type BaseSkinId =
  | "mofli-dough"
  | "mofli-bean"
  | "mofli-stone"
  | "bloub-reference";

export type EyeStyle = "solid" | "socket";

export type AttachmentParamMap = Record<string, Record<string, number>>;

export interface KeyLayoutItem {
  index: number;
  row: 0 | 1 | 2 | 3;
  /** Center X in local keyboard coordinates (0..1) */
  x: number;
  /** Width in local keyboard coordinates (0..1) */
  w: number;
  hand: HandSide;
  accent?: "esc" | "enter" | "space";
  special?: SpecialKeyKind;
}

export interface SavedAppearancePreset {
  id: string;
  name: string;
  skinId: BaseSkinId;
  shape: number | null;
  eyeStyle: EyeStyle;
  bodyColor: string;
  material: BodyMaterial;
  attachments: string[];
  attachmentParams?: AttachmentParamMap;
  customConfig: PetConfig | null;
  createdAt: number;
}

export interface DeskSettings {
  presetId: string;
  skinId: BaseSkinId;
  /** Optional override for Bloub rig body contour (0..10), null uses skin's default */
  shape: number | null;
  eyeStyle: EyeStyle;
  material: BodyMaterial;
  bodyColor: string;
  showKeyboard: boolean;
  showMouse: boolean;
  showPaws: boolean;
  showDeskEdge: boolean;
  showKeyLabels: boolean;
  floatingKeyScale: number;
  trackGaze: boolean;
  gazeStrength: number;
  scale: number;
  idleSleepSeconds: number;
  clickThrough: boolean;
  /** Enabled Grove attachment IDs when not using a custom Studio JSON */
  attachments: string[];
  /** Optional per-attachment parameter overrides (e.g. monocle/glasses size) */
  attachmentParams?: AttachmentParamMap;
  /** Optional imported PetConfig JSON exported from @mofli/studio */
  customConfig: PetConfig | null;
  /** User-saved custom appearance presets */
  savedPresets: SavedAppearancePreset[];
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
}

export type UpdateState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "up-to-date" }
  | { kind: "unconfigured" }
  | { kind: "available"; version: string; body?: string }
  | { kind: "downloading"; progress: number }
  | { kind: "error"; message: string };

export interface CharacterPreset {
  id: string;
  name: string;
  subtitle: string;
  group: "cat" | "mofli";
  skinId: BaseSkinId;
  shape: number | null;
  eyeStyle: EyeStyle;
  bodyColor: string;
  paperColor: string;
  pawPadColor: string;
  material: BodyMaterial;
  attachments: readonly string[];
  attachmentParams?: AttachmentParamMap;
}
