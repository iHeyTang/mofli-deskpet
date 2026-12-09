import type { HandSide, KeyLayoutItem, SpecialKeyKind } from "../types.js";

/**
 * Compact, adorable 4-row mini mechanical keyboard (39 sculpted keycaps).
 * Coordinates x & w are normalized in 0..1 across the inner keycap bed.
 */
interface RawRowSpec {
  row: 0 | 1 | 2 | 3;
  keys: readonly {
    u: number;
    hand: HandSide;
    accent?: "esc" | "enter" | "space";
    special?: SpecialKeyKind;
  }[];
}

const RAW_ROWS: readonly RawRowSpec[] = [
  // Row 0: ESC + 1..9 + Backspace (11 keys, total 12u)
  {
    row: 0,
    keys: [
      { u: 1.15, hand: "left", accent: "esc", special: "esc" },
      { u: 1, hand: "left" },
      { u: 1, hand: "left" },
      { u: 1, hand: "left" },
      { u: 1, hand: "left" },
      { u: 1, hand: "left" },
      { u: 1, hand: "right" },
      { u: 1, hand: "right" },
      { u: 1, hand: "right" },
      { u: 1, hand: "right" },
      { u: 1.85, hand: "right", special: "backspace" },
    ],
  },
  // Row 1: Q W E R T | Y U I O P (11 keys, total 12u)
  {
    row: 1,
    keys: [
      { u: 1.35, hand: "left", special: "modifier" },
      { u: 1, hand: "left" },
      { u: 1, hand: "left" },
      { u: 1, hand: "left" },
      { u: 1, hand: "left" },
      { u: 1, hand: "left" },
      { u: 1, hand: "right" },
      { u: 1, hand: "right" },
      { u: 1, hand: "right" },
      { u: 1, hand: "right" },
      { u: 1.65, hand: "right" },
    ],
  },
  // Row 2: Caps + A S D F G | H J K L + Enter (11 keys, total 12u)
  {
    row: 2,
    keys: [
      { u: 1.55, hand: "left", special: "modifier" },
      { u: 1, hand: "left" },
      { u: 1, hand: "left" },
      { u: 1, hand: "left" },
      { u: 1, hand: "left" },
      { u: 1, hand: "left" },
      { u: 1, hand: "right" },
      { u: 1, hand: "right" },
      { u: 1, hand: "right" },
      { u: 1, hand: "right" },
      { u: 1.45, hand: "right", accent: "enter", special: "enter" },
    ],
  },
  // Row 3: Shift + Z X | Spacebar | , . + Arrow/Ctrl (6 keys, total 12u)
  {
    row: 3,
    keys: [
      { u: 1.7, hand: "left", special: "modifier" },
      { u: 1.1, hand: "left" },
      { u: 1.1, hand: "left" },
      { u: 4.4, hand: "both", accent: "space", special: "space" },
      { u: 1.2, hand: "right" },
      { u: 1.2, hand: "right" },
      { u: 1.3, hand: "right", special: "modifier" },
    ],
  },
];

export const KEYBOARD_KEYS: readonly KeyLayoutItem[] = (() => {
  const items: KeyLayoutItem[] = [];
  let idx = 0;
  for (const r of RAW_ROWS) {
    const total = r.keys.reduce((sum, k) => sum + k.u, 0);
    let cursor = 0;
    for (const k of r.keys) {
      const w = k.u / total;
      const x = (cursor + k.u * 0.5) / total;
      items.push({
        index: idx++,
        row: r.row,
        x,
        w,
        hand: k.hand,
        accent: k.accent,
        special: k.special,
      });
      cursor += k.u;
    }
  }
  return items;
})();

const ROW_OFFSET: readonly [number, number, number, number] = [0, 11, 22, 33];
const ROW_LEN: readonly [number, number, number, number] = [11, 11, 11, 7];

function keyAt(row: 0 | 1 | 2 | 3, col: number): KeyLayoutItem {
  const clamped = Math.max(0, Math.min(ROW_LEN[row] - 1, col));
  return KEYBOARD_KEYS[ROW_OFFSET[row] + clamped]!;
}

