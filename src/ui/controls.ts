import type { BodyMaterial } from "@mofli/grove/rigs/bloub";
import type { DeskSnapshot } from "../desk/input-state.js";
import {
  FLUFFY_CAT_PRESETS,
  MATERIAL_OPTIONS,
  QUICK_ACCESSORIES,
  resolveExclusiveAttachments,
} from "../pet/presets.js";
import type {
  AppMetaInfo,
  DeskSettings,
  InputPermissionStatus,
  UpdateState,
} from "../types.js";

export interface ControlsCallbacks {
  onChange(next: DeskSettings): void;
  onImportJson(text: string): void;
  onClearCustom(): void;
  onRequestPermission(): void;
  onOpenSettings(): void;
  onCheckUpdate(): void;
  onInstallUpdate(): void;
  onSleepToggle(): void;
  onPetDemo(): void;
  onSimulateKeyBurst(): void;
  onDrawerToggle?(open: boolean): void;
}

type SettingsTab = "appearance" | "desk" | "prefs";

const ICONS = {
  settings: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="2.4"/><path d="M8 1.8v1.5M8 12.7v1.5M1.8 8h1.5M12.7 8h1.5M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1"/></svg>`,
  moon: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12.8 9.8A5.2 5.2 0 1 1 6.2 3.2a4.1 4.1 0 0 0 6.6 6.6Z"/></svg>`,
  sun: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="2.8"/><path d="M8 2v1.3M8 12.7V14M2 8h1.3M12.7 8H14M3.8 3.8l.9.9M11.3 11.3l.9.9M12.2 3.8l-.9.9M4.7 11.3l-.9.9"/></svg>`,
  unlock: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="7.2" width="9" height="6.3" rx="1.8"/><path d="M5.5 7.2V5.3a2.5 2.5 0 0 1 4.8-.9"/></svg>`,
  lock: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="7.2" width="9" height="6.3" rx="1.8"/><path d="M5.5 7.2V5.3a2.5 2.5 0 0 1 5 0v1.9"/></svg>`,
  keyboard: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="1.8" y="3.8" width="12.4" height="8.4" rx="2"/><path d="M4.4 6.5h.6M7 6.5h.6M9.6 6.5h.6M11.6 6.5h.2M4.4 9.3h7.2"/></svg>`,
  mouse: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="2" width="7" height="12" rx="3.5"/><path d="M8 2v4.5M4.6 6.5h6.8"/></svg>`,
  paw: `<svg viewBox="0 0 16 16" fill="currentColor"><ellipse cx="8" cy="10.4" rx="3.3" ry="2.5"/><circle cx="4.3" cy="6.6" r="1.3"/><circle cx="6.7" cy="4.7" r="1.35"/><circle cx="9.3" cy="4.7" r="1.35"/><circle cx="11.7" cy="6.6" r="1.3"/></svg>`,
  type: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2.4" y="2.6" width="11.2" height="10.8" rx="2.4"/><path d="M5.6 5.8h4.8M8 5.8v4.8"/></svg>`,
  desk: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6.5h12M3.2 6.5v5.5M12.8 6.5v5.5"/></svg>`,
  eye: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1.8 8s2.3-3.8 6.2-3.8S14.2 8 14.2 8s-2.3 3.8-6.2 3.8S1.8 8 1.8 8Z"/><circle cx="8" cy="8" r="1.6"/></svg>`,
  upload: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 10.5V3.2M5.2 5.8 8 3l2.8 2.8M2.8 11.2v1.2A1.2 1.2 0 0 0 4 13.6h8a1.2 1.2 0 0 0 1.2-1.2v-1.2"/></svg>`,
  heart: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 13.3S2.6 9.8 2.6 5.9a3 3 0 0 1 5.4-1.8 3 3 0 0 1 5.4 1.8c0 3.9-5.4 7.4-5.4 7.4Z"/></svg>`,
  close: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6"/></svg>`,
  palette: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2a6 6 0 1 0 0 12h1.2a1.6 1.6 0 0 0 1.1-2.7 1.5 1.5 0 0 1 1-2.5H12a2 2 0 0 0 2-2A4.8 4.8 0 0 0 8 2Z"/><circle cx="5.4" cy="6.6" r=".7" fill="currentColor"/><circle cx="8" cy="4.8" r=".7" fill="currentColor"/><circle cx="10.6" cy="6.2" r=".7" fill="currentColor"/></svg>`,
  sliders: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/><circle cx="5.5" cy="4.5" r="1.4" fill="var(--paper)"/><circle cx="10.5" cy="8" r="1.4" fill="var(--paper)"/><circle cx="6.8" cy="11.5" r="1.4" fill="var(--paper)"/></svg>`,
} as const;

type IconName = keyof typeof ICONS;

function makeIcon(name: IconName): HTMLSpanElement {
  const span = document.createElement("span");
  span.className = "ui-icon";
  span.innerHTML = ICONS[name];
  return span;
}

/**
 * Sleek macOS-native frosted paper workshop popover paired with a live cat stage above.
 * Hover bar uses crisp monochrome SVG icons; settings card splits into 3 uncluttered tabs:
 * 外观 (Appearance) · 键鼠 (Desk & Keys) · 偏好 (Behavior & Privacy).
 */
export class DeskControlsUI {
  readonly root: HTMLDivElement;
  private shell: HTMLElement;
  private pill: HTMLDivElement;
  private drawer: HTMLDivElement;
  private open = false;
  private activeTab: SettingsTab = "appearance";
  private settings: DeskSettings;
  private permission: InputPermissionStatus | null = null;
  private appMeta: AppMetaInfo = { version: "0.1.0", updaterConfigured: false };
  private updateState: UpdateState = { kind: "idle" };
  private callbacks: ControlsCallbacks;
  private isTauri: boolean;

  private statsPill!: HTMLSpanElement;
  private permBox!: HTMLDivElement;
  private updateBox!: HTMLDivElement;
  private statusToast!: HTMLDivElement;
  private fileInput!: HTMLInputElement;
  private colorInput!: HTMLInputElement;
  private sleepBtn!: HTMLButtonElement;
  private lockBtn!: HTMLButtonElement;
  private tabButtons = new Map<SettingsTab, HTMLButtonElement>();
  private tabPanels = new Map<SettingsTab, HTMLDivElement>();

  constructor(
    parent: HTMLElement,
    initialSettings: DeskSettings,
    isTauri: boolean,
    callbacks: ControlsCallbacks,
  ) {
    this.shell = parent;
    this.settings = structuredClone(initialSettings);
    this.isTauri = isTauri;
    this.callbacks = callbacks;

    this.root = document.createElement("div");
    this.root.className = "desk-ui-root";
    this.root.setAttribute("data-ui-interactive", "true");

    // Compact centered hover pill (clean SVG icons, zero emoji clutter)
    this.pill = document.createElement("div");
    this.pill.className = "hover-pill";
    this.pill.setAttribute("data-ui-interactive", "true");

    const settingsBtn = this.makePillButton("settings", "设置", () =>
      this.toggle(),
    );
    this.sleepBtn = this.makePillButton("moon", "打盹", () =>
      this.callbacks.onSleepToggle(),
    );
    this.lockBtn = this.makePillButton("unlock", "穿透", () => {
      this.emit({
        ...this.settings,
        clickThrough: !this.settings.clickThrough,
      });
    });

    this.pill.append(settingsBtn, this.sleepBtn);
    if (this.isTauri) {
      this.pill.append(this.lockBtn);
    } else {
      const burstBtn = this.makePillButton("keyboard", "试打字", () =>
        this.callbacks.onSimulateKeyBurst(),
      );
      this.pill.append(burstBtn);
    }

    this.drawer = document.createElement("div");
    this.drawer.className = "settings-drawer";
    this.drawer.setAttribute("data-ui-interactive", "true");
    this.drawer.hidden = true;

    this.statusToast = document.createElement("div");
    this.statusToast.className = "status-toast";
    this.statusToast.hidden = true;

    this.fileInput = document.createElement("input");
    this.fileInput.type = "file";
    this.fileInput.accept = "application/json,.json";
    this.fileInput.hidden = true;
    this.fileInput.addEventListener("change", async () => {
      const file = this.fileInput.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        this.callbacks.onImportJson(text);
        this.showToast(`已导入：${file.name}`);
      } catch (err) {
        this.showToast(
          `导入失败：${err instanceof Error ? err.message : "无效配置"}`,
        );
      } finally {
        this.fileInput.value = "";
      }
    });

    this.colorInput = document.createElement("input");
    this.colorInput.type = "color";
    this.colorInput.hidden = true;
    this.colorInput.addEventListener("input", () => {
      this.emit({
        ...this.settings,
        customConfig: null,
        bodyColor: this.colorInput.value,
      });
    });

    // Close drawer cleanly on Escape key
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this.open) {
        this.toggle(false);
      }
    });

    this.buildDrawer();
    this.root.append(
      this.pill,
      this.drawer,
      this.statusToast,
      this.fileInput,
      this.colorInput,
    );
    parent.append(this.root);
  }

  private makePillButton(
    icon: IconName,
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

  private setPillContent(btn: HTMLButtonElement, icon: IconName, label: string) {
    const iconSpan = btn.querySelector(".ui-icon");
    const textSpan = btn.querySelector("span:last-child");
    if (iconSpan) iconSpan.innerHTML = ICONS[icon];
    if (textSpan) textSpan.textContent = label;
  }

  private emit(next: DeskSettings) {
    this.settings = structuredClone(next);
    this.syncDrawerState();
    this.callbacks.onChange(this.settings);
  }

  setSettings(next: DeskSettings) {
    this.settings = structuredClone(next);
    this.syncDrawerState();
  }

  setPermission(status: InputPermissionStatus) {
    this.permission = status;
    this.renderPermissionBox();
  }

  setAppMeta(meta: AppMetaInfo) {
    this.appMeta = meta;
    this.renderUpdateBox();
  }

  setUpdateState(state: UpdateState) {
    this.updateState = state;
    this.renderUpdateBox();
  }

  openTab(tab: SettingsTab) {
    this.setTab(tab);
    this.toggle(true);
  }

  updateTelemetry(snapshot: DeskSnapshot, mode: string) {
    if (this.statsPill) {
      const modeText =
        mode === "sleeping"
          ? "打盹"
          : mode === "typing-fast"
            ? "疾走"
            : mode === "celebrate"
              ? "开心"
              : "值班";
      this.statsPill.textContent = `${modeText} · ${snapshot.kpm} 键/分 · ${snapshot.sessionKeyCount}键`;
    }
    this.setPillContent(
      this.sleepBtn,
      mode === "sleeping" ? "sun" : "moon",
      mode === "sleeping" ? "唤醒" : "打盹",
    );
  }

  toggle(force?: boolean) {
    const next = force !== undefined ? force : !this.open;
    if (next === this.open) return;
    this.open = next;
    this.drawer.hidden = !this.open;
    this.root.classList.toggle("drawer-open", this.open);
    this.shell.classList.toggle("drawer-open", this.open);
    if (this.open) this.syncDrawerState();
    this.callbacks.onDrawerToggle?.(this.open);
  }

  isOpen() {
    return this.open;
  }

  showToast(message: string) {
    this.statusToast.textContent = message;
    this.statusToast.hidden = false;
    window.setTimeout(() => {
      this.statusToast.hidden = true;
    }, 2600);
  }

  private setTab(tab: SettingsTab) {
    this.activeTab = tab;
    for (const [id, btn] of this.tabButtons) {
      btn.classList.toggle("active", id === tab);
    }
    for (const [id, panel] of this.tabPanels) {
      panel.hidden = id !== tab;
    }
  }

  private buildDrawer() {
    this.drawer.innerHTML = "";
    this.tabButtons.clear();
    this.tabPanels.clear();

    // Header: Title + compact telemetry badge + close button
    const header = document.createElement("div");
    header.className = "drawer-header";

    const brand = document.createElement("div");
    brand.className = "drawer-brand";
    const title = document.createElement("span");
    title.className = "drawer-title";
    title.textContent = "Mofli 桌宠";
    this.statsPill = document.createElement("span");
    this.statsPill.className = "drawer-stats-pill";
    this.statsPill.textContent = "值班 · 0 键/分";
    brand.append(title, this.statsPill);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "icon-close-btn";
    closeBtn.setAttribute("aria-label", "关闭设置");
    closeBtn.append(makeIcon("close"));
    closeBtn.addEventListener("click", () => this.toggle(false));

    header.append(brand, closeBtn);

    // Segmented 3-tab bar
    const tabBar = document.createElement("div");
    tabBar.className = "segmented-tabs";
    const tabs: { id: SettingsTab; icon: IconName; label: string }[] = [
      { id: "appearance", icon: "palette", label: "外观" },
      { id: "desk", icon: "keyboard", label: "键鼠" },
      { id: "prefs", icon: "sliders", label: "偏好" },
    ];
    for (const t of tabs) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "seg-tab";
      const label = document.createElement("span");
      label.textContent = t.label;
      btn.append(makeIcon(t.icon), label);
      btn.addEventListener("click", () => this.setTab(t.id));
      this.tabButtons.set(t.id, btn);
      tabBar.append(btn);
    }

    const body = document.createElement("div");
    body.className = "drawer-body";

    const appearancePanel = this.buildAppearanceTab();
    const deskPanel = this.buildDeskTab();
    const prefsPanel = this.buildPrefsTab();

    this.tabPanels.set("appearance", appearancePanel);
    this.tabPanels.set("desk", deskPanel);
    this.tabPanels.set("prefs", prefsPanel);

    body.append(appearancePanel, deskPanel, prefsPanel);
    this.drawer.append(header, tabBar, body);

    this.setTab(this.activeTab);
    this.syncDrawerState();
    this.renderPermissionBox();
    this.renderUpdateBox();
  }

  private buildAppearanceTab(): HTMLDivElement {
    const panel = document.createElement("div");
    panel.className = "tab-panel";

    // Coat presets + custom color swatch
    const presetHeader = this.sectionHead("毛色预设");
    const customColorBtn = document.createElement("button");
    customColorBtn.type = "button";
    customColorBtn.className = "mini-link-btn";
    customColorBtn.textContent = "自选毛色";
    customColorBtn.addEventListener("click", () => {
      this.colorInput.value = this.settings.bodyColor;
      this.colorInput.click();
    });
    presetHeader.append(customColorBtn);
    panel.append(presetHeader);

    const presetGrid = document.createElement("div");
    presetGrid.className = "preset-grid";
    for (const preset of FLUFFY_CAT_PRESETS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "preset-card";
      btn.dataset.presetId = preset.id;

      const dot = document.createElement("span");
      dot.className = "fur-swatch";
      dot.style.background = `radial-gradient(circle at 35% 30%, color-mix(in srgb, ${preset.bodyColor} 72%, white), ${preset.bodyColor})`;
      const name = document.createElement("span");
      name.className = "preset-name";
      name.textContent = preset.name;
      btn.append(dot, name);

      btn.addEventListener("click", () => {
        this.emit({
          ...this.settings,
          customConfig: null,
          presetId: preset.id,
          bodyColor: preset.bodyColor,
          material: preset.material,
          attachments: [...preset.attachments],
        });
      });
      presetGrid.append(btn);
    }
    panel.append(presetGrid);

    // Material segmented strip
    panel.append(this.sectionHead("表面质感"));
    const matBar = document.createElement("div");
    matBar.className = "material-bar";
    for (const mat of MATERIAL_OPTIONS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mat-pill";
      btn.dataset.material = mat.id;
      btn.textContent = mat.label;
      btn.addEventListener("click", () => {
        this.emit({
          ...this.settings,
          customConfig: null,
          material: mat.id as BodyMaterial,
        });
      });
      matBar.append(btn);
    }
    panel.append(matBar);

    // Grove accessories
    panel.append(this.sectionHead("饰品搭配"));
    const accGrid = document.createElement("div");
    accGrid.className = "acc-grid";
    for (const acc of QUICK_ACCESSORIES) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "acc-chip";
      btn.dataset.accId = acc.id;
      btn.textContent = acc.label;
      btn.addEventListener("click", () => {
        const exists = this.settings.attachments.includes(acc.id);
        const nextList = exists
          ? this.settings.attachments.filter((id) => id !== acc.id)
          : resolveExclusiveAttachments([...this.settings.attachments, acc.id]);
        this.emit({
          ...this.settings,
          customConfig: null,
          attachments: nextList,
        });
      });
      accGrid.append(btn);
    }
    panel.append(accGrid);

    // Bottom quick actions: Import Studio JSON + Pet Head + Reset custom
    const footerRow = document.createElement("div");
    footerRow.className = "footer-actions";

    const importBtn = document.createElement("button");
    importBtn.type = "button";
    importBtn.className = "action-btn primary";
    importBtn.append(makeIcon("upload"), document.createTextNode("导入 Studio JSON"));
    importBtn.addEventListener("click", () => this.fileInput.click());

    const petBtn = document.createElement("button");
    petBtn.type = "button";
    petBtn.className = "action-btn subtle";
    petBtn.append(makeIcon("heart"), document.createTextNode("摸摸头"));
    petBtn.addEventListener("click", () => this.callbacks.onPetDemo());

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "action-btn subtle";
    clearBtn.dataset.clearCustom = "true";
    clearBtn.textContent = "恢复默认猫";
    clearBtn.addEventListener("click", () => {
      this.callbacks.onClearCustom();
      this.showToast("已恢复毛绒猫");
    });

    footerRow.append(importBtn, petBtn, clearBtn);
    panel.append(footerRow);

    return panel;
  }

  private buildDeskTab(): HTMLDivElement {
    const panel = document.createElement("div");
    panel.className = "tab-panel";

    // Put floating keycap scale right at top so it's immediately accessible alongside switches
    panel.append(this.sectionHead("漂浮键帽尺寸"));
    const sliderCard = document.createElement("div");
    sliderCard.className = "group-card padded";
    sliderCard.append(
      this.makeRangeRow(
        "缩放比例",
        "floatingKeyScale",
        0,
        1.8,
        0.05,
        (v) => (v === 0 ? "关闭" : `${Math.round(v * 100)}%`),
      ),
    );
    const quickRow = document.createElement("div");
    quickRow.className = "quick-scale-row";
    for (const opt of [
      { label: "关闭", val: 0 },
      { label: "小巧 75%", val: 0.75 },
      { label: "标准 100%", val: 1 },
      { label: "清晰 135%", val: 1.35 },
    ]) {
      const qBtn = document.createElement("button");
      qBtn.type = "button";
      qBtn.className = "quick-chip";
      qBtn.dataset.quickKeyScale = String(opt.val);
      qBtn.textContent = opt.label;
      qBtn.addEventListener("click", () => {
        this.emit({ ...this.settings, floatingKeyScale: opt.val });
      });
      quickRow.append(qBtn);
    }
    sliderCard.append(quickRow);
    panel.append(sliderCard);

    panel.append(this.sectionHead("桌搭组件"));
    const card = document.createElement("div");
    card.className = "group-card";

    const switches: {
      key:
        | "showKeyboard"
        | "showMouse"
        | "showPaws"
        | "showKeyLabels"
        | "showDeskEdge";
      icon: IconName;
      title: string;
      desc: string;
    }[] = [
      {
        key: "showKeyboard",
        icon: "keyboard",
        title: "机械键盘",
        desc: "单键深按与垫片微弹反馈",
      },
      {
        key: "showMouse",
        icon: "mouse",
        title: "无线鼠标与鼠垫",
        desc: "滑移追踪、点击水波纹与滚轮",
      },
      {
        key: "showPaws",
        icon: "paw",
        title: "毛绒肉垫猫爪",
        desc: "自动同步毛色与键鼠切换",
      },
      {
        key: "showKeyLabels",
        icon: "type",
        title: "漂浮键帽字母",
        desc: "关闭则仅显示隐私圆点",
      },
      {
        key: "showDeskEdge",
        icon: "desk",
        title: "桌面边缘",
        desc: "承托键鼠的极简桌沿",
      },
    ];

    for (const sw of switches) {
      card.append(this.makeSwitchRow(sw.icon, sw.title, sw.desc, sw.key));
    }
    panel.append(card);

    return panel;
  }

  private buildPrefsTab(): HTMLDivElement {
    const panel = document.createElement("div");
    panel.className = "tab-panel";

    // Size & Behavior card
    panel.append(this.sectionHead("尺寸与视线"));
    const sizeCard = document.createElement("div");
    sizeCard.className = "group-card padded";
    sizeCard.append(
      this.makeRangeRow(
        "桌宠尺寸",
        "scale",
        0.65,
        1.8,
        0.05,
        (v) => `${Math.round(v * 100)}%`,
      ),
    );

    const scalePresets = document.createElement("div");
    scalePresets.className = "quick-scale-row";
    for (const opt of [
      { label: "迷你 75%", val: 0.75 },
      { label: "标准 100%", val: 1 },
      { label: "稍大 130%", val: 1.3 },
    ]) {
      const qBtn = document.createElement("button");
      qBtn.type = "button";
      qBtn.className = "quick-chip";
      qBtn.dataset.quickPetScale = String(opt.val);
      qBtn.textContent = opt.label;
      qBtn.addEventListener("click", () => {
        this.emit({ ...this.settings, scale: opt.val });
      });
      scalePresets.append(qBtn);
    }
    sizeCard.append(scalePresets);
    panel.append(sizeCard);

    const gazeCard = document.createElement("div");
    gazeCard.className = "group-card";
    gazeCard.append(
      this.makeSwitchRow(
        "eye",
        "跟随全局鼠标视线",
        "眼睛与小脑袋随光标轻轻转动",
        "trackGaze",
      ),
    );
    const sleepWrap = document.createElement("div");
    sleepWrap.className = "row-slider-pad";
    sleepWrap.append(
      this.makeRangeRow(
        "无操作自动打盹",
        "idleSleepSeconds",
        0,
        300,
        15,
        (v) => (v === 0 ? "不自动打盹" : `${v} 秒后`),
      ),
    );
    gazeCard.append(sleepWrap);
    panel.append(gazeCard);

    // Permission & Privacy status
    panel.append(this.sectionHead("全局监听与隐私"));
    this.permBox = document.createElement("div");
    this.permBox.className = "perm-card";
    panel.append(this.permBox);

    // Version & Auto-updater card
    panel.append(this.sectionHead("版本与更新"));
    this.updateBox = document.createElement("div");
    this.updateBox.className = "update-card";
    panel.append(this.updateBox);

    return panel;
  }

  private sectionHead(text: string): HTMLDivElement {
    const row = document.createElement("div");
    row.className = "section-head";
    const span = document.createElement("span");
    span.textContent = text;
    row.append(span);
    return row;
  }

  private makeSwitchRow(
    icon: IconName,
    title: string,
    desc: string,
    key:
      | "showKeyboard"
      | "showMouse"
      | "showPaws"
      | "showKeyLabels"
      | "showDeskEdge"
      | "trackGaze",
  ): HTMLLabelElement {
    const row = document.createElement("label");
    row.className = "switch-row";

    const left = document.createElement("div");
    left.className = "switch-meta";
    const iconBox = document.createElement("span");
    iconBox.className = "switch-icon-box";
    iconBox.append(makeIcon(icon));

    const texts = document.createElement("div");
    texts.className = "switch-texts";
    const t = document.createElement("span");
    t.className = "switch-title";
    t.textContent = title;
    const d = document.createElement("span");
    d.className = "switch-desc";
    d.textContent = desc;
    texts.append(t, d);
    left.append(iconBox, texts);

    const toggleWrap = document.createElement("span");
    toggleWrap.className = "ios-switch";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.dataset.switchKey = key;
    input.addEventListener("change", () => {
      this.emit({ ...this.settings, [key]: input.checked });
    });
    const track = document.createElement("span");
    track.className = "ios-track";
    toggleWrap.append(input, track);

    row.append(left, toggleWrap);
    return row;
  }

  private makeRangeRow(
    label: string,
    key: "scale" | "floatingKeyScale" | "idleSleepSeconds",
    min: number,
    max: number,
    step: number,
    format: (v: number) => string,
  ): HTMLDivElement {
    const wrap = document.createElement("div");
    wrap.className = "range-row";
    const top = document.createElement("div");
    top.className = "range-head";
    const name = document.createElement("span");
    name.className = "range-label";
    name.textContent = label;
    const val = document.createElement("span");
    val.className = "range-val";
    val.dataset.rangeVal = key;
    top.append(name, val);

    const input = document.createElement("input");
    input.type = "range";
    input.className = "craft-range";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.dataset.rangeKey = key;
    input.addEventListener("input", () => {
      const num = Number(input.value);
      val.textContent = format(num);
      const pct = ((num - min) / Math.max(1e-6, max - min)) * 100;
      input.style.setProperty("--fill-pct", `${pct.toFixed(1)}%`);
      this.emit({ ...this.settings, [key]: num });
    });
    wrap.append(top, input);
    return wrap;
  }

  private updateRangeEl(
    key: "scale" | "floatingKeyScale" | "idleSleepSeconds",
    value: number,
    text: string,
  ) {
    const input = this.drawer.querySelector<HTMLInputElement>(
      `[data-range-key="${key}"]`,
    );
    const val = this.drawer.querySelector<HTMLSpanElement>(
      `[data-range-val="${key}"]`,
    );
    if (input) {
      input.value = String(value);
      const min = Number(input.min);
      const max = Number(input.max);
      const pct = ((value - min) / Math.max(1e-6, max - min)) * 100;
      input.style.setProperty("--fill-pct", `${pct.toFixed(1)}%`);
    }
    if (val) val.textContent = text;
  }

  private syncDrawerState() {
    this.drawer
      .querySelectorAll<HTMLInputElement>("[data-switch-key]")
      .forEach((input) => {
        const key = input.dataset.switchKey as
          | "showKeyboard"
          | "showMouse"
          | "showPaws"
          | "showKeyLabels"
          | "showDeskEdge"
          | "trackGaze";
        input.checked = Boolean(this.settings[key]);
      });

    this.drawer
      .querySelectorAll<HTMLButtonElement>("[data-preset-id]")
      .forEach((btn) => {
        btn.classList.toggle(
          "active",
          !this.settings.customConfig &&
            btn.dataset.presetId === this.settings.presetId,
        );
      });

    this.drawer
      .querySelectorAll<HTMLButtonElement>("[data-material]")
      .forEach((btn) => {
        btn.classList.toggle(
          "active",
          !this.settings.customConfig &&
            btn.dataset.material === this.settings.material,
        );
      });

    this.drawer
      .querySelectorAll<HTMLButtonElement>("[data-acc-id]")
      .forEach((btn) => {
        const id = btn.dataset.accId!;
        btn.classList.toggle(
          "active",
          !this.settings.customConfig && this.settings.attachments.includes(id),
        );
      });

    this.drawer
      .querySelectorAll<HTMLButtonElement>("[data-quick-key-scale]")
      .forEach((btn) => {
        btn.classList.toggle(
          "active",
          Math.abs(
            Number(btn.dataset.quickKeyScale) - this.settings.floatingKeyScale,
          ) < 0.01,
        );
      });

    this.drawer
      .querySelectorAll<HTMLButtonElement>("[data-quick-pet-scale]")
      .forEach((btn) => {
        btn.classList.toggle(
          "active",
          Math.abs(Number(btn.dataset.quickPetScale) - this.settings.scale) <
            0.01,
        );
      });

    this.updateRangeEl(
      "scale",
      this.settings.scale,
      `${Math.round(this.settings.scale * 100)}%`,
    );
    this.updateRangeEl(
      "floatingKeyScale",
      this.settings.floatingKeyScale,
      this.settings.floatingKeyScale === 0
        ? "关闭"
        : `${Math.round(this.settings.floatingKeyScale * 100)}%`,
    );
    this.updateRangeEl(
      "idleSleepSeconds",
      this.settings.idleSleepSeconds,
      this.settings.idleSleepSeconds === 0
        ? "不自动打盹"
        : `${this.settings.idleSleepSeconds} 秒后`,
    );

    const clearBtn = this.drawer.querySelector<HTMLButtonElement>(
      "[data-clear-custom]",
    );
    if (clearBtn) {
      clearBtn.hidden = !this.settings.customConfig;
    }

    if (this.lockBtn) {
      this.setPillContent(
        this.lockBtn,
        this.settings.clickThrough ? "lock" : "unlock",
        this.settings.clickThrough ? "已穿透" : "穿透",
      );
    }
  }

  private renderPermissionBox() {
    if (!this.permBox) return;
    this.permBox.innerHTML = "";
    const p = this.permission;

    const top = document.createElement("div");
    top.className = "perm-top";
    const dot = document.createElement("span");
    dot.className = `perm-dot ${p?.granted ? "ok" : "warn"}`;
    const label = document.createElement("span");
    label.className = "perm-title";
    label.textContent = !p
      ? "正在检测权限..."
      : p.granted
        ? p.secureInputActive
          ? "安全输入保护中（已静默）"
          : "全局键鼠响应正常"
        : "等待 macOS 输入监控授权";
    top.append(dot, label);

    const note = document.createElement("div");
    note.className = "perm-note";
    note.textContent =
      p?.note ?? "仅映射按键物理区位与鼠标坐标，绝不记录输入文本或密码。";

    this.permBox.append(top, note);

    if (p && p.platform === "macos" && !p.granted) {
      const actions = document.createElement("div");
      actions.className = "footer-actions";
      const reqBtn = document.createElement("button");
      reqBtn.type = "button";
      reqBtn.className = "action-btn primary";
      reqBtn.textContent = "申请输入监控权限";
      reqBtn.addEventListener("click", () =>
        this.callbacks.onRequestPermission(),
      );
      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "action-btn subtle";
      openBtn.textContent = "打开系统设置";
      openBtn.addEventListener("click", () => this.callbacks.onOpenSettings());
      actions.append(reqBtn, openBtn);
      this.permBox.append(actions);
    }
  }

  private renderUpdateBox() {
    if (!this.updateBox) return;
    this.updateBox.innerHTML = "";

    const row = document.createElement("div");
    row.className = "update-row";

    const info = document.createElement("div");
    info.className = "update-info";
    const ver = document.createElement("span");
    ver.className = "update-version";
    ver.textContent = `Mofli Deskpet v${this.appMeta.version}`;

    const sub = document.createElement("span");
    sub.className = "update-sub";

    const st = this.updateState;
    if (st.kind === "checking") sub.textContent = "正在检查新版本...";
    else if (st.kind === "up-to-date") sub.textContent = "当前已是最新版本";
    else if (st.kind === "unconfigured")
      sub.textContent = "尚未配置更新公钥（发布后自动启用）";
    else if (st.kind === "available")
      sub.textContent = `发现新版本 v${st.version}`;
    else if (st.kind === "downloading")
      sub.textContent = `正在下载更新 ${st.progress}%...`;
    else if (st.kind === "error") sub.textContent = st.message;
    else
      sub.textContent = this.appMeta.updaterConfigured
        ? "支持自动检测与签名更新"
        : "本地开发版（配置签名公钥后开启自动更新）";

    info.append(ver, sub);
    row.append(info);

    if (st.kind === "available") {
      const installBtn = document.createElement("button");
      installBtn.type = "button";
      installBtn.className = "action-btn primary compact";
      installBtn.textContent = "立即更新";
      installBtn.addEventListener("click", () =>
        this.callbacks.onInstallUpdate(),
      );
      row.append(installBtn);
    } else if (st.kind !== "downloading") {
      const checkBtn = document.createElement("button");
      checkBtn.type = "button";
      checkBtn.className = "action-btn subtle compact";
      checkBtn.textContent = st.kind === "checking" ? "检查中..." : "检查更新";
      checkBtn.disabled = st.kind === "checking";
      checkBtn.addEventListener("click", () => this.callbacks.onCheckUpdate());
      row.append(checkBtn);
    }

    this.updateBox.append(row);
  }
}
