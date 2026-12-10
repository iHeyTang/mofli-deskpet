import type { BodyMaterial } from "@mofli/grove/rigs/bloub";
import type { DeskSettings } from "../types.js";
import type { DeskSnapshot, PawState } from "./input-state.js";
import { KEYBOARD_KEYS } from "./keymap.js";

const SVG_NS = "http://www.w3.org/2000/svg";

export const STAGE_WIDTH = 380;
export const STAGE_HEIGHT = 292;

interface KeyDomRef {
  group: SVGGElement;
  skirt: SVGRectElement;
  top: SVGRectElement;
  baseFill: string;
  activeFill: string;
  baseY: number;
  baseHeight: number;
  centerX: number;
  centerY: number;
}

interface PawDomRefs {
  group: SVGGElement;
  shadow: SVGEllipseElement;
  body: SVGGElement;
  furSilhouette: SVGPathElement;
  furTexture: SVGPathElement;
  rimHighlight: SVGEllipseElement;
  beans: SVGGElement;
}

function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return [217, 122, 67];
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixColor(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = parseHex(hexA);
  const [r2, g2, b2] = parseHex(hexB);
  const c = (a: number, b: number) =>
    Math.round(Math.max(0, Math.min(255, a + (b - a) * t)))
      .toString(16)
      .padStart(2, "0");
  return `#${c(r1, r2)}${c(g1, g2)}${c(b1, b2)}`;
}

// Dainty chubby plush cat mitten silhouette proportioned for the mini keyboard & mouse
const PLUSH_PAW_PATH =
  "M -11.5 -10.5 C -15.5 -6 -16 3 -12 8.5 C -9 12.2 -4.5 13 -2.2 11.4 C -0.8 12.8 0.8 12.8 2.2 11.4 C 4.5 13 9 12.2 12 8.5 C 16 3 15.5 -6 11.5 -10.5 C 7.5 -15 -7.5 -15 -11.5 -10.5 Z";

/**
 * Pure SVG 60fps renderer for the compact desk surface, miniature 2.5D mechanical keyboard,
 * dainty wireless mouse + felt pad, chubby plush cat paws, and tap sparks.
 * Strictly zero framework state in the render loop.
 */
export class DeskRenderer {
  readonly svg: SVGSVGElement;

  private deskGroup: SVGGElement;
  private keyboardGroup: SVGGElement;
  private keyboardKeysLayer: SVGGElement;
  private mousePadGroup: SVGGElement;
  private mouseBodyGroup: SVGGElement;
  private mouseLeftBtn: SVGPathElement;
  private mouseRightBtn: SVGPathElement;
  private mouseWheelNotches: SVGGElement;

  private pawsGroup: SVGGElement;
  private leftPaw: PawDomRefs;
  private rightPaw: PawDomRefs;

  private sparksGroup: SVGGElement;
  private floatingKeysGroup: SVGGElement;
  private privacyBadgeGroup: SVGGElement;
  private furDisplacement: SVGFEDisplacementMapElement;
  private pawGradStopLight: SVGStopElement;
  private pawGradStopMid: SVGStopElement;
  private pawGradStopDark: SVGStopElement;
  private pawStrokeColor = "#a85628";

  private keyRefs: KeyDomRef[] = [];
  private coatColor = "#d97a43";
  private pawPadColor = "#f6b2b8";
  private material: BodyMaterial = "fluffy";

  // Compact miniature keyboard proportioned snugly beneath the fluffy cat
  private kbX = 76;
  private kbY = 204;
  private kbW = 152;
  private kbH = 58;

  // Compact mousepad neatly paired beside the mini keyboard
  private padCx = 272;
  private padCy = 234;

  private showKeyboard = true;
  private showMouse = true;
  private showPaws = true;
  private showDeskEdge = true;
  private showKeyLabels = true;
  private floatingKeyScale = 1;

