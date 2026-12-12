const PILL_ICONS = {
  settings: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="2.4"/><path d="M8 1.8v1.5M8 12.7v1.5M1.8 8h1.5M12.7 8h1.5M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1"/></svg>`,
  close: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6"/></svg>`,
} as const;

type PillIcon = keyof typeof PILL_ICONS;

function makeIcon(name: PillIcon): HTMLSpanElement {
  const span = document.createElement("span");
  span.className = "ui-icon";
  span.innerHTML = PILL_ICONS[name];
  return span;
}

export interface PetPillCallbacks {
  onOpenSettings(): void;
  onToggleQuickActions?: () => void;
  onSleepToggle(): void;
  onToggleClickThrough(): void;
  onSimulateKeyBurst(): void;
  onOpenUpdate(): void;
  onDismissUpdate(version: string): void;
  onDismissBuddy?: () => void;
}

/**
 * Minimal bottom-centered hover pill ("设置"), subtle update badge, and toast
 * for the pocket desktop pet window. Visibility is managed explicitly in JS
 * (pointerenter/leave + window blur + global cursor bounds check) so it never
 * gets stuck visible on macOS/Windows when another window opens and takes focus.
 */
export class PetHoverPill {
  readonly root: HTMLDivElement;
  private parentEl: HTMLElement;
  private pillEl: HTMLDivElement;
  private settingsBtn: HTMLButtonElement;
  private updateBadge: HTMLDivElement;
  private updateBadgeText: HTMLSpanElement;
  private statusToast: HTMLDivElement;
  private toastTimer: number | null = null;
  private availableVersion: string | null = null;
  private callbacks: PetPillCallbacks;
  private visible = false;
  private suppressHoverUntil = 0;
  private lastLocalPointerAt = 0;
  private lastGlobalCursor: { x: number; y: number } | null = null;

  constructor(
    parent: HTMLElement,
    _isTauri: boolean,
    callbacks: PetPillCallbacks,
    isBuddy = false,
  ) {
    this.parentEl = parent;
    this.callbacks = callbacks;
    this.root = document.createElement("div");
    this.root.className = "desk-ui-root";
    this.root.setAttribute("data-ui-interactive", "true");

    this.pillEl = document.createElement("div");
    this.pillEl.className = "hover-pill";
    this.pillEl.setAttribute("data-ui-interactive", "true");

    this.settingsBtn = this.makeBtn("settings", "设置", () => {
      this.hideImmediately(450);
      callbacks.onOpenSettings();
    });

    this.pillEl.append(this.settingsBtn);
    if (isBuddy && callbacks.onDismissBuddy) {
      const dismissBtn = this.makeBtn("close", "送回", () => {
        this.hideImmediately(450);
        callbacks.onDismissBuddy?.();
      });
      dismissBtn.classList.add("pill-btn-danger");
      this.pillEl.append(dismissBtn);
    }

    // Subtle clickable update badge when a new release is detected automatically
    this.updateBadge = document.createElement("div");
    this.updateBadge.className = "pet-update-badge";
    this.updateBadge.setAttribute("data-ui-interactive", "true");
    this.updateBadge.hidden = true;

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "pet-update-open";
    const dot = document.createElement("span");
    dot.className = "pet-update-dot";
    this.updateBadgeText = document.createElement("span");
    openBtn.append(dot, this.updateBadgeText);
    openBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.hideImmediately(450);
      this.callbacks.onOpenUpdate();
    });

    const dismissBtn = document.createElement("button");
    dismissBtn.type = "button";
    dismissBtn.className = "pet-update-dismiss";
    dismissBtn.title = "暂不提醒此版本";
    dismissBtn.textContent = "×";
    dismissBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const ver = this.availableVersion;
      this.setAvailableUpdate(null);
      if (ver) this.callbacks.onDismissUpdate(ver);
    });

    this.updateBadge.append(openBtn, dismissBtn);

    this.statusToast = document.createElement("div");
    this.statusToast.className = "status-toast";
    this.statusToast.hidden = true;

    this.root.append(this.pillEl, this.updateBadge, this.statusToast);
    parent.append(this.root);

    this.bindHoverLifecycle();
  }

  private bindHoverLifecycle() {
    const show = () => {
      this.lastLocalPointerAt = performance.now();
      if (Date.now() < this.suppressHoverUntil) return;
      this.setVisible(true);
    };
    const hide = () => {
      this.lastLocalPointerAt = 0;
      this.setVisible(false);
    };

    this.parentEl.addEventListener("pointerenter", show);
    this.parentEl.addEventListener("pointermove", show);
    this.parentEl.addEventListener("pointerleave", hide);

    window.addEventListener("blur", hide);
    window.addEventListener("mouseout", (e) => {
      if (!e.relatedTarget) hide();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) hide();
    });
  }

  private setVisible(next: boolean) {
    if (this.visible === next) return;
    this.visible = next;
    this.pillEl.classList.toggle("is-visible", next);
  }

  hideImmediately(suppressMs = 350) {
    this.suppressHoverUntil = Date.now() + suppressMs;
    this.setVisible(false);
  }

  /**
   * Called on global OS mouse_move events in Tauri so the hover pill hides reliably
   * even when another window (like Settings Workshop) steals focus and suppresses
   * WebKit's native pointerleave event.
   *
   * Never compares against window.screenX/screenY (which can disagree with macOS
   * CGEventGetLocation on frameless transparent WKWebViews and cause 60Hz flicker).
   * Instead, if the global cursor keeps moving while our own WebView has stopped
   * receiving local pointermove events for >220ms, the cursor is unambiguously outside.
   */
  checkGlobalCursor(cursorX?: number, cursorY?: number) {
    if (typeof cursorX !== "number" || typeof cursorY !== "number") return;
    const prev = this.lastGlobalCursor;
    this.lastGlobalCursor = { x: cursorX, y: cursorY };

    if (!this.visible) return;
    if (performance.now() - this.lastLocalPointerAt < 220) return;

    const movedPx = prev ? Math.hypot(cursorX - prev.x, cursorY - prev.y) : 0;
    if (movedPx >= 4) {
      this.setVisible(false);
    }
  }

  private makeBtn(
    icon: PillIcon,
    label: string,
    onClick: () => void,
  ): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pill-btn";
    const text = document.createElement("span");
    text.textContent = label;
    btn.append(makeIcon(icon), text);
    btn.addEventListener("pointerdown", (e) => e.stopPropagation());
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      onClick();
    });
    return btn;
  }

  setMode(_mode: string) {
    // Sleep toggle lives in tray / Workshop preferences to keep hover pill minimal
  }

  setClickThrough(_enabled: boolean) {
    // Click-through lock lives in tray / Workshop preferences
  }

  setQuickActionCount(_count: number) {
    // Quick actions open directly by double-clicking the pet so the bottom pill stays minimal ("设置")
  }

  setAvailableUpdate(
    version: string | null,
    mode: "auto" | "installer" | "manual" = "manual",
  ) {
    this.availableVersion = version;
    this.settingsBtn.classList.toggle("has-update", Boolean(version));
    if (!version) {
      this.updateBadge.hidden = true;
      return;
    }
    this.updateBadgeText.textContent =
      mode === "auto" || mode === "installer"
        ? `新版本 v${version} · 更新`
        : `新版本 v${version} · 下载`;
    this.updateBadge.hidden = false;
  }

  showToast(message: string) {
    this.statusToast.textContent = message;
    this.statusToast.hidden = false;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.statusToast.hidden = true;
      this.toastTimer = null;
    }, 2400);
  }
}
