import type { PetConfig } from "@mofli/core";
import type { DeskPropThemeId } from "@mofli/grove";
import type { BodyMaterial } from "@mofli/grove/rigs/bloub";

export type BaseSkinId =
  | "mofli-dough"
  | "mofli-bean"
  | "mofli-stone"
  | "bloub-reference";

export type EyeStyle = "solid" | "socket";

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
  | "prop-camera";

export type AttachmentParamMap = Record<string, Record<string, number>>;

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
  /** Active interactive stage prop on `character.prop` (11 official Mofli 0.4.0 props or "none") */
  propId: DeskPropId;
  /** Visual theme for the mechanical keyboard + mouse workstation */
  deskTheme: DeskPropThemeId;
  /** Uniform prop scale (0.75..1.25), forwarded to the prop's native `size` parameter */
  propSize: number;
  /** Keyboard visibility when `propId === "desk-workstation"` */
  showKeyboard: boolean;
  /** Mouse visibility when `propId === "desk-workstation"` */
  showMouse: boolean;
  /** Enable Mofli 0.4.0 native 3D articulated paws (`variants.hands = "paws"`) */
  showPaws: boolean;
  /** Show sculpted floating keycap popups on keyboard / laptop props */
  showKeyLabels: boolean;
  trackGaze: boolean;
  gazeStrength: number;
  scale: number;
  idleSleepSeconds: number;
  clickThrough: boolean;
  /** Automatically check for app updates on startup and periodically */
  autoCheckUpdates: boolean;
  /** Enabled Grove wearable attachment IDs (excluding `character.prop`) */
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
      mode: "auto" | "manual";
      body?: string;
      releaseUrl: string;
      downloadUrl: string;
      websiteUrl: string;
      assetName?: string;
      fallbackReason?: string;
    }
  | { kind: "downloading"; version: string; progress: number }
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
  eyeStyle: EyeStyle;
  bodyColor: string;
  paperColor: string;
  material: BodyMaterial;
  attachments: readonly string[];
  attachmentParams?: AttachmentParamMap;
}
