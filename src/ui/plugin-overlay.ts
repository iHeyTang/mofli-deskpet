import type {
  OverlayStackItem,
  PluginIconId,
  PluginOverlayCard,
  PluginQuickActionItem,
} from "../plugins/types.js";

export interface PluginOverlayInsets {
  extraLeft: number;
  extraRight: number;
  extraTop: number;
}

export interface PluginOverlayDockCallbacks {
  onAction(
    pluginId: string,
    slotId: string,
    actionId: string,
    itemId?: string,
  ): void;
  onQuickAction?(
    pluginId: string,
    actionId: string,
    payload?: unknown,
  ): void;
  onQuickTrayOpen?(): void;
  onOpenPluginsCenter?(): void;
  onInsetsChange?(insets: PluginOverlayInsets): void;
}

const RING_RADIUS = 11;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const SVG_NS = "http://www.w3.org/2000/svg";

const QUICK_ICONS: Record<PluginIconId, string> = {
  bot: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.2v2"/><rect x="2.6" y="4.2" width="10.8" height="8.4" rx="2.6"/><circle cx="6" cy="8.2" r="1" fill="currentColor" stroke="none"/><circle cx="10" cy="8.2" r="1" fill="currentColor" stroke="none"/><path d="M6.2 10.6h3.6"/></svg>`,
  clock: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="5.6"/><path d="M8 4.8V8l2.2 1.4"/></svg>`,
  puzzle: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M6.2 3.2a1.4 1.4 0 1 1 2.8 0h2.4a1.2 1.2 0 0 1 1.2 1.2v2.4a1.4 1.4 0 1 1 0 2.8v2.4a1.2 1.2 0 0 1-1.2 1.2H4.6a1.2 1.2 0 0 1-1.2-1.2V4.4a1.2 1.2 0 0 1 1.2-1.2h1.6Z"/></svg>`,
  sparkles: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2l1.2 3.3L12.5 6.5 9.2 7.7 8 11 6.8 7.7 3.5 6.5l3.3-1.2L8 2Z"/><path d="M12.6 10.6l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6.6-1.4Z"/></svg>`,
  bell: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 6.8a3.8 3.8 0 1 1 7.6 0c0 2.6.9 3.6 1.4 4.2H2.8c.5-.6 1.4-1.6 1.4-4.2Z"/><path d="M6.6 13a1.6 1.6 0 0 0 2.8 0"/></svg>`,
  terminal: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="12" height="10" rx="2"/><path d="m4.8 6.4 2 1.6-2 1.6M8.2 9.6h3"/></svg>`,
  music: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M6.4 11.4V4.2l6-1.2v7.2"/><circle cx="4.8" cy="11.6" r="1.6"/><circle cx="10.8" cy="10.4" r="1.6"/></svg>`,
  water: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.2S3.6 7.1 3.6 10a4.4 4.4 0 0 0 8.8 0C12.4 7.1 8 2.2 8 2.2Z"/><path d="M6.2 10.4a1.8 1.8 0 0 0 1.8 1.6"/></svg>`,
  food: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M2.6 8.2h10.8a5.4 5.4 0 0 1-10.8 0Z"/><path d="M5.4 13.4h5.2"/><path d="M6.2 3.2 7.8 6.4M10.4 2.8 9.2 6.4"/></svg>`,
  pin: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M5.4 2.8h5.2l-.7 3.4 1.9 2.2H4.2l1.9-2.2-.7-3.4Z"/><path d="M8 8.4v5"/></svg>`,
  tomato: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="9.2" r="4.8"/><path d="M8 4.4V2.4M6 4.4c.6-.8 1.4-1 2-.6.6-.4 1.4-.2 2 .6"/><path d="M8 7v2.3l1.5 1"/></svg>`,
  coin: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="5.6"/><path d="M6 5.4 8 8l2-2.6M8 8v3.4M6 8.6h4M6 10.2h4"/></svg>`,
};

function stopBubble(el: HTMLElement) {
  el.addEventListener("pointerdown", (e) => e.stopPropagation());
  el.addEventListener("mousedown", (e) => e.stopPropagation());
}

function resolveCardIconId(
  icon: PluginIconId | undefined,
  pluginId: string,
): PluginIconId {
  if (icon && QUICK_ICONS[icon]) return icon;
  if (pluginId.includes("health")) return "water";
  if (pluginId.includes("offwork")) return "clock";
  if (pluginId.includes("pomodoro")) return "tomato";
  if (pluginId.includes("reminder")) return "pin";
  if (pluginId.includes("payday")) return "coin";
  if (pluginId.includes("agent")) return "bot";
  return "sparkles";
}

interface CountdownHandles {
  kind: "countdown";
  el: HTMLDivElement;
  fgCircle: SVGCircleElement;
  ringIconEl: HTMLSpanElement;
  lastIconId: string;
  titleEl: HTMLSpanElement;
  timeEl: HTMLSpanElement;
  subEl: HTMLDivElement;
  actionsWrap: HTMLDivElement;
  actionBtn: HTMLButtonElement;
  secondaryBtn: HTMLButtonElement;
  closeBtn: HTMLButtonElement;
  actionId: string | null;
  secondaryActionId: string | null;
  dismissActionId: string | null;
  pluginId: string;
  slotId: string;
}