/** Privacy-safe mapping from Web KeyboardEvent.code (physical key position, never text). */
const WEB_CODE_MAP: Record<string, [0 | 1 | 2 | 3, number, string]> = {
  Escape: [0, 0, "ESC"],
  Backquote: [0, 0, "`"],
  Digit1: [0, 1, "1"],
  Digit2: [0, 2, "2"],
  Digit3: [0, 3, "3"],
  Digit4: [0, 4, "4"],
  Digit5: [0, 5, "5"],
  Digit6: [0, 6, "6"],
  Digit7: [0, 7, "7"],
  Digit8: [0, 8, "8"],
  Digit9: [0, 9, "9"],
  Digit0: [0, 9, "0"],
  Minus: [0, 9, "-"],
  Equal: [0, 10, "="],
  Backspace: [0, 10, "⌫"],

  Tab: [1, 0, "⇥"],
  KeyQ: [1, 1, "Q"],
  KeyW: [1, 2, "W"],
  KeyE: [1, 3, "E"],
  KeyR: [1, 4, "R"],
  KeyT: [1, 5, "T"],
  KeyY: [1, 6, "Y"],
  KeyU: [1, 7, "U"],
  KeyI: [1, 8, "I"],
  KeyO: [1, 9, "O"],
  KeyP: [1, 10, "P"],
  BracketLeft: [1, 10, "["],
  BracketRight: [1, 10, "]"],
  Backslash: [1, 10, "\\"],

  CapsLock: [2, 0, "⇪"],
  KeyA: [2, 1, "A"],
  KeyS: [2, 2, "S"],
  KeyD: [2, 3, "D"],
  KeyF: [2, 4, "F"],
  KeyG: [2, 5, "G"],
  KeyH: [2, 6, "H"],
  KeyJ: [2, 7, "J"],
  KeyK: [2, 8, "K"],
  KeyL: [2, 9, "L"],
  Semicolon: [2, 9, ";"],
  Quote: [2, 9, "'"],
  Enter: [2, 10, "↵"],
  NumpadEnter: [2, 10, "↵"],

  ShiftLeft: [3, 0, "⇧"],
  ControlLeft: [3, 0, "⌃"],
  AltLeft: [3, 1, "⌥"],
  MetaLeft: [3, 1, "⌘"],
  KeyZ: [3, 1, "Z"],
  KeyX: [3, 1, "X"],
  KeyC: [3, 2, "C"],
  KeyV: [3, 2, "V"],
  KeyB: [3, 2, "B"],
  Space: [3, 3, "SPACE"],
  KeyN: [3, 4, "N"],
  KeyM: [3, 4, "M"],
  Comma: [3, 4, ","],
  Period: [3, 5, "."],
  Slash: [3, 5, "/"],
  MetaRight: [3, 5, "⌘"],
  AltRight: [3, 5, "⌥"],
  ShiftRight: [3, 6, "⇧"],
  ControlRight: [3, 6, "⌃"],
  ArrowLeft: [3, 5, "←"],
  ArrowDown: [3, 6, "↓"],
  ArrowUp: [2, 9, "↑"],
  ArrowRight: [3, 6, "→"],
};

/** Privacy-safe mapping from macOS virtual CGKeyCode integers (no text/layout lookup). */
const MAC_KEYCODE_MAP: Record<number, [0 | 1 | 2 | 3, number, string]> = {
  53: [0, 0, "ESC"],
  50: [0, 0, "`"],
  18: [0, 1, "1"],
  19: [0, 2, "2"],
  20: [0, 3, "3"],
  21: [0, 4, "4"],
  23: [0, 5, "5"],
  22: [0, 6, "6"],
  26: [0, 7, "7"],
  28: [0, 8, "8"],
  25: [0, 9, "9"],
  29: [0, 9, "0"],
  27: [0, 9, "-"],
  24: [0, 10, "="],
  51: [0, 10, "⌫"],

  48: [1, 0, "⇥"],
  12: [1, 1, "Q"],
  13: [1, 2, "W"],
  14: [1, 3, "E"],
  15: [1, 4, "R"],
  17: [1, 5, "T"],
  16: [1, 6, "Y"],
  32: [1, 7, "U"],
  34: [1, 8, "I"],
  31: [1, 9, "O"],
  35: [1, 10, "P"],
  33: [1, 10, "["],
  30: [1, 10, "]"],
  42: [1, 10, "\\"],

  57: [2, 0, "⇪"],
  0: [2, 1, "A"],
  1: [2, 2, "S"],
  2: [2, 3, "D"],
  3: [2, 4, "F"],
  5: [2, 5, "G"],
  4: [2, 6, "H"],
  38: [2, 7, "J"],
  40: [2, 8, "K"],
  37: [2, 9, "L"],
  41: [2, 9, ";"],
  39: [2, 9, "'"],
  36: [2, 10, "↵"],
  76: [2, 10, "↵"],

  56: [3, 0, "⇧"],
  59: [3, 0, "⌃"],
  58: [3, 1, "⌥"],
  55: [3, 1, "⌘"],
  6: [3, 1, "Z"],
  7: [3, 1, "X"],
  8: [3, 2, "C"],
  9: [3, 2, "V"],
  11: [3, 2, "B"],
  49: [3, 3, "SPACE"],
  45: [3, 4, "N"],
  46: [3, 4, "M"],
  43: [3, 4, ","],
  47: [3, 5, "."],
  44: [3, 5, "/"],
  54: [3, 5, "⌘"],
  61: [3, 5, "⌥"],
  60: [3, 6, "⇧"],
  62: [3, 6, "⌃"],
  123: [3, 5, "←"],
  124: [3, 6, "→"],
  125: [3, 6, "↓"],
  126: [2, 9, "↑"],
};