  constructor(container: HTMLElement) {
    this.svg = el("svg", {
      viewBox: `0 0 ${STAGE_WIDTH} ${STAGE_HEIGHT}`,
      class: "desk-svg",
      "aria-hidden": "true",
    });

    const defs = el("defs");

    // Soft organic fur silhouette filter for plush cat paws
    const furFilter = el("filter", {
      id: "mofli-paw-fur",
      x: "-32%",
      y: "-32%",
      width: "164%",
      height: "164%",
    });
    furFilter.append(
      el("feTurbulence", {
        type: "fractalNoise",
        baseFrequency: "0.38",
        numOctaves: "3",
        seed: "11",
        result: "noise",
      }),
    );
    this.furDisplacement = el("feDisplacementMap", {
      in: "SourceGraphic",
      in2: "noise",
      scale: "2.5",
      xChannelSelector: "R",
      yChannelSelector: "G",
      result: "fuzzy",
    });
    furFilter.append(this.furDisplacement);

    // Subtle plush surface fur grain texture
    const furGrain = el("filter", {
      id: "mofli-paw-grain",
      x: "-10%",
      y: "-10%",
      width: "120%",
      height: "120%",
    });
    furGrain.append(
      el("feTurbulence", {
        type: "fractalNoise",
        baseFrequency: "0.52",
        numOctaves: "3",
        seed: "3",
        result: "grain",
      }),
      el("feColorMatrix", {
        type: "matrix",
        in: "grain",
        values:
          "0 0 0 0 1   0 0 0 0 0.98   0 0 0 0 0.95   0 0 0 0.22 0",
        result: "softGrain",
      }),
      el("feComposite", {
        in: "softGrain",
        in2: "SourceAlpha",
        operator: "in",
      }),
    );

    // Radial plush spherical gradient matching Mofli's warm top-left studio lighting
    const pawGrad = el("radialGradient", {
      id: "mofli-paw-plush",
      cx: "38%",
      cy: "28%",
      r: "72%",
      fx: "34%",
      fy: "24%",
    });
    this.pawGradStopLight = el("stop", { offset: "0%", "stop-color": "#ee9b66" });
    this.pawGradStopMid = el("stop", { offset: "58%", "stop-color": "#d97a43" });
    this.pawGradStopDark = el("stop", { offset: "100%", "stop-color": "#9f4f22" });
    pawGrad.append(
      this.pawGradStopLight,
      this.pawGradStopMid,
      this.pawGradStopDark,
    );

    const softShadow = el("filter", {
      id: "mofli-desk-shadow",
      x: "-20%",
      y: "-20%",
      width: "140%",
      height: "150%",
    });
    softShadow.append(
      el("feDropShadow", {
        dx: "0",
        dy: "3",
        stdDeviation: "3",
        "flood-color": "#1a1815",
        "flood-opacity": "0.15",
      }),
    );

    const kbGrad = el("linearGradient", {
      id: "mofli-kb-case",
      x1: "0",
      y1: "0",
      x2: "0",
      y2: "1",
    });
    kbGrad.append(
      el("stop", { offset: "0%", "stop-color": "#faf8f3" }),
      el("stop", { offset: "100%", "stop-color": "#ebe6dc" }),
    );

    const mouseGrad = el("linearGradient", {
      id: "mofli-mouse-shell",
      x1: "0",
      y1: "0",
      x2: "0",
      y2: "1",
    });
    mouseGrad.append(
      el("stop", { offset: "0%", "stop-color": "#fdfcf9" }),
      el("stop", { offset: "100%", "stop-color": "#e9e4da" }),
    );

    defs.append(furFilter, furGrain, pawGrad, softShadow, kbGrad, mouseGrad);
    this.svg.append(defs);

    this.deskGroup = el("g", { class: "desk-edge-layer" });
    this.buildDeskEdge();

    this.keyboardGroup = el("g", {
      class: "desk-keyboard-layer",
      filter: "url(#mofli-desk-shadow)",
    });
    this.keyboardKeysLayer = el("g");
    this.buildKeyboard();

    this.mousePadGroup = el("g", {
      class: "desk-mouse-layer",
      filter: "url(#mofli-desk-shadow)",
    });
    const mouseParts = this.buildMouse();
    this.mouseBodyGroup = mouseParts.bodyGroup;
    this.mouseLeftBtn = mouseParts.leftBtn;
    this.mouseRightBtn = mouseParts.rightBtn;
    this.mouseWheelNotches = mouseParts.wheelNotches;

    this.pawsGroup = el("g", { class: "desk-paws-layer" });
    this.leftPaw = this.buildPaw("left");
    this.rightPaw = this.buildPaw("right");
    this.pawsGroup.append(this.leftPaw.group, this.rightPaw.group);

    this.sparksGroup = el("g", { class: "desk-sparks-layer" });
    this.floatingKeysGroup = el("g", { class: "desk-floating-keys-layer" });
    this.privacyBadgeGroup = this.buildPrivacyBadge();

    this.svg.append(
      this.deskGroup,
      this.keyboardGroup,
      this.mousePadGroup,
      this.pawsGroup,
      this.floatingKeysGroup,
      this.privacyBadgeGroup,
      this.sparksGroup,
    );

    container.append(this.svg);
    this.applyCoatStyle();
  }

  private buildDeskEdge() {
    // Clean, level soft-rounded lap-desk tray with subtle 2.5D front bevel (zero sharp top corners)
    const deskBevel = el("rect", {
      x: 62,
      y: 197,
      width: 256,
      height: 77,
      rx: 16,
      ry: 16,
      fill: "#dfd8c9",
      "fill-opacity": "0.92",
      stroke: "#cbc3b3",
      "stroke-width": "1.25",
    });
    const deskBase = el("rect", {
      x: 62,
      y: 194,
      width: 256,
      height: 76,
      rx: 16,
      ry: 16,
      fill: "#f8f5ee",
      "fill-opacity": "0.94",
      stroke: "#d5cec0",
      "stroke-width": "1.35",
    });
    const deskLip = el("line", {
      x1: 78,
      y1: 195.4,
      x2: 302,
      y2: 195.4,
      stroke: "#ffffff",
      "stroke-opacity": "0.95",
      "stroke-width": "1.8",
      "stroke-linecap": "round",
    });
    const catChinShadow = el("ellipse", {
      cx: 190,
      cy: 198,
      rx: 58,
      ry: 4.5,
      fill: "#26201a",
      "fill-opacity": "0.08",
    });
    this.deskGroup.append(deskBevel, deskBase, catChinShadow, deskLip);
  }

