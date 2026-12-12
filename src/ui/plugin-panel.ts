import {
  PLUGIN_CATEGORY_LABELS,
  type PluginCategory,
  type PluginIconId,
  type PluginInspectorSection,
  type PluginManagerSnapshot,
  type PluginRuntimeItem,
  type PluginSettingField,
} from "../plugins/types.js";

export interface PluginPanelCallbacks {
  onToggleEnabled(pluginId: string, enabled: boolean): void;
  onUpdateConfig(pluginId: string, patch: Record<string, unknown>): void;
  onInvokeAction(pluginId: string, actionId: string, payload?: unknown): void;
  onRemoveExternal(pluginId: string): void;
  onOpenCommunityPlugins(): void;
  onShowToast(message: string): void;
}

type CategoryFilterId = "all" | "work" | "health" | "fun" | "dev";

const CATEGORY_TABS: readonly { id: CategoryFilterId; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "work", label: "职场效率" },
  { id: "health", label: "健康养生" },
  { id: "fun", label: "摸鱼解压" },
  { id: "dev", label: "开发者" },
];

const PLUGIN_ICONS: Record<PluginIconId, string> = {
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

const WEEKDAY_LABELS = ["日", "一", "二", "三", "四", "五", "六"];

function makePluginIcon(icon: PluginIconId | undefined): HTMLSpanElement {
  const span = document.createElement("span");
  span.className = "plugin-card-icon";
  span.innerHTML = PLUGIN_ICONS[icon ?? "puzzle"] ?? PLUGIN_ICONS.puzzle;
  return span;
}

function matchesCategory(
  plugin: PluginRuntimeItem,
  filter: CategoryFilterId,
): boolean {
  if (filter === "all") return true;
  const cat: PluginCategory = plugin.manifest.category ?? "other";
  return cat === filter;
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;opacity:0;pointer-events:none;";
    document.body.append(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    return true;
  } catch {
    return false;
  }
}

/**
 * Workshop "插件中心" panel:
 * - Top summary bar (active count, website connection status, go to official community)
 * - Category filter tag bar (全部 / 职场效率 / 健康养生 / 摸鱼解压 / 开发者)
 * - Clickable plugin roster cards with quick enable/disable switches
 * - Selected plugin inspector (schema-driven settings form, inline forms, live status/action/list panels)
 */
export class PluginCenterPanel {
  readonly root: HTMLDivElement;
  private callbacks: PluginPanelCallbacks;
  private snapshot: PluginManagerSnapshot | null = null;
  private activeCategory: CategoryFilterId = "all";
  private selectedPluginId: string | null = null;
  private lastRenderSig = "";

  private summaryBar!: HTMLDivElement;
  private categoryBar!: HTMLDivElement;
  private cardsGrid!: HTMLDivElement;
  private detailHost!: HTMLDivElement;

  constructor(parent: HTMLElement, callbacks: PluginPanelCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement("div");
    this.root.className = "plugin-center-root";

    this.summaryBar = document.createElement("div");
    this.summaryBar.className = "plugin-toolbar-card";

    this.categoryBar = document.createElement("div");
    this.categoryBar.className = "plugin-category-bar";

    this.cardsGrid = document.createElement("div");
    this.cardsGrid.className = "plugin-cards-grid";

    this.detailHost = document.createElement("div");
    this.detailHost.className = "plugin-detail-host";

    this.root.append(
      this.summaryBar,
      this.categoryBar,
      this.cardsGrid,
      this.detailHost,
    );
    parent.append(this.root);
    this.renderEmpty();
  }

  setSnapshot(snapshot: PluginManagerSnapshot) {
    this.snapshot = snapshot;
    const filtered = snapshot.plugins.filter((p) =>
      matchesCategory(p, this.activeCategory),
    );
    if (
      !this.selectedPluginId ||
      !snapshot.plugins.some((p) => p.id === this.selectedPluginId)
    ) {
      this.selectedPluginId =
        filtered[0]?.id ?? snapshot.plugins[0]?.id ?? null;
    }
    this.render();
  }

  private renderEmpty() {
    this.summaryBar.innerHTML = "";
    const msg = document.createElement("span");
    msg.className = "plugin-toolbar-sub";
    msg.textContent = "正在加载插件运行时状态...";
    this.summaryBar.append(msg);
  }

  private render() {
    if (!this.snapshot) return;
    const snap = this.snapshot;

    const activeEl = document.activeElement as HTMLElement | null;
    const isEditingField =
      activeEl &&
      this.detailHost.contains(activeEl) &&
      (activeEl.tagName === "INPUT" ||
        activeEl.tagName === "SELECT" ||
        activeEl.tagName === "TEXTAREA");
    const dynHostExisting = this.detailHost.querySelector(
      "[data-plugin-dynamic-sections]",
    ) as HTMLElement | null;
    const isEditingDynamicForm = Boolean(
      isEditingField && dynHostExisting && dynHostExisting.contains(activeEl),
    );

    const visiblePlugins = snap.plugins.filter((p) =>
      matchesCategory(p, this.activeCategory),
    );

    this.renderToolbar(snap);
    this.renderCategoryBar(snap);
    this.renderPluginCards(visiblePlugins);

    const selected =
      visiblePlugins.find((p) => p.id === this.selectedPluginId) ??
      visiblePlugins[0] ??
      null;

    if (!selected) {
      this.lastRenderSig = "__empty__";
      this.detailHost.innerHTML = "";
      return;
    }

    if (selected.id !== this.selectedPluginId) {
      this.selectedPluginId = selected.id;
    }

    const detailSig = JSON.stringify({
      id: selected.id,
      source: selected.source,
      version: selected.manifest.version,
      enabled: selected.enabled,
      active: selected.active,
      error: selected.error,
      summaryBadge: selected.summaryBadge,
      summaryTone: selected.summaryTone,
      config: isEditingField ? "__editing__" : selected.config,
      inspectorSections: isEditingDynamicForm
        ? "__editing_dyn__"
        : selected.inspectorSections,
    });

    if (detailSig === this.lastRenderSig) return;
    this.lastRenderSig = detailSig;

    if (isEditingDynamicForm) {
      // Preserve live user typing inside an inline form section
      return;
    }

    if (isEditingField && dynHostExisting) {
      this.renderInspectorSections(dynHostExisting, selected);
      return;
    }

    this.renderDetail(selected);
  }

  private renderToolbar(snap: PluginManagerSnapshot) {
    this.summaryBar.innerHTML = "";

    const activeCount = snap.plugins.filter((p) => p.enabled).length;
    const totalCount = snap.plugins.length;

    const left = document.createElement("div");
    left.className = "plugin-toolbar-left";

    const title = document.createElement("div");
    title.className = "plugin-toolbar-title";
    title.textContent = `已启用 ${activeCount} / ${totalCount} 个插件`;

    const gwPill = document.createElement("span");
    gwPill.className = `plugin-gw-pill ${snap.gateway.running ? "running" : "idle"}`;
    const gwDot = document.createElement("span");
    gwDot.className = "plugin-gw-dot";
    const gwText = document.createElement("span");
    gwText.textContent = snap.gateway.running
      ? "已连接官网 · 支持一键安装"
      : snap.isDesktop
        ? "等待连接官网"
        : "浏览器预览模式";
    gwPill.append(gwDot, gwText);

    left.append(title, gwPill);

    const actions = document.createElement("div");
    actions.className = "plugin-toolbar-actions";

    const communityBtn = document.createElement("button");
    communityBtn.type = "button";
    communityBtn.className = "plugin-mini-action primary";
    communityBtn.textContent = "去官网装插件 ↗";
    communityBtn.title = "打开 Mofli 官网社区，一键安装更多小插件";
    communityBtn.addEventListener("click", () => {
      this.callbacks.onOpenCommunityPlugins();
    });

    actions.append(communityBtn);
    this.summaryBar.append(left, actions);
  }

  private renderCategoryBar(snap: PluginManagerSnapshot) {
    this.categoryBar.innerHTML = "";
    for (const tab of CATEGORY_TABS) {
      const count = snap.plugins.filter((p) =>
        matchesCategory(p, tab.id),
      ).length;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `plugin-cat-pill${this.activeCategory === tab.id ? " active" : ""}`;
      btn.dataset.pluginCat = tab.id;

      const labelSpan = document.createElement("span");
      labelSpan.textContent = tab.label;

      const countSpan = document.createElement("span");
      countSpan.className = "plugin-cat-count";
      countSpan.textContent = String(count);

      btn.append(labelSpan, countSpan);
      btn.addEventListener("click", () => {
        if (this.activeCategory === tab.id) return;
        this.activeCategory = tab.id;
        const nextList = snap.plugins.filter((p) =>
          matchesCategory(p, this.activeCategory),
        );
        if (!nextList.some((p) => p.id === this.selectedPluginId)) {
          this.selectedPluginId = nextList[0]?.id ?? null;
        }
        this.lastRenderSig = "";
        this.render();
      });

      this.categoryBar.append(btn);
    }
  }

  private renderPluginCards(plugins: readonly PluginRuntimeItem[]) {
    this.cardsGrid.innerHTML = "";

    if (plugins.length === 0) {
      const hasAnyInstalled = (this.snapshot?.plugins.length ?? 0) > 0;
      const empty = document.createElement("div");
      empty.className = "plugin-category-empty";
      if (!hasAnyInstalled) {
        const heading = document.createElement("div");
        heading.className = "plugin-empty-title";
        heading.textContent = "还没有安装小插件";

        const desc = document.createElement("p");
        desc.className = "plugin-empty-desc";
        desc.textContent =
          "Mofli 本体保持纯净轻巧。去官网社区挑选下班倒计时、喝水护眼、番茄专注等小插件，浏览器点一下即可热装生效。";

        const btnRow = document.createElement("div");
        btnRow.className = "plugin-empty-actions";

        const goBtn = document.createElement("button");
        goBtn.type = "button";
        goBtn.className = "plugin-mini-action primary";
        goBtn.textContent = "去官网社区挑选插件 ↗";
        goBtn.addEventListener("click", () => {
          this.callbacks.onOpenCommunityPlugins();
        });

        btnRow.append(goBtn);
        empty.append(heading, desc, btnRow);
      } else {
        const desc = document.createElement("p");
        desc.className = "plugin-empty-desc";
        desc.textContent = "该分类下还没有已安装的插件，去官网社区逛逛吧。";

        const btnRow = document.createElement("div");
        btnRow.className = "plugin-empty-actions";

        const goBtn = document.createElement("button");
        goBtn.type = "button";
        goBtn.className = "plugin-mini-action primary";
        goBtn.textContent = "去官网看看 ↗";
        goBtn.addEventListener("click", () => {
          this.callbacks.onOpenCommunityPlugins();
        });

        btnRow.append(goBtn);
        empty.append(desc, btnRow);
      }
      this.cardsGrid.append(empty);
      return;
    }

    for (const plugin of plugins) {
      const card = document.createElement("div");
      card.className = `plugin-roster-card${plugin.id === this.selectedPluginId ? " selected" : ""}${plugin.enabled ? " is-enabled" : ""}`;
      card.dataset.pluginId = plugin.id;
      card.addEventListener("click", () => {
        if (this.selectedPluginId !== plugin.id) {
          this.selectedPluginId = plugin.id;
          this.lastRenderSig = "";
          this.render();
        }
      });

      const head = document.createElement("div");
      head.className = "plugin-card-head";

      const titleGroup = document.createElement("div");
      titleGroup.className = "plugin-card-title-group";
      titleGroup.append(makePluginIcon(plugin.manifest.icon));

      const nameWrap = document.createElement("div");
      nameWrap.className = "plugin-card-name-wrap";

      const nameRow = document.createElement("div");
      nameRow.className = "plugin-card-name-row";
      const nameEl = document.createElement("span");
      nameEl.className = "plugin-card-name";
      nameEl.textContent = plugin.manifest.name;

      const sourceBadge = document.createElement("span");
      const cat = plugin.manifest.category ?? "other";
      sourceBadge.className = `plugin-source-tag builtin cat-${cat}`;
      sourceBadge.textContent = PLUGIN_CATEGORY_LABELS[cat] ?? "小插件";

      nameRow.append(nameEl, sourceBadge);

      const statusLine = document.createElement("div");
      statusLine.className = `plugin-card-status tone-${plugin.error ? "error" : plugin.summaryTone}`;
      statusLine.textContent = plugin.error
        ? "异常"
        : plugin.enabled
          ? plugin.summaryBadge || "已启用"
          : "已停用";

      nameWrap.append(nameRow, statusLine);
      titleGroup.append(nameWrap);

      const toggleLabel = document.createElement("label");
      toggleLabel.className = "plugin-switch";
      toggleLabel.addEventListener("click", (e) => e.stopPropagation());
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = plugin.enabled;
      input.addEventListener("change", () => {
        this.callbacks.onToggleEnabled(plugin.id, input.checked);
      });
      const track = document.createElement("span");
      track.className = "plugin-switch-track";
      toggleLabel.append(input, track);

      head.append(titleGroup, toggleLabel);

      const desc = document.createElement("div");
      desc.className = "plugin-card-desc";
      desc.textContent = plugin.manifest.description || "暂无简介";

      card.append(head, desc);
      this.cardsGrid.append(card);
    }
  }

  private renderDetail(plugin: PluginRuntimeItem) {
    this.detailHost.innerHTML = "";

    const headerCard = document.createElement("div");
    headerCard.className = "plugin-detail-card";

    const topRow = document.createElement("div");
    topRow.className = "plugin-detail-top";

    const info = document.createElement("div");
    info.className = "plugin-detail-meta";
    const h3 = document.createElement("div");
    h3.className = "plugin-detail-title";
    h3.textContent = `${plugin.manifest.name}  v${plugin.manifest.version}`;
    const sub = document.createElement("div");
    sub.className = "plugin-detail-sub";
    const catLabel =
      PLUGIN_CATEGORY_LABELS[plugin.manifest.category ?? "other"] ?? "其他";
    const authorLabel =
      plugin.manifest.author === "Mofli Official"
        ? "Mofli 官方"
        : plugin.manifest.author;
    sub.textContent = `${catLabel} · ${authorLabel}`;
    info.append(h3, sub);

    topRow.append(info);

    if (plugin.source === "external" || plugin.source === "override") {
      const extBtns = document.createElement("div");
      extBtns.className = "plugin-ext-actions";

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "plugin-mini-action danger";
      delBtn.textContent = "卸载";
      delBtn.addEventListener("click", () => {
        this.callbacks.onRemoveExternal(plugin.id);
        this.callbacks.onShowToast(`已卸载插件「${plugin.manifest.name}」`);
      });

      extBtns.append(delBtn);
      topRow.append(extBtns);
    }

    headerCard.append(topRow);

    if (plugin.error) {
      const errBox = document.createElement("div");
      errBox.className = "plugin-notice tone-error";
      errBox.textContent = `加载/运行异常：${plugin.error}`;
      headerCard.append(errBox);
    }

    this.detailHost.append(headerCard);

    // 1. Dynamic inspector sections first for immediate everyday interaction, or settings?
    // Put dynamic live controls right below header so users can click "喝水+1" / "抽一顿午饭" / "添加提醒" immediately!
    const dynamicHost = document.createElement("div");
    dynamicHost.className = "plugin-dynamic-sections";
    dynamicHost.setAttribute("data-plugin-dynamic-sections", "true");
    this.renderInspectorSections(dynamicHost, plugin);
    this.detailHost.append(dynamicHost);

    // 2. Declarative settings form
    const schema = plugin.manifest.settingsSchema;
    if (schema && schema.length > 0) {
      const formCard = document.createElement("div");
      formCard.className = "plugin-section-card";
      const formTitle = document.createElement("div");
      formTitle.className = "plugin-section-title";
      formTitle.textContent = "插件配置";
      formCard.append(formTitle);

      const fieldsHost = document.createElement("div");
      fieldsHost.className = "plugin-fields-list";
      for (const field of schema) {
        fieldsHost.append(this.renderSettingField(plugin, field));
      }
      formCard.append(fieldsHost);
      this.detailHost.append(formCard);
    }
  }

  private renderSettingField(
    plugin: PluginRuntimeItem,
    field: PluginSettingField,
  ): HTMLElement {
    const val = plugin.config[field.key] ?? field.default;
    const row = document.createElement("div");
    row.className = `plugin-field-row type-${field.type}`;

    const meta = document.createElement("div");
    meta.className = "plugin-field-meta";
    const lbl = document.createElement("div");
    lbl.className = "plugin-field-label";
    lbl.textContent = field.label;
    meta.append(lbl);
    if (field.description) {
      const desc = document.createElement("div");
      desc.className = "plugin-field-desc";
      desc.textContent = field.description;
      meta.append(desc);
    }

    if (field.type === "toggle") {
      const toggleLabel = document.createElement("label");
      toggleLabel.className = "plugin-switch";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = Boolean(val);
      input.addEventListener("change", () => {
        this.callbacks.onUpdateConfig(plugin.id, { [field.key]: input.checked });
      });
      const track = document.createElement("span");
      track.className = "plugin-switch-track";
      toggleLabel.append(input, track);
      row.append(meta, toggleLabel);
      return row;
    }

    if (field.type === "time") {
      const input = document.createElement("input");
      input.type = "time";
      input.className = "plugin-input-time";
      input.value = typeof val === "string" ? val : field.default;
      input.addEventListener("change", () => {
        if (input.value) {
          this.callbacks.onUpdateConfig(plugin.id, { [field.key]: input.value });
        }
      });
      row.append(meta, input);
      return row;
    }

    if (field.type === "slider") {
      const ctrl = document.createElement("div");
      ctrl.className = "plugin-slider-ctrl";
      const numVal = typeof val === "number" ? val : field.default;
      const valBadge = document.createElement("span");
      valBadge.className = "plugin-slider-val";
      valBadge.textContent = `${numVal}${field.unit ?? ""}`;

      const range = document.createElement("input");
      range.type = "range";
      range.className = "plugin-range";
      range.min = String(field.min);
      range.max = String(field.max);
      range.step = String(field.step ?? 1);
      range.value = String(numVal);
      range.addEventListener("input", () => {
        const nextNum = Number(range.value);
        valBadge.textContent = `${nextNum}${field.unit ?? ""}`;
      });
      range.addEventListener("change", () => {
        this.callbacks.onUpdateConfig(plugin.id, {
          [field.key]: Number(range.value),
        });
      });

      ctrl.append(range, valBadge);
      row.append(meta, ctrl);
      return row;
    }

    if (field.type === "number") {
      const wrap = document.createElement("div");
      wrap.className = "plugin-number-wrap";
      const input = document.createElement("input");
      input.type = "number";
      input.className = "plugin-input-text short";
      input.min = String(field.min);
      input.max = String(field.max);
      input.step = String(field.step ?? 1);
      input.value = String(typeof val === "number" ? val : field.default);
      input.addEventListener("change", () => {
        const nextNum = Number(input.value);
        if (Number.isFinite(nextNum)) {
          this.callbacks.onUpdateConfig(plugin.id, { [field.key]: nextNum });
        }
      });
      wrap.append(input);
      if (field.unit) {
        const unit = document.createElement("span");
        unit.className = "plugin-unit";
        unit.textContent = field.unit;
        wrap.append(unit);
      }
      row.append(meta, wrap);
      return row;
    }

    if (field.type === "select") {
      const select = document.createElement("select");
      select.className = "plugin-select";
      for (const opt of field.options) {
        const optionEl = document.createElement("option");
        optionEl.value = opt.value;
        optionEl.textContent = opt.label;
        if (opt.value === val) optionEl.selected = true;
        select.append(optionEl);
      }
      select.addEventListener("change", () => {
        this.callbacks.onUpdateConfig(plugin.id, { [field.key]: select.value });
      });
      row.append(meta, select);
      return row;
    }

    if (field.type === "weekdays") {
      const selectedDays = new Set<number>(
        Array.isArray(val) ? val.map(Number) : field.default,
      );
      const pills = document.createElement("div");
      pills.className = "plugin-weekdays-row";
      const order = [1, 2, 3, 4, 5, 6, 0];
      for (const dayIdx of order) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `plugin-day-pill${selectedDays.has(dayIdx) ? " active" : ""}`;
        btn.textContent = WEEKDAY_LABELS[dayIdx]!;
        btn.addEventListener("click", () => {
          const next = new Set(selectedDays);
          if (next.has(dayIdx)) next.delete(dayIdx);
          else next.add(dayIdx);
          this.callbacks.onUpdateConfig(plugin.id, {
            [field.key]: Array.from(next).sort((a, b) => a - b),
          });
        });
        pills.append(btn);
      }
      row.append(meta, pills);
      return row;
    }

    const input = document.createElement("input");
    input.type = "text";
    input.className = "plugin-input-text";
    input.placeholder = field.placeholder ?? "";
    input.value = typeof val === "string" ? val : field.default;
    input.addEventListener("change", () => {
      this.callbacks.onUpdateConfig(plugin.id, { [field.key]: input.value });
    });
    row.append(meta, input);
    return row;
  }

  private renderInspectorSections(
    host: HTMLElement,
    plugin: PluginRuntimeItem,
  ) {
    host.innerHTML = "";
    if (!plugin.enabled) {
      const notice = document.createElement("div");
      notice.className = "plugin-notice tone-info";
      notice.textContent = "该插件当前处于停用状态，打开右上角开关即可启用。";
      host.append(notice);
      return;
    }

    for (const section of plugin.inspectorSections) {
      host.append(this.renderOneSection(plugin.id, section));
    }
  }

  private renderOneSection(
    pluginId: string,
    section: PluginInspectorSection,
  ): HTMLElement {
    if (section.kind === "notice") {
      const box = document.createElement("div");
      box.className = `plugin-notice tone-${section.tone}`;
      box.textContent = section.text;
      return box;
    }

    const card = document.createElement("div");
    card.className = "plugin-section-card";

    if (section.title) {
      const title = document.createElement("div");
      title.className = "plugin-section-title";
      title.textContent = section.title;
      card.append(title);
    }

    if (section.kind === "status") {
      const grid = document.createElement("div");
      grid.className = "plugin-status-grid";
      for (const item of section.items) {
        const row = document.createElement("div");
        row.className = "plugin-status-row";
        const k = document.createElement("span");
        k.className = "plugin-status-key";
        k.textContent = item.label;

        const right = document.createElement("div");
        right.className = "plugin-status-right";

        const v = document.createElement("span");
        v.className = `plugin-status-val tone-${item.tone ?? "neutral"}`;
        v.textContent = item.value;
        right.append(v);

        if (item.copyValue) {
          const copyBtn = document.createElement("button");
          copyBtn.type = "button";
          copyBtn.className = "plugin-copy-chip";
          copyBtn.textContent = "复制";
          const txt = item.copyValue;
          copyBtn.addEventListener("click", async () => {
            const ok = await copyToClipboard(txt);
            this.callbacks.onShowToast(ok ? "已复制到剪贴板" : "复制失败");
          });
          right.append(copyBtn);
        }

        row.append(k, right);
        grid.append(row);
      }
      card.append(grid);
      return card;
    }

    if (section.kind === "actions") {
      if (section.description) {
        const desc = document.createElement("div");
        desc.className = "plugin-section-desc";
        desc.textContent = section.description;
        card.append(desc);
      }
      const row = document.createElement("div");
      row.className = "plugin-actions-wrap";
      for (const btnSpec of section.buttons) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `plugin-action-btn tone-${btnSpec.tone ?? "default"}`;
        btn.textContent = btnSpec.label;
        btn.disabled = Boolean(btnSpec.disabled);
        btn.addEventListener("click", () => {
          this.callbacks.onInvokeAction(pluginId, btnSpec.id, btnSpec.payload);
        });
        row.append(btn);
      }
      card.append(row);
      return card;
    }

    if (section.kind === "form") {
      if (section.description) {
        const desc = document.createElement("div");
        desc.className = "plugin-section-desc";
        desc.textContent = section.description;
        card.append(desc);
      }
      const form = document.createElement("form");
      form.className = "plugin-inline-form";
      const inputs = new Map<string, HTMLInputElement>();

      for (const field of section.fields) {
        const input = document.createElement("input");
        input.type = field.type;
        input.name = field.name;
        input.className =
          field.type === "time"
            ? "plugin-input-time plugin-form-short"
            : `plugin-input-text ${field.width === "short" ? "plugin-form-short" : "plugin-form-flex"}`;
        if (field.placeholder) input.placeholder = field.placeholder;
        if (field.defaultValue !== undefined) input.value = field.defaultValue;
        input.addEventListener("blur", () => {
          // Allow delayed snapshot updates to catch up once user leaves the input
          window.setTimeout(() => {
            this.lastRenderSig = "";
          }, 120);
        });
        inputs.set(field.name, input);
        form.append(input);
      }

      const submitBtn = document.createElement("button");
      submitBtn.type = "submit";
      submitBtn.className = "plugin-action-btn tone-primary plugin-form-submit";
      submitBtn.textContent = section.submitLabel;
      form.append(submitBtn);

      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const values: Record<string, string> = {};
        for (const [name, input] of inputs) {
          values[name] = input.value;
        }
        // Clear inputs and blur so next snapshot renders the newly added item immediately
        for (const input of inputs.values()) {
          input.value = "";
          input.blur();
        }
        this.lastRenderSig = "";
        this.callbacks.onInvokeAction(pluginId, section.actionId, values);
      });

      card.append(form);
      return card;
    }

    if (section.kind === "list") {
      if (section.items.length === 0) {
        const empty = document.createElement("div");
        empty.className = "plugin-list-empty";
        empty.textContent = section.emptyText ?? "暂无记录";
        card.append(empty);
        return card;
      }

      const list = document.createElement("div");
      list.className = "plugin-item-list";
      for (const item of section.items) {
        const row = document.createElement("div");
        row.className = "plugin-list-row";

        const body = document.createElement("div");
        body.className = "plugin-list-body";
        const t = document.createElement("div");
        t.className = "plugin-list-title";
        t.textContent = item.title;
        body.append(t);

        if (item.subtitle || item.meta) {
          const s = document.createElement("div");
          s.className = "plugin-list-sub";
          s.textContent = [item.subtitle, item.meta].filter(Boolean).join(" · ");
          body.append(s);
        }

        const right = document.createElement("div");
        right.className = "plugin-list-right";

        if (item.badge) {
          const b = document.createElement("span");
          b.className = `plugin-list-badge tone-${item.tone ?? "neutral"}`;
          b.textContent = item.badge;
          right.append(b);
        }

        if (item.actionLabel && item.actionId) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "plugin-copy-chip";
          btn.textContent = item.actionLabel;
          const aid = item.actionId;
          const payload = item.payload;
          btn.addEventListener("click", () => {
            this.callbacks.onInvokeAction(pluginId, aid, payload);
          });
          right.append(btn);
        }

        row.append(body, right);
        list.append(row);
      }
      card.append(list);
      return card;
    }

    // Code block section
    if (section.description) {
      const desc = document.createElement("div");
      desc.className = "plugin-section-desc";
      desc.textContent = section.description;
      card.append(desc);
    }

    const pre = document.createElement("pre");
    pre.className = "plugin-code-block";
    pre.textContent = section.code;
    card.append(pre);

    const bar = document.createElement("div");
    bar.className = "plugin-actions-wrap";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "plugin-action-btn tone-default";
    copyBtn.textContent = section.copyLabel ?? "复制代码";
    copyBtn.addEventListener("click", async () => {
      const ok = await copyToClipboard(section.code);
      this.callbacks.onShowToast(ok ? "配置片段已复制到剪贴板" : "复制失败");
    });
    bar.append(copyBtn);

    if (section.actionButtons) {
      for (const act of section.actionButtons) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `plugin-action-btn tone-${act.tone ?? "default"}`;
        btn.textContent = act.label;
        btn.disabled = Boolean(act.disabled);
        btn.addEventListener("click", () => {
          this.callbacks.onInvokeAction(pluginId, act.id, act.payload);
        });
        bar.append(btn);
      }
    }

    card.append(bar);
    return card;
  }
}
