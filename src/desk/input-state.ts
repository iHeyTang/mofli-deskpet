import type { GlobalInputEvent, KeyLayoutItem } from "../types.js";
import { KEYBOARD_KEYS, resolveKeyLayout } from "./keymap.js";

export interface PawState {
  /** Current position in normalized desk-bed space: keyboard is x in 0..1, mouse is in its own space */
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  /** 0 = poised/raised, 1 = fully pressed onto key or mouse */
  press: number;
  /** Minimum hold time so rapid taps always read cleanly at 60fps */
  holdUntil: number;
  /** Whether the right paw is currently positioned on the mouse rather than keyboard */
  onMouse: boolean;
  /** Subtle horizontal sway/roll from striking */
  tilt: number;
}

export interface TapSpark {
  id: number;
  x: number;
  y: number;
  age: number;
  duration: number;
  kind: "key" | "celebrate" | "click";
}

export interface FloatingKeyPop {
  id: number;
  /** Normalized keyboard key center X (0..1) */
  x: number;
  /** Normalized keyboard row Y (0..1) */
  y: number;
  /** Normalized key width (0..1) so Space/Enter pop with distinct keycap proportions */
  w: number;
  label: string;
  accent?: "esc" | "enter" | "space";
  special?: KeyLayoutItem["special"];
  age: number;
  duration: number;
}

export interface DeskSnapshot {
  keyPress: Float32Array;
  /** Brief per-key glow envelope (lingers slightly longer than mechanical press so fast taps stay super readable) */
  keyGlow: Float32Array;
  /** Subtle gasket-mount keyboard vertical cushion recoil (0..1) */
  keyboardRecoil: number;
  leftPaw: PawState;
  rightPaw: PawState;
  mouseX: number;
  mouseY: number;
  mouseVelX: number;
  mouseVelY: number;
  mouseLeft: number;
  mouseRight: number;
  mouseWheel: number;
  /** Normalized cursor gaze for PetEngine look (-1..1) */
  gazeX: number;
  gazeY: number;
  /** Smooth typing activity level 0..1 (for subtle body bounce / focused expression) */
  typingEnergy: number;
  /** Seconds since last key or mouse interaction */
  idleSeconds: number;
  /** Triggered pulse (>0 decays quickly) when Enter/Space/combo happens */
  celebratePulse: number;
  /** Recent key taps per minute estimate */
  kpm: number;
  sparks: readonly TapSpark[];
  floatingKeys: readonly FloatingKeyPop[];
  /** Live counters for optional mini HUD in settings */
  sessionKeyCount: number;
  sessionClickCount: number;
  /** True when OS reports sensitive/password input (paws cover eyes, keys ignored) */
  privacyShield: boolean;
  /** Smooth 0..1 animation blend for covering/uncovering eyes */
  privacyBlend: number;
}

const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, v));

const expLerp = (current: number, target: number, rate: number, dt: number) =>
  current + (target - current) * (1 - Math.exp(-rate * dt));

/**
 * Stateful kinematics & envelope simulator for the keyboard, mouse, and fluffy cat paws.
 * Pure TypeScript, zero DOM access, deterministic per step(dt).
 */
export class DeskInputSimulator {
  private now = 0;
  private lastActivityAt = 0;
  private heldKeys = new Map<string, KeyLayoutItem>();
  private keyPress = new Float32Array(KEYBOARD_KEYS.length);
  private keyGlow = new Float32Array(KEYBOARD_KEYS.length);
  private keyHoldUntil = new Float32Array(KEYBOARD_KEYS.length);
  private keyboardRecoil = 0;
  private recentKeyTimes: number[] = [];

  private mouseTargetX = 0;
  private mouseTargetY = 0;
  private mouseX = 0;
  private mouseY = 0;
  private mouseVelX = 0;
  private mouseVelY = 0;
  private mouseLeftDown = false;
  private mouseRightDown = false;
  private mouseLeft = 0;
  private mouseRight = 0;
  private mouseLeftHoldUntil = 0;
  private mouseRightHoldUntil = 0;
  private mouseWheel = 0;
  private mouseWheelVel = 0;