  private buildPrivacyBadge(): SVGGElement {
    // Crisp, tiny fern-green privacy lock badge floating gently by the cat's ear while covering eyes
    const g = el("g", {
      class: "desk-privacy-badge",
      opacity: "0",
      transform: "translate(254 96) scale(0.6)",
    });
    g.append(
      el("circle", {
        cx: 0,
        cy: 0,
        r: 14.5,
        fill: "#fffdf8",
        stroke: "#37664c",
        "stroke-width": "2.2",
        filter: "url(#mofli-desk-shadow)",
      }),
      el("path", {
        d: "M -4.2 -1.2 V -4.4 A 4.2 4.2 0 0 1 4.2 -4.4 V -1.2",
        fill: "none",
        stroke: "#37664c",
        "stroke-width": "2.1",
        "stroke-linecap": "round",
      }),
      el("rect", {
        x: -6.2,
        y: -1.4,
        width: 12.4,
        height: 9.2,
        rx: 2.8,
        fill: "#37664c",
      }),
      el("circle", {
        cx: 0,
        cy: 3.1,
        r: 1.45,
        fill: "#fffdf8",
      }),
    );
    return g;
  }

  private buildKeyboard() {
    const outerSkirt = el("rect", {
      x: 0,
      y: 3.5,
      width: this.kbW,
      height: this.kbH - 1.5,
      rx: 9.5,
      fill: "#cfc8ba",
      stroke: "#34302b",
      "stroke-width": "1.35",
    });
    const outerTop = el("rect", {
      x: 0,
      y: 0,
      width: this.kbW,
      height: this.kbH - 3.5,
      rx: 9,
      fill: "url(#mofli-kb-case)",
      stroke: "#34302b",
      "stroke-width": "1.35",
    });
    const recessedWell = el("rect", {
      x: 5,
      y: 5,
      width: this.kbW - 10,
      height: this.kbH - 13.5,
      rx: 5.2,
      fill: "#ddd7ca",
    });

    const wellX = 6.5;
    const wellY = 6.2;
    const wellW = this.kbW - 13;
    const wellH = this.kbH - 16;
    const rowH = wellH / 4;
    const gap = 1.8;

    this.keyRefs = [];
    for (const k of KEYBOARD_KEYS) {
      const kx = wellX + (k.x - k.w * 0.5) * wellW + gap * 0.5;
      const ky = wellY + k.row * rowH + gap * 0.5;
      const kw = Math.max(5.5, k.w * wellW - gap);
      const kh = Math.max(6.2, rowH - gap);

      const baseFill =
        k.accent === "esc"
          ? "#ee7e59"
          : k.accent === "enter"
            ? "#e9a94b"
            : k.accent === "space"
              ? "#f5f2ea"
              : "#ffffff";
      const skirtFill =
        k.accent === "esc"
          ? "#c45a38"
          : k.accent === "enter"
            ? "#bd8028"
            : "#cbc4b5";
      const activeFill =
        k.accent === "esc"
          ? "#ff5c33"
          : k.accent === "enter"
            ? "#ffae24"
            : k.accent === "space"
              ? "#ff9f4d"
              : "#ff9248";

      const keyGroup = el("g");
      const skirt = el("rect", {
        x: kx,
        y: ky + 2.0,
        width: kw,
        height: kh - 0.5,
        rx: 2.5,
        fill: skirtFill,
      });
      const top = el("rect", {
        x: kx,
        y: ky,
        width: kw,
        height: kh - 1.5,
        rx: 2.4,
        fill: baseFill,
        stroke: "#48423b",
        "stroke-opacity": "0.34",
        "stroke-width": "0.7",
      });
      keyGroup.append(skirt, top);
      this.keyboardKeysLayer.append(keyGroup);

      this.keyRefs.push({
        group: keyGroup,
        skirt,
        top,
        baseFill,
        activeFill,
        baseY: ky,
        baseHeight: kh - 1.5,
        centerX: kx + kw * 0.5,
        centerY: ky + kh * 0.5,
      });
    }

    this.keyboardGroup.append(
      outerSkirt,
      outerTop,
      recessedWell,
      this.keyboardKeysLayer,
    );
  }

