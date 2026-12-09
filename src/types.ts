import type { PetConfig } from "@mofli/core";
import type { BodyMaterial } from "@mofli/grove/rigs/bloub";

export type HandSide = "left" | "right" | "both";
export type SpecialKeyKind = "space" | "enter" | "backspace" | "esc" | "modifier";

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

export interface DeskSettings {
  presetId: string;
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
  /** Optional imported PetConfig JSON exported from @mofli/studio */
  customConfig: PetConfig | null;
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

export interface FluffyCatPreset {
  id: string;
  name: string;
  subtitle: string;
  skinBase: "dough" | "bean" | "stone";
  bodyColor: string;
  paperColor: string;
  pawPadColor: string;
  material: BodyMaterial;
  attachments: readonly string[];
}