interface PillHandles {
  kind: "pill";
  el: HTMLDivElement;
  iconEl: HTMLSpanElement;
  lastIconId: string;
  titleEl: HTMLSpanElement;
  subEl: HTMLSpanElement;
  actionsWrap: HTMLDivElement;
  actionBtn: HTMLButtonElement;
  closeBtn: HTMLButtonElement;
  actionId: string | null;
  dismissActionId: string | null;
  pluginId: string;
  slotId: string;
}

interface StackRowHandles {
  el: HTMLDivElement;
  dotEl: HTMLSpanElement;
  tagEl: HTMLSpanElement;
  titleEl: HTMLSpanElement;
  line2El: HTMLDivElement;
  subEl: HTMLSpanElement;
  metaEl: HTMLSpanElement;
  progressWrap: HTMLDivElement;
  progressFill: HTMLDivElement;
  actionsWrap: HTMLDivElement;
  actionBtn: HTMLButtonElement;
  secondaryBtn: HTMLButtonElement;
  closeBtn: HTMLButtonElement;
  actionId: string | null;
  secondaryActionId: string | null;
  dismissActionId: string | null;
  itemId: string;
}

interface StackHandles {
  kind: "stack";
  el: HTMLDivElement;
  headerEl: HTMLDivElement;
  headerTitleEl: HTMLSpanElement;
  headerBadgeEl: HTMLSpanElement;
  listEl: HTMLDivElement;
  overflowEl: HTMLDivElement;
  rows: Map<string, StackRowHandles>;
  pluginId: string;
  slotId: string;
}

type MountedCard = CountdownHandles | PillHandles | StackHandles;

/**
 * Declarative, XSS-safe floating overlay dock centered directly above the pet.
 * - All card kinds (countdown / pill / stack / quick-action tray) share the exact same width
 *   so stacked widgets align cleanly edge-to-edge above the pet's body center.
 * - Uses keyed in-place DOM reconciliation so per-second countdown ticks mutate text/progress
 *   smoothly without replaying enter animations.
 * - Hosts the pet-level Quick Action Tray & floating Quick Input Prompt so everyday plugins
 *   are 1-click accessible directly on the pet without opening Settings.
 */
export class PluginOverlayDock {
  readonly root: HTMLDivElement;
  private cardsHost: HTMLDivElement;
  private quickTrayEl: HTMLDivElement;
  private callbacks: PluginOverlayDockCallbacks;
  private getPetSize: () => number;
  private resizeObserver: ResizeObserver | null = null;
  private mounted = new Map<string, MountedCard>();
  private quickActions: PluginQuickActionItem[] = [];
  private quickTrayOpen = false;
  private quickTrayClosingTimer: number | null = null;
  private lastClosedByOutsideAt = 0;
  private activePromptAction: PluginQuickActionItem | null = null;
  private lastInsets: PluginOverlayInsets = {
    extraLeft: 0,
    extraRight: 0,
    extraTop: 0,
  };
  private measureRaf = 0;
  private currentCount = 0;
  private cleanupListeners: (() => void)[] = [];