  private buildMouse() {
    // Dainty compact felt mousepad (64 × 50)
    const padOuter = el("rect", {
      x: -32,
      y: -25,
      width: 64,
      height: 50,
      rx: 11,
      fill: "#e5dfd3",
      stroke: "#34302b",
      "stroke-opacity": "0.52",
      "stroke-width": "1.2",
    });
    const padStitch = el("rect", {
      x: -28.5,
      y: -21.5,
      width: 57,
      height: 43,
      rx: 8.5,
      fill: "none",
      stroke: "#b8b0a0",
      "stroke-width": "0.85",
      "stroke-dasharray": "2.4 2.4",
    });

    const bodyGroup = el("g");

    const shadow = el("ellipse", {
      cx: 0.8,
      cy: 2.8,
      rx: 13.5,
      ry: 17.5,
      fill: "#26221e",
      "fill-opacity": "0.18",
    });

    // Petite sculpted wireless mouse (26 × 34)
    const skirt = el("rect", {
      x: -13,
      y: -15.5,
      width: 26,
      height: 34,
      rx: 12.5,
      fill: "#cfc8ba",
      stroke: "#34302b",
      "stroke-width": "1.25",
    });

    const shell = el("rect", {
      x: -13,
      y: -17.5,
      width: 26,
      height: 33.5,
      rx: 12.5,
      fill: "url(#mofli-mouse-shell)",
      stroke: "#34302b",
      "stroke-width": "1.25",
    });

    const leftBtn = el("path", {
      d: "M -12.2 -4.5 L -12.2 -6.8 C -12.2 -14.2 -6.8 -17 -0.6 -17.2 L -0.6 -4.5 Z",
      fill: "#ffffff",
      "fill-opacity": "0.55",
    });
    const rightBtn = el("path", {
      d: "M 0.6 -4.5 L 0.6 -17.2 C 6.8 -17 12.2 -14.2 12.2 -6.8 L 12.2 -4.5 Z",
      fill: "#ffffff",
      "fill-opacity": "0.55",
    });

    const seamH = el("path", {
      d: "M -12.2 -4.5 L 12.2 -4.5",
      stroke: "#34302b",
      "stroke-opacity": "0.35",
      "stroke-width": "0.95",
    });
    const seamV = el("path", {
      d: "M 0 -17 L 0 -4.5",
      stroke: "#34302b",
      "stroke-opacity": "0.35",
      "stroke-width": "0.95",
    });

    const wheelClip = el("rect", {
      x: -2.2,
      y: -13.6,
      width: 4.4,
      height: 7.5,
      rx: 2.1,
      fill: "#3a3632",
    });
    const wheelNotches = el("g");
    for (let i = 0; i < 3; i++) {
      wheelNotches.append(
        el("line", {
          x1: -1.2,
          x2: 1.2,
          y1: -12.2 + i * 2.3,
          y2: -12.2 + i * 2.3,
          stroke: "#d8d2c7",
          "stroke-width": "0.9",
          "stroke-linecap": "round",
        }),
      );
    }

    const led = el("circle", {
      cx: 0,
      cy: 5.5,
      r: 1.5,
      fill: "#7cb987",
    });

    bodyGroup.append(
      shadow,
      skirt,
      shell,
      leftBtn,
      rightBtn,
      seamH,
      seamV,
      wheelClip,
      wheelNotches,
      led,
    );

    this.mousePadGroup.append(padOuter, padStitch, bodyGroup);
    return { bodyGroup, leftBtn, rightBtn, wheelNotches };
  }

  private buildPaw(side: "left" | "right"): PawDomRefs {
    const group = el("g", { class: `cat-paw cat-paw-${side}` });

    const shadow = el("ellipse", {
      cx: 0,
      cy: 9,
      rx: 13.5,
      ry: 6.5,
      fill: "#1e1a16",
      "fill-opacity": "0.22",
    });

    const body = el("g");

    const furSilhouette = el("path", {
      d: PLUSH_PAW_PATH,
      fill: "url(#mofli-paw-plush)",
      stroke: this.pawStrokeColor,
      "stroke-opacity": "0.32",
      "stroke-width": "1.0",
      filter: "url(#mofli-paw-fur)",
    });

    const furTexture = el("path", {
      d: PLUSH_PAW_PATH,
      fill: "#ffffff",
      filter: "url(#mofli-paw-grain)",
      opacity: "0.75",
    });

    const rimHighlight = el("ellipse", {
      cx: side === "left" ? -3.4 : 3.4,
      cy: -4.8,
      rx: 7.2,
      ry: 4.2,
      fill: "#ffffff",
      "fill-opacity": "0.22",
    });

    const toeCreases = el("g", {
      stroke: "#201712",
      "stroke-opacity": "0.18",
      "stroke-width": "1.0",
      "stroke-linecap": "round",
    });
    toeCreases.append(
      el("line", { x1: -4.2, y1: 6.4, x2: -3.6, y2: 10.6 }),
      el("line", { x1: 4.2, y1: 6.4, x2: 3.6, y2: 10.6 }),
    );

    const beans = el("g", { opacity: "0.9" });
    beans.append(
      el("ellipse", { cx: 0, cy: 3.9, rx: 4.1, ry: 2.9, fill: this.pawPadColor }),
      el("ellipse", { cx: -5.8, cy: -0.3, rx: 2.2, ry: 1.8, fill: this.pawPadColor }),
      el("ellipse", { cx: 0, cy: -1.7, rx: 2.3, ry: 1.9, fill: this.pawPadColor }),
      el("ellipse", { cx: 5.8, cy: -0.3, rx: 2.2, ry: 1.8, fill: this.pawPadColor }),
    );

    body.append(furSilhouette, furTexture, rimHighlight, toeCreases, beans);
    group.append(shadow, body);
    return { group, shadow, body, furSilhouette, furTexture, rimHighlight, beans };
  }

