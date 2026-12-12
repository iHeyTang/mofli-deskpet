import type { PropStateSpec } from "@mofli/core";
import type { BodyMaterial } from "@mofli/grove/rigs/bloub";
import {
  ACCESSORY_CATEGORIES,
  ALL_ACCESSORIES,
  BASE_SKIN_OPTIONS,
  BODY_COLOR_SWATCHES,
  DECLARATIVE_SHAPE_OPTIONS,
  DESK_PROP_OPTIONS,
  DESK_THEME_OPTIONS,
  EYE_STYLE_OPTIONS,
  FLUFFY_CAT_PRESETS,
  MATERIAL_OPTIONS,
  MOFLI_OFFICIAL_PRESETS,
  SHAPE_OPTIONS,
  applySavedPreset,
  deleteSavedPreset,
  getImportedSkinName,
  hasCustomImport,
  labelForPropState,
  matchDeclarativeShapeId,
  resolveExclusiveAttachments,
  suggestPresetName,
  upsertSavedPreset,
  type AccessoryCategoryId,
} from "../pet/presets.js";
import {
  getAccessoryThumbnailSvg,
  getPresetThumbnailSvg,
  getPropThumbnailSvg,
} from "../pet/thumbnails.js";
import {
  GITHUB_RELEASES_URL,
  OFFICIAL_DOWNLOAD_PAGE_URL,
} from "../bridge/updater.js";
import type {
  AppMetaInfo,
  CharacterPreset,
  DeskSettings,
  InputPermissionStatus,
  UpdateState,
} from "../types.js";

export type WorkshopTab = "appearance" | "desk" | "prefs";
type AppearanceSubTab = "presets" | "style" | "accessories";
type PresetGroupTab = "cat" | "mofli" | "saved";

export interface CrowdRosterItem {
  id: string;
  name: string;
  color: string;
  isPrimary: boolean;
}

export interface WorkshopCallbacks {
  onChange(next: DeskSettings): void;
  onImportJson(text: string): { customAttachmentCount?: number } | void;
  onClearCustom(): void;
  onRequestPermission(): void;
  onOpenSettings(): void;
  onToggleAutostart(enabled: boolean): Promise<boolean>;
  onDemoPrivacy(): void;
  onCheckUpdate(): void;
  onInstallUpdate(): void;
  onOpenDownloadPage(url: string): void;
  onSkipUpdateVersion(version: string): void;
  onPetDemo(): void;
  onPlayShow(): void;
  onTriggerPropState(stateId: string): void;
  onSelectPet?(petId: string): void;
  onAddBuddy?(): void;
  onRemoveBuddy?(petId: string): void;
  onCrowdGreet?(): void;
  onArrangeCrowd?(): void;
  onResetPosition(): void;
  onClose(): void;
  onStartDrag?(): void;
}