  private rawGazeX = 0;
  private rawGazeY = 0;
  private gazeX = 0;
  private gazeY = 0;
  private typingEnergy = 0;
  private celebratePulse = 0;
  private lastMouseUseAt = 0;
  private lastRightKeyAt = -10;
  private alternateHand: "left" | "right" = "left";

  private leftPaw: PawState = {
    x: 0.28,
    y: 0.62,
    targetX: 0.28,
    targetY: 0.62,
    press: 0,
    holdUntil: 0,
    onMouse: false,
    tilt: 0,
  };

  private rightPaw: PawState = {
    x: 0.74,
    y: 0.62,
    targetX: 0.74,
    targetY: 0.62,
    press: 0,
    holdUntil: 0,
    onMouse: true,
    tilt: 0,
  };

  private sparks: TapSpark[] = [];
  private floatingKeys: FloatingKeyPop[] = [];
  private nextSparkId = 1;
  private sessionKeyCount = 0;
  private sessionClickCount = 0;

  private showKeyboard = true;
  private showMouse = true;
  private privacyShield = false;
  private privacyBlend = 0;

  configureAccessories(showKeyboard: boolean, showMouse: boolean) {
    this.showKeyboard = showKeyboard;
    this.showMouse = showMouse;
    if (!showMouse) this.rightPaw.onMouse = false;
    else if (!showKeyboard) this.rightPaw.onMouse = true;
  }

  /** Activate or release privacy shield (clears held keys & floating caps immediately). */
  setPrivacyShield(active: boolean) {
    if (this.privacyShield === active) return;
    this.privacyShield = active;
    if (active) {
      this.heldKeys.clear();
      this.floatingKeys.length = 0;
      this.keyHoldUntil.fill(0);
      this.lastActivityAt = this.now;
    }
  }

  isPrivacyShieldActive(): boolean {
    return this.privacyShield;
  }

  /** Force an idle state (e.g. "立即打盹" button) or wake immediately. */
  setForceIdle(idleSeconds: number) {
    this.lastActivityAt = this.now - idleSeconds;
  }

  wakeNow() {
    this.lastActivityAt = this.now;
  }

  private spawnSpark(x: number, y: number, kind: TapSpark["kind"]) {
    if (this.sparks.length > 10) this.sparks.shift();
    this.sparks.push({
      id: this.nextSparkId++,
      x,
      y,
      age: 0,
      duration: kind === "celebrate" ? 0.44 : 0.28,
      kind,
    });
  }

  private spawnFloatingKey(key: KeyLayoutItem, label: string) {
    if (this.floatingKeys.length > 8) this.floatingKeys.shift();
    this.floatingKeys.push({
      id: this.nextSparkId++,
      x: key.x,
      y: (key.row + 0.5) / 4,
      w: key.w,
      label,
      accent: key.accent,
      special: key.special,
      age: 0,
      duration: key.accent ? 0.72 : 0.62,
    });
  }