  setStyle(coatColor: string, pawPadColor: string, material: BodyMaterial) {
    this.coatColor = coatColor;
    this.pawPadColor = pawPadColor;
    this.material = material;
    this.applyCoatStyle();
  }

  private applyCoatStyle() {
    const isFurry =
      this.material === "fluffy" ||
      this.material === "felt" ||
      this.material === "velvet";
    const furScale =
      this.material === "fluffy"
        ? 2.6
        : this.material === "felt"
          ? 1.7
          : this.material === "velvet"
            ? 0.85
            : 0;
    this.furDisplacement.setAttribute("scale", String(furScale));

    const light = mixColor(this.coatColor, "#ffffff", 0.28);
    const mid = this.coatColor;
    const dark = mixColor(this.coatColor, "#18120e", 0.3);
    this.pawStrokeColor = mixColor(this.coatColor, "#18120e", 0.42);

    this.pawGradStopLight.setAttribute("stop-color", light);
    this.pawGradStopMid.setAttribute("stop-color", mid);
    this.pawGradStopDark.setAttribute("stop-color", dark);

    for (const paw of [this.leftPaw, this.rightPaw]) {
      paw.furSilhouette.setAttribute("stroke", this.pawStrokeColor);
      paw.furTexture.setAttribute("opacity", isFurry ? "0.78" : "0");
      for (const child of paw.beans.children) {
        child.setAttribute("fill", this.pawPadColor);
      }
    }
  }

  configure(
    settings: Pick<
      DeskSettings,
      | "showKeyboard"
      | "showMouse"
      | "showPaws"
      | "showDeskEdge"
      | "showKeyLabels"
      | "floatingKeyScale"
    >,
  ) {
    this.showKeyboard = settings.showKeyboard;
    this.showMouse = settings.showMouse;
    this.showPaws = settings.showPaws;
    this.showDeskEdge = settings.showDeskEdge;
    this.showKeyLabels = settings.showKeyLabels;
    this.floatingKeyScale = Math.max(0, Math.min(2, settings.floatingKeyScale));

    this.deskGroup.style.display =
      this.showDeskEdge && (this.showKeyboard || this.showMouse || this.showPaws)
        ? ""
        : "none";
    this.keyboardGroup.style.display = this.showKeyboard ? "" : "none";
    this.mousePadGroup.style.display = this.showMouse ? "" : "none";
    this.pawsGroup.style.display = this.showPaws ? "" : "none";

    if (this.showKeyboard && this.showMouse) {
      this.kbX = 76;
      this.kbY = 204;
      this.padCx = 272;
      this.padCy = 234;
    } else if (this.showKeyboard) {
      this.kbX = (STAGE_WIDTH - this.kbW) / 2;
      this.kbY = 204;
    } else if (this.showMouse) {
      this.padCx = 220;
      this.padCy = 234;
    }

    this.keyboardGroup.setAttribute(
      "transform",
      `translate(${this.kbX} ${this.kbY}) rotate(${this.showMouse ? -1.8 : 0} ${this.kbW * 0.5} ${this.kbH * 0.5})`,
    );
    this.mousePadGroup.setAttribute(
      "transform",
      `translate(${this.padCx} ${this.padCy}) rotate(${this.showKeyboard ? 2.2 : 0})`,
    );
  }

  private kbToStage(nx: number, ny: number): { x: number; y: number } {
    const lx = 6.5 + nx * (this.kbW - 13);
    const ly = 6.2 + ny * (this.kbH - 16);
    const angle = ((this.showMouse ? -1.8 : 0) * Math.PI) / 180;
    const cx = this.kbW * 0.5;
    const cy = this.kbH * 0.5;
    const dx = lx - cx;
    const dy = ly - cy;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return {
      x: this.kbX + cx + dx * c - dy * s,
      y: this.kbY + cy + dx * s + dy * c,
    };
  }