const ICONS = {
  keyboard: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="1.8" y="3.8" width="12.4" height="8.4" rx="2"/><path d="M4.4 6.5h.6M7 6.5h.6M9.6 6.5h.6M11.6 6.5h.2M4.4 9.3h7.2"/></svg>`,
  mouse: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="2" width="7" height="12" rx="3.5"/><path d="M8 2v4.5M4.6 6.5h6.8"/></svg>`,
  paw: `<svg viewBox="0 0 16 16" fill="currentColor"><ellipse cx="8" cy="10.4" rx="3.3" ry="2.5"/><circle cx="4.3" cy="6.6" r="1.3"/><circle cx="6.7" cy="4.7" r="1.35"/><circle cx="9.3" cy="4.7" r="1.35"/><circle cx="11.7" cy="6.6" r="1.3"/></svg>`,
  type: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2.4" y="2.6" width="11.2" height="10.8" rx="2.4"/><path d="M5.6 5.8h4.8M8 5.8v4.8"/></svg>`,
  desk: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6.5h12M3.2 6.5v5.5M12.8 6.5v5.5"/></svg>`,
  eye: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1.8 8s2.3-3.8 6.2-3.8S14.2 8 14.2 8s-2.3 3.8-6.2 3.8S1.8 8 1.8 8Z"/><circle cx="8" cy="8" r="1.6"/></svg>`,
  upload: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 10.5V3.2M5.2 5.8 8 3l2.8 2.8M2.8 11.2v1.2A1.2 1.2 0 0 0 4 13.6h8a1.2 1.2 0 0 0 1.2-1.2v-1.2"/></svg>`,
  bookmark: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2.6h8a1 1 0 0 1 1 1v10.2L8 10.7l-5 3.1V3.6a1 1 0 0 1 1-1Z"/></svg>`,
  heart: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 13.3S2.6 9.8 2.6 5.9a3 3 0 0 1 5.4-1.8 3 3 0 0 1 5.4 1.8c0 3.9-5.4 7.4-5.4 7.4Z"/></svg>`,
  close: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6"/></svg>`,
  palette: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2a6 6 0 1 0 0 12h1.2a1.6 1.6 0 0 0 1.1-2.7 1.5 1.5 0 0 1 1-2.5H12a2 2 0 0 0 2-2A4.8 4.8 0 0 0 8 2Z"/><circle cx="5.4" cy="6.6" r=".7" fill="currentColor"/><circle cx="8" cy="4.8" r=".7" fill="currentColor"/><circle cx="10.6" cy="6.2" r=".7" fill="currentColor"/></svg>`,
  sliders: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/><circle cx="5.5" cy="4.5" r="1.4" fill="var(--paper)"/><circle cx="10.5" cy="8" r="1.4" fill="var(--paper)"/><circle cx="6.8" cy="11.5" r="1.4" fill="var(--paper)"/></svg>`,
  sparkles: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2l1.2 3.3L12.5 6.5 9.2 7.7 8 11 6.8 7.7 3.5 6.5l3.3-1.2L8 2Z"/><path d="M12.6 10.6l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6.6-1.4Z"/></svg>`,
  reset: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 8a4.8 4.8 0 1 0 1.4-3.4L3 6.2"/><path d="M3 3v3.2h3.2"/></svg>`,
  power: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.4v4.8"/><path d="M4.6 4.4a5.2 5.2 0 1 0 6.8 0"/></svg>`,
  refresh: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M13.2 8a5.2 5.2 0 1 1-1.3-3.4"/><path d="M13.2 2.8v2.8h-2.8"/></svg>`,
  check: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.4 8.3 6.5 11.4 12.6 5.1"/></svg>`,
  plus: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 3.2v9.6M3.2 8h9.6"/></svg>`,
  users: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="2.2"/><path d="M2.2 12.8c.5-2 2-3.1 3.8-3.1s3.3 1.1 3.8 3.1"/><circle cx="11.2" cy="6.6" r="1.7"/><path d="M11.2 9.8c1.4 0 2.5.8 2.9 2.4"/></svg>`,
} as const;

type IconName = keyof typeof ICONS;

function makeIcon(name: IconName): HTMLSpanElement {
  const span = document.createElement("span");
  span.className = "ui-icon";
  span.innerHTML = ICONS[name];
  return span;
}

const IS_MAC =
  typeof navigator !== "undefined" &&
  /Mac|Macintosh/i.test(navigator.platform || navigator.userAgent);

/**
 * Calm, spacious two-column Mofli Creature Workshop UI.
 * - In Tauri desktop: fills the dedicated centered 720x540 native Settings window (authentic OS shadow, zero clipping).
 * - In Browser preview: renders as a centered floating 720x540 modal with smooth spring enter/exit transitions.
 */
export class DeskWorkshopUI {
  readonly root: HTMLDivElement;
  readonly previewStageMount: HTMLDivElement;
  private card: HTMLDivElement;
  private mode: "window" | "modal";
  private activeTab: WorkshopTab = "appearance";
  private activeSubTab: AppearanceSubTab = "presets";
  private activePresetGroup: PresetGroupTab = "cat";
  private activeAccCategory: AccessoryCategoryId = "all";
  private saveBarOpen = false;
  private closing = false;
  private settings: DeskSettings;
  private permission: InputPermissionStatus | null = null;
  private appMeta: AppMetaInfo = { version: "0.2.0", updaterConfigured: false };
  private updateState: UpdateState = { kind: "idle" };
  private callbacks: WorkshopCallbacks;

  private statsPill!: HTMLSpanElement;
  private outfitSummary!: HTMLDivElement;
  private permBox!: HTMLDivElement;
  private updateBox!: HTMLDivElement;
  private statusToast!: HTMLDivElement;
  private fileInput!: HTMLInputElement;
  private colorInput!: HTMLInputElement;
  private tabButtons = new Map<WorkshopTab, HTMLButtonElement>();
  private tabPanels = new Map<WorkshopTab, HTMLDivElement>();
  private subTabBtns = new Map<AppearanceSubTab, HTMLButtonElement>();
  private subTabPanels = new Map<AppearanceSubTab, HTMLDivElement>();
  private presetGroupBtns = new Map<PresetGroupTab, HTMLButtonElement>();
  private presetGridHost!: HTMLDivElement;
  private saveBarEl!: HTMLDivElement;
  private saveNameInput!: HTMLInputElement;
  private accCatBtns = new Map<AccessoryCategoryId, HTMLButtonElement>();
  private accGridHost!: HTMLDivElement;
  private accTabBadge!: HTMLSpanElement;
  private accCountBadge!: HTMLSpanElement;
  private clearAccBtn!: HTMLButtonElement;
  private propHintEl!: HTMLSpanElement;
  private propGridHost!: HTMLDivElement;
  private propConfigCard!: HTMLDivElement;
  private propStateBlock!: HTMLDivElement;
  private propStateRow!: HTMLDivElement;
  private propStateSpecs: PropStateSpec[] = [];
  private activePropStateId = "idle";
  private deskThemeBlock!: HTMLDivElement;
  private keycapSwitchRow!: HTMLLabelElement;
  private keyboardSwitchRow!: HTMLLabelElement;
  private mouseSwitchRow!: HTMLLabelElement;
  private autostartInput!: HTMLInputElement;
  private autostartEnabled = false;
  private crowdRosterCard!: HTMLDivElement;
  private crowdCountBadge!: HTMLSpanElement;
  private crowdAddBtn!: HTMLButtonElement;
  private crowdChipsRow!: HTMLDivElement;
  private crowdGroupActions!: HTMLDivElement;
  private crowdRoster: CrowdRosterItem[] = [];
  private activePetId = "main";
  private toastTimer: number | null = null;

  constructor(
    parent: HTMLElement,
    initialSettings: DeskSettings,
    mode: "window" | "modal",
    callbacks: WorkshopCallbacks,
  ) {
    this.mode = mode;
    this.settings = structuredClone(initialSettings);
    this.callbacks = callbacks;

    if (
      this.settings.savedPresets.some((p) => p.id === this.settings.presetId)
    ) {
      this.activePresetGroup = "saved";
    } else if (
      MOFLI_OFFICIAL_PRESETS.some((p) => p.id === this.settings.presetId)
    ) {
      this.activePresetGroup = "mofli";
    }

    this.root = document.createElement("div");
    this.root.className = `workshop-backdrop mode-${mode}${IS_MAC && mode === "window" ? " mac-overlay" : ""}`;
    if (mode === "modal") {
      this.root.hidden = true;
      this.root.addEventListener("mousedown", (e) => {
        if (e.target === this.root) {
          this.requestClose();
        }
      });
    }

    this.card = document.createElement("div");
    this.card.className = "workshop-shell";

    this.previewStageMount = document.createElement("div");
    this.previewStageMount.className = "workshop-stage-mount";

    this.statusToast = document.createElement("div");
    this.statusToast.className = "workshop-toast";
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
        const res = this.callbacks.onImportJson(text);
        const extra =
          res && res.customAttachmentCount
            ? `（含 ${res.customAttachmentCount} 件自定义配件）`
            : "";
        this.showToast(`已导入：${file.name}${extra}`);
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
        presetId: "custom",
        customConfig: null,
        customBundle: null,
        bodyColor: this.colorInput.value,
      });
    });

    window.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (this.mode === "modal" && this.root.hidden) return;
      if (this.saveBarOpen) {
        e.preventDefault();
        this.setSaveBarOpen(false);
        return;
      }
      this.requestClose();
    });

    this.buildLayout();
    this.root.append(
      this.card,
      this.statusToast,
      this.fileInput,
      this.colorInput,
    );
    parent.append(this.root);

    if (mode === "window") {
      this.playEnterAnimation();
    }
  }

  isOpen(): boolean {
    return this.mode === "window" ? true : !this.root.hidden;
  }

  openModal(tab?: WorkshopTab) {
    if (this.mode !== "modal") return;
    if (tab) this.setTab(tab);
    this.closing = false;
    this.root.hidden = false;
    this.syncState();
    this.playEnterAnimation();
  }

  playEnterAnimation() {
    this.closing = false;
    this.root.classList.remove("is-closing");
    this.card.classList.remove("is-entering");
    // Force reflow so re-opening replays the smooth spring animation cleanly
    void this.card.offsetWidth;
    this.card.classList.add("is-entering");
  }

  requestClose() {
    if (this.closing) return;
    this.closing = true;
    this.setSaveBarOpen(false);
    this.root.classList.add("is-closing");
    window.setTimeout(() => {
      this.closing = false;
      this.root.classList.remove("is-closing");
      if (this.mode === "modal") {
        this.root.hidden = true;
      }
      this.callbacks.onClose();
    }, 165);
  }

  setTab(tab: WorkshopTab) {
    this.activeTab = tab;
    for (const [id, btn] of this.tabButtons) {
      btn.classList.toggle("active", id === tab);
    }
    for (const [id, panel] of this.tabPanels) {
      const show = id === tab;
      panel.hidden = !show;
      if (show) {
        panel.classList.remove("panel-enter");
        void panel.offsetWidth;
        panel.classList.add("panel-enter");
      }
    }
  }

  private setSubTab(sub: AppearanceSubTab) {
    this.activeSubTab = sub;
    for (const [id, btn] of this.subTabBtns) {
      btn.classList.toggle("active", id === sub);
    }
    for (const [id, panel] of this.subTabPanels) {
      const show = id === sub;
      panel.hidden = !show;
      if (show) {
        panel.classList.remove("panel-enter");
        void panel.offsetWidth;
        panel.classList.add("panel-enter");
      }
    }
  }

  private setPresetGroup(group: PresetGroupTab) {
    this.activePresetGroup = group;
    for (const [id, btn] of this.presetGroupBtns) {
      btn.classList.toggle("active", id === group);
    }
    this.renderPresetGrid();
  }

  private setAccCategory(cat: AccessoryCategoryId) {
    this.activeAccCategory = cat;
    for (const [id, btn] of this.accCatBtns) {
      btn.classList.toggle("active", id === cat);
    }
    this.renderAccessoryGrid();
  }

  private setSaveBarOpen(open: boolean) {
    this.saveBarOpen = open;
    if (!this.saveBarEl) return;
    this.saveBarEl.hidden = !open;
    if (open && this.saveNameInput) {
      this.saveNameInput.value = "";
      this.saveNameInput.placeholder = suggestPresetName(this.settings);
      window.setTimeout(() => this.saveNameInput.focus(), 15);
    }
  }

  private handleSaveCurrentPreset() {
    const { next, saved, updated } = upsertSavedPreset(
      this.settings,
      this.saveNameInput?.value ?? "",
    );
    this.setSaveBarOpen(false);
    this.activeTab = "appearance";
    this.activeSubTab = "presets";
    this.activePresetGroup = "saved";
    this.setTab("appearance");
    this.setSubTab("presets");
    this.emit(next);
    this.showToast(
      updated ? `已更新预设「${saved.name}」` : `已保存预设「${saved.name}」`,
    );
  }

  private emit(next: DeskSettings) {
    this.settings = structuredClone(next);
    this.syncState();
    this.callbacks.onChange(this.settings);
  }

  setSettings(next: DeskSettings) {
    this.settings = structuredClone(next);
    this.syncState();
  }

  setPermission(status: InputPermissionStatus) {
    const prev = this.permission;
    if (
      prev &&
      prev.platform === status.platform &&
      prev.granted === status.granted &&
      prev.secureInputActive === status.secureInputActive &&
      prev.hookRunning === status.hookRunning &&
      prev.note === status.note
    ) {
      return;
    }
    this.permission = status;
    this.renderPermissionBox();
  }

  setAppMeta(meta: AppMetaInfo) {
    this.appMeta = meta;
    this.renderUpdateBox();
  }

  setUpdateState(state: UpdateState) {
    this.updateState = state;
    const prefsBtn = this.tabButtons.get("prefs");
    if (prefsBtn) {
      prefsBtn.classList.toggle("has-update", state.kind === "available");
    }
    this.renderUpdateBox();
  }

  setAutostart(enabled: boolean) {
    this.autostartEnabled = enabled;
    if (this.autostartInput) {
      this.autostartInput.checked = enabled;
    }
  }

  setPropStates(specs: readonly PropStateSpec[], activeStateId = "idle") {
    this.propStateSpecs = [...specs];
    this.activePropStateId = activeStateId || "idle";
    this.renderPropStateButtons();
  }

  setCrowdRoster(items: readonly CrowdRosterItem[], activePetId: string) {
    this.crowdRoster = items.map((item) => ({ ...item }));
    this.activePetId = activePetId;
    this.renderCrowdRoster();
  }

  private renderCrowdRoster() {
    if (!this.crowdRosterCard || !this.crowdChipsRow) return;
    const items = this.crowdRoster;
    const count = items.length;
    if (this.crowdCountBadge) {
      this.crowdCountBadge.textContent = `${count}/5`;
    }
    if (this.crowdAddBtn) {
      const full = count >= 5;
      this.crowdAddBtn.disabled = full;
      this.crowdAddBtn.title = full ? "最多同时养 5 只桌面伙伴" : "添加一只新桌宠伙伴";
    }
    this.crowdChipsRow.innerHTML = "";
    for (const item of items) {
      const chip = document.createElement("div");
      chip.className = `crowd-pet-chip${item.id === this.activePetId ? " active" : ""}`;
      chip.dataset.petId = item.id;

      const selectBtn = document.createElement("button");
      selectBtn.type = "button";
      selectBtn.className = "crowd-pet-chip-select";
      selectBtn.title = `编辑「${item.name}」`;

      const dot = document.createElement("span");
      dot.className = "crowd-pet-dot";
      dot.style.backgroundColor = item.color || "#d97a43";

      const label = document.createElement("span");
      label.className = "crowd-pet-name";
      label.textContent = item.name;

      selectBtn.append(dot, label);
      selectBtn.addEventListener("click", () => {
        this.callbacks.onSelectPet?.(item.id);
      });
      chip.append(selectBtn);

      if (!item.isPrimary && this.callbacks.onRemoveBuddy) {
        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "crowd-pet-remove";
        removeBtn.title = `送回「${item.name}」`;
        removeBtn.setAttribute("aria-label", `送回${item.name}`);
        removeBtn.textContent = "×";
        removeBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          this.callbacks.onRemoveBuddy?.(item.id);
        });
        chip.append(removeBtn);
      }

      this.crowdChipsRow.append(chip);
    }

    if (this.crowdGroupActions) {
      this.crowdGroupActions.hidden = count < 2;
    }
  }

  updateTelemetry(kpm: number, sessionKeyCount: number, mode: string) {
    if (!this.statsPill) return;
    if (mode === "privacy") {
      this.statsPill.textContent = "捂眼防窥 · 已暂停监听";
      return;
    }
    const modeText =
      mode === "sleeping"
        ? "打盹"
        : mode === "typing-fast"
          ? "疾走"
          : mode === "celebrate"
            ? "开心"
            : "值班";
    this.statsPill.textContent = `${modeText} · ${kpm} 键/分 · ${sessionKeyCount}键`;
  }

  showToast(message: string) {
    this.statusToast.textContent = message;
    this.statusToast.hidden = false;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.statusToast.hidden = true;
      this.toastTimer = null;
    }, 2500);
  }

  private bindDragRegion(el: HTMLElement) {
    el.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("button, input, a, label")) return;
      this.callbacks.onStartDrag?.();
    });
  }

  private buildLayout() {
    this.card.innerHTML = "";
    this.tabButtons.clear();
    this.tabPanels.clear();
    this.subTabBtns.clear();
    this.subTabPanels.clear();
    this.presetGroupBtns.clear();
    this.accCatBtns.clear();

    // ================= LEFT RAIL: Live Studio Showcase =================
    const sidebar = document.createElement("aside");
    sidebar.className = "workshop-sidebar";

    const dragHeader = document.createElement("div");
    dragHeader.className = "sidebar-drag-head";
    this.bindDragRegion(dragHeader);

    const brandTitle = document.createElement("div");
    brandTitle.className = "workshop-brand-title";
    brandTitle.textContent = "Mofli 桌宠工坊";

    this.statsPill = document.createElement("span");
    this.statsPill.className = "drawer-stats-pill";
    this.statsPill.textContent = "值班 · 0 键/分 · 0键";

    const brandBlock = document.createElement("div");
    brandBlock.className = "sidebar-brand-block";
    this.bindDragRegion(brandBlock);
    brandBlock.append(brandTitle, this.statsPill);

    // Multi-pet crowd roster bar ("桌面伙伴")
    this.crowdRosterCard = document.createElement("div");
    this.crowdRosterCard.className = "crowd-roster-card";

    const crowdHead = document.createElement("div");
    crowdHead.className = "crowd-roster-head";

    const crowdTitleWrap = document.createElement("div");
    crowdTitleWrap.className = "crowd-roster-title";
    this.crowdCountBadge = document.createElement("span");
    this.crowdCountBadge.className = "crowd-count-badge";
    this.crowdCountBadge.textContent = "1/5";
    crowdTitleWrap.append(
      makeIcon("users"),
      document.createTextNode("桌面伙伴"),
      this.crowdCountBadge,
    );

    this.crowdAddBtn = document.createElement("button");
    this.crowdAddBtn.type = "button";
    this.crowdAddBtn.className = "crowd-add-btn";
    this.crowdAddBtn.dataset.crowdAdd = "true";
    this.crowdAddBtn.append(makeIcon("plus"), document.createTextNode("添伙伴"));
    this.crowdAddBtn.addEventListener("click", () => {
      this.callbacks.onAddBuddy?.();
    });
    crowdHead.append(crowdTitleWrap, this.crowdAddBtn);

    this.crowdChipsRow = document.createElement("div");
    this.crowdChipsRow.className = "crowd-pet-chips";

    this.crowdGroupActions = document.createElement("div");
    this.crowdGroupActions.className = "crowd-group-actions";
    this.crowdGroupActions.hidden = true;

    const greetBtn = document.createElement("button");
    greetBtn.type = "button";
    greetBtn.className = "crowd-mini-btn";
    greetBtn.dataset.crowdGreet = "true";
    greetBtn.append(makeIcon("heart"), document.createTextNode("贴贴打招呼"));
    greetBtn.addEventListener("click", () => {
      this.callbacks.onCrowdGreet?.();
    });

    const arrangeBtn = document.createElement("button");
    arrangeBtn.type = "button";
    arrangeBtn.className = "crowd-mini-btn";
    arrangeBtn.dataset.crowdArrange = "true";
    arrangeBtn.append(makeIcon("reset"), document.createTextNode("排排坐"));
    arrangeBtn.addEventListener("click", () => {
      this.callbacks.onArrangeCrowd?.();
    });

    this.crowdGroupActions.append(greetBtn, arrangeBtn);
    this.crowdRosterCard.append(
      crowdHead,
      this.crowdChipsRow,
      this.crowdGroupActions,
    );

    // Live interactive showcase stage frame
    const stageCard = document.createElement("div");
    stageCard.className = "studio-stage-card";
    stageCard.append(this.previewStageMount);

    this.outfitSummary = document.createElement("div");
    this.outfitSummary.className = "outfit-summary-pill";
    stageCard.append(this.outfitSummary);

    // Inline save preset bar (appears right under preview card!)
    this.saveBarEl = document.createElement("div");
    this.saveBarEl.className = "save-preset-bar";
    this.saveBarEl.hidden = true;

    this.saveNameInput = document.createElement("input");
    this.saveNameInput.type = "text";
    this.saveNameInput.maxLength = 24;
    this.saveNameInput.className = "save-preset-input";
    this.saveNameInput.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") {
        e.preventDefault();
        this.handleSaveCurrentPreset();
      } else if (e.key === "Escape") {
        e.preventDefault();
        this.setSaveBarOpen(false);
      }
    });

    const saveRowBtns = document.createElement("div");
    saveRowBtns.className = "save-bar-actions";
    const confirmSaveBtn = document.createElement("button");
    confirmSaveBtn.type = "button";
    confirmSaveBtn.className = "save-bar-btn primary";
    confirmSaveBtn.textContent = "确认保存";
    confirmSaveBtn.addEventListener("click", () =>
      this.handleSaveCurrentPreset(),
    );
    const cancelSaveBtn = document.createElement("button");
    cancelSaveBtn.type = "button";
    cancelSaveBtn.className = "save-bar-btn";
    cancelSaveBtn.textContent = "取消";
    cancelSaveBtn.addEventListener("click", () => this.setSaveBarOpen(false));
    saveRowBtns.append(confirmSaveBtn, cancelSaveBtn);
    this.saveBarEl.append(this.saveNameInput, saveRowBtns);

    // Left rail quick action buttons
    const railActions = document.createElement("div");
    railActions.className = "rail-actions";

    const savePresetBtn = document.createElement("button");
    savePresetBtn.type = "button";
    savePresetBtn.className = "action-btn primary full-width";
    savePresetBtn.append(
      makeIcon("bookmark"),
      document.createTextNode("保存当前预设"),
    );
    savePresetBtn.addEventListener("click", () => {
      this.setSaveBarOpen(!this.saveBarOpen);
    });

    const secondaryRow = document.createElement("div");
    secondaryRow.className = "rail-secondary-row";

    const petBtn = document.createElement("button");
    petBtn.type = "button";
    petBtn.className = "action-btn subtle";
    petBtn.append(makeIcon("heart"), document.createTextNode("摸摸头"));
    petBtn.addEventListener("click", () => this.callbacks.onPetDemo());

    const showBtn = document.createElement("button");
    showBtn.type = "button";
    showBtn.className = "action-btn subtle";
    showBtn.append(makeIcon("sparkles"), document.createTextNode("小表演"));
    showBtn.addEventListener("click", () => this.callbacks.onPlayShow());

    secondaryRow.append(petBtn, showBtn);

    const importBtn = document.createElement("button");
    importBtn.type = "button";
    importBtn.className = "action-btn subtle full-width";
    importBtn.append(
      makeIcon("upload"),
      document.createTextNode("导入 Studio / 分享包 JSON"),
    );
    importBtn.addEventListener("click", () => this.fileInput.click());

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "action-btn subtle full-width";
    clearBtn.dataset.clearCustom = "true";
    clearBtn.textContent = "恢复默认形象";
    clearBtn.addEventListener("click", () => {
      this.callbacks.onClearCustom();
      this.showToast("已恢复默认形象");
    });

    railActions.append(
      savePresetBtn,
      this.saveBarEl,
      secondaryRow,
      importBtn,
      clearBtn,
    );

    sidebar.append(
      dragHeader,
      brandBlock,
      this.crowdRosterCard,
      stageCard,
      railActions,
    );
    this.renderCrowdRoster();

    // ================= RIGHT COLUMN: Calm Inspector =================
    const mainPane = document.createElement("main");
    mainPane.className = "workshop-main";

    const topBar = document.createElement("header");
    topBar.className = "workshop-topbar";
    this.bindDragRegion(topBar);

    const tabBar = document.createElement("div");
    tabBar.className = "segmented-tabs";
    const tabs: { id: WorkshopTab; icon: IconName; label: string }[] = [
      { id: "appearance", icon: "palette", label: "外观工坊" },
      { id: "desk", icon: "keyboard", label: "桌搭道具" },
      { id: "prefs", icon: "sliders", label: "偏好与更新" },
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

    const doneBtn = document.createElement("button");
    doneBtn.type = "button";
    doneBtn.className = "done-close-btn";
    doneBtn.setAttribute("aria-label", "关闭工坊");
    doneBtn.append(makeIcon("close"));
    doneBtn.addEventListener("click", () => this.requestClose());

    topBar.append(tabBar, doneBtn);

    const content = document.createElement("div");
    content.className = "workshop-content";

    const appearancePanel = this.buildAppearanceTab();
    const deskPanel = this.buildDeskTab();
    const prefsPanel = this.buildPrefsTab();

    this.tabPanels.set("appearance", appearancePanel);
    this.tabPanels.set("desk", deskPanel);
    this.tabPanels.set("prefs", prefsPanel);

    content.append(appearancePanel, deskPanel, prefsPanel);
    mainPane.append(topBar, content);

    this.card.append(sidebar, mainPane);

    this.setTab(this.activeTab);
    this.syncState();
    this.renderPermissionBox();
    this.renderUpdateBox();
  }

  private buildAppearanceTab(): HTMLDivElement {
    const panel = document.createElement("div");
    panel.className = "tab-panel";

    // Calm 3-pill sub-navigation so each view breathes with ZERO clutter
    const subNav = document.createElement("div");
    subNav.className = "workshop-subnav";

    const subDefs: { id: AppearanceSubTab; label: string; withBadge?: boolean }[] = [
      { id: "presets", label: "预设库" },
      { id: "style", label: "形态与材质" },
      { id: "accessories", label: "全部饰品", withBadge: true },
    ];
    for (const s of subDefs) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "subnav-pill";
      btn.dataset.subTab = s.id;
      const lbl = document.createElement("span");
      lbl.textContent = s.label;
      btn.append(lbl);
      if (s.withBadge) {
        this.accTabBadge = document.createElement("span");
        this.accTabBadge.className = "subnav-badge";
        btn.append(this.accTabBadge);
      }
      btn.addEventListener("click", () => this.setSubTab(s.id));
      this.subTabBtns.set(s.id, btn);
      subNav.append(btn);
    }
    panel.append(subNav);

    // --- Sub-view 1: Presets Library (毛绒猫 / Mofli全套 / 我的预设) ---
    const presetsView = document.createElement("div");
    presetsView.className = "sub-panel";

    const groupRow = document.createElement("div");
    groupRow.className = "preset-group-header";

    const groupBar = document.createElement("div");
    groupBar.className = "sub-seg-bar";
    const groups: { id: PresetGroupTab; label: string }[] = [
      { id: "cat", label: `毛绒猫 (${FLUFFY_CAT_PRESETS.length})` },
      { id: "mofli", label: `Mofli全套 (${MOFLI_OFFICIAL_PRESETS.length})` },
      { id: "saved", label: "我的预设" },
    ];
    for (const g of groups) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sub-seg-btn";
      btn.dataset.presetGroup = g.id;
      btn.textContent = g.label;
      btn.addEventListener("click", () => this.setPresetGroup(g.id));
      this.presetGroupBtns.set(g.id, btn);
      groupBar.append(btn);
    }
    groupRow.append(groupBar);
    presetsView.append(groupRow);

    this.presetGridHost = document.createElement("div");
    this.presetGridHost.className = "preset-grid-host";
    presetsView.append(this.presetGridHost);

    // --- Sub-view 2: Shape, Eyes, Color & 8 Materials ---
    const styleView = document.createElement("div");
    styleView.className = "sub-panel";

    // Card A: Base Skin + Eyes + 12 Contours (clean 4x3 grid!)
    const formCard = document.createElement("div");
    formCard.className = "group-card padded";

    const skinHead = this.cardHead("基础形态");
    const eyeToggle = document.createElement("div");
    eyeToggle.className = "inline-pill-toggle";
    for (const opt of EYE_STYLE_OPTIONS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "inline-pill-btn";
      btn.dataset.eyeStyle = opt.id;
      btn.textContent = opt.label;
      btn.addEventListener("click", () => {
        this.emit({
          ...this.settings,
          presetId: "custom",
          customConfig: null,
          customBundle: null,
          eyeStyle: opt.id,
        });
      });
      eyeToggle.append(btn);
    }
    skinHead.append(eyeToggle);
    formCard.append(skinHead);

    const skinBar = document.createElement("div");
    skinBar.className = "skin-bar";
    for (const skin of BASE_SKIN_OPTIONS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mat-pill";
      btn.dataset.skinId = skin.id;
      btn.textContent = skin.label;
      btn.addEventListener("click", () => {
        this.emit({
          ...this.settings,
          presetId: "custom",
          customConfig: null,
          customBundle: null,
          skinId: skin.id,
          shape: null,
          design: null,
          markings: undefined,
          presetRigConfig: undefined,
          eyeStyle: skin.defaultEyes,
        });
      });
      skinBar.append(btn);
    }
    formCard.append(skinBar);

    const shapeLabel = document.createElement("div");
    shapeLabel.className = "card-sublabel";
    shapeLabel.textContent = "身体轮廓";
    formCard.append(shapeLabel);

    const shapeGrid = document.createElement("div");
    shapeGrid.className = "shape-grid";
    for (const s of SHAPE_OPTIONS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "shape-chip";
      btn.dataset.shapeVal = s.index === null ? "default" : String(s.index);
      btn.textContent = s.label;
      btn.addEventListener("click", () => {
        this.emit({
          ...this.settings,
          presetId: "custom",
          customConfig: null,
          customBundle: null,
          shape: s.index,
          design: null,
          markings: undefined,
          presetRigConfig: undefined,
        });
      });
      shapeGrid.append(btn);
    }
    formCard.append(shapeGrid);

    const declLabel = document.createElement("div");
    declLabel.className = "card-sublabel";
    declLabel.textContent = "Mofli 0.5 创意轮廓";
    formCard.append(declLabel);

    const declGrid = document.createElement("div");
    declGrid.className = "shape-grid decl-shape-grid";
    for (const opt of DECLARATIVE_SHAPE_OPTIONS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "shape-chip";
      btn.dataset.declShape = opt.id;
      btn.textContent = opt.label;
      btn.addEventListener("click", () => {
        this.emit({
          ...this.settings,
          presetId: "custom",
          customConfig: null,
          customBundle: null,
          skinId: "bloub-reference",
          shape: null,
          design: structuredClone(opt.design),
          markings: undefined,
          presetRigConfig: undefined,
        });
      });
      declGrid.append(btn);
    }
    formCard.append(declGrid);
    styleView.append(formCard);

    // Card B: 13 Body Colors + Custom Picker
    const colorCard = document.createElement("div");
    colorCard.className = "group-card padded";
    const colorHead = this.cardHead("身体配色");
    const customColorBtn = document.createElement("button");
    customColorBtn.type = "button";
    customColorBtn.className = "mini-link-btn";
    customColorBtn.textContent = "自选颜色";
    customColorBtn.addEventListener("click", () => {
      this.colorInput.value = this.settings.bodyColor;
      this.colorInput.click();
    });
    colorHead.append(customColorBtn);
    colorCard.append(colorHead);

    const swatchRow = document.createElement("div");
    swatchRow.className = "color-swatch-row";
    for (const sw of BODY_COLOR_SWATCHES) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "color-dot";
      btn.dataset.swatchHex = sw.hex.toLowerCase();
      btn.title = `${sw.label} (${sw.hex.toUpperCase()})`;
      btn.setAttribute("aria-label", sw.label);
      btn.style.background = `radial-gradient(circle at 35% 30%, color-mix(in srgb, ${sw.hex} 76%, white), ${sw.hex})`;
      btn.addEventListener("click", () => {
        this.emit({
          ...this.settings,
          presetId: "custom",
          customConfig: null,
          customBundle: null,
          bodyColor: sw.hex,
        });
      });
      swatchRow.append(btn);
    }
    colorCard.append(swatchRow);
    styleView.append(colorCard);

    // Card C: All 8 Surface Materials
    const matCard = document.createElement("div");
    matCard.className = "group-card padded";
    matCard.append(this.cardHead("表面材质"));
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
          presetId: "custom",
          customConfig: null,
          customBundle: null,
          material: mat.id as BodyMaterial,
        });
      });
      matBar.append(btn);
    }
    matCard.append(matBar);
    styleView.append(matCard);

    // --- Sub-view 3: All 46 Accessories ---
    const accView = document.createElement("div");
    accView.className = "sub-panel";

    const accTop = document.createElement("div");
    accTop.className = "acc-toolbar";

    const accCatBar = document.createElement("div");
    accCatBar.className = "acc-cat-bar";
    for (const cat of ACCESSORY_CATEGORIES) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "acc-cat-pill";
      btn.textContent = cat.label;
      btn.addEventListener("click", () => this.setAccCategory(cat.id));
      this.accCatBtns.set(cat.id, btn);
      accCatBar.append(btn);
    }

    const accRight = document.createElement("div");
    accRight.className = "head-right-group";
    this.accCountBadge = document.createElement("span");
    this.accCountBadge.className = "acc-count-badge";
    this.clearAccBtn = document.createElement("button");
    this.clearAccBtn.type = "button";
    this.clearAccBtn.className = "mini-link-btn";
    this.clearAccBtn.textContent = "清空";
    this.clearAccBtn.addEventListener("click", () => {
      this.emit({
        ...this.settings,
        presetId: "custom",
        customConfig: null,
        customBundle: null,
        attachments: [],
        attachmentParams: {},
      });
    });
    accRight.append(this.accCountBadge, this.clearAccBtn);

    accTop.append(accCatBar, accRight);
    accView.append(accTop);

    this.accGridHost = document.createElement("div");
    this.accGridHost.className = "acc-grid";
    accView.append(this.accGridHost);

    this.subTabPanels.set("presets", presetsView);
    this.subTabPanels.set("style", styleView);
    this.subTabPanels.set("accessories", accView);

    panel.append(presetsView, styleView, accView);

    this.setSubTab(this.activeSubTab);
    this.setPresetGroup(this.activePresetGroup);
    this.setAccCategory(this.activeAccCategory);

    return panel;
  }

  private applyBuiltinPreset(preset: CharacterPreset) {
    const nextPropId = preset.recommendedPropId ?? this.settings.propId;
    this.emit({
      ...this.settings,
      customConfig: null,
      customBundle: null,
      presetId: preset.id,
      skinId: preset.skinId,
      shape: preset.shape,
      design: preset.design ? structuredClone(preset.design) : null,
      markings: preset.markings?.length
        ? structuredClone([...preset.markings])
        : undefined,
      presetRigConfig: preset.rigConfig
        ? structuredClone(preset.rigConfig)
        : undefined,
      eyeStyle: preset.eyeStyle,
      bodyColor: preset.bodyColor,
      material: preset.material,
      propId: nextPropId,
      attachments: [...preset.attachments],
      attachmentParams: preset.attachmentParams
        ? structuredClone(preset.attachmentParams)
        : {},
    });
    if (preset.recommendedPropId) {
      const propLabel =
        DESK_PROP_OPTIONS.find((p) => p.id === preset.recommendedPropId)
          ?.label ?? preset.recommendedPropId;
      this.showToast(`已切换「${preset.name}」并搭配「${propLabel}」`);
    }
  }

  private renderPresetGrid() {
    if (!this.presetGridHost) return;
    this.presetGridHost.innerHTML = "";

    const savedTabBtn = this.presetGroupBtns.get("saved");
    if (savedTabBtn) {
      const count = this.settings.savedPresets.length;
      savedTabBtn.textContent = count > 0 ? `我的预设 (${count})` : "我的预设";
    }

    for (const [id, btn] of this.presetGroupBtns) {
      btn.classList.toggle("active", id === this.activePresetGroup);
    }

    if (this.activePresetGroup === "saved") {
      if (this.settings.savedPresets.length === 0) {
        const empty = document.createElement("div");
        empty.className = "saved-empty-card";
        const icon = makeIcon("sparkles");
        const msg = document.createElement("div");
        msg.className = "saved-empty-text";
        msg.textContent = "还没有保存的预设";
        const sub = document.createElement("div");
        sub.className = "saved-empty-sub";
        sub.textContent = "搭配好形态、颜色与饰品后，点击左侧「保存当前预设」即可一键切换";
        const cta = document.createElement("button");
        cta.type = "button";
        cta.className = "action-btn primary compact";
        cta.textContent = "+ 存下当前搭配";
        cta.addEventListener("click", () => this.setSaveBarOpen(true));
        empty.append(icon, msg, sub, cta);
        this.presetGridHost.append(empty);
        return;
      }

      const grid = document.createElement("div");
      grid.className = "preset-grid saved-grid";
      for (const saved of this.settings.savedPresets) {
        const card = document.createElement("div");
        card.className = "preset-card saved-card";
        card.classList.toggle("active", saved.id === this.settings.presetId);
        card.setAttribute("role", "button");
        card.tabIndex = 0;

        const thumb = document.createElement("div");
        thumb.className = "preset-thumb";
        thumb.innerHTML = getPresetThumbnailSvg(saved);

        const meta = document.createElement("div");
        meta.className = "saved-card-meta";
        const name = document.createElement("span");
        name.className = "preset-name";
        name.textContent = saved.name;
        const sub = document.createElement("span");
        sub.className = "preset-sub";
        const skinLabel =
          BASE_SKIN_OPTIONS.find((s) => s.id === saved.skinId)?.label ?? "棉团";
        const matLabel =
          MATERIAL_OPTIONS.find((m) => m.id === saved.material)?.label ?? "毛绒";
        sub.textContent =
          saved.customBundle || saved.customConfig
            ? "自定义 JSON"
            : `${skinLabel} · ${matLabel} · ${saved.attachments.length}饰品`;
        meta.append(name, sub);

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "preset-del-btn";
        delBtn.setAttribute("aria-label", `删除预设 ${saved.name}`);
        delBtn.title = "删除预设";
        delBtn.append(makeIcon("close"));
        delBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          this.emit(deleteSavedPreset(this.settings, saved.id));
          this.showToast(`已删除预设「${saved.name}」`);
        });

        card.append(thumb, meta, delBtn);
        const activate = () => {
          this.emit(applySavedPreset(this.settings, saved));
        };
        card.addEventListener("click", activate);
        card.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            activate();
          }
        });
        grid.append(card);
      }
      this.presetGridHost.append(grid);
      return;
    }

    const list =
      this.activePresetGroup === "cat"
        ? FLUFFY_CAT_PRESETS
        : MOFLI_OFFICIAL_PRESETS;
    const grid = document.createElement("div");
    grid.className = "preset-grid";

    for (const preset of list) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "preset-card visual-preset-card";
      btn.dataset.presetId = preset.id;
      btn.classList.toggle(
        "active",
        !hasCustomImport(this.settings) && preset.id === this.settings.presetId,
      );

      const thumb = document.createElement("div");
      thumb.className = "preset-thumb";
      thumb.innerHTML = getPresetThumbnailSvg(preset);

      const info = document.createElement("div");
      info.className = "preset-info";
      const name = document.createElement("span");
      name.className = "preset-name";
      name.textContent = preset.name;

      const matTag = document.createElement("span");
      matTag.className = "preset-mat-tag";
      const dot = document.createElement("span");
      dot.className = "mini-color-dot";
      dot.style.background = preset.bodyColor;
      const matLabel =
        MATERIAL_OPTIONS.find((m) => m.id === preset.material)?.label ??
        preset.subtitle;
      matTag.append(dot, document.createTextNode(matLabel));

      info.append(name, matTag);
      btn.append(thumb, info);

      btn.addEventListener("click", () => this.applyBuiltinPreset(preset));
      grid.append(btn);
    }
    this.presetGridHost.append(grid);
  }

  private renderAccessoryGrid() {
    if (!this.accGridHost) return;
    this.accGridHost.innerHTML = "";

    const items =
      this.activeAccCategory === "all"
        ? ALL_ACCESSORIES
        : ALL_ACCESSORIES.filter((a) => a.category === this.activeAccCategory);

    for (const acc of items) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "acc-card";
      btn.dataset.accId = acc.id;
      const active =
        !hasCustomImport(this.settings) &&
        this.settings.attachments.includes(acc.id);
      btn.classList.toggle("active", active);
      btn.title = acc.label;

      const preview = document.createElement("div");
      preview.className = "acc-card-preview";
      preview.innerHTML = getAccessoryThumbnailSvg(acc.id);

      const label = document.createElement("span");
      label.className = "acc-card-label";
      label.textContent = acc.label;

      const check = document.createElement("span");
      check.className = "acc-card-check";
      check.append(makeIcon("check"));

      btn.append(preview, label, check);
      btn.addEventListener("click", () => {
        const exists = this.settings.attachments.includes(acc.id);
        const nextList = exists
          ? this.settings.attachments.filter((id) => id !== acc.id)
          : resolveExclusiveAttachments([...this.settings.attachments, acc.id]);
        this.emit({
          ...this.settings,
          presetId: "custom",
          customConfig: null,
          customBundle: null,
          attachments: nextList,
        });
      });
      this.accGridHost.append(btn);
    }
  }

  private buildDeskTab(): HTMLDivElement {
    const panel = document.createElement("div");
    panel.className = "tab-panel";

    // Card 1: 11 Mofli 0.4.0 interactive stage props + paws-only option
    const propCard = document.createElement("div");
    propCard.className = "group-card padded";
    const propHead = this.cardHead("交互桌面道具");
    this.propHintEl = document.createElement("span");
    this.propHintEl.className = "head-sub-badge";
    propHead.append(this.propHintEl);
    propCard.append(propHead);

    this.propGridHost = document.createElement("div");
    this.propGridHost.className = "prop-visual-grid";
    propCard.append(this.propGridHost);
    this.renderPropGrid();
    panel.append(propCard);

    // Card 2: Prop states + size + workstation theme (shown only when relevant)
    this.propConfigCard = document.createElement("div");
    this.propConfigCard.className = "group-card padded";
    this.propConfigCard.append(this.cardHead("道具演出与比例"));

    this.propStateBlock = document.createElement("div");
    this.propStateBlock.className = "desk-theme-block prop-state-block";
    const stateHead = document.createElement("div");
    stateHead.className = "prop-state-head";
    const stateLabel = document.createElement("span");
    stateLabel.className = "range-label";
    stateLabel.textContent = "道具演出动作";
    const stateTip = document.createElement("span");
    stateTip.className = "prop-state-tip";
    stateTip.textContent = "点桌宠面前的道具也能触发";
    stateHead.append(stateLabel, stateTip);
    this.propStateRow = document.createElement("div");
    this.propStateRow.className = "prop-state-row";
    this.propStateBlock.append(stateHead, this.propStateRow);
    this.propConfigCard.append(this.propStateBlock);

    this.deskThemeBlock = document.createElement("div");
    this.deskThemeBlock.className = "desk-theme-block";
    const themeLabel = document.createElement("span");
    themeLabel.className = "range-label";
    themeLabel.textContent = "键鼠配色主题";
    const themeRow = document.createElement("div");
    themeRow.className = "desk-theme-row";
    for (const theme of DESK_THEME_OPTIONS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "theme-chip";
      btn.dataset.deskTheme = theme.id;
      const swatch = document.createElement("span");
      swatch.className = "mini-color-dot";
      swatch.style.background = theme.swatch;
      btn.append(swatch, document.createTextNode(theme.label));
      btn.addEventListener("click", () => {
        this.emit({ ...this.settings, deskTheme: theme.id });
      });
      themeRow.append(btn);
    }
    this.deskThemeBlock.append(themeLabel, themeRow);
    this.propConfigCard.append(this.deskThemeBlock);

    this.propConfigCard.append(
      this.makeRangeRow(
        "道具与键帽尺寸",
        "propSize",
        0.75,
        1.25,
        0.05,
        (v) => `${Math.round(v * 100)}%`,
      ),
    );
    const quickRow = document.createElement("div");
    quickRow.className = "quick-scale-row";
    for (const opt of [
      { label: "小巧 85%", val: 0.85 },
      { label: "标准 100%", val: 1 },
      { label: "醒目 120%", val: 1.2 },
    ]) {
      const qBtn = document.createElement("button");
      qBtn.type = "button";
      qBtn.className = "quick-chip";
      qBtn.dataset.quickPropSize = String(opt.val);
      qBtn.textContent = opt.label;
      qBtn.addEventListener("click", () => {
        this.emit({ ...this.settings, propSize: opt.val });
      });
      quickRow.append(qBtn);
    }
    this.propConfigCard.append(quickRow);
    panel.append(this.propConfigCard);

    // Card 3: Native 3D paws & keyboard/mouse/keycap toggles
    const card = document.createElement("div");
    card.className = "group-card";
    card.append(
      this.makeSwitchRow(
        "paw",
        "3D 灵动小爪",
        "原生 3D 球面敲键、握道具与自动捂眼，同步毛绒/丝绒材质",
        "showPaws",
      ),
    );
    this.keycapSwitchRow = this.makeSwitchRow(
      "type",
      "立体漂浮键帽",
      "敲击键盘时在上方弹出 3D 矢量键帽（密码输入时自动屏蔽）",
      "showKeyLabels",
    );
    this.keyboardSwitchRow = this.makeSwitchRow(
      "keyboard",
      "机械键盘",
      "在键鼠桌搭中显示机械键盘",
      "showKeyboard",
    );
    this.mouseSwitchRow = this.makeSwitchRow(
      "mouse",
      "无线鼠标",
      "在键鼠桌搭中显示无线鼠标与滚轮",
      "showMouse",
    );
    card.append(
      this.keycapSwitchRow,
      this.keyboardSwitchRow,
      this.mouseSwitchRow,
    );
    panel.append(card);

    return panel;
  }

  private renderPropStateButtons() {
    if (!this.propStateBlock || !this.propStateRow) return;
    this.propStateRow.innerHTML = "";
    const specs = this.propStateSpecs;
    this.propStateBlock.hidden = specs.length === 0;
    if (specs.length === 0) return;

    const items = [
      { id: "idle", label: labelForPropState("idle") },
      ...specs.map((s) => ({
        id: s.id,
        label: labelForPropState(s.id, s.label),
      })),
    ];

    for (const item of items) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "theme-chip prop-state-chip";
      btn.classList.toggle("active", this.activePropStateId === item.id);
      btn.textContent = item.label;
      btn.addEventListener("click", () => {
        this.callbacks.onTriggerPropState(item.id);
      });
      this.propStateRow.append(btn);
    }
  }

  private renderPropGrid() {
    if (!this.propGridHost) return;
    this.propGridHost.innerHTML = "";
    for (const prop of DESK_PROP_OPTIONS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "acc-card prop-card";
      btn.dataset.propId = prop.id;
      btn.classList.toggle("active", this.settings.propId === prop.id);
      btn.title = prop.hint;

      const preview = document.createElement("div");
      preview.className = "acc-card-preview prop-card-preview";
      preview.innerHTML = getPropThumbnailSvg(prop.id, this.settings.deskTheme);

      const label = document.createElement("span");
      label.className = "acc-card-label";
      label.textContent = prop.label;

      const check = document.createElement("span");
      check.className = "acc-card-check";
      check.append(makeIcon("check"));

      btn.append(preview, label, check);
      btn.addEventListener("click", () => {
        this.emit({ ...this.settings, propId: prop.id });
      });
      this.propGridHost.append(btn);
    }
  }

  private buildPrefsTab(): HTMLDivElement {
    const panel = document.createElement("div");
    panel.className = "tab-panel";

    // Card 1: Pet size + quick reset corner
    const sizeCard = document.createElement("div");
    sizeCard.className = "group-card padded";
    const sizeHead = this.cardHead("桌宠窗口与尺寸");
    const resetPosBtn = document.createElement("button");
    resetPosBtn.type = "button";
    resetPosBtn.className = "mini-link-btn inline-icon-link";
    resetPosBtn.append(makeIcon("reset"), document.createTextNode("重置到右下角"));
    resetPosBtn.addEventListener("click", () => {
      this.callbacks.onResetPosition();
      this.showToast("已将桌宠重置到屏幕右下角");
    });
    sizeHead.append(resetPosBtn);
    sizeCard.append(sizeHead);

    sizeCard.append(
      this.makeRangeRow(
        "桌面宠物缩放",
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

    // Card 2: Autostart + Auto Update Check + Gaze + Auto Sleep
    const gazeCard = document.createElement("div");
    gazeCard.className = "group-card";
    gazeCard.append(this.buildAutostartRow());
    gazeCard.append(
      this.makeSwitchRow(
        "refresh",
        "启动时自动检测更新",
        "发现新版自动提醒，不支持自动安装时引导手动下载",
        "autoCheckUpdates",
      ),
    );
    gazeCard.append(
      this.makeSwitchRow(
        "eye",
        "跟随全局鼠标视线",
        "眼睛与小脑袋随光标轻轻转动",
        "trackGaze",
      ),
    );
    gazeCard.append(
      this.makeSwitchRow(
        "sparkles",
        "自主灵动生活",
        "空闲时自然东张西望、自发玩道具与上演可爱小剧场",
        "autonomousLife",
      ),
    );
    gazeCard.append(
      this.makeSwitchRow(
        "heart",
        "矢量情绪特效",
        "摸头爱心、木鱼 +1、乐器音符与敲字里程碑烟花徽章",
        "visualCues",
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

    // Card 3: Permission & Privacy
    this.permBox = document.createElement("div");
    this.permBox.className = "perm-card";
    panel.append(this.permBox);

    // Card 4: Version & Updater
    this.updateBox = document.createElement("div");
    this.updateBox.className = "update-card";
    panel.append(this.updateBox);

    return panel;
  }

  private buildAutostartRow(): HTMLLabelElement {
    const row = document.createElement("label");
    row.className = "switch-row";

    const left = document.createElement("div");
    left.className = "switch-meta";
    const iconBox = document.createElement("span");
    iconBox.className = "switch-icon-box";
    iconBox.append(makeIcon("power"));

    const texts = document.createElement("div");
    texts.className = "switch-texts";
    const t = document.createElement("span");
    t.className = "switch-title";
    t.textContent = "开机自动启动";
    const d = document.createElement("span");
    d.className = "switch-desc";
    d.textContent = "登录系统时自动唤醒桌面宠物";
    texts.append(t, d);
    left.append(iconBox, texts);

    const toggleWrap = document.createElement("span");
    toggleWrap.className = "ios-switch";
    this.autostartInput = document.createElement("input");
    this.autostartInput.type = "checkbox";
    this.autostartInput.dataset.autostartSwitch = "true";
    this.autostartInput.checked = this.autostartEnabled;
    this.autostartInput.addEventListener("change", async () => {
      const desired = this.autostartInput.checked;
      this.autostartInput.disabled = true;
      try {
        const actual = await this.callbacks.onToggleAutostart(desired);
        this.autostartEnabled = actual;
        this.autostartInput.checked = actual;
        this.showToast(actual ? "已开启开机自启动" : "已关闭开机自启动");
      } catch (err) {
        this.autostartInput.checked = this.autostartEnabled;
        this.showToast(
          `自启动设置失败：${err instanceof Error ? err.message : "请安装后重试"}`,
        );
      } finally {
        this.autostartInput.disabled = false;
      }
    });
    const track = document.createElement("span");
    track.className = "ios-track";
    toggleWrap.append(this.autostartInput, track);

    row.append(left, toggleWrap);
    return row;
  }

  private cardHead(text: string): HTMLDivElement {
    const row = document.createElement("div");
    row.className = "card-head";
    const span = document.createElement("span");
    span.className = "card-head-title";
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
      | "trackGaze"
      | "autonomousLife"
      | "visualCues"
      | "autoCheckUpdates",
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
    key: "scale" | "propSize" | "idleSleepSeconds",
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
    key: "scale" | "propSize" | "idleSleepSeconds",
    value: number,
    text: string,
  ) {
    const input = this.card.querySelector<HTMLInputElement>(
      `[data-range-key="${key}"]`,
    );
    const val = this.card.querySelector<HTMLSpanElement>(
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

  private syncState() {
    this.renderPresetGrid();

    const imported = hasCustomImport(this.settings);
    const activeDeclId = matchDeclarativeShapeId(this.settings.design);

    if (this.outfitSummary) {
      if (imported) {
        const name = getImportedSkinName(this.settings) ?? "Studio 形象";
        this.outfitSummary.textContent = `自定义 · ${name}`;
      } else {
        const declLabel = activeDeclId
          ? DECLARATIVE_SHAPE_OPTIONS.find((d) => d.id === activeDeclId)?.label
          : undefined;
        const skinLabel =
          declLabel ??
          BASE_SKIN_OPTIONS.find((s) => s.id === this.settings.skinId)?.label ??
          "棉团";
        const matLabel =
          MATERIAL_OPTIONS.find((m) => m.id === this.settings.material)
            ?.label ?? "毛茸茸";
        const accN = this.settings.attachments.length;
        this.outfitSummary.textContent = `${skinLabel} · ${matLabel} · ${accN}件饰品`;
      }
    }

    this.card
      .querySelectorAll<HTMLInputElement>("[data-switch-key]")
      .forEach((input) => {
        const key = input.dataset.switchKey as
          | "showKeyboard"
          | "showMouse"
          | "showPaws"
          | "showKeyLabels"
          | "trackGaze"
          | "autonomousLife"
          | "visualCues"
          | "autoCheckUpdates";
        input.checked = Boolean(this.settings[key]);
      });

    // Update interactive prop cards & context-sensitive options
    const activePropMeta = DESK_PROP_OPTIONS.find(
      (p) => p.id === this.settings.propId,
    );
    if (this.propHintEl && activePropMeta) {
      this.propHintEl.textContent = activePropMeta.hint;
    }
    this.card
      .querySelectorAll<HTMLButtonElement>("[data-prop-id]")
      .forEach((btn) => {
        const id = btn.dataset.propId!;
        btn.classList.toggle("active", id === this.settings.propId);
        if (id === "desk-workstation") {
          const preview = btn.querySelector<HTMLDivElement>(".prop-card-preview");
          if (preview && preview.dataset.theme !== this.settings.deskTheme) {
            preview.dataset.theme = this.settings.deskTheme;
            preview.innerHTML = getPropThumbnailSvg(
              "desk-workstation",
              this.settings.deskTheme,
            );
          }
        }
      });
    this.card
      .querySelectorAll<HTMLButtonElement>("[data-desk-theme]")
      .forEach((btn) => {
        btn.classList.toggle(
          "active",
          btn.dataset.deskTheme === this.settings.deskTheme,
        );
      });
    if (this.propConfigCard) {
      this.propConfigCard.hidden = this.settings.propId === "none";
    }
    if (this.deskThemeBlock) {
      this.deskThemeBlock.hidden =
        !activePropMeta?.supportsWorkstationParts;
    }
    if (this.keycapSwitchRow) {
      this.keycapSwitchRow.hidden = !activePropMeta?.supportsKeycaps;
    }
    if (this.keyboardSwitchRow) {
      this.keyboardSwitchRow.hidden =
        !activePropMeta?.supportsWorkstationParts;
    }
    if (this.mouseSwitchRow) {
      this.mouseSwitchRow.hidden =
        !activePropMeta?.supportsWorkstationParts;
    }

    this.card
      .querySelectorAll<HTMLButtonElement>("[data-skin-id]")
      .forEach((btn) => {
        btn.classList.toggle(
          "active",
          !imported &&
            !this.settings.design &&
            btn.dataset.skinId === this.settings.skinId,
        );
      });

    this.card
      .querySelectorAll<HTMLButtonElement>("[data-eye-style]")
      .forEach((btn) => {
        btn.classList.toggle(
          "active",
          !imported && btn.dataset.eyeStyle === this.settings.eyeStyle,
        );
      });

    const activeShapeVal =
      this.settings.shape === null ? "default" : String(this.settings.shape);
    this.card
      .querySelectorAll<HTMLButtonElement>("[data-shape-val]")
      .forEach((btn) => {
        btn.classList.toggle(
          "active",
          !imported &&
            !this.settings.design &&
            btn.dataset.shapeVal === activeShapeVal,
        );
      });

    this.card
      .querySelectorAll<HTMLButtonElement>("[data-decl-shape]")
      .forEach((btn) => {
        btn.classList.toggle(
          "active",
          !imported && btn.dataset.declShape === activeDeclId,
        );
      });

    const activeColor = this.settings.bodyColor.toLowerCase();
    this.card
      .querySelectorAll<HTMLButtonElement>("[data-swatch-hex]")
      .forEach((btn) => {
        btn.classList.toggle(
          "active",
          !imported && btn.dataset.swatchHex === activeColor,
        );
      });

    this.card
      .querySelectorAll<HTMLButtonElement>("[data-material]")
      .forEach((btn) => {
        btn.classList.toggle(
          "active",
          !imported && btn.dataset.material === this.settings.material,
        );
      });

    this.card
      .querySelectorAll<HTMLButtonElement>("[data-acc-id]")
      .forEach((btn) => {
        const id = btn.dataset.accId!;
        btn.classList.toggle(
          "active",
          !imported && this.settings.attachments.includes(id),
        );
      });

    const accCount = imported ? 0 : this.settings.attachments.length;
    if (this.accTabBadge) {
      this.accTabBadge.textContent = String(accCount);
      this.accTabBadge.hidden = accCount === 0;
    }
    if (this.accCountBadge) {
      this.accCountBadge.textContent =
        accCount > 0 ? `已戴 ${accCount}` : "未佩戴";
    }
    if (this.clearAccBtn) {
      this.clearAccBtn.hidden = accCount === 0;
    }

    this.card
      .querySelectorAll<HTMLButtonElement>("[data-quick-prop-size]")
      .forEach((btn) => {
        btn.classList.toggle(
          "active",
          Math.abs(
            Number(btn.dataset.quickPropSize) - this.settings.propSize,
          ) < 0.01,
        );
      });

    this.card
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
      "propSize",
      this.settings.propSize,
      `${Math.round(this.settings.propSize * 100)}%`,
    );
    this.updateRangeEl(
      "idleSleepSeconds",
      this.settings.idleSleepSeconds,
      this.settings.idleSleepSeconds === 0
        ? "不自动打盹"
        : `${this.settings.idleSleepSeconds} 秒后`,
    );

    const clearBtn = this.card.querySelector<HTMLButtonElement>(
      "[data-clear-custom]",
    );
    if (clearBtn) {
      clearBtn.hidden = !imported;
    }
  }

  private renderPermissionBox() {
    if (!this.permBox) return;
    this.permBox.innerHTML = "";
    const p = this.permission;

    const top = document.createElement("div");
    top.className = "perm-top";
    const topLeft = document.createElement("div");
    topLeft.className = "perm-top-left";
    const dot = document.createElement("span");
    dot.className = `perm-dot ${p?.granted ? "ok" : "warn"}`;
    const label = document.createElement("span");
    label.className = "perm-title";
    label.textContent = !p
      ? "正在检测全局键鼠权限..."
      : p.granted
        ? p.secureInputActive
          ? "隐私捂眼保护中（已暂停监听）"
          : "全局键鼠响应正常"
        : "等待 macOS 输入监控授权";
    topLeft.append(dot, label);

    const demoPrivacyBtn = document.createElement("button");
    demoPrivacyBtn.type = "button";
    demoPrivacyBtn.className = "mini-link-btn";
    demoPrivacyBtn.dataset.demoPrivacy = "true";
    demoPrivacyBtn.textContent = "演示捂眼";
    demoPrivacyBtn.addEventListener("click", () => {
      this.callbacks.onDemoPrivacy();
      this.showToast("已触发 3 秒密码防窥捂眼演示");
    });

    top.append(topLeft, demoPrivacyBtn);

    const note = document.createElement("div");
    note.className = "perm-note";
    note.textContent =
      p?.note ??
      "仅映射按键物理区位与鼠标坐标，绝不记录输入文本；遇到密码或敏感输入框时猫猫会自动捂住眼睛并停止监听。";

    this.permBox.append(top, note);

    if (p && p.platform === "macos" && !p.granted) {
      const actions = document.createElement("div");
      actions.className = "footer-actions";
      const reqBtn = document.createElement("button");
      reqBtn.type = "button";
      reqBtn.className = "action-btn primary compact";
      reqBtn.textContent = "申请输入监控权限";
      reqBtn.addEventListener("click", () =>
        this.callbacks.onRequestPermission(),
      );
      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "action-btn subtle compact";
      openBtn.textContent = "打开系统设置";
      openBtn.addEventListener("click", () => this.callbacks.onOpenSettings());
      actions.append(reqBtn, openBtn);
      this.permBox.append(actions);
    }
  }

  private renderUpdateBox() {
    if (!this.updateBox) return;
    this.updateBox.innerHTML = "";

    const st = this.updateState;
    const row = document.createElement("div");
    row.className = "update-row";

    const info = document.createElement("div");
    info.className = "update-info";

    const verLine = document.createElement("div");
    verLine.className = "update-version-line";
    const ver = document.createElement("span");
    ver.className = "update-version";
    ver.textContent = `Mofli Deskpet v${this.appMeta.version}`;
    verLine.append(ver);

    if (st.kind === "available") {
      const badge = document.createElement("span");
      badge.className = `update-pill ${st.mode === "auto" ? "auto" : "manual"}`;
      badge.textContent = `新版本 v${st.version}`;
      verLine.append(badge);
    } else if (st.kind === "up-to-date") {
      const badge = document.createElement("span");
      badge.className = "update-pill ok";
      badge.textContent = "已是最新";
      verLine.append(badge);
    }

    const sub = document.createElement("span");
    sub.className = "update-sub";

    if (st.kind === "checking") {
      sub.textContent = "正在自动检测最新版本...";
    } else if (st.kind === "up-to-date") {
      sub.textContent = this.appMeta.updaterConfigured
        ? "当前已是最新版本（支持自动检测与一键更新）"
        : "当前已是最新版本（有新版时将提示手动下载）";
    } else if (st.kind === "available") {
      if (st.mode === "auto") {
        sub.textContent = `发现新版本 v${st.version}，支持应用内自动下载并重启安装`;
      } else {
        sub.textContent =
          st.fallbackReason ||
          `发现新版本 v${st.version}（当前版本暂不支持自动安装，请打开页面手动下载）`;
      }
    } else if (st.kind === "downloading") {
      sub.textContent = `正在下载 v${st.version} 更新包 ${st.progress}%...`;
    } else if (st.kind === "error") {
      sub.textContent = st.message;
    } else {
      sub.textContent = this.appMeta.updaterConfigured
        ? "支持自动检测更新与一键安装（失败时自动降级手动下载）"
        : "支持自动检测新版本，发现新版可一键打开下载页手动更新";
    }

    info.append(verLine, sub);
    row.append(info);

    if (st.kind === "idle" || st.kind === "up-to-date" || st.kind === "checking") {
      const checkBtn = document.createElement("button");
      checkBtn.type = "button";
      checkBtn.className = "action-btn subtle compact";
      checkBtn.textContent = st.kind === "checking" ? "检查中..." : "检查更新";
      checkBtn.disabled = st.kind === "checking";
      checkBtn.addEventListener("click", () => this.callbacks.onCheckUpdate());
      row.append(checkBtn);
    }

    this.updateBox.append(row);

    // Downloading progress bar
    if (st.kind === "downloading") {
      const bar = document.createElement("div");
      bar.className = "update-progress-track";
      const fill = document.createElement("div");
      fill.className = "update-progress-fill";
      fill.style.width = `${Math.max(4, Math.min(100, st.progress))}%`;
      bar.append(fill);
      this.updateBox.append(bar);
    }

    // Available release details & action buttons
    if (st.kind === "available") {
      if (st.assetName && st.mode === "manual") {
        const assetHint = document.createElement("div");
        assetHint.className = "update-asset-hint";
        assetHint.textContent = `推荐安装包：${st.assetName}`;
        this.updateBox.append(assetHint);
      }

      if (st.body) {
        const notes = document.createElement("div");
        notes.className = "update-notes";
        notes.textContent = st.body;
        this.updateBox.append(notes);
      }

      const actions = document.createElement("div");
      actions.className = "update-actions";

      if (st.mode === "auto") {
        const installBtn = document.createElement("button");
        installBtn.type = "button";
        installBtn.className = "action-btn primary compact";
        installBtn.textContent = "立即自动更新";
        installBtn.addEventListener("click", () =>
          this.callbacks.onInstallUpdate(),
        );
        const manualBtn = document.createElement("button");
        manualBtn.type = "button";
        manualBtn.className = "action-btn subtle compact";
        manualBtn.textContent = "官网手动下载";
        manualBtn.addEventListener("click", () =>
          this.callbacks.onOpenDownloadPage(st.downloadUrl),
        );
        actions.append(installBtn, manualBtn);
      } else {
        const dlBtn = document.createElement("button");
        dlBtn.type = "button";
        dlBtn.className = "action-btn primary compact";
        dlBtn.textContent = "前往官网下载最新版";
        dlBtn.addEventListener("click", () =>
          this.callbacks.onOpenDownloadPage(st.downloadUrl),
        );
        const ghBtn = document.createElement("button");
        ghBtn.type = "button";
        ghBtn.className = "action-btn subtle compact";
        ghBtn.textContent = "GitHub 备用";
        ghBtn.addEventListener("click", () =>
          this.callbacks.onOpenDownloadPage(st.releaseUrl),
        );
        actions.append(dlBtn, ghBtn);
      }

      const skipBtn = document.createElement("button");
      skipBtn.type = "button";
      skipBtn.className = "update-link-btn";
      skipBtn.textContent = "忽略此版本";
      skipBtn.addEventListener("click", () =>
        this.callbacks.onSkipUpdateVersion(st.version),
      );
      actions.append(skipBtn);

      this.updateBox.append(actions);
    } else if (st.kind === "error") {
      const actions = document.createElement("div");
      actions.className = "update-actions";

      const fallbackBtn = document.createElement("button");
      fallbackBtn.type = "button";
      fallbackBtn.className = "action-btn primary compact";
      fallbackBtn.textContent = "前往官网下载";
      fallbackBtn.addEventListener("click", () =>
        this.callbacks.onOpenDownloadPage(st.fallbackUrl),
      );

      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "action-btn subtle compact";
      retryBtn.textContent = "重试检查";
      retryBtn.addEventListener("click", () => this.callbacks.onCheckUpdate());

      const ghBtn = document.createElement("button");
      ghBtn.type = "button";
      ghBtn.className = "update-link-btn";
      ghBtn.textContent = "GitHub 发行页";
      ghBtn.addEventListener("click", () =>
        this.callbacks.onOpenDownloadPage(GITHUB_RELEASES_URL),
      );

      actions.append(fallbackBtn, retryBtn, ghBtn);
      this.updateBox.append(actions);
    } else if (st.kind === "idle" || st.kind === "up-to-date") {
      const links = document.createElement("div");
      links.className = "update-footer-links";

      const webBtn = document.createElement("button");
      webBtn.type = "button";
      webBtn.className = "update-link-btn";
      webBtn.textContent = "官网 mofli.superun.yun";
      webBtn.addEventListener("click", () =>
        this.callbacks.onOpenDownloadPage(OFFICIAL_DOWNLOAD_PAGE_URL),
      );

      const relBtn = document.createElement("button");
      relBtn.type = "button";
      relBtn.className = "update-link-btn";
      relBtn.textContent = "GitHub 备用";
      relBtn.addEventListener("click", () =>
        this.callbacks.onOpenDownloadPage(GITHUB_RELEASES_URL),
      );

      links.append(webBtn, relBtn);
      this.updateBox.append(links);
    }
  }
}