  handle(event: GlobalInputEvent) {
    // Hard-drop all keyboard events while sensitive/password input privacy shield is active
    if (
      this.privacyShield &&
      (event.kind === "key_down" || event.kind === "key_up")
    ) {
      return;
    }

    this.lastActivityAt = this.now;

    if (event.kind === "key_down") {
      const id = event.keycode !== undefined ? `${event.os ?? "os"}:${event.keycode}` : event.code;
      const isRepeat = this.heldKeys.has(id);
      const { layout: key, label } = resolveKeyLayout(event);
      this.heldKeys.set(id, key);
      this.keyHoldUntil[key.index] = this.now + 0.14;
      this.keyGlow[key.index] = 1;
      this.keyboardRecoil = Math.min(1, this.keyboardRecoil + (key.special === "enter" || key.special === "space" ? 0.95 : 0.55));

      if (!isRepeat) {
        this.sessionKeyCount++;
        this.recentKeyTimes.push(this.now);
        this.spawnFloatingKey(key, label);
      }

      const rowY = (key.row + 0.5) / 4;
      const useRightForBoth =
        key.hand === "both" && this.alternateHand === "right";
      if (key.hand === "both") {
        this.alternateHand = this.alternateHand === "left" ? "right" : "left";
      }

      const tapLeft =
        key.hand === "left" ||
        (key.hand === "both" && (!useRightForBoth || key.special === "space"));
      const tapRight =
        key.hand === "right" ||
        (key.hand === "both" && (useRightForBoth || key.special === "enter"));

      if (tapLeft) {
        this.leftPaw.targetX = key.hand === "both" ? 0.36 : key.x;
        this.leftPaw.targetY = rowY;
        this.leftPaw.holdUntil = this.now + 0.095;
        this.leftPaw.tilt = (this.leftPaw.targetX - 0.26) * 0.6;
      }

      if (tapRight && this.showKeyboard) {
        this.rightPaw.onMouse = false;
        this.lastRightKeyAt = this.now;
        this.rightPaw.targetX = key.hand === "both" ? 0.64 : key.x;
        this.rightPaw.targetY = rowY;
        this.rightPaw.holdUntil = this.now + 0.095;
        this.rightPaw.tilt = (this.rightPaw.targetX - 0.74) * 0.6;
      } else if (tapRight && !this.showKeyboard) {
        // Mouse-only mode: still give a cute micro-tap with left paw
        this.leftPaw.holdUntil = this.now + 0.08;
      }

      if (!isRepeat) {
        if (key.special === "enter" || key.special === "space") {
          this.celebratePulse = Math.min(1, this.celebratePulse + 0.75);
          this.spawnSpark(key.x, rowY, "celebrate");
        } else if (this.typingEnergy > 0.55) {
          this.spawnSpark(key.x, rowY, "key");
        }
      }
      return;
    }

    if (event.kind === "key_up") {
      const id = event.keycode !== undefined ? `${event.os ?? "os"}:${event.keycode}` : event.code;
      this.heldKeys.delete(id);
      return;
    }

    if (event.kind === "mouse_move") {
      const nx = clamp(event.screenX, -1, 1);
      const ny = clamp(event.screenY, -1, 1);
      const movedDist = Math.hypot(nx - this.mouseTargetX, ny - this.mouseTargetY);
      this.mouseTargetX = nx;
      this.mouseTargetY = ny;
      this.rawGazeX = clamp(event.relX, -1, 1);
      this.rawGazeY = clamp(event.relY, -1, 1);
      if (movedDist > 0.008) {
        this.lastMouseUseAt = this.now;
        if (this.showMouse && this.now - this.lastRightKeyAt > 0.25) {
          this.rightPaw.onMouse = true;
        }
      }
      return;
    }

    if (event.kind === "mouse_down") {
      this.sessionClickCount++;
      this.lastMouseUseAt = this.now;
      if (this.showMouse) this.rightPaw.onMouse = true;
      if (event.button === "right") {
        this.mouseRightDown = true;
        this.mouseRightHoldUntil = this.now + 0.11;
      } else {
        this.mouseLeftDown = true;
        this.mouseLeftHoldUntil = this.now + 0.11;
      }
      this.rightPaw.holdUntil = this.now + 0.095;
      this.spawnSpark(1.18, 0.45, "click");
      return;
    }

    if (event.kind === "mouse_up") {
      if (event.button === "right") this.mouseRightDown = false;
      else this.mouseLeftDown = false;
      return;
    }

    if (event.kind === "mouse_scroll") {
      this.lastMouseUseAt = this.now;
      if (this.showMouse) this.rightPaw.onMouse = true;
      this.mouseWheelVel = clamp(
        this.mouseWheelVel + clamp(event.deltaY, -3, 3) * 0.55,
        -6,
        6,
      );
    }
  }