  constructor(
    parent: HTMLElement,
    getPetSize: () => number,
    callbacks: PluginOverlayDockCallbacks,
  ) {
    this.getPetSize = getPetSize;
    this.callbacks = callbacks;

    this.root = document.createElement("div");
    this.root.className = "plugin-overlay-dock";
    this.root.setAttribute("data-ui-interactive", "true");
    this.root.hidden = true;

    this.cardsHost = document.createElement("div");
    this.cardsHost.className = "plugin-overlay-cards";

    this.quickTrayEl = document.createElement("div");
    this.quickTrayEl.className = "po-quick-burst-host";
    this.quickTrayEl.hidden = true;

    this.root.append(this.cardsHost, this.quickTrayEl);
    parent.append(this.root);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && this.quickTrayOpen) {
        e.preventDefault();
        this.closeQuickTray();
      }
    };
    const onBlur = () => {
      if (this.quickTrayOpen) {
        this.closeQuickTray();
      }
    };
    const onDocPointerDown = (e: PointerEvent) => {
      if (!this.quickTrayOpen) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (this.quickTrayEl.contains(target)) return;
      this.lastClosedByOutsideAt = performance.now();
      this.closeQuickTray();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", onBlur);
    document.addEventListener("pointerdown", onDocPointerDown, true);
    this.cleanupListeners.push(
      () => window.removeEventListener("keydown", onKeyDown),
      () => window.removeEventListener("blur", onBlur),
      () => document.removeEventListener("pointerdown", onDocPointerDown, true),
    );

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => {
        this.scheduleMeasure();
      });
      this.resizeObserver.observe(this.root);
    }
  }

  setQuickActions(actions: readonly PluginQuickActionItem[]) {
    this.quickActions = [...actions];
    if (this.quickActions.length === 0 && this.quickTrayOpen) {
      this.closeQuickTray();
      return;
    }
    if (this.quickTrayOpen && !this.activePromptAction) {
      this.renderQuickTray();
    }
  }

  isQuickTrayOpen(): boolean {
    return this.quickTrayOpen;
  }

  toggleQuickTray() {
    if (this.quickTrayOpen) {
      this.closeQuickTray();
      return;
    }
    // If the first click of a double-click just closed the burst, don't immediately re-open it
    if (performance.now() - this.lastClosedByOutsideAt < 360) {
      return;
    }
    this.openQuickTray();
  }

  openQuickTray() {
    if (this.quickActions.length === 0) return;
    if (this.quickTrayClosingTimer !== null) {
      window.clearTimeout(this.quickTrayClosingTimer);
      this.quickTrayClosingTimer = null;
    }
    this.quickTrayOpen = true;
    this.activePromptAction = null;
    this.quickTrayEl.classList.remove("is-closing");
    this.quickTrayEl.hidden = false;
    this.renderQuickTray(true);
    this.updateDockVisibility();
    this.callbacks.onQuickTrayOpen?.();
  }

  closeQuickTray(immediate = false) {
    if (!this.quickTrayOpen && !this.activePromptAction) return;
    if (this.quickTrayClosingTimer !== null) {
      window.clearTimeout(this.quickTrayClosingTimer);
      this.quickTrayClosingTimer = null;
    }
    this.quickTrayOpen = false;
    this.activePromptAction = null;

    if (immediate || this.quickTrayEl.hidden) {
      this.quickTrayEl.classList.remove("is-closing");
      this.quickTrayEl.hidden = true;
      this.quickTrayEl.innerHTML = "";
      this.updateDockVisibility();
      return;
    }

    this.quickTrayEl.classList.add("is-closing");
    this.quickTrayClosingTimer = window.setTimeout(() => {
      this.quickTrayClosingTimer = null;
      if (this.quickTrayOpen) return;
      this.quickTrayEl.classList.remove("is-closing");
      this.quickTrayEl.hidden = true;
      this.quickTrayEl.innerHTML = "";
      this.updateDockVisibility();
    }, 155);
  }

  private buildHoneycombRows(
    items: readonly PluginQuickActionItem[],
  ): PluginQuickActionItem[][] {
    const n = items.length;
    if (n <= 2) return [items.slice()];
    if (n === 3) return [[items[0]!], [items[1]!, items[2]!]];
    if (n === 4) return [[items[0]!, items[1]!], [items[2]!, items[3]!]];
    if (n === 5) return [[items[0]!, items[1]!], [items[2]!, items[3]!, items[4]!]];
    const rows: PluginQuickActionItem[][] = [];
    let idx = 0;
    let rowSize = 2;
    while (idx < n) {
      rows.push(items.slice(idx, idx + rowSize));
      idx += rowSize;
      rowSize = rowSize === 2 ? 3 : 2;
    }
    return rows;
  }

  private renderQuickTray(animateBurst = false) {
    this.quickTrayEl.innerHTML = "";

    const act = this.activePromptAction;
    const promptSpec = act?.prompt;
    if (act && promptSpec) {
      const wrap = document.createElement("div");
      wrap.className = "po-prompt-float";

      const pillBar = document.createElement("form");
      pillBar.className = "po-card po-prompt-pill";
      stopBubble(pillBar);

      const iconEl = document.createElement("span");
      iconEl.className = `po-bubble-icon icon-${act.icon ?? "pin"}`;
      iconEl.innerHTML =
        QUICK_ICONS[act.icon ?? "pin"] ?? QUICK_ICONS.sparkles;

      const input = document.createElement("input");
      input.type = "text";
      input.className = "po-prompt-input";
      input.placeholder = promptSpec.placeholder;
      stopBubble(input);

      const submitBtn = document.createElement("button");
      submitBtn.type = "submit";
      submitBtn.className = "po-prompt-send";
      submitBtn.textContent = promptSpec.submitLabel ?? "记下";

      const submitText = (val: string) => {
        const clean = val.trim();
        if (!clean) {
          input.focus();
          return;
        }
        const pluginId = act.pluginId;
        const actionId = act.id;
        this.closeQuickTray();
        this.callbacks.onQuickAction?.(pluginId, actionId, { text: clean });
      };

      pillBar.addEventListener("submit", (e) => {
        e.preventDefault();
        e.stopPropagation();
        submitText(input.value);
      });

      pillBar.append(iconEl, input, submitBtn);
      wrap.append(pillBar);

      if (promptSpec.presets && promptSpec.presets.length > 0) {
        const chips = document.createElement("div");
        chips.className = "po-prompt-chips";
        promptSpec.presets.forEach((preset, idx) => {
          const chip = document.createElement("button");
          chip.type = "button";
          chip.className = "po-prompt-chip";
          chip.style.setProperty("--delay", `${40 + idx * 35}ms`);
          chip.textContent = preset.label;
          stopBubble(chip);
          chip.addEventListener("click", (e) => {
            e.stopPropagation();
            submitText(preset.value);
          });
          chips.append(chip);
        });
        wrap.append(chips);
      }

      this.quickTrayEl.append(wrap);
      this.scheduleMeasure();
      window.setTimeout(() => input.focus(), 20);
      return;
    }

    // Apple-Watch-inspired organic radial capsule burst floating cleanly above the cat's head
    const cluster = document.createElement("div");
    cluster.className = `po-burst-cluster${animateBurst ? " is-bursting" : ""}`;

    const rows = this.buildHoneycombRows(this.quickActions);
    const totalRows = rows.length;
    let seqIndex = 0;

    rows.forEach((rowItems, rIdx) => {
      const rowEl = document.createElement("div");
      rowEl.className = `po-burst-row row-count-${rowItems.length}`;
      const rowCount = rowItems.length;
      const distFromBottom = totalRows - 1 - rIdx;

      rowItems.forEach((item, cIdx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `po-bubble-btn tone-${item.tone ?? "neutral"} icon-theme-${item.icon ?? "sparkles"}`;
        btn.title = item.pluginName;
        stopBubble(btn);

        // Compute radial explosion origin vector pointing directly back into the cat's crown
        const normX = rowCount === 1 ? 0 : (cIdx / (rowCount - 1)) * 2 - 1;
        const bx = Math.round(-normX * 48);
        const by = Math.round(28 + distFromBottom * 34);
        const rot = Math.round(normX * 7);
        const arcY = rowCount >= 2 ? Math.round(Math.abs(normX) * 5) : 0;
        const delayMs = seqIndex * 42;
        const floatDelay = -((seqIndex * 0.85) % 2.8);
        seqIndex += 1;

        btn.style.setProperty("--bx", `${bx}px`);
        btn.style.setProperty("--by", `${by}px`);
        btn.style.setProperty("--rot", `${rot}deg`);
        btn.style.setProperty("--arc-y", `${arcY}px`);
        btn.style.setProperty("--delay", `${delayMs}ms`);
        btn.style.setProperty("--float-delay", `${floatDelay.toFixed(2)}s`);

        const iconEl = document.createElement("span");
        iconEl.className = `po-bubble-icon icon-${item.icon ?? "sparkles"}`;
        iconEl.innerHTML =
          QUICK_ICONS[item.icon ?? "sparkles"] ?? QUICK_ICONS.sparkles;

        const labelEl = document.createElement("span");
        labelEl.className = "po-bubble-label";
        labelEl.textContent = item.label;

        btn.append(iconEl, labelEl);

        if (item.badge) {
          const badgeEl = document.createElement("span");
          badgeEl.className = `po-bubble-badge tone-${item.tone ?? "neutral"}`;
          badgeEl.textContent = item.badge;
          btn.append(badgeEl);
        }

        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (item.prompt) {
            this.activePromptAction = item;
            this.renderQuickTray(false);
            return;
          }
          btn.classList.add("is-picked");
          this.closeQuickTray();
          this.callbacks.onQuickAction?.(item.pluginId, item.id);
        });

        rowEl.append(btn);
      });

      cluster.append(rowEl);
    });

    this.quickTrayEl.append(cluster);
    this.scheduleMeasure();
  }

  private updateDockVisibility() {
    const visible = this.currentCount > 0 || !this.quickTrayEl.hidden;
    this.root.hidden = !visible;
    if (!visible) {
      this.reportInsets(0, 0, 0);
    } else {
      this.scheduleMeasure();
    }
  }

  setCards(cards: readonly PluginOverlayCard[]) {
    this.currentCount = cards.length;

    if (cards.length === 0) {
      for (const rec of this.mounted.values()) {
        rec.el.remove();
      }
      this.mounted.clear();
      this.updateDockVisibility();
      return;
    }

    const activeKeys = new Set<string>();

    for (const card of cards) {
      const key = `${card.pluginId}::${card.slotId}`;
      activeKeys.add(key);

      let existing = this.mounted.get(key);
      if (existing && existing.kind !== card.kind) {
        existing.el.remove();
        this.mounted.delete(key);
        existing = undefined;
      }

      if (!existing) {
        if (card.kind === "countdown") {
          existing = this.createCountdownCard(card);
        } else if (card.kind === "stack") {
          existing = this.createStackCard(card);
        } else {
          existing = this.createPillCard(card);
        }
        this.mounted.set(key, existing);
      }

      if (card.kind === "countdown" && existing.kind === "countdown") {
        this.patchCountdownCard(existing, card);
      } else if (card.kind === "stack" && existing.kind === "stack") {
        this.patchStackCard(existing, card);
      } else if (card.kind === "pill" && existing.kind === "pill") {
        this.patchPillCard(existing, card);
      }
    }

    // Remove cards that disappeared
    for (const [key, rec] of Array.from(this.mounted.entries())) {
      if (!activeKeys.has(key)) {
        rec.el.remove();
        this.mounted.delete(key);
      }
    }

    // Maintain visual order without moving already-ordered nodes
    let cursor: ChildNode | null = this.cardsHost.firstChild;
    for (const card of cards) {
      const key = `${card.pluginId}::${card.slotId}`;
      const rec = this.mounted.get(key);
      if (!rec) continue;
      if (rec.el !== cursor) {
        this.cardsHost.insertBefore(rec.el, cursor);
      } else {
        cursor = cursor.nextSibling;
      }
    }

    this.updateDockVisibility();
  }

  refreshInsets() {
    this.scheduleMeasure();
  }

  private scheduleMeasure() {
    if (this.quickTrayClosingTimer !== null) {
      window.clearTimeout(this.quickTrayClosingTimer);
      this.quickTrayClosingTimer = null;
    }
    if (this.measureRaf) {
      cancelAnimationFrame(this.measureRaf);
    }
    this.measureRaf = requestAnimationFrame(() => {
      this.measureRaf = 0;
      if (
        (this.currentCount === 0 && this.quickTrayEl.hidden) ||
        this.root.hidden
      ) {
        this.reportInsets(0, 0, 0);
        return;
      }
      const rect = this.root.getBoundingClientRect();
      const petSize = Math.max(120, this.getPetSize());
      const dockW = Math.ceil(Math.max(rect.width, this.root.scrollWidth));
      const dockH = Math.ceil(Math.max(rect.height, this.root.scrollHeight));

      // Expand symmetrically on left & right (including soft drop-shadow headroom) so dock stays dead-centered
      const extraHalfX = Math.max(
        0,
        Math.min(200, Math.ceil((dockW - petSize) / 2) + 8),
      );
      // Account for the vertical overlap that pulls bubbles snug above the pet's ears
      const overlapPx = Math.round(40 * (petSize / 224));
      const extraTop = Math.max(0, Math.min(380, dockH - overlapPx + 8));
      this.reportInsets(extraHalfX, extraHalfX, extraTop);
    });
  }

  private reportInsets(
    extraLeft: number,
    extraRight: number,
    extraTop: number,
  ) {
    if (
      Math.abs(extraLeft - this.lastInsets.extraLeft) < 1 &&
      Math.abs(extraRight - this.lastInsets.extraRight) < 1 &&
      Math.abs(extraTop - this.lastInsets.extraTop) < 1
    ) {
      return;
    }
    this.lastInsets = { extraLeft, extraRight, extraTop };
    this.callbacks.onInsetsChange?.({ extraLeft, extraRight, extraTop });
  }

  private createCountdownCard(
    card: Extract<PluginOverlayCard, { kind: "countdown" }>,
  ): CountdownHandles {
    const el = document.createElement("div");
    el.className = "po-card po-card-enter po-countdown";
    stopBubble(el);

    const ringWrap = document.createElement("div");
    ringWrap.className = "po-ring-wrap";
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 28 28");
    svg.setAttribute("class", "po-ring-svg");

    const bgCircle = document.createElementNS(SVG_NS, "circle");
    bgCircle.setAttribute("cx", "14");
    bgCircle.setAttribute("cy", "14");
    bgCircle.setAttribute("r", String(RING_RADIUS));
    bgCircle.setAttribute("class", "po-ring-track");

    const fgCircle = document.createElementNS(SVG_NS, "circle");
    fgCircle.setAttribute("cx", "14");
    fgCircle.setAttribute("cy", "14");
    fgCircle.setAttribute("r", String(RING_RADIUS));
    fgCircle.setAttribute("class", "po-ring-fill");
    fgCircle.setAttribute("stroke-dasharray", String(RING_CIRCUMFERENCE));

    svg.append(bgCircle, fgCircle);

    const ringIconEl = document.createElement("span");
    ringIconEl.className = "po-ring-icon";

    ringWrap.append(svg, ringIconEl);

    const body = document.createElement("div");
    body.className = "po-countdown-body";

    const topRow = document.createElement("div");
    topRow.className = "po-countdown-top";

    const titleEl = document.createElement("span");
    titleEl.className = "po-countdown-title";

    const timeEl = document.createElement("span");
    timeEl.className = "po-countdown-time";

    topRow.append(titleEl, timeEl);

    const subEl = document.createElement("div");
    subEl.className = "po-countdown-sub";

    body.append(topRow, subEl);

    const actionsWrap = document.createElement("div");
    actionsWrap.className = "po-item-actions";

    const actionBtn = document.createElement("button");
    actionBtn.type = "button";
    actionBtn.className = "po-mini-btn";

    const secondaryBtn = document.createElement("button");
    secondaryBtn.type = "button";
    secondaryBtn.className = "po-mini-btn subtle";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "po-close-btn";
    closeBtn.title = "收起";
    closeBtn.textContent = "×";

    actionsWrap.append(actionBtn, secondaryBtn);

    const handles: CountdownHandles = {
      kind: "countdown",
      el,
      fgCircle,
      ringIconEl,
      lastIconId: "",
      titleEl,
      timeEl,
      subEl,
      actionsWrap,
      actionBtn,
      secondaryBtn,
      closeBtn,
      actionId: card.actionId ?? null,
      secondaryActionId: card.secondaryActionId ?? null,
      dismissActionId: card.dismissActionId ?? null,
      pluginId: card.pluginId,
      slotId: card.slotId,
    };

    actionBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (handles.actionId) {
        this.callbacks.onAction(
          handles.pluginId,
          handles.slotId,
          handles.actionId,
        );
      }
    });

    secondaryBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (handles.secondaryActionId) {
        this.callbacks.onAction(
          handles.pluginId,
          handles.slotId,
          handles.secondaryActionId,
        );
      }
    });

    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (handles.dismissActionId) {
        this.callbacks.onAction(
          handles.pluginId,
          handles.slotId,
          handles.dismissActionId,
        );
      }
    });

    el.append(ringWrap, body, actionsWrap, closeBtn);
    return handles;
  }

  private patchCountdownCard(
    h: CountdownHandles,
    card: Extract<PluginOverlayCard, { kind: "countdown" }>,
  ) {
    h.el.classList.remove(
      "phase-ambient",
      "phase-warmup",
      "phase-sprint",
      "phase-final",
      "phase-celebrate",
    );
    h.el.classList.add(`phase-${card.phase}`);

    const iconId = resolveCardIconId(card.pluginIcon, card.pluginId);
    h.el.dataset.theme = iconId;
    if (h.lastIconId !== iconId) {
      h.lastIconId = iconId;
      h.ringIconEl.innerHTML = QUICK_ICONS[iconId] ?? QUICK_ICONS.clock;
    }

    const progress = Math.max(0, Math.min(1, card.progress));
    const offset = RING_CIRCUMFERENCE * (1 - progress);
    h.fgCircle.setAttribute("stroke-dashoffset", offset.toFixed(2));

    if (h.titleEl.textContent !== card.title) {
      h.titleEl.textContent = card.title;
    }
    if (h.timeEl.textContent !== card.countdownText) {
      h.timeEl.textContent = card.countdownText;
    }

    if (card.subtitle) {
      h.subEl.hidden = false;
      if (h.subEl.textContent !== card.subtitle) {
        h.subEl.textContent = card.subtitle;
      }
    } else {
      h.subEl.hidden = true;
    }

    h.actionId = card.actionId ?? null;
    h.secondaryActionId = card.secondaryActionId ?? null;
    h.dismissActionId = card.dismissActionId ?? null;

    const showAction = Boolean(card.actionLabel && card.actionId);
    h.actionBtn.hidden = !showAction;
    if (showAction && h.actionBtn.textContent !== card.actionLabel) {
      h.actionBtn.textContent = card.actionLabel!;
    }

    const showSecondary = Boolean(
      card.secondaryActionLabel && card.secondaryActionId,
    );
    h.secondaryBtn.hidden = !showSecondary;
    if (
      showSecondary &&
      h.secondaryBtn.textContent !== card.secondaryActionLabel
    ) {
      h.secondaryBtn.textContent = card.secondaryActionLabel!;
    }

    h.actionsWrap.hidden = !showAction && !showSecondary;

    h.closeBtn.hidden = !card.dismissActionId;
  }

  private createStackCard(
    card: Extract<PluginOverlayCard, { kind: "stack" }>,
  ): StackHandles {
    const el = document.createElement("div");
    el.className = "po-stack";
    stopBubble(el);

    const headerEl = document.createElement("div");
    headerEl.className = "po-stack-header";
    headerEl.hidden = true;
    const headerTitleEl = document.createElement("span");
    headerTitleEl.className = "po-stack-header-title";
    const headerBadgeEl = document.createElement("span");
    headerBadgeEl.className = "po-stack-header-badge";
    headerEl.append(headerTitleEl, headerBadgeEl);

    const listEl = document.createElement("div");
    listEl.className = "po-stack-list";

    const overflowEl = document.createElement("div");
    overflowEl.className = "po-stack-overflow";
    overflowEl.hidden = true;

    el.append(headerEl, listEl, overflowEl);
    return {
      kind: "stack",
      el,
      headerEl,
      headerTitleEl,
      headerBadgeEl,
      listEl,
      overflowEl,
      rows: new Map(),
      pluginId: card.pluginId,
      slotId: card.slotId,
    };
  }

  private createStackRow(
    parentHandles: StackHandles,
    item: OverlayStackItem,
  ): StackRowHandles {
    const el = document.createElement("div");
    el.className = "po-card po-card-enter po-stack-item";
    stopBubble(el);

    const dotEl = document.createElement("span");
    dotEl.className = "po-status-dot";

    const content = document.createElement("div");
    content.className = "po-item-content";

    const line1 = document.createElement("div");
    line1.className = "po-item-line1";
    const tagEl = document.createElement("span");
    tagEl.className = "po-item-tag";
    const titleEl = document.createElement("span");
    titleEl.className = "po-item-title";
    line1.append(tagEl, titleEl);

    const line2El = document.createElement("div");
    line2El.className = "po-item-line2";
    const subEl = document.createElement("span");
    subEl.className = "po-item-sub";
    const metaEl = document.createElement("span");
    metaEl.className = "po-item-meta";
    line2El.append(subEl, metaEl);

    const progressWrap = document.createElement("div");
    progressWrap.className = "po-item-progress";
    const progressFill = document.createElement("div");
    progressFill.className = "po-item-progress-fill";
    progressWrap.append(progressFill);

    content.append(line1, line2El, progressWrap);

    const actionsWrap = document.createElement("div");
    actionsWrap.className = "po-item-actions";

    const actionBtn = document.createElement("button");
    actionBtn.type = "button";
    actionBtn.className = "po-mini-btn";

    const secondaryBtn = document.createElement("button");
    secondaryBtn.type = "button";
    secondaryBtn.className = "po-mini-btn subtle";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "po-close-btn";
    closeBtn.title = "关闭此气泡";
    closeBtn.textContent = "×";

    actionsWrap.append(actionBtn, secondaryBtn);
    el.append(dotEl, content, actionsWrap, closeBtn);

    const row: StackRowHandles = {
      el,
      dotEl,
      tagEl,
      titleEl,
      line2El,
      subEl,
      metaEl,
      progressWrap,
      progressFill,
      actionsWrap,
      actionBtn,
      secondaryBtn,
      closeBtn,
      actionId: item.actionId ?? null,
      secondaryActionId: item.secondaryActionId ?? null,
      dismissActionId: item.dismissActionId ?? null,
      itemId: item.id,
    };

    actionBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (row.actionId) {
        this.callbacks.onAction(
          parentHandles.pluginId,
          parentHandles.slotId,
          row.actionId,
          row.itemId,
        );
      }
    });

    secondaryBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (row.secondaryActionId) {
        this.callbacks.onAction(
          parentHandles.pluginId,
          parentHandles.slotId,
          row.secondaryActionId,
          row.itemId,
        );
      }
    });

    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (row.dismissActionId) {
        this.callbacks.onAction(
          parentHandles.pluginId,
          parentHandles.slotId,
          row.dismissActionId,
          row.itemId,
        );
      }
    });

    return row;
  }

  private patchStackRow(row: StackRowHandles, item: OverlayStackItem) {
    const statusClasses = [
      "status-thinking",
      "status-working",
      "status-tool",
      "status-waiting",
      "status-success",
      "status-error",
      "status-idle",
    ];
    row.el.classList.remove(...statusClasses);
    row.el.classList.add(`status-${item.status}`);
    row.dotEl.className = `po-status-dot status-${item.status}`;

    if (item.tag) {
      row.tagEl.hidden = false;
      if (row.tagEl.textContent !== item.tag) row.tagEl.textContent = item.tag;
    } else {
      row.tagEl.hidden = true;
    }

    if (row.titleEl.textContent !== item.title) {
      row.titleEl.textContent = item.title;
    }

    if (item.subtitle || item.meta) {
      row.line2El.hidden = false;
      if (item.subtitle) {
        row.subEl.hidden = false;
        if (row.subEl.textContent !== item.subtitle) {
          row.subEl.textContent = item.subtitle;
        }
      } else {
        row.subEl.hidden = true;
      }
      if (item.meta) {
        row.metaEl.hidden = false;
        if (row.metaEl.textContent !== item.meta) {
          row.metaEl.textContent = item.meta;
        }
      } else {
        row.metaEl.hidden = true;
      }
    } else {
      row.line2El.hidden = true;
    }

    if (typeof item.progress === "number" && Number.isFinite(item.progress)) {
      row.progressWrap.hidden = false;
      row.progressFill.style.width = `${Math.round(Math.max(0, Math.min(1, item.progress)) * 100)}%`;
    } else {
      row.progressWrap.hidden = true;
    }

    row.actionId = item.actionId ?? null;
    row.secondaryActionId = item.secondaryActionId ?? null;
    row.dismissActionId = item.dismissActionId ?? null;

    const showAction = Boolean(item.actionLabel && item.actionId);
    row.actionBtn.hidden = !showAction;
    if (showAction) {
      if (row.actionBtn.textContent !== item.actionLabel) {
        row.actionBtn.textContent = item.actionLabel!;
      }
      row.actionBtn.classList.toggle("accent", item.status === "waiting");
    }

    const showSecondary = Boolean(
      item.secondaryActionLabel && item.secondaryActionId,
    );
    row.secondaryBtn.hidden = !showSecondary;
    if (
      showSecondary &&
      row.secondaryBtn.textContent !== item.secondaryActionLabel
    ) {
      row.secondaryBtn.textContent = item.secondaryActionLabel!;
    }

    const showClose = Boolean(item.dismissActionId);
    row.closeBtn.hidden = !showClose;
    row.actionsWrap.hidden = !showAction && !showSecondary;
  }

  private patchStackCard(
    h: StackHandles,
    card: Extract<PluginOverlayCard, { kind: "stack" }>,
  ) {
    if (card.header) {
      h.headerEl.hidden = false;
      h.headerTitleEl.textContent = card.header.title;
      h.headerBadgeEl.hidden = !card.header.badge;
      h.headerBadgeEl.textContent = card.header.badge ?? "";
    } else {
      h.headerEl.hidden = true;
    }

    const seen = new Set<string>();
    for (const item of card.items) {
      seen.add(item.id);
      let row = h.rows.get(item.id);
      if (!row) {
        row = this.createStackRow(h, item);
        h.rows.set(item.id, row);
      }
      this.patchStackRow(row, item);
    }

    for (const [id, row] of Array.from(h.rows.entries())) {
      if (!seen.has(id)) {
        row.el.remove();
        h.rows.delete(id);
      }
    }

    // Reorder existing DOM rows cleanly without remounting
    let cursor: ChildNode | null = h.listEl.firstChild;
    for (const item of card.items) {
      const row = h.rows.get(item.id);
      if (!row) continue;
      if (row.el !== cursor) {
        h.listEl.insertBefore(row.el, cursor);
      } else {
        cursor = cursor.nextSibling;
      }
    }

    if (card.overflowCount && card.overflowCount > 0) {
      h.overflowEl.hidden = false;
      const text = `另有 ${card.overflowCount} 个进行中的任务`;
      if (h.overflowEl.textContent !== text) h.overflowEl.textContent = text;
    } else {
      h.overflowEl.hidden = true;
    }
  }

  private createPillCard(
    card: Extract<PluginOverlayCard, { kind: "pill" }>,
  ): PillHandles {
    const el = document.createElement("div");
    el.className = "po-card po-card-enter po-pill";
    stopBubble(el);

    const iconEl = document.createElement("span");
    iconEl.className = "po-pill-icon";

    const textWrap = document.createElement("div");
    textWrap.className = "po-pill-text";

    const titleEl = document.createElement("span");
    titleEl.className = "po-pill-title";
    const subEl = document.createElement("span");
    subEl.className = "po-pill-sub";
    textWrap.append(titleEl, subEl);

    const actionsWrap = document.createElement("div");
    actionsWrap.className = "po-item-actions";

    const actionBtn = document.createElement("button");
    actionBtn.type = "button";
    actionBtn.className = "po-mini-btn";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "po-close-btn";
    closeBtn.title = "收起";
    closeBtn.textContent = "×";

    actionsWrap.append(actionBtn);

    const handles: PillHandles = {
      kind: "pill",
      el,
      iconEl,
      lastIconId: "",
      titleEl,
      subEl,
      actionsWrap,
      actionBtn,
      closeBtn,
      actionId: card.actionId ?? null,
      dismissActionId: card.dismissActionId ?? null,
      pluginId: card.pluginId,
      slotId: card.slotId,
    };

    actionBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (handles.actionId) {
        this.callbacks.onAction(
          handles.pluginId,
          handles.slotId,
          handles.actionId,
        );
      }
    });

    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (handles.dismissActionId) {
        this.callbacks.onAction(
          handles.pluginId,
          handles.slotId,
          handles.dismissActionId,
        );
      }
    });

    el.append(iconEl, textWrap, actionsWrap, closeBtn);
    return handles;
  }

  private patchPillCard(
    h: PillHandles,
    card: Extract<PluginOverlayCard, { kind: "pill" }>,
  ) {
    const tone = card.tone ?? "neutral";
    h.el.classList.remove(
      "tone-neutral",
      "tone-active",
      "tone-warn",
      "tone-success",
      "tone-error",
    );
    h.el.classList.add(`tone-${tone}`);

    const iconId = resolveCardIconId(card.pluginIcon, card.pluginId);
    h.el.dataset.theme = iconId;
    if (h.lastIconId !== iconId) {
      h.lastIconId = iconId;
      h.iconEl.innerHTML = QUICK_ICONS[iconId] ?? QUICK_ICONS.sparkles;
    }

    if (h.titleEl.textContent !== card.title) h.titleEl.textContent = card.title;
    if (card.subtitle) {
      h.subEl.hidden = false;
      if (h.subEl.textContent !== card.subtitle) {
        h.subEl.textContent = card.subtitle;
      }
    } else {
      h.subEl.hidden = true;
    }

    h.actionId = card.actionId ?? null;
    h.dismissActionId = card.dismissActionId ?? null;

    const showAction = Boolean(card.actionLabel && card.actionId);
    h.actionBtn.hidden = !showAction;
    if (showAction && h.actionBtn.textContent !== card.actionLabel) {
      h.actionBtn.textContent = card.actionLabel!;
    }
    h.actionsWrap.hidden = !showAction;

    h.closeBtn.hidden = !card.dismissActionId;
  }

  destroy() {
    if (this.quickTrayClosingTimer !== null) {
      window.clearTimeout(this.quickTrayClosingTimer);
      this.quickTrayClosingTimer = null;
    }
    if (this.measureRaf) {
      cancelAnimationFrame(this.measureRaf);
      this.measureRaf = 0;
    }
    for (const off of this.cleanupListeners) off();
    this.cleanupListeners = [];
    this.resizeObserver?.disconnect();
    this.mounted.clear();
    this.root.remove();
  }
}