/** Privacy-safe mapping from Windows Virtual-Key (VK_*) integers. */
const WIN_VK_MAP: Record<number, [0 | 1 | 2 | 3, number, string]> = {
  0x1b: [0, 0, "ESC"],
  0xc0: [0, 0, "`"],
  0x31: [0, 1, "1"],
  0x32: [0, 2, "2"],
  0x33: [0, 3, "3"],
  0x34: [0, 4, "4"],
  0x35: [0, 5, "5"],
  0x36: [0, 6, "6"],
  0x37: [0, 7, "7"],
  0x38: [0, 8, "8"],
  0x39: [0, 9, "9"],
  0x30: [0, 9, "0"],
  0xbd: [0, 9, "-"],
  0xbb: [0, 10, "="],
  0x08: [0, 10, "⌫"],

  0x09: [1, 0, "⇥"],
  0x51: [1, 1, "Q"],
  0x57: [1, 2, "W"],
  0x45: [1, 3, "E"],
  0x52: [1, 4, "R"],
  0x54: [1, 5, "T"],
  0x59: [1, 6, "Y"],
  0x55: [1, 7, "U"],
  0x49: [1, 8, "I"],
  0x4f: [1, 9, "O"],
  0x50: [1, 10, "P"],
  0xdb: [1, 10, "["],
  0xdd: [1, 10, "]"],
  0xdc: [1, 10, "\\"],

  0x14: [2, 0, "⇪"],
  0x41: [2, 1, "A"],
  0x53: [2, 2, "S"],
  0x44: [2, 3, "D"],
  0x46: [2, 4, "F"],
  0x47: [2, 5, "G"],
  0x48: [2, 6, "H"],
  0x4a: [2, 7, "J"],
  0x4b: [2, 8, "K"],
  0x4c: [2, 9, "L"],
  0xba: [2, 9, ";"],
  0xde: [2, 9, "'"],
  0x0d: [2, 10, "↵"],

  0xa0: [3, 0, "⇧"],
  0x10: [3, 0, "⇧"],
  0xa2: [3, 0, "CTRL"],
  0x11: [3, 0, "CTRL"],
  0xa4: [3, 1, "ALT"],
  0x5b: [3, 1, "WIN"],
  0x5a: [3, 1, "Z"],
  0x58: [3, 1, "X"],
  0x43: [3, 2, "C"],
  0x56: [3, 2, "V"],
  0x42: [3, 2, "B"],
  0x20: [3, 3, "SPACE"],
  0x4e: [3, 4, "N"],
  0x4d: [3, 4, "M"],
  0xbc: [3, 4, ","],
  0xbe: [3, 5, "."],
  0xbf: [3, 5, "/"],
  0xa5: [3, 5, "ALT"],
  0x5c: [3, 5, "WIN"],
  0xa1: [3, 6, "⇧"],
  0xa3: [3, 6, "CTRL"],
  0x25: [3, 5, "←"],
  0x26: [2, 9, "↑"],
  0x27: [3, 6, "→"],
  0x28: [3, 6, "↓"],
};

export interface ResolvedKeyHit {
  layout: KeyLayoutItem;
  label: string;
}

/** Resolve any platform event into one of the 40 visual keys + its physical keycap label. */
export function resolveKeyLayout(input: {
  code?: string;
  os?: "macos" | "windows" | "web";
  keycode?: number;
}): ResolvedKeyHit {
  if (input.os === "macos" && input.keycode !== undefined) {
    const hit = MAC_KEYCODE_MAP[input.keycode];
    if (hit) return { layout: keyAt(hit[0], hit[1]), label: hit[2] };
  }
  if (input.os === "windows" && input.keycode !== undefined) {
    const hit = WIN_VK_MAP[input.keycode];
    if (hit) return { layout: keyAt(hit[0], hit[1]), label: hit[2] };
  }
  if (input.code) {
    const hit = WEB_CODE_MAP[input.code];
    if (hit) return { layout: keyAt(hit[0], hit[1]), label: hit[2] };
  }
  let hash = input.keycode ?? 0;
  if (input.code) {
    for (let i = 0; i < input.code.length; i++) {
      hash = (hash * 31 + input.code.charCodeAt(i)) >>> 0;
    }
  }
  const row = ((hash % 3) + 1) as 1 | 2 | 3;
  const col = (hash >>> 3) % ROW_LEN[row];
  return { layout: keyAt(row, col), label: "●" };
}