  step(dt: number): DeskSnapshot {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    this.now += safeDt;

    // Prune keystroke timestamps older than 5 seconds to compute smooth KPM
    const windowSec = 4;
    while (
      this.recentKeyTimes.length > 0 &&
      this.now - this.recentKeyTimes[0]! > windowSec
    ) {
      this.recentKeyTimes.shift();
    }
    const kpm = (this.recentKeyTimes.length / windowSec) * 60;
    const targetEnergy = clamp(kpm / 220, 0, 1);
    this.typingEnergy = expLerp(
      this.typingEnergy,
      targetEnergy,
      targetEnergy > this.typingEnergy ? 10 : 3.2,
      safeDt,
    );
    this.celebratePulse = Math.max(0, this.celebratePulse - safeDt * 1.9);

    // Update individual keycap press & lingering glow states
    const activeIndices = new Set<number>();
    for (const k of this.heldKeys.values()) activeIndices.add(k.index);
    for (let i = 0; i < this.keyPress.length; i++) {
      const want = activeIndices.has(i) || this.now < this.keyHoldUntil[i]! ? 1 : 0;
      const rate = want > this.keyPress[i]! ? 48 : 16;
      this.keyPress[i] = expLerp(this.keyPress[i]!, want, rate, safeDt);
      if (this.keyPress[i]! < 0.004) this.keyPress[i] = 0;

      if (activeIndices.has(i)) {
        this.keyGlow[i] = 1;
      } else {
        this.keyGlow[i] = expLerp(this.keyGlow[i]!, 0, 7.5, safeDt);
        if (this.keyGlow[i]! < 0.004) this.keyGlow[i] = 0;
      }
    }
    this.keyboardRecoil = expLerp(this.keyboardRecoil, 0, 18, safeDt);
    if (this.keyboardRecoil < 0.004) this.keyboardRecoil = 0;

    // Mouse kinematics (smooth slide + subtle velocity lean)
    const prevMx = this.mouseX;
    const prevMy = this.mouseY;
    this.mouseX = expLerp(this.mouseX, this.mouseTargetX, 16, safeDt);
    this.mouseY = expLerp(this.mouseY, this.mouseTargetY, 16, safeDt);
    if (safeDt > 1e-4) {
      const ivx = clamp((this.mouseX - prevMx) / safeDt, -6, 6);
      const ivy = clamp((this.mouseY - prevMy) / safeDt, -6, 6);
      this.mouseVelX = expLerp(this.mouseVelX, ivx, 12, safeDt);
      this.mouseVelY = expLerp(this.mouseVelY, ivy, 12, safeDt);
    }

    const wantL = this.mouseLeftDown || this.now < this.mouseLeftHoldUntil ? 1 : 0;
    const wantR = this.mouseRightDown || this.now < this.mouseRightHoldUntil ? 1 : 0;
    this.mouseLeft = expLerp(this.mouseLeft, wantL, wantL ? 40 : 18, safeDt);
    this.mouseRight = expLerp(this.mouseRight, wantR, wantR ? 40 : 18, safeDt);
    this.mouseWheel += this.mouseWheelVel * safeDt * 4;
    this.mouseWheelVel = expLerp(this.mouseWheelVel, 0, 10, safeDt);

    // Decide whether right paw rests on mouse when idle from typing
    if (this.showMouse && !this.showKeyboard) {
      this.rightPaw.onMouse = true;
    } else if (!this.showMouse) {
      this.rightPaw.onMouse = false;
    } else if (
      this.now - this.lastRightKeyAt > 1.35 &&
      this.lastMouseUseAt >= this.lastRightKeyAt - 4
    ) {
      this.rightPaw.onMouse = true;
    }

    // Left paw spring update
    const leftHeld = [...this.heldKeys.values()].some(
      (k) => k.hand === "left" || k.hand === "both",
    );
    const leftWantPress = leftHeld || this.now < this.leftPaw.holdUntil ? 1 : 0;
    if (!leftWantPress && this.now - this.leftPaw.holdUntil > 0.65) {
      this.leftPaw.targetX = expLerp(this.leftPaw.targetX, 0.28, 3.2, safeDt);
      this.leftPaw.targetY = expLerp(this.leftPaw.targetY, 0.58, 3.2, safeDt);
      this.leftPaw.tilt = expLerp(this.leftPaw.tilt, 0, 5, safeDt);
    }
    this.leftPaw.x = expLerp(this.leftPaw.x, this.leftPaw.targetX, 28, safeDt);
    this.leftPaw.y = expLerp(this.leftPaw.y, this.leftPaw.targetY, 28, safeDt);
    this.leftPaw.press = expLerp(
      this.leftPaw.press,
      leftWantPress,
      leftWantPress ? 46 : 20,
      safeDt,
    );

    // Right paw spring update
    const rightKeyHeld = [...this.heldKeys.values()].some(
      (k) => k.hand === "right",
    );
    const rightMouseHeld = this.mouseLeftDown || this.mouseRightDown;
    const rightWantPress =
      (this.rightPaw.onMouse ? rightMouseHeld : rightKeyHeld) ||
      this.now < this.rightPaw.holdUntil
        ? 1
        : 0;
    if (!this.rightPaw.onMouse && !rightWantPress && this.now - this.rightPaw.holdUntil > 0.65) {
      this.rightPaw.targetX = expLerp(this.rightPaw.targetX, 0.74, 3.2, safeDt);
      this.rightPaw.targetY = expLerp(this.rightPaw.targetY, 0.58, 3.2, safeDt);
      this.rightPaw.tilt = expLerp(this.rightPaw.tilt, 0, 5, safeDt);
    }
    this.rightPaw.x = expLerp(this.rightPaw.x, this.rightPaw.targetX, 28, safeDt);
    this.rightPaw.y = expLerp(this.rightPaw.y, this.rightPaw.targetY, 28, safeDt);
    this.rightPaw.press = expLerp(
      this.rightPaw.press,
      rightWantPress,
      rightWantPress ? 46 : 20,
      safeDt,
    );

    // Gaze blend: look at global cursor normally, glance slightly down at keyboard when actively typing
    const typingLookBias = clamp(this.typingEnergy * 1.15, 0, 0.78);
    const activeTypingX =
      (this.leftPaw.press > this.rightPaw.press
        ? this.leftPaw.x - 0.5
        : this.rightPaw.onMouse
          ? 0.45
          : this.rightPaw.x - 0.5) * 0.9;
    const targetGazeX =
      this.rawGazeX * (1 - typingLookBias) + activeTypingX * typingLookBias;
    const targetGazeY =
      this.rawGazeY * (1 - typingLookBias) + 0.58 * typingLookBias;
    this.gazeX = expLerp(this.gazeX, clamp(targetGazeX, -1, 1), 11, safeDt);
    this.gazeY = expLerp(this.gazeY, clamp(targetGazeY, -1, 1), 11, safeDt);

    // Advance & prune sparks and floating key pops
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i]!;
      s.age += safeDt;
      if (s.age >= s.duration) this.sparks.splice(i, 1);
    }
    for (let i = this.floatingKeys.length - 1; i >= 0; i--) {
      const fk = this.floatingKeys[i]!;
      fk.age += safeDt;
      if (fk.age >= fk.duration) this.floatingKeys.splice(i, 1);
    }

    // Smooth spring blend for privacy shield eye-covering pose
    const wantPrivacy = this.privacyShield ? 1 : 0;
    this.privacyBlend = expLerp(
      this.privacyBlend,
      wantPrivacy,
      wantPrivacy ? 13 : 10,
      safeDt,
    );
    if (this.privacyBlend < 0.003) this.privacyBlend = 0;
    if (this.privacyBlend > 0.997) this.privacyBlend = 1;

    return {
      keyPress: this.keyPress,
      keyGlow: this.keyGlow,
      keyboardRecoil: this.keyboardRecoil,
      leftPaw: { ...this.leftPaw },
      rightPaw: { ...this.rightPaw },
      mouseX: this.mouseX,
      mouseY: this.mouseY,
      mouseVelX: this.mouseVelX,
      mouseVelY: this.mouseVelY,
      mouseLeft: this.mouseLeft,
      mouseRight: this.mouseRight,
      mouseWheel: this.mouseWheel,
      gazeX: this.gazeX,
      gazeY: this.gazeY,
      typingEnergy: this.typingEnergy,
      idleSeconds: Math.max(0, this.now - this.lastActivityAt),
      celebratePulse: this.celebratePulse,
      kpm: Math.round(kpm),
      sparks: this.sparks,
      floatingKeys: this.floatingKeys,
      sessionKeyCount: this.sessionKeyCount,
      sessionClickCount: this.sessionClickCount,
      privacyShield: this.privacyShield,
      privacyBlend: this.privacyBlend,
    };
  }
}