  private renderPaw(
    side: "left" | "right",
    paw: PawState,
    refs: PawDomRefs,
    targetX: number,
    targetY: number,
    time: number,
    sleeping: boolean,
    privacyBlend: number,
  ) {
    const isLeft = side === "left";
    const breath = sleeping
      ? Math.sin(time * 1.35) * 1.1
      : Math.sin(time * 2.5 + (isLeft ? 0 : 1.15)) * 1.6;

    const liftHeight = sleeping
      ? 1.2
      : (1 - paw.press) * (paw.onMouse ? 4.2 : 10.5) + breath;

    const deskX = targetX;
    const deskY = targetY - liftHeight;

    // Smooth ease curve for sweeping both paws up over the cat's left & right eyes
    const p = Math.max(0, Math.min(1, privacyBlend));
    const ease = p * p * (3 - 2 * p);
    const shyBob = Math.sin(time * 3.1 + (isLeft ? 0 : 0.7)) * 1.35 * ease;
    const eyeX = isLeft ? 155 : 221;
    const eyeY = 143 + shyBob;
    const sweepArcX = (isLeft ? -1 : 1) * Math.sin(p * Math.PI) * 20;

    const px = deskX + (eyeX - deskX) * ease + sweepArcX;
    const py = deskY + (eyeY - deskY) * ease;

    const deskSx = 1 + paw.press * 0.11;
    const deskSy = 1 - paw.press * 0.14;
    const sx = deskSx + (1.36 - deskSx) * ease;
    const sy = deskSy + (1.28 - deskSy) * ease;

    const baseInward = isLeft ? 13 : -13;
    const deskRot = baseInward * (1 - paw.press * 0.45) + paw.tilt * 13;
    const eyeRot = (isLeft ? -26 : 26) + Math.sin(time * 2.4 + (isLeft ? 0 : 1.1)) * 2.2;
    const rotDeg = deskRot + (eyeRot - deskRot) * ease;

    refs.group.setAttribute(
      "transform",
      `translate(${px.toFixed(1)} ${py.toFixed(1)})`,
    );
    refs.body.setAttribute(
      "transform",
      `rotate(${rotDeg.toFixed(1)}) scale(${sx.toFixed(3)} ${sy.toFixed(3)})`,
    );

    // Hide pink toe beans when paws press gently against the eyes (fluffy backs face viewer)
    const normalBeanAlpha = sleeping
      ? 0
      : Math.max(0, Math.min(0.92, (1 - paw.press * 1.15) * 0.92));
    const beanAlpha = normalBeanAlpha * (1 - ease);
    refs.beans.setAttribute("opacity", beanAlpha.toFixed(2));

    const shadowCy = (liftHeight + 7.5) * (1 - ease) + 10.5 * ease;
    refs.shadow.setAttribute("cy", shadowCy.toFixed(1));
    refs.shadow.setAttribute(
      "rx",
      ((11.5 + paw.press * 3.5) * (1 - ease) + 13.5 * ease).toFixed(1),
    );
    refs.shadow.setAttribute(
      "ry",
      ((5.0 + paw.press * 2.2) * (1 - ease) + 7.5 * ease).toFixed(1),
    );
    refs.shadow.setAttribute(
      "fill-opacity",
      ((0.11 + paw.press * 0.18) * (1 - ease) + 0.16 * ease).toFixed(2),
    );
  }

