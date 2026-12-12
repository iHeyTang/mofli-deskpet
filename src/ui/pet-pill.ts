const PILL_ICONS = {
  settings: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="2.4"/><path d="M8 1.8v1.5M8 12.7v1.5M1.8 8h1.5M12.7 8h1.5M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1"/></svg>`,
  moon: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12.8 9.8A5.2 5.2 0 1 1 6.2 3.2a4.1 4.1 0 0 0 6.6 6.6Z"/></svg>`,
  sun: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="2.8"/><path d="M8 2v1.3M8 12.7V14M2 8h1.3M12.7 8H14M3.8 3.8l.9.9M11.3 11.3l.9.9M12.2 3.8l-.9.9M4.7 11.3l-.9.9"/></svg>`,
  unlock: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="7.2" width="9" height="6.3" rx="1.8"/><path d="M5.5 7.2V5.3a2.5 2.5 0 0 1 4.8-.9"/></svg>`,
  lock: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="7.2" width="9" height="6.3" rx="1.8"/><path d="M5.5 7.2V5.3a2.5 2.5 0 0 1 5 0v1.9"/></svg>`,
  keyboard: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="1.8" y="3.8" width="12.4" height="8.4" rx="2"/><path d="M4.4 6.5h.6M7 6.5h.6M9.6 6.5h.6M11.6 6.5h.2M4.4 9.3h7.2"/></svg>`,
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
  onSleepToggle(): void;
  onToggleClickThrough(): void;
  onSimulateKeyBurst(): void;
  onOpenUpdate(): void;
  onDismissUpdate(version: string): void;
  onDismissBuddy?: () => void;
}

/**
 * Lightweight centered hover pill, subtle update badge, and toast for the pocket desktop pet window.
 * Settings itself lives in a dedicated standalone Workshop window.
 */
export class PetHoverPill {
  readonly root: HTMLDivElement;
  private settingsBtn: HTMLButtonElement;
  private sleepBtn: HTMLButtonElement;
  private lockBtn: HTMLButtonElement;
  private updateBadge: HTMLDivElement;
  private updateBadgeText: HTMLSpanElement;
  private statusToast: HTMLDivElement;
  private toastTimer: number | null = null;
  private availableVersion: string | null = null;
  private callbacks: PetPillCallbacks;

  constructor(
    parent: HTMLElement,
    isTauri: boolean,
    callbacks: PetPillCallbacks,
    isBuddy = false,
  ) {
    this.callbacks = callbacks;
    this.root = document.createElement("div");
    this.root.className = "desk-ui-root";
    this.root.setAttribute("data-ui-interactive", "true");

    const pill = document.createElement("div");
    pill.className = "hover-pill";
    pill.setAttribute("data-ui-interactive", "true");

    this.settingsBtn = this.makeBtn("settings", "设置", () =>
      callbacks.onOpenSettings(),
    );
    this.sleepBtn = this.makeBtn("moon", "打盹", () =>
      callbacks.onSleepToggle(),
    );
    this.lockBtn = this.makeBtn("unlock", "穿透", () =>
      callbacks.onToggleClickThrough(),
    );

    pill.append(this.settingsBtn, this.sleepBtn);
    if (isBuddy && callbacks.onDismissBuddy) {
      const dismissBtn = this.makeBtn("close", "送回", () =>
        callbacks.onDismissBuddy?.(),
      );
      dismissBtn.classList.add("pill-btn-danger");
      pill.append(dismissBtn);
    } else if (isTauri) {
      pill.append(this.lockBtn);
    } else {
      pill.append(
        this.makeBtn("keyboard", "试打字", () => callbacks.onSimulateKeyBurst()),
      );
    }

    // Subtle clickable update badge at bottom edge when a new release is detected automatically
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

    this.root.append(pill, this.updateBadge, this.statusToast);
    parent.append(this.root);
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
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      onClick();
    });
    return btn;
  }

  private setBtnContent(btn: HTMLButtonElement, icon: PillIcon, label: string) {
    const iconSpan = btn.querySelector(".ui-icon");
    const textSpan = btn.querySelector("span:last-child");
    if (iconSpan) iconSpan.innerHTML = PILL_ICONS[icon];
    if (textSpan) textSpan.textContent = label;
  }

  setMode(mode: string) {
    this.setBtnContent(
      this.sleepBtn,
      mode === "sleeping" ? "sun" : "moon",
      mode === "sleeping" ? "唤醒" : "打盹",
    );
  }

  setClickThrough(enabled: boolean) {
    this.setBtnContent(
      this.lockBtn,
      enabled ? "lock" : "unlock",
      enabled ? "已穿透" : "穿透",
    );
  }

  setAvailableUpdate(version: string | null, mode: "auto" | "manual" = "manual") {
    this.availableVersion = version;
    this.settingsBtn.classList.toggle("has-update", Boolean(version));
    if (!version) {
      this.updateBadge.hidden = true;
      return;
    }
    this.updateBadgeText.textContent =
      mode === "auto" ? `新版本 v${version} · 更新` : `新版本 v${version} · 下载`;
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