  render(snapshot: DeskSnapshot, time: number, sleeping: boolean) {
    // 1. Gasket-mount subtle keyboard recoil + vivid keycap depression & backlit glow
    if (this.showKeyboard) {
      const recoilY = snapshot.keyboardRecoil * 1.45;
      this.keyboardGroup.setAttribute(
        "transform",
        `translate(${this.kbX} ${(this.kbY + recoilY).toFixed(2)}) rotate(${this.showMouse ? -1.8 : 0} ${this.kbW * 0.5} ${this.kbH * 0.5})`,
      );

      for (let i = 0; i < this.keyRefs.length; i++) {
        const ref = this.keyRefs[i]!;
        const p = snapshot.keyPress[i] ?? 0;
        const g = Math.max(p, snapshot.keyGlow[i] ?? 0);
        const dy = p * 2.55;
        ref.top.setAttribute("y", (ref.baseY + dy).toFixed(2));
        ref.top.setAttribute(
          "height",
          Math.max(4, ref.baseHeight - p * 0.55).toFixed(2),
        );
        if (g > 0.04) {
          ref.top.setAttribute(
            "fill",
            mixColor(ref.baseFill, ref.activeFill, Math.min(1, g * 1.05)),
          );
          ref.top.setAttribute("stroke", "#2a1f18");
          ref.top.setAttribute("stroke-opacity", (0.34 + g * 0.52).toFixed(2));
          ref.top.setAttribute("stroke-width", (0.7 + g * 0.55).toFixed(2));
        } else {
          ref.top.setAttribute("fill", ref.baseFill);
          ref.top.setAttribute("stroke", "#48423b");
          ref.top.setAttribute("stroke-opacity", "0.34");
          ref.top.setAttribute("stroke-width", "0.7");
        }
      }
    }

    const mouseOffsetX = snapshot.mouseX * 12;
    const mouseOffsetY = snapshot.mouseY * 7;
    const mouseTilt = Math.max(-7, Math.min(7, snapshot.mouseVelX * 1.3));
    if (this.showMouse) {
      this.mouseBodyGroup.setAttribute(
        "transform",
        `translate(${mouseOffsetX.toFixed(1)} ${mouseOffsetY.toFixed(1)}) rotate(${mouseTilt.toFixed(1)})`,
      );
      this.mouseLeftBtn.setAttribute(
        "fill",
        snapshot.mouseLeft > 0.06
          ? mixColor("#ffffff", "#ff7d3b", snapshot.mouseLeft)
          : "#ffffff",
      );
      this.mouseLeftBtn.setAttribute(
        "fill-opacity",
        (0.55 + snapshot.mouseLeft * 0.45).toFixed(2),
      );
      this.mouseRightBtn.setAttribute(
        "fill",
        snapshot.mouseRight > 0.06
          ? mixColor("#ffffff", "#4eaef0", snapshot.mouseRight)
          : "#ffffff",
      );
      this.mouseRightBtn.setAttribute(
        "fill-opacity",
        (0.55 + snapshot.mouseRight * 0.45).toFixed(2),
      );

      const wheelPhase = ((snapshot.mouseWheel % 1) + 1) % 1;
      for (let i = 0; i < this.mouseWheelNotches.children.length; i++) {
        const line = this.mouseWheelNotches.children[i]!;
        const offset = ((i / 3 + wheelPhase) % 1) * 5.6;
        const y = (-12.6 + offset).toFixed(2);
        line.setAttribute("y1", y);
        line.setAttribute("y2", y);
      }
    }

    const showPawsNow = this.showPaws || snapshot.privacyBlend > 0.01;
    this.pawsGroup.style.display = showPawsNow ? "" : "none";
    if (showPawsNow) {
      // Offset paw strike point slightly lower (+4.5px) so the depressed & glowing keycap peeks cleanly above the cat's toes
      const leftBase = this.showKeyboard
        ? this.kbToStage(snapshot.leftPaw.x, snapshot.leftPaw.y)
        : { x: 146, y: 204 };
      const leftTarget = this.showKeyboard
        ? { x: leftBase.x, y: leftBase.y + 4.5 }
        : leftBase;

      let rightTarget: { x: number; y: number };
      if (this.showMouse && (snapshot.rightPaw.onMouse || !this.showKeyboard)) {
        rightTarget = {
          x: this.padCx + mouseOffsetX - 0.5,
          y: this.padCy + mouseOffsetY - 2.5,
        };
      } else if (this.showKeyboard) {
        const rightBase = this.kbToStage(snapshot.rightPaw.x, snapshot.rightPaw.y);
        rightTarget = { x: rightBase.x, y: rightBase.y + 4.5 };
      } else {
        rightTarget = { x: 234, y: 204 };
      }

      this.renderPaw(
        "left",
        snapshot.leftPaw,
        this.leftPaw,
        leftTarget.x,
        leftTarget.y,
        time,
        sleeping,
        snapshot.privacyBlend,
      );
      this.renderPaw(
        "right",
        snapshot.rightPaw,
        this.rightPaw,
        rightTarget.x,
        rightTarget.y,
        time,
        sleeping,
        snapshot.privacyBlend,
      );
    }

    // Floating fern-green lock shield badge while paws cover eyes
    if (snapshot.privacyBlend > 0.01) {
      const pb = snapshot.privacyBlend;
      const floatY = Math.sin(time * 2.8) * 2.2;
      const badgeScale = 0.65 + pb * 0.35;
      this.privacyBadgeGroup.setAttribute("opacity", pb.toFixed(2));
      this.privacyBadgeGroup.setAttribute(
        "transform",
        `translate(258 ${(92 + floatY - pb * 4).toFixed(1)}) rotate(7) scale(${badgeScale.toFixed(3)})`,
      );
    } else {
      this.privacyBadgeGroup.setAttribute("opacity", "0");
    }

    // 4. Bold, crystal-clear sculpted 3D floating keycaps (reads effortlessly even at 172x146 pocket size!)
    while (this.floatingKeysGroup.firstChild) {
      this.floatingKeysGroup.removeChild(this.floatingKeysGroup.firstChild);
    }
    if (this.showKeyboard && this.floatingKeyScale > 0.01) {
      const userScale = this.floatingKeyScale;
      for (const fk of snapshot.floatingKeys) {
        const u = Math.min(1, fk.age / fk.duration);
        const rise = (1 - (1 - u) ** 3) * (36 + 10 * userScale);
        const popScale =
          (u < 0.16
            ? 0.55 + (u / 0.16) * 0.58
            : u < 0.34
              ? 1.13 - ((u - 0.16) / 0.18) * 0.13
              : 1.0 - ((u - 0.34) / 0.66) * 0.08) * userScale;
        const alpha =
          u < 0.07
            ? u / 0.07
            : u < 0.64
              ? 1
              : Math.pow(1 - (u - 0.64) / 0.36, 1.25);

        const basePos = this.kbToStage(fk.x, fk.y);
        const labelText = this.showKeyLabels ? fk.label : fk.accent === "enter" ? "↵" : fk.accent === "space" ? "␣" : "●";
        const isLongLabel = labelText.length >= 4;
        const isMedLabel = labelText.length === 2 || labelText.length === 3;

        const kw =
          fk.accent === "space" || isLongLabel
            ? 84
            : fk.accent === "enter" || fk.special === "backspace" || isMedLabel
              ? 58
              : 46;
        const kh = 40;

        // Clamp horizontally inside stage accounting for user floatingKeyScale so edge keys never clip
        const halfW = kw * 0.5 * userScale;
        const halfH = kh * 0.5 * userScale;
        const cx = Math.max(24 + halfW, Math.min(STAGE_WIDTH - 24 - halfW, basePos.x));
        const cy = Math.max(18 + halfH, basePos.y - 18 - rise);

        const fill =
          fk.accent === "esc"
            ? "#ff6d42"
            : fk.accent === "enter"
              ? "#ffb430"
              : fk.accent === "space"
                ? "#fff6e6"
                : "#fffdf8";
        const skirtFill =
          fk.accent === "esc"
            ? "#bd3f1a"
            : fk.accent === "enter"
              ? "#bd740e"
              : "#d2c4b0";
        const outline = "#241b15";

        const g = el("g", {
          transform: `translate(${cx.toFixed(1)} ${cy.toFixed(1)}) scale(${popScale.toFixed(2)})`,
          opacity: Math.max(0, Math.min(1, alpha)).toFixed(2),
          filter: "url(#mofli-desk-shadow)",
        });

        g.append(
          el("rect", {
            x: (-kw * 0.5).toFixed(1),
            y: (-kh * 0.5 + 6).toFixed(1),
            width: kw.toFixed(1),
            height: kh.toFixed(1),
            rx: 9.5,
            fill: skirtFill,
            stroke: outline,
            "stroke-width": "2.6",
          }),
          el("rect", {
            x: (-kw * 0.5).toFixed(1),
            y: (-kh * 0.5).toFixed(1),
            width: kw.toFixed(1),
            height: (kh - 3).toFixed(1),
            rx: 9,
            fill,
            stroke: outline,
            "stroke-width": "2.6",
          }),
          el("rect", {
            x: (-kw * 0.5 + 5).toFixed(1),
            y: (-kh * 0.5 + 4).toFixed(1),
            width: (kw - 10).toFixed(1),
            height: (kh - 12).toFixed(1),
            rx: 5.5,
            fill: "#ffffff",
            "fill-opacity": fk.accent === "esc" || fk.accent === "enter" ? "0.22" : "0.72",
          }),
        );

        const textColor =
          fk.accent === "esc" || fk.accent === "enter" ? "#ffffff" : "#221913";
        const fontSize = isLongLabel ? 16 : isMedLabel ? 17 : 23;
        const textNode = el("text", {
          x: 0,
          y: isLongLabel ? 4 : 6.5,
          "text-anchor": "middle",
          fill: textColor,
          "font-size": fontSize,
          "font-weight": "800",
          "font-family":
            '-apple-system, BlinkMacSystemFont, "SF Pro Rounded", "Segoe UI", sans-serif',
          "letter-spacing": isLongLabel ? "0.4" : "0",
        });
        textNode.textContent = labelText;
        g.append(textNode);

        this.floatingKeysGroup.append(g);
      }
    }

    // 5. Crisp click ripples & celebrate tap sparks
    while (this.sparksGroup.firstChild) {
      this.sparksGroup.removeChild(this.sparksGroup.firstChild);
    }
    for (const s of snapshot.sparks) {
      const u = Math.min(1, s.age / s.duration);
      const ease = 1 - (1 - u) ** 2;
      const alpha = (1 - u) * 0.9;
      if (s.kind === "click" && this.showMouse) {
        const cx = this.padCx + mouseOffsetX;
        const cy = this.padCy + mouseOffsetY - 14;
        this.sparksGroup.append(
          el("circle", {
            cx: cx.toFixed(1),
            cy: cy.toFixed(1),
            r: (5 + ease * 13).toFixed(1),
            fill: "none",
            stroke: "#4eaef0",
            "stroke-width": (2.2 * (1 - u * 0.5)).toFixed(2),
            opacity: alpha.toFixed(2),
          }),
        );
        continue;
      }
      if (!this.showKeyboard) continue;
      const pos = this.kbToStage(s.x, s.y);
      const count = s.kind === "celebrate" ? 5 : 3;
      const color = s.kind === "celebrate" ? "#ff7d3b" : "#e3914b";
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI * 0.85 + (i / (count - 1)) * Math.PI * 0.7;
        const r0 = 7 + ease * 9;
        const r1 = 12 + ease * 16;
        this.sparksGroup.append(
          el("line", {
            x1: (pos.x + Math.cos(angle) * r0).toFixed(1),
            y1: (pos.y - 8 + Math.sin(angle) * r0).toFixed(1),
            x2: (pos.x + Math.cos(angle) * r1).toFixed(1),
            y2: (pos.y - 8 + Math.sin(angle) * r1).toFixed(1),
            stroke: color,
            "stroke-width": s.kind === "celebrate" ? "2.1" : "1.5",
            "stroke-linecap": "round",
            opacity: alpha.toFixed(2),
          }),
        );
      }
    }
  }

  destroy() {
    this.svg.remove();
  }
}
