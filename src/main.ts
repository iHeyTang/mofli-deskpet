import "./styles.css";
import {
  createDesktopBridge,
  type DesktopBridge,
  type PendingUpdate,
  type StudioEquipRequest,
  type StudioImportRequest,
  type VaultSyncRequest,
} from "./bridge/desktop.js";
import {
  loadIgnoredUpdateVersion,
  OFFICIAL_DOWNLOAD_PAGE_URL,
  OFFICIAL_WEBSITE_HOST,
  saveIgnoredUpdateVersion,
} from "./bridge/updater.js";
import {
  DeskPetController,
  type ControllerCallbacks,
} from "./pet/controller.js";
import { PetCrowdCoordinator } from "./pet/crowd.js";
import {
  MAX_CROWD_PETS,
  allocateNextBuddySlot,
  createDefaultBuddyProfile,
  getPetDisplayName,
  loadBuddies,
  loadSettings,
  mergeSharedGlobalSettings,
  normalizeImportedBundleForSettings,
  saveBuddies,
  saveSettings,
  setDeskPropOnSettings,
  toggleAccessoryOnSettings,
  upsertSavedPreset,
} from "./pet/presets.js";
import {
  parseIncomingVaultAttachment,
  upsertSyncedVaultAttachment,
} from "./pet/vault.js";
import type {
  AppMetaInfo,
  BuddyProfile,
  BuddyRosterSyncPayload,
  BuddySettingsSyncPayload,
  CrowdDirective,
  CrowdDragSignal,
  DeskSettings,
  DesktopWorkArea,
} from "./types.js";
import {
  DeskWorkshopUI,
  type CrowdRosterItem,
  type WorkshopTab,
} from "./ui/controls.js";
import { PetHoverPill } from "./ui/pet-pill.js";
import { PluginOverlayDock } from "./ui/plugin-overlay.js";
import { BUILTIN_PLUGINS } from "./plugins/builtin/index.js";
import { PluginManager } from "./plugins/host.js";

const AUTO_CHECK_INITIAL_DELAY_MS = 4500;
const AUTO_CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000;
const BASE_PET_WINDOW_PX = 224;

type CrowdActionPayload =
  | { action: "add-buddy"; buddy?: BuddyProfile }
  | { action: "remove-buddy"; petId: string }
  | { action: "greet" }
  | { action: "arrange" }
  | { action: "buddy-ready"; petId: string };

const DEMO_SEQUENCE = [
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyJ",
  "KeyK",
  "KeyF",
  "KeyL",
  "KeyE",
  "KeyI",
  "KeyR",
  "Space",
  "KeyW",
  "KeyO",
  "Enter",
];

function buildRosterItems(
  mainSettings: DeskSettings,
  buddies: readonly BuddyProfile[],
): CrowdRosterItem[] {
  return [
    {
      id: "main",
      name: getPetDisplayName(mainSettings),
      color: mainSettings.bodyColor,
      isPrimary: true,
    },
    ...buddies.map((b) => ({
      id: b.id,
      name: getPetDisplayName(b.settings),
      color: b.settings.bodyColor,
      isPrimary: false,
    })),
  ];
}

function createPreviewPet(
  mount: HTMLElement,
  settings: DeskSettings,
  callbacks: ControllerCallbacks = {},
): DeskPetController {
  const stage = document.createElement("div");
  stage.className = "pet-stage workshop-preview-stage";
  const petHost = document.createElement("div");
  petHost.className = "mofli-pet-host";
  stage.append(petHost);
  mount.append(stage);

  // Preview always uses fixed scale=1 inside its showcase frame so changing
  // desktop pet scale doesn't shrink/clip the studio preview.
  return new DeskPetController(
    stage,
    petHost,
    {
      ...settings,
      scale: 1,
    },
    callbacks,
    "preview",
  );
}

function createUpdaterController(
  bridge: DesktopBridge,
  workshop: DeskWorkshopUI,
  onUpdateNotice?: (update: PendingUpdate | null) => void,
) {
  let appMeta: AppMetaInfo = {
    version: "0.3.0",
    updaterConfigured: false,
    platform: bridge.isTauri ? undefined : "web",
  };
  let metaLoaded = false;
  let pendingUpdate: PendingUpdate | null = null;
  let checking = false;

  const ensureMeta = async (): Promise<AppMetaInfo> => {
    if (metaLoaded) return appMeta;
    try {
      appMeta = await bridge.getAppMeta();
      metaLoaded = true;
      workshop.setAppMeta(appMeta);
    } catch {
      // Keep default fallback meta
    }
    return appMeta;
  };

  const openDownloadPage = async (url: string) => {
    try {
      await bridge.openExternalUrl(url);
      const label = url.includes("/community")
        ? "官网社区"
        : url.includes("/studio")
          ? "AI 捏宠工坊"
          : url.includes("/vault")
            ? "云端仓库"
            : "官网页面";
      workshop.showToast(`已在浏览器打开${label}`);
    } catch {
      workshop.showToast(`无法打开浏览器，请手动访问 ${OFFICIAL_WEBSITE_HOST}`);
    }
  };

  const setAvailableState = (found: PendingUpdate) => {
    workshop.setUpdateState({
      kind: "available",
      version: found.version,
      mode: found.mode,
      body: found.body,
      releaseUrl: found.releaseUrl,
      downloadUrl: found.downloadUrl,
      websiteUrl: found.websiteUrl,
      installerUrl: found.installerUrl,
      assetName: found.assetName,
      assetSizeBytes: found.assetSizeBytes,
      mirrored: found.mirrored,
      fallbackReason: found.fallbackReason,
    });
    const trayText =
      found.mode === "auto"
        ? `发现新版本 v${found.version} · 点击更新...`
        : found.mode === "installer"
          ? `发现新版本 v${found.version} · 点击下载安装包...`
          : `发现新版本 v${found.version}（官网下载）...`;
    void bridge.setTrayUpdateLabel(trayText).catch(() => {});
    onUpdateNotice?.(found);
  };

  const runUpdateCheck = async (silent = false) => {
    if (checking) return;
    checking = true;
    const meta = await ensureMeta();
    if (!silent) {
      workshop.setUpdateState({ kind: "checking" });
    }
    try {
      const found = await bridge.checkForUpdate(meta);
      pendingUpdate = found;
      if (found) {
        if (silent && loadIgnoredUpdateVersion() === found.version) {
          return;
        }
        if (!silent) {
          saveIgnoredUpdateVersion(null);
        }
        setAvailableState(found);
        if (!silent) {
          workshop.showToast(
            found.mode === "auto"
              ? `发现新版本 v${found.version}，可一键自动更新`
              : found.mode === "installer"
                ? `发现新版本 v${found.version}，可直接下载并打开安装包`
                : `发现新版本 v${found.version}，请前往官网下载更新`,
          );
        }
      } else {
        workshop.setUpdateState({ kind: "up-to-date", checkedAt: Date.now() });
        void bridge.setTrayUpdateLabel(null).catch(() => {});
        onUpdateNotice?.(null);
        if (!silent) workshop.showToast("当前已是最新版本");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "检查更新失败";
      if (!silent) {
        workshop.setUpdateState({
          kind: "error",
          message: `${msg}，可直接前往官网下载最新版本`,
          fallbackUrl: OFFICIAL_DOWNLOAD_PAGE_URL,
          websiteUrl: OFFICIAL_DOWNLOAD_PAGE_URL,
        });
        workshop.showToast("检查更新失败，可点击前往官网下载");
      }
    } finally {
      checking = false;
    }
  };

  const runInstallUpdate = async () => {
    if (!pendingUpdate) return;
    if (
      (pendingUpdate.mode !== "auto" && pendingUpdate.mode !== "installer") ||
      !pendingUpdate.install
    ) {
      await openDownloadPage(pendingUpdate.downloadUrl || pendingUpdate.websiteUrl);
      return;
    }

    const target = pendingUpdate;
    const installFn = target.install;
    if (!installFn) {
      await openDownloadPage(target.downloadUrl || target.websiteUrl);
      return;
    }
    workshop.setUpdateState({
      kind: "downloading",
      version: target.version,
      progress: 0,
      stage: "downloading",
    });
    try {
      const result = await installFn((progress, stage) => {
        workshop.setUpdateState({
          kind: "downloading",
          version: target.version,
          progress,
          stage: stage ?? "downloading",
        });
      });
      if (target.mode === "installer" && result) {
        workshop.setUpdateState({
          kind: "downloaded",
          version: target.version,
          fileName: result.fileName,
          filePath: result.filePath,
          verifiedSha256: result.verifiedSha256,
          reusedExisting: result.reusedExisting,
          downloadUrl: target.downloadUrl,
        });
        workshop.showToast(
          result.reusedExisting
            ? "已复用本地已校验安装包并打开，按提示完成安装"
            : "安装包已下载校验并打开，按系统提示完成更新",
        );
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : "下载安装包失败";
      pendingUpdate = {
        ...target,
        mode: "manual",
        install: undefined,
        fallbackReason:
          target.mode === "auto"
            ? `自动更新暂不可用（${reason}），已切换为官网手动下载`
            : `应用内下载未完成（${reason}），已为您打开官网下载页`,
      };
      setAvailableState(pendingUpdate);
      workshop.showToast("已为您打开官网下载页面");
      await openDownloadPage(pendingUpdate.downloadUrl || pendingUpdate.websiteUrl);
    }
  };

  const skipUpdateVersion = (version: string) => {
    saveIgnoredUpdateVersion(version);
    pendingUpdate = null;
    workshop.setUpdateState({ kind: "idle" });
    void bridge.setTrayUpdateLabel(null).catch(() => {});
    onUpdateNotice?.(null);
    workshop.showToast(`已暂时忽略 v${version} 更新提醒`);
  };

  void ensureMeta();

  return {
    runUpdateCheck,
    runInstallUpdate,
    openDownloadPage,
    skipUpdateVersion,
  };
}

/**
 * Standalone native Settings Workshop window (?window=settings in Tauri).
 * Supports independent per-pet customization + multi-pet squad management.
 */
async function bootstrapSettingsWindow(
  appRoot: HTMLElement,
  bridge: DesktopBridge,
  params: URLSearchParams,
) {
  document.body.classList.add("settings-window");

  let mainSettings: DeskSettings = loadSettings();
  let buddies: BuddyProfile[] = loadBuddies();
  const requestedPetId = params.get("petId");
  let activePetId =
    requestedPetId &&
    (requestedPetId === "main" || buddies.some((b) => b.id === requestedPetId))
      ? requestedPetId
      : "main";

  let previewController!: DeskPetController;
  let updater!: ReturnType<typeof createUpdaterController>;

  const getActiveSettings = (): DeskSettings => {
    if (activePetId === "main") return mainSettings;
    return buddies.find((b) => b.id === activePetId)?.settings ?? mainSettings;
  };

  const refreshWorkshopUi = () => {
    const active = getActiveSettings();
    previewController.applySettings({ ...active, scale: 1 });
    workshop.setSettings(active);
    workshop.setCrowdRoster(
      buildRosterItems(mainSettings, buddies),
      activePetId,
    );
    workshop.setPropStates(
      previewController.getPropStates(),
      previewController.getActivePropStateId(),
    );
  };

  const selectPet = (petId: string) => {
    if (petId !== "main" && !buddies.some((b) => b.id === petId)) {
      activePetId = "main";
    } else {
      activePetId = petId;
    }
    refreshWorkshopUi();
  };

  const applyAndSync = (next: DeskSettings) => {
    const prevGlobal = mainSettings;
    const globalChanged =
      next.scale !== prevGlobal.scale ||
      next.clickThrough !== prevGlobal.clickThrough ||
      next.autoCheckUpdates !== prevGlobal.autoCheckUpdates ||
      next.idleSleepSeconds !== prevGlobal.idleSleepSeconds ||
      next.autonomousLife !== prevGlobal.autonomousLife ||
      next.visualCues !== prevGlobal.visualCues ||
      next.trackGaze !== prevGlobal.trackGaze ||
      next.gazeStrength !== prevGlobal.gazeStrength ||
      JSON.stringify(next.savedPresets) !== JSON.stringify(prevGlobal.savedPresets);

    if (activePetId === "main") {
      mainSettings = next;
      saveSettings(mainSettings);
      if (globalChanged && buddies.length > 0) {
        buddies = buddies.map((b) => ({
          ...b,
          settings: mergeSharedGlobalSettings(b.settings, mainSettings),
        }));
        saveBuddies(buddies);
        void bridge.emitCrowdEvent("crowd-roster-sync", {
          source: "settings",
          buddies,
        } satisfies BuddyRosterSyncPayload);
      }
      void bridge.syncSettings(mainSettings, "settings");
    } else {
      buddies = buddies.map((b) =>
        b.id === activePetId
          ? {
              ...b,
              name: getPetDisplayName(next),
              settings: next,
            }
          : globalChanged
            ? {
                ...b,
                settings: mergeSharedGlobalSettings(b.settings, next),
              }
            : b,
      );
      saveBuddies(buddies);
      void bridge.emitCrowdEvent("crowd-settings-sync", {
        source: "settings",
        petId: activePetId,
        settings: next,
      } satisfies BuddySettingsSyncPayload);

      if (globalChanged) {
        mainSettings = mergeSharedGlobalSettings(mainSettings, next);
        saveSettings(mainSettings);
        void bridge.syncSettings(mainSettings, "settings");
        void bridge.emitCrowdEvent("crowd-roster-sync", {
          source: "settings",
          buddies,
        } satisfies BuddyRosterSyncPayload);
      }
    }

    refreshWorkshopUi();
  };

  const workshop = new DeskWorkshopUI(appRoot, getActiveSettings(), "window", {
    onChange(next) {
      applyAndSync(next);
    },
    onClearCustom() {
      previewController.clearCustomConfig();
      const current = getActiveSettings();
      applyAndSync({ ...current, customConfig: null, customBundle: null });
    },
    async onRequestPermission() {
      const status = await bridge.requestPermission();
      workshop.setPermission(status);
    },
    async onOpenSettings() {
      await bridge.openInputSettings();
    },
    async onToggleAutostart(enabled) {
      return bridge.setAutostartEnabled(enabled);
    },
    onDemoPrivacy() {
      previewController.triggerPrivacyDemo(3400);
      void bridge.sendPetCommand("demo-privacy", "all");
    },
    onCheckUpdate() {
      void updater.runUpdateCheck(false);
    },
    onInstallUpdate() {
      void updater.runInstallUpdate();
    },
    onOpenDownloadPage(url) {
      void updater.openDownloadPage(url);
    },
    onSkipUpdateVersion(version) {
      updater.skipUpdateVersion(version);
    },
    onPetDemo() {
      previewController.petNow("crown");
      void bridge.sendPetCommand("pet", activePetId);
    },
    onPlayShow() {
      previewController.playCuteAction();
      void bridge.sendPetCommand("play-show", activePetId);
    },
    onTriggerPropState(stateId) {
      previewController.triggerPropState(stateId);
      void bridge.sendPetCommand(`prop-state:${stateId}`, activePetId);
    },
    onSelectPet(petId) {
      selectPet(petId);
    },
    onAddBuddy() {
      if (buddies.length + 1 >= MAX_CROWD_PETS) {
        workshop.showToast(`最多同时养 ${MAX_CROWD_PETS} 只桌面伙伴`);
        return;
      }
      const slot = allocateNextBuddySlot(buddies);
      if (!slot) return;
      const usedPresets = [
        mainSettings.presetId,
        ...buddies.map((b) => b.settings.presetId),
      ];
      const buddy = createDefaultBuddyProfile(slot, usedPresets, mainSettings);
      buddies = [...buddies, buddy];
      saveBuddies(buddies);
      activePetId = buddy.id;
      refreshWorkshopUi();
      void bridge.emitCrowdEvent(
        "crowd-action",
        { action: "add-buddy", buddy } satisfies CrowdActionPayload,
        "main",
      );
      workshop.showToast(`新伙伴「${buddy.name}」已来到桌面！`);
    },
    onRemoveBuddy(petId) {
      const removed = buddies.find((b) => b.id === petId);
      if (!removed) return;
      buddies = buddies.filter((b) => b.id !== petId);
      saveBuddies(buddies);
      if (activePetId === petId) {
        activePetId = "main";
      }
      refreshWorkshopUi();
      void bridge.emitCrowdEvent(
        "crowd-action",
        { action: "remove-buddy", petId } satisfies CrowdActionPayload,
        "main",
      );
      workshop.showToast(`已送「${removed.name}」回家休息`);
    },
    onCrowdGreet() {
      previewController.petNow("crown");
      void bridge.emitCrowdEvent(
        "crowd-action",
        { action: "greet" } satisfies CrowdActionPayload,
        "main",
      );
      workshop.showToast("全员贴贴打招呼！");
    },
    onArrangeCrowd() {
      void bridge.emitCrowdEvent(
        "crowd-action",
        { action: "arrange" } satisfies CrowdActionPayload,
        "main",
      );
      workshop.showToast("小伙伴已排排坐好啦");
    },
    onPluginCommand(command) {
      void bridge.sendPluginCommand(command);
    },
    onResetPosition() {
      void bridge.resetPosition();
    },
    onClose() {
      void bridge.closeSettingsWindow();
    },
    onMinimize() {
      void bridge.minimizeSettingsWindow();
    },
    onToggleMaximize() {
      void bridge.toggleMaximizeSettingsWindow().then((maximized) => {
        workshop.setMaximized(maximized);
      });
    },
    onStartDrag() {
      void bridge.startDragging();
    },
  });

  previewController = createPreviewPet(
    workshop.previewStageMount,
    getActiveSettings(),
    {
      onPropStateChange(activeStateId, specs) {
        workshop.setPropStates(specs, activeStateId);
      },
    },
  );
  refreshWorkshopUi();
  updater = createUpdaterController(bridge, workshop);

  const initialTab = params.get("tab") as WorkshopTab | null;
  if (
    initialTab === "appearance" ||
    initialTab === "desk" ||
    initialTab === "plugins" ||
    initialTab === "prefs"
  ) {
    workshop.setTab(initialTab);
  }
  if (params.get("checkUpdate") === "1") {
    window.setTimeout(() => void updater.runUpdateCheck(false), 260);
  } else if (mainSettings.autoCheckUpdates) {
    window.setTimeout(() => void updater.runUpdateCheck(true), 600);
  }

  bridge.onInput((ev) => previewController.feedInput(ev));
  bridge.onPrivacyShield((ev) => {
    previewController.setPrivacyShield(ev.active);
    void bridge.getPermission().then((st) => workshop.setPermission(st));
  });

  bridge.onTelemetry((t) => {
    workshop.updateTelemetry(t.kpm, t.sessionKeyCount, t.mode);
  });

  bridge.onPluginSnapshot((snapshot) => {
    workshop.setPluginSnapshot(snapshot);
  });
  bridge.onSettingsMaximized((maximized) => {
    workshop.setMaximized(maximized);
  });
  void bridge.sendPluginCommand({ type: "request-snapshot" });

  bridge.onSettingsSync((incoming) => {
    mainSettings = incoming;
    if (activePetId === "main") {
      refreshWorkshopUi();
    } else {
      workshop.setCrowdRoster(
        buildRosterItems(mainSettings, buddies),
        activePetId,
      );
    }
  });

  bridge.onCrowdEvent<BuddyRosterSyncPayload>("crowd-roster-sync", (payload) => {
    if (payload.source === "settings") return;
    buddies = payload.buddies;
    if (activePetId !== "main" && !buddies.some((b) => b.id === activePetId)) {
      activePetId = "main";
    }
    refreshWorkshopUi();
  });

  bridge.onCrowdEvent<{ ts: number }>("vault-updated", () => {
    previewController.syncVaultRegistry();
    workshop.refreshVaultCatalog();
  });

  bridge.onCrowdEvent<BuddySettingsSyncPayload>(
    "crowd-settings-sync",
    (payload) => {
      if (payload.source === "settings") return;
      buddies = buddies.map((b) =>
        b.id === payload.petId
          ? {
              ...b,
              name: getPetDisplayName(payload.settings),
              settings: payload.settings,
            }
          : b,
      );
      if (activePetId === payload.petId) {
        refreshWorkshopUi();
      } else {
        workshop.setCrowdRoster(
          buildRosterItems(mainSettings, buddies),
          activePetId,
        );
      }
    },
  );

  bridge.onSettingsShown((payload) => {
    mainSettings = loadSettings();
    buddies = loadBuddies();
    if (
      payload.petId &&
      (payload.petId === "main" || buddies.some((b) => b.id === payload.petId))
    ) {
      activePetId = payload.petId;
    } else if (
      activePetId !== "main" &&
      !buddies.some((b) => b.id === activePetId)
    ) {
      activePetId = "main";
    }
    previewController.setPaused(false);
    refreshWorkshopUi();
    if (
      payload.tab === "appearance" ||
      payload.tab === "desk" ||
      payload.tab === "plugins" ||
      payload.tab === "prefs"
    ) {
      workshop.setTab(payload.tab);
    }
    void bridge.sendPluginCommand({ type: "request-snapshot" });
    workshop.playEnterAnimation();
    if (payload.checkUpdate) {
      void updater.runUpdateCheck(false);
    } else if (mainSettings.autoCheckUpdates) {
      void updater.runUpdateCheck(true);
    }
  });

  bridge.onSettingsHidden(() => {
    previewController.setPaused(true);
  });

  const refreshPermission = async () => {
    const status = await bridge.getPermission();
    workshop.setPermission(status);
  };
  void refreshPermission();
  void bridge
    .getAutostartEnabled()
    .then((enabled) => workshop.setAutostart(enabled))
    .catch(() => {});
  window.setInterval(() => void refreshPermission(), 3500);
}

/**
 * Secondary transparent desktop buddy window (?window=pet&petId=pet-1..4 in Tauri).
 * Independently customizable, shares OS input, and coordinated by "main"'s PetCrowdCoordinator
 * for multi-sided soft-body squish, billiard collisions, and mutual eye-contact hearts!
 */
async function bootstrapBuddyPetWindow(
  appRoot: HTMLElement,
  bridge: DesktopBridge,
  petId: string,
) {
  const savedBuddies = loadBuddies();
  const found = savedBuddies.find((b) => b.id === petId);
  let settings: DeskSettings =
    found?.settings ??
    createDefaultBuddyProfile(petId, [], loadSettings()).settings;

  const shell = document.createElement("div");
  shell.className = "deskpet-shell buddy-shell";

  const stage = document.createElement("div");
  stage.className = "pet-stage";

  const petHost = document.createElement("div");
  petHost.className = "mofli-pet-host";

  stage.append(petHost);
  shell.append(stage);
  appRoot.append(shell);

  let pill!: PetHoverPill;
  let dragActive = false;
  let dragReady = false;
  let dragInFlight = false;
  let pendingDrag: { dx: number; dy: number; vxPx: number; vyPx: number } | null =
    null;
  let lastKnownPos = { x: 0, y: 0 };

  const sendDragToCoordinator = (signal: CrowdDragSignal) => {
    void bridge.emitCrowdEvent("crowd-drag", signal, "main").catch(() => {});
  };

  const flushDrag = () => {
    if (!dragActive || !dragReady || dragInFlight || !pendingDrag) return;
    const next = pendingDrag;
    pendingDrag = null;
    dragInFlight = true;
    void bridge
      .updatePetDrag(next.dx, next.dy, petId)
      .then((motion) => {
        if (!dragActive) return;
        const x = motion.x ?? lastKnownPos.x;
        const y = motion.y ?? lastKnownPos.y;
        lastKnownPos = { x, y };
        sendDragToCoordinator({
          id: petId,
          phase: "move",
          x,
          y,
          vxPx: next.vxPx,
          vyPx: next.vyPx,
          wallContact: motion.contact,
        });
      })
      .catch(() => {})
      .finally(() => {
        dragInFlight = false;
        if (dragActive && pendingDrag) {
          flushDrag();
        }
      });
  };

  const controller = new DeskPetController(
    stage,
    petHost,
    settings,
    {
      onSnapshot(_snapshot, mode) {
        pill?.setMode(mode);
      },
      onDragStart() {
        dragActive = true;
        dragReady = false;
        pendingDrag = null;
        void bridge
          .beginPetDrag(petId)
          .then((rect) => {
            dragReady = true;
            lastKnownPos = { x: rect.x, y: rect.y };
            sendDragToCoordinator({
              id: petId,
              phase: "start",
              x: rect.x,
              y: rect.y,
              vxPx: 0,
              vyPx: 0,
              wallContact: null,
            });
            flushDrag();
          })
          .catch(() => {
            dragActive = false;
          });
      },
      onDragMove(dx, dy, vxPx, vyPx) {
        pendingDrag = { dx, dy, vxPx, vyPx };
        flushDrag();
      },
      onDragEnd(vxPx, vyPx) {
        dragActive = false;
        dragReady = false;
        pendingDrag = null;
        void bridge.endPetDrag(petId).catch(() => {});
        sendDragToCoordinator({
          id: petId,
          phase: "end",
          x: lastKnownPos.x,
          y: lastKnownPos.y,
          vxPx,
          vyPx,
          wallContact: null,
        });
      },
      onContextMenu() {
        void bridge.openSettingsWindow(undefined, false, petId);
      },
    },
    petId,
  );
  controller.setCrowdControlled(true);

  pill = new PetHoverPill(
    shell,
    true,
    {
      onOpenSettings() {
        void bridge.openSettingsWindow(undefined, false, petId);
      },
      onSleepToggle() {
        if (controller.getMode() === "sleeping") controller.wakeUp();
        else controller.triggerSleepNow();
      },
      onToggleClickThrough() {},
      onSimulateKeyBurst() {},
      onOpenUpdate() {},
      onDismissUpdate() {},
      onDismissBuddy() {
        void bridge.emitCrowdEvent(
          "crowd-action",
          { action: "remove-buddy", petId } satisfies CrowdActionPayload,
          "main",
        );
      },
    },
    true,
  );

  bridge.onInput((ev) => {
    controller.feedInput(ev);
    if (ev.kind === "mouse_move") {
      pill.checkGlobalCursor(ev.cursorX, ev.cursorY);
    }
  });
  bridge.onPrivacyShield((ev) => controller.setPrivacyShield(ev.active));

  bridge.onPetCommand((cmd) => {
    if (cmd === "pet") {
      controller.petNow("crown");
    } else if (cmd === "play-show") {
      controller.playCuteAction();
    } else if (cmd.startsWith("prop-state:")) {
      controller.triggerPropState(cmd.slice("prop-state:".length));
    } else if (cmd === "toggle-sleep") {
      if (controller.getMode() === "sleeping") controller.wakeUp();
      else controller.triggerSleepNow();
    } else if (cmd === "demo-privacy") {
      controller.triggerPrivacyDemo(3400);
    }
  });

  bridge.onCrowdEvent<CrowdDirective>("crowd-directive", (dir) => {
    if (dir.id !== petId) return;
    controller.applyCrowdDirective(dir);
  });

  bridge.onCrowdEvent<BuddySettingsSyncPayload>(
    "crowd-settings-sync",
    (payload) => {
      if (payload.petId !== petId) return;
      settings = payload.settings;
      controller.applySettings(settings);
    },
  );

  bridge.onCrowdEvent<BuddyRosterSyncPayload>(
    "crowd-roster-sync",
    (payload) => {
      const updated = payload.buddies.find((b) => b.id === petId);
      if (updated) {
        settings = updated.settings;
        controller.applySettings(settings);
      }
    },
  );

  // Notify "main" coordinator that this buddy webview is mounted and ready for crowd directives
  void bridge
    .emitCrowdEvent(
      "crowd-action",
      { action: "buddy-ready", petId } satisfies CrowdActionPayload,
      "main",
    )
    .catch(() => {});
}

/**
 * Primary transparent desktop pet window ("main" in Tauri).
 * Hosts the authoritative PetCrowdCoordinator for 1..5 desktop pet windows!
 */
async function bootstrapMainPetWindow(
  appRoot: HTMLElement,
  bridge: DesktopBridge,
) {
  let settings: DeskSettings = loadSettings();
  let buddies: BuddyProfile[] = loadBuddies();

  const shell = document.createElement("div");
  shell.className = "deskpet-shell main-pet-shell";
  shell.style.setProperty("--pet-scale", String(settings.scale));

  const petAnchor = document.createElement("div");
  petAnchor.className = "main-pet-anchor";

  const stage = document.createElement("div");
  stage.className = "pet-stage";

  const petHost = document.createElement("div");
  petHost.className = "mofli-pet-host";

  stage.append(petHost);
  petAnchor.append(stage);
  shell.append(petAnchor);
  appRoot.append(shell);

  let pill!: PetHoverPill;
  let pluginManager!: PluginManager;
  let overlayDock!: PluginOverlayDock;

  const initialWorkArea: DesktopWorkArea = await bridge
    .getDesktopWorkArea()
    .catch(() => ({ x: 0, y: 28, width: 1440, height: 860 }));

  // Coalesced single-in-flight position sync so macOS WindowServer never queues up
  let posSyncInFlight = false;
  let pendingPosUpdates = new Map<string, { id: string; x: number; y: number }>();

  const flushCrowdPositions = () => {
    if (posSyncInFlight || pendingPosUpdates.size === 0) return;
    const batch = Array.from(pendingPosUpdates.values());
    pendingPosUpdates.clear();
    posSyncInFlight = true;
    void bridge
      .syncCrowdPositions(batch)
      .catch(() => {})
      .finally(() => {
        posSyncInFlight = false;
        if (pendingPosUpdates.size > 0) {
          flushCrowdPositions();
        }
      });
  };

  let controller!: DeskPetController;

  const crowd = new PetCrowdCoordinator(
    initialWorkArea,
    {
      onPositionsChanged(updates) {
        for (const u of updates) {
          pendingPosUpdates.set(u.id, u);
        }
        flushCrowdPositions();
      },
      onDirective(dir) {
        if (dir.id === "main") {
          controller?.applyCrowdDirective(dir);
        } else {
          void bridge
            .emitCrowdEvent("crowd-directive", dir, dir.id)
            .catch(() => {});
        }
      },
    },
    { layoutMode: "corner", localPetId: "main" },
  );

  // Register "main" window's actual desktop rect
  const initialRects = await bridge.getPetWindowRects().catch(() => []);
  const mainRect = initialRects.find((r) => r.id === "main");
  const currentPetSize = Math.round(BASE_PET_WINDOW_PX * settings.scale);
  crowd.upsertBody(
    "main",
    mainRect?.x ?? initialWorkArea.x + initialWorkArea.width - currentPetSize - 18,
    mainRect?.y ?? initialWorkArea.y + initialWorkArea.height - currentPetSize - 18,
    mainRect?.size ?? currentPetSize,
  );

  let dragActive = false;
  let dragReady = false;
  let dragInFlight = false;
  let pendingDrag: { dx: number; dy: number; vxPx: number; vyPx: number } | null =
    null;
  let lastMainPos = {
    x: crowd.getBody("main")?.x ?? 0,
    y: crowd.getBody("main")?.y ?? 0,
  };

  const flushTauriDrag = () => {
    if (!dragActive || !dragReady || dragInFlight || !pendingDrag) return;
    const next = pendingDrag;
    pendingDrag = null;
    dragInFlight = true;
    void bridge
      .updatePetDrag(next.dx, next.dy, "main")
      .then((motion) => {
        if (!dragActive) return;
        const x = motion.x ?? lastMainPos.x;
        const y = motion.y ?? lastMainPos.y;
        lastMainPos = { x, y };
        crowd.handleDrag({
          id: "main",
          phase: "move",
          x,
          y,
          vxPx: next.vxPx,
          vyPx: next.vyPx,
          wallContact: motion.contact,
        });
        if (buddies.length === 0) {
          controller.setEdgeContact(motion.contact);
        }
      })
      .catch(() => {})
      .finally(() => {
        dragInFlight = false;
        if (dragActive && pendingDrag) {
          flushTauriDrag();
        }
      });
  };

  controller = new DeskPetController(
    stage,
    petHost,
    settings,
    {
      onSnapshot(snapshot, mode) {
        pill?.setMode(mode);
        bridge.publishTelemetry(snapshot.kpm, snapshot.sessionKeyCount, mode);
        pluginManager?.notifyPetSnapshot(controller.getPluginSnapshot());
      },
      onDragStart() {
        dragActive = true;
        dragReady = false;
        pendingDrag = null;
        void bridge
          .beginPetDrag("main")
          .then((rect) => {
            dragReady = true;
            lastMainPos = { x: rect.x, y: rect.y };
            crowd.handleDrag({
              id: "main",
              phase: "start",
              x: rect.x,
              y: rect.y,
              vxPx: 0,
              vyPx: 0,
              wallContact: null,
            });
            flushTauriDrag();
          })
          .catch(() => {
            dragActive = false;
          });
      },
      onDragMove(dx, dy, vxPx, vyPx) {
        pendingDrag = { dx, dy, vxPx, vyPx };
        flushTauriDrag();
      },
      onDragEnd(vxPx, vyPx) {
        dragActive = false;
        dragReady = false;
        pendingDrag = null;
        void bridge.endPetDrag("main").catch(() => {});
        crowd.handleDrag({
          id: "main",
          phase: "end",
          x: lastMainPos.x,
          y: lastMainPos.y,
          vxPx,
          vyPx,
          wallContact: null,
        });
      },
      onDoubleClick() {
        overlayDock?.toggleQuickTray();
      },
      onContextMenu() {
        overlayDock?.closeQuickTray(true);
        void bridge.openSettingsWindow(undefined, false, "main");
      },
    },
    "main",
  );

  const syncCrowdModeFlag = () => {
    controller.setCrowdControlled(buddies.length > 0);
  };

  const spawnAndRegisterBuddy = async (buddy: BuddyProfile) => {
    const wa = await bridge.getDesktopWorkArea().catch(() => crowd.getWorkArea());
    crowd.setWorkArea(wa);
    const size = Math.round(BASE_PET_WINDOW_PX * settings.scale);
    const pos = crowd.computeSpawnPosition(size);
    // Reserve spot immediately so back-to-back spawns never overlap
    crowd.upsertBody(buddy.id, pos.x, pos.y, size);
    const rect = await bridge.spawnBuddyWindow(
      buddy.id,
      pos.x,
      pos.y,
      settings.scale,
    );
    crowd.upsertBody(buddy.id, rect.x, rect.y, rect.size);
    crowd.nudgeFocus(buddy.id, 2.4);
    syncCrowdModeFlag();
    if (settings.clickThrough) {
      void bridge.setClickThrough(true);
    }
  };

  const addBuddyFromMain = async (provided?: BuddyProfile) => {
    if (provided) {
      if (!buddies.some((b) => b.id === provided.id)) {
        buddies = [...buddies, provided];
        saveBuddies(buddies);
      }
      await spawnAndRegisterBuddy(provided);
      return;
    }
    if (buddies.length + 1 >= MAX_CROWD_PETS) {
      pill.showToast(`最多同时养 ${MAX_CROWD_PETS} 只桌面伙伴`);
      return;
    }
    const slot = allocateNextBuddySlot(buddies);
    if (!slot) return;
    const usedPresets = [
      settings.presetId,
      ...buddies.map((b) => b.settings.presetId),
    ];
    const buddy = createDefaultBuddyProfile(slot, usedPresets, settings);
    buddies = [...buddies, buddy];
    saveBuddies(buddies);
    await spawnAndRegisterBuddy(buddy);
    void bridge.emitCrowdEvent("crowd-roster-sync", {
      source: "main",
      buddies,
    } satisfies BuddyRosterSyncPayload);
    pill.showToast(`新伙伴「${buddy.name}」来啦！`);
  };

  const removeBuddyFromMain = async (petId: string) => {
    const removed = buddies.find((b) => b.id === petId);
    buddies = buddies.filter((b) => b.id !== petId);
    saveBuddies(buddies);
    crowd.removeBody(petId);
    syncCrowdModeFlag();
    await bridge.closeBuddyWindow(petId).catch(() => {});
    void bridge.emitCrowdEvent("crowd-roster-sync", {
      source: "main",
      buddies,
    } satisfies BuddyRosterSyncPayload);
    if (removed) {
      pill.showToast(`已送「${removed.name}」回家`);
    }
  };

  const syncMainBodyAnchorOffset = () => {
    const offsetPx = controller.getBodyCenterOffsetPx();
    shell.style.setProperty("--pet-body-offset-x", `${offsetPx}px`);
  };

  const applySettingsLocal = (
    next: DeskSettings,
    broadcastToSettings: boolean,
  ) => {
    const scaleChanged = next.scale !== settings.scale;
    const lockChanged = next.clickThrough !== settings.clickThrough;
    settings = next;
    saveSettings(settings);
    controller.applySettings(settings);
    syncMainBodyAnchorOffset();
    pill?.setClickThrough(settings.clickThrough);

    if (scaleChanged) {
      shell.style.setProperty("--pet-scale", String(settings.scale));
      void bridge.setWindowScale(settings.scale).then(() => {
        crowd.updateAllSizes(Math.round(BASE_PET_WINDOW_PX * settings.scale));
        overlayDock?.refreshInsets();
      });
    }
    if (lockChanged) {
      void bridge.setClickThrough(settings.clickThrough);
    }
    if (broadcastToSettings) {
      void bridge.syncSettings(settings, "main");
    }
  };

  pill = new PetHoverPill(petAnchor, true, {
    onOpenSettings() {
      overlayDock?.closeQuickTray(true);
      void bridge.openSettingsWindow(undefined, false, "main");
    },
    onSleepToggle() {
      if (controller.getMode() === "sleeping") controller.wakeUp();
      else controller.triggerSleepNow();
    },
    onToggleClickThrough() {
      applySettingsLocal(
        { ...settings, clickThrough: !settings.clickThrough },
        true,
      );
    },
    onSimulateKeyBurst() {},
    onOpenUpdate() {
      pill.setAvailableUpdate(null);
      void bridge.openSettingsWindow("prefs", true, "main");
    },
    onDismissUpdate(version) {
      saveIgnoredUpdateVersion(version);
      void bridge.setTrayUpdateLabel(null).catch(() => {});
      pill.showToast(`已暂时忽略 v${version}`);
    },
  });
  pill.setClickThrough(settings.clickThrough);
  syncMainBodyAnchorOffset();

  overlayDock = new PluginOverlayDock(
    shell,
    () => Math.round(BASE_PET_WINDOW_PX * settings.scale),
    {
      onAction(pluginId, slotId, actionId, itemId) {
        pluginManager?.handleOverlayInteraction(
          pluginId,
          slotId,
          actionId,
          itemId,
        );
      },
      onQuickAction(pluginId, actionId, payload) {
        void pluginManager?.invokePluginAction(pluginId, actionId, payload);
      },
      onQuickTrayOpen() {
        controller.pluginImpulse("__quick_burst__", {
          y: -0.58,
          squash: -0.24,
        });
      },
      onOpenPluginsCenter() {
        void bridge.openSettingsWindow("plugins", false, "main");
      },
      onInsetsChange({ extraLeft, extraRight, extraTop }) {
        void bridge
          .setMainOverlayInsets(extraLeft, extraRight, extraTop)
          .catch(() => {});
      },
    },
  );
  // Keep overlay dock positioned directly above the pet anchor
  shell.insertBefore(overlayDock.root, petAnchor);

  if (settings.scale !== 1) {
    await bridge.setWindowScale(settings.scale).catch(() => {});
  }

  pluginManager = new PluginManager(controller, bridge, {
    onOverlayChange(cards) {
      overlayDock.setCards(cards);
    },
    onQuickActionsChange(actions) {
      overlayDock.setQuickActions(actions);
      pill.setQuickActionCount(actions.length);
    },
    onToast(message) {
      pill.showToast(message);
    },
  });
  bridge.onPluginCommand((cmd) => {
    void pluginManager.handleIpcCommand(cmd);
  });
  void pluginManager.init(BUILTIN_PLUGINS);

  // Restore saved buddy windows sequentially on startup so each gets a crisp non-overlapping spot!
  if (buddies.length > 0) {
    syncCrowdModeFlag();
    void (async () => {
      for (const buddy of buddies) {
        await spawnAndRegisterBuddy(buddy).catch(() => {});
      }
    })();
  }

  // Automatic background update check on startup + every 12h
  const runBackgroundUpdateCheck = async () => {
    if (!settings.autoCheckUpdates) return;
    try {
      const meta = await bridge.getAppMeta();
      const found = await bridge.checkForUpdate(meta);
      if (!found) {
        pill.setAvailableUpdate(null);
        void bridge.setTrayUpdateLabel(null).catch(() => {});
        return;
      }
      if (loadIgnoredUpdateVersion() === found.version) return;
      pill.setAvailableUpdate(found.version, found.mode);
      const trayText =
        found.mode === "auto"
          ? `发现新版本 v${found.version} · 点击更新...`
          : found.mode === "installer"
            ? `发现新版本 v${found.version} · 点击下载安装包...`
            : `发现新版本 v${found.version}（官网下载）...`;
      void bridge.setTrayUpdateLabel(trayText).catch(() => {});
      pill.showToast(
        found.mode === "auto"
          ? `发现新版本 v${found.version}，点击可更新`
          : found.mode === "installer"
            ? `发现新版本 v${found.version}，点击可直接下载安装包`
            : `发现新版本 v${found.version}，点击前往官网下载`,
      );
    } catch {
      // Background checks fail silently
    }
  };

  window.setTimeout(
    () => void runBackgroundUpdateCheck(),
    AUTO_CHECK_INITIAL_DELAY_MS,
  );
  window.setInterval(
    () => void runBackgroundUpdateCheck(),
    AUTO_CHECK_INTERVAL_MS,
  );

  bridge.onInput((ev) => {
    controller.feedInput(ev);
    if (ev.kind === "mouse_move") {
      pill.checkGlobalCursor(ev.cursorX, ev.cursorY);
    }
  });
  bridge.onPrivacyShield((ev) => controller.setPrivacyShield(ev.active));

  bridge.onSettingsSync((incoming) => {
    applySettingsLocal(incoming, false);
  });

  bridge.onCrowdEvent<CrowdDragSignal>("crowd-drag", (signal) => {
    crowd.handleDrag(signal);
  });

  // One-click import from the official Mofli AI Pet Studio (127.0.0.1 loopback or mofli-deskpet:// deep link)
  const handleStudioImport = async (req: StudioImportRequest) => {
    try {
      const imported = controller.importCreatureJson(JSON.stringify(req.bundle));
      const skin = imported.bundle.config.skin;
      const petName = req.name?.trim() || skin?.name?.trim() || "AI 专属桌宠";
      const normalized = normalizeImportedBundleForSettings(
        imported.bundle,
        settings,
      );

      const candidateSettings: DeskSettings = {
        ...settings,
        presetId: "custom",
        propId: normalized.propId,
        attachments: normalized.attachments,
        attachmentColors: normalized.attachmentColors,
        bodyColor: normalized.bodyColor,
        material: normalized.material,
        eyeStyle: normalized.eyeStyle,
        surfaceStyle: normalized.surfaceStyle,
        customConfig: null,
        customBundle: normalized.bundle,
      };
      const { next: withPreset, saved } = upsertSavedPreset(
        candidateSettings,
        petName,
      );

      let appliedMode = req.mode || "replace-main";

      if (appliedMode === "add-buddy" && buddies.length + 1 < MAX_CROWD_PETS) {
        const slot = allocateNextBuddySlot(buddies);
        if (slot) {
          const buddySettings: DeskSettings = {
            ...structuredClone(candidateSettings),
            savedPresets: [],
          };
          const buddy: BuddyProfile = {
            id: slot,
            name: petName,
            settings: buddySettings,
          };
          buddies = [...buddies, buddy];
          saveBuddies(buddies);
          applySettingsLocal(
            { ...settings, savedPresets: withPreset.savedPresets },
            true,
          );
          await spawnAndRegisterBuddy(buddy);
          void bridge.emitCrowdEvent("crowd-roster-sync", {
            source: "main",
            buddies,
          } satisfies BuddyRosterSyncPayload);
          pill.showToast(`新伙伴「${petName}」已从 AI 工坊降临桌面！`);
        } else {
          appliedMode = "replace-main";
          applySettingsLocal(withPreset, true);
          controller.petNow("crown");
          pill.showToast(`已从 AI 工坊一键导入「${petName}」！`);
        }
      } else if (appliedMode === "save-preset") {
        applySettingsLocal(
          { ...settings, savedPresets: withPreset.savedPresets },
          true,
        );
        pill.showToast(`已收藏「${petName}」到预设库！`);
      } else {
        appliedMode = "replace-main";
        applySettingsLocal(withPreset, true);
        controller.petNow("crown");
        pill.showToast(`已从 AI 工坊一键导入「${petName}」！`);
      }

      await bridge.respondStudioImport(req.requestId, {
        ok: true,
        petName,
        mode: appliedMode,
        customAttachmentCount: imported.customAttachmentCount,
        savedPresetId: saved.id,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "无效的桌宠配置";
      pill.showToast(`导入失败：${msg}`);
      await bridge.respondStudioImport(req.requestId, {
        ok: false,
        error: msg,
      });
    }
  };

  bridge.onStudioImport((req) => {
    void handleStudioImport(req);
  });
  void bridge.takePendingStudioImports().then((pending) => {
    for (const item of pending) {
      void handleStudioImport(item);
    }
  });

  // Online 1-click live dress-up from browser (Studio, Community, or Cloud Vault)
  const handleStudioEquip = async (req: StudioEquipRequest) => {
    try {
      const title = req.title?.trim() || "云端资源";

      if (req.kind === "pet") {
        // Reuse full pet import pipeline
        await handleStudioImport({
          requestId: "",
          bundle: req.payload,
          mode: req.mode ?? "replace-main",
          name: title,
        });
        await bridge.respondStudioEquip(req.requestId, {
          ok: true,
          kind: "pet",
          appliedName: title,
          message: `已一键换装为「${title}」！`,
        });
        return;
      }

      if (req.kind === "plugin") {
        await pluginManager.installPackageBundle(JSON.stringify(req.payload), {
          rethrow: true,
        });
        pill.showToast(`已在线安装并启用插件「${title}」！`);
        await bridge.respondStudioEquip(req.requestId, {
          ok: true,
          kind: "plugin",
          appliedName: title,
          message: `插件「${title}」已安装并立即生效！`,
        });
        return;
      }

      if (req.kind === "accessory" || req.kind === "prop") {
        const parsed = parseIncomingVaultAttachment({
          vaultItemId: `live-${Date.now().toString(36)}`,
          kind: req.kind,
          title,
          payload: (req.payload ?? {}) as Record<string, unknown>,
        });
        if (!parsed) {
          throw new Error(
            req.kind === "prop"
              ? "无效的桌面道具数据格式"
              : "无效的饰品数据格式",
          );
        }

        // Persist into local Vault so the item survives restarts and appears in Workshop
        upsertSyncedVaultAttachment(parsed);
        controller.syncVaultRegistry();
        void bridge.emitCrowdEvent("vault-updated", { ts: Date.now() }, "settings");

        if (req.kind === "accessory") {
          applySettingsLocal(
            toggleAccessoryOnSettings(settings, parsed.id, true),
            true,
          );
          controller.petNow("crown");
          pill.showToast(`已一键戴上「${parsed.title}」！`);
          await bridge.respondStudioEquip(req.requestId, {
            ok: true,
            kind: "accessory",
            appliedName: parsed.title,
            message: `已为桌宠戴上「${parsed.title}」并同步到本地饰品库！`,
          });
          return;
        }

        // req.kind === "prop"
        applySettingsLocal(setDeskPropOnSettings(settings, parsed.id), true);
        controller.petNow("crown");
        pill.showToast(`已把「${parsed.title}」摆上桌面！`);
        await bridge.respondStudioEquip(req.requestId, {
          ok: true,
          kind: "prop",
          appliedName: parsed.title,
          message: `已把「${parsed.title}」摆上桌并同步到本地道具库！`,
        });
        return;
      }

      throw new Error(`不支持的资源类型: ${String(req.kind)}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "线上换装失败";
      pill.showToast(`换装失败：${msg}`);
      await bridge.respondStudioEquip(req.requestId, {
        ok: false,
        kind: req.kind,
        error: msg,
      });
    }
  };

  // One-click Cloud Vault -> Local Deskpet batch sync for offline dressing
  const handleVaultSync = async (req: VaultSyncRequest) => {
    let syncedPets = 0;
    let syncedAccessories = 0;
    let syncedProps = 0;
    let syncedPlugins = 0;
    const errors: string[] = [];

    let nextSettings = structuredClone(settings);

    for (const item of req.items ?? []) {
      try {
        if (item.kind === "pet") {
          const imported = controller.importCreatureJson(
            JSON.stringify(item.payload),
          );
          const skin = imported.bundle.config.skin;
          const petName = item.title?.trim() || skin?.name?.trim() || "云端桌宠";
          const normalized = normalizeImportedBundleForSettings(
            imported.bundle,
            nextSettings,
          );
          const candidate: DeskSettings = {
            ...nextSettings,
            presetId: "custom",
            propId: normalized.propId,
            attachments: normalized.attachments,
            attachmentColors: normalized.attachmentColors,
            bodyColor: normalized.bodyColor,
            material: normalized.material,
            eyeStyle: normalized.eyeStyle,
            surfaceStyle: normalized.surfaceStyle,
            customConfig: null,
            customBundle: normalized.bundle,
          };
          const { next: withPreset } = upsertSavedPreset(candidate, petName);
          nextSettings = {
            ...nextSettings,
            savedPresets: withPreset.savedPresets,
          };
          syncedPets++;
        } else if (item.kind === "accessory" || item.kind === "prop") {
          const parsed = parseIncomingVaultAttachment({
            vaultItemId: item.id,
            kind: item.kind,
            title: item.title,
            payload: item.payload,
          });
          if (!parsed) {
            errors.push(`${item.title}: 格式无效`);
            continue;
          }
          upsertSyncedVaultAttachment(parsed);
          if (item.kind === "accessory") syncedAccessories++;
          else syncedProps++;
        } else if (item.kind === "plugin") {
          await pluginManager.installPackageBundle(JSON.stringify(item.payload), {
            rethrow: true,
          });
          syncedPlugins++;
        }
      } catch (err) {
        errors.push(
          `${item.title}: ${err instanceof Error ? err.message : "同步失败"}`,
        );
      }
    }

    controller.syncVaultRegistry();
    if (syncedPets > 0) {
      applySettingsLocal(nextSettings, true);
    }
    void bridge.emitCrowdEvent("vault-updated", { ts: Date.now() }, "settings");

    const totalSynced =
      syncedPets + syncedAccessories + syncedProps + syncedPlugins;
    if (totalSynced > 0) {
      controller.petNow("crown");
      pill.showToast(`云端仓库已同步到本地（共 ${totalSynced} 项，工坊可随时换装）！`);
    }

    await bridge.respondVaultSync(req.requestId, {
      ok: true,
      syncedPets,
      syncedAccessories,
      syncedProps,
      syncedPlugins,
      totalSynced,
      errors: errors.length > 0 ? errors : undefined,
    });
  };

  bridge.onStudioEquip((req) => {
    void handleStudioEquip(req);
  });
  bridge.onVaultSync((req) => {
    void handleVaultSync(req);
  });

  bridge.onCrowdEvent<BuddyRosterSyncPayload>("crowd-roster-sync", (payload) => {
    if (payload.source === "main") return;
    buddies = payload.buddies;
    saveBuddies(buddies);
    syncCrowdModeFlag();
  });

  bridge.onCrowdEvent<BuddySettingsSyncPayload>(
    "crowd-settings-sync",
    (payload) => {
      buddies = buddies.map((b) =>
        b.id === payload.petId
          ? {
              ...b,
              name: getPetDisplayName(payload.settings),
              settings: payload.settings,
            }
          : b,
      );
      saveBuddies(buddies);
    },
  );

  bridge.onCrowdEvent<CrowdActionPayload>("crowd-action", (payload) => {
    if (payload.action === "add-buddy") {
      void addBuddyFromMain(payload.buddy);
    } else if (payload.action === "remove-buddy") {
      void removeBuddyFromMain(payload.petId);
    } else if (payload.action === "greet") {
      if (buddies.length === 0) {
        controller.playCuteAction();
      } else {
        crowd.triggerGroupGreet();
      }
    } else if (payload.action === "arrange") {
      void bridge
        .getDesktopWorkArea()
        .then((wa) => {
          crowd.setWorkArea(wa);
          crowd.arrangeLineup();
        })
        .catch(() => crowd.arrangeLineup());
    } else if (payload.action === "buddy-ready") {
      void bridge.getPetWindowRects().then((rects) => {
        const rect = rects.find((r) => r.id === payload.petId);
        if (rect) {
          crowd.upsertBody(rect.id, rect.x, rect.y, rect.size);
        }
        void bridge.emitCrowdEvent(
          "crowd-directive",
          {
            id: payload.petId,
            impulse: { y: -1.1, squash: -0.35 },
            react: { intent: "happy", duration: 1.1 },
            cue: { kind: "heart", count: 2, scale: 0.92, duration: 1.1 },
          } satisfies CrowdDirective,
          payload.petId,
        );
      });
    }
  });

  bridge.onPetCommand((cmd) => {
    if (cmd === "pet") {
      controller.petNow("crown");
      crowd.nudgeFocus("main", 1.8);
    } else if (cmd === "play-show") {
      controller.playCuteAction();
      crowd.nudgeFocus("main", 2.2);
    } else if (cmd.startsWith("prop-state:")) {
      controller.triggerPropState(cmd.slice("prop-state:".length));
    } else if (cmd === "toggle-sleep") {
      if (controller.getMode() === "sleeping") controller.wakeUp();
      else controller.triggerSleepNow();
    } else if (cmd === "demo-privacy") {
      controller.triggerPrivacyDemo(3400);
    }
  });

  bridge.onTrayAction((action) => {
    if (action === "toggle-click-through") {
      applySettingsLocal(
        { ...settings, clickThrough: !settings.clickThrough },
        true,
      );
    } else if (action === "toggle-keyboard") {
      applySettingsLocal(
        {
          ...settings,
          propId: "desk-workstation",
          showKeyboard: !settings.showKeyboard,
        },
        true,
      );
    } else if (action === "toggle-mouse") {
      applySettingsLocal(
        {
          ...settings,
          propId: "desk-workstation",
          showMouse: !settings.showMouse,
        },
        true,
      );
    } else if (action === "add-buddy") {
      void addBuddyFromMain();
    } else if (action === "crowd-greet") {
      if (buddies.length === 0) {
        controller.playCuteAction();
        pill.showToast("再添一只小伙伴就能互相贴贴哦");
      } else {
        crowd.triggerGroupGreet();
      }
    } else if (action === "reset-position") {
      void bridge
        .getDesktopWorkArea()
        .then((wa) => {
          crowd.setWorkArea(wa);
          crowd.arrangeLineup();
        })
        .catch(() => crowd.arrangeLineup());
    } else if (action === "play-show") {
      controller.playCuteAction();
      if (buddies.length > 0) {
        void bridge.sendPetCommand("play-show", "all");
      }
    } else if (action === "toggle-sleep") {
      if (controller.getMode() === "sleeping") controller.wakeUp();
      else controller.triggerSleepNow();
      if (buddies.length > 0) {
        void bridge.sendPetCommand("toggle-sleep", "all");
      }
    } else if (action === "second-instance") {
      if (controller.getMode() === "sleeping") controller.wakeUp();
      controller.petNow("crown");
      pill.showToast("Mofli 桌宠已在运行");
    }
  });
}

/**
 * Interactive Browser Multi-Pet Playground (!bridge.isTauri).
 * Uses the exact same PetCrowdCoordinator so multi-pet soft-body squish, billiard
 * collisions, mutual eye-contact hearts, and per-pet Workshop editing work seamlessly!
 */
async function bootstrapBrowserPlayground(
  appRoot: HTMLElement,
  bridge: DesktopBridge,
) {
  document.body.classList.add("browser-preview");

  let mainSettings: DeskSettings = loadSettings();
  let buddies: BuddyProfile[] = loadBuddies();
  let activePetId = "main";

  const playground = document.createElement("div");
  playground.className = "crowd-stage";
  appRoot.append(playground);

  interface BrowserPetSlot {
    id: string;
    shell: HTMLDivElement;
    controller: DeskPetController;
    pill: PetHoverPill;
    pos: { x: number; y: number };
    dragStart: { x: number; y: number };
  }

  const petSlots = new Map<string, BrowserPetSlot>();

  let browserModal!: DeskWorkshopUI;
  let modalPreviewController!: DeskPetController;
  let browserUpdater!: ReturnType<typeof createUpdaterController>;
  let browserPluginManager: PluginManager | null = null;
  let browserOverlayDock: PluginOverlayDock | null = null;

  const getPetSize = () => Math.round(BASE_PET_WINDOW_PX * mainSettings.scale);

  const getSettingsFor = (petId: string): DeskSettings => {
    if (petId === "main") return mainSettings;
    return buddies.find((b) => b.id === petId)?.settings ?? mainSettings;
  };

  const applySlotTransform = (slot: BrowserPetSlot) => {
    slot.shell.style.transform = `translate3d(${slot.pos.x.toFixed(1)}px, ${slot.pos.y.toFixed(1)}px, 0)`;
  };

  const crowd = new PetCrowdCoordinator(
    { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight },
    {
      onPositionsChanged(updates) {
        for (const u of updates) {
          const slot = petSlots.get(u.id);
          if (!slot) continue;
          slot.pos.x = u.x;
          slot.pos.y = u.y;
          applySlotTransform(slot);
        }
      },
      onDirective(dir) {
        const slot = petSlots.get(dir.id);
        slot?.controller.applyCrowdDirective(dir);
      },
    },
    { layoutMode: "center" },
  );

  // Floating calm top-center Crowd Toolbar for instant one-click multi-pet play in browser preview
  const crowdDock = document.createElement("div");
  crowdDock.className = "browser-crowd-dock";
  const dockCount = document.createElement("span");
  dockCount.className = "browser-dock-count";
  const dockAddBtn = document.createElement("button");
  dockAddBtn.type = "button";
  dockAddBtn.className = "browser-dock-btn primary";
  dockAddBtn.dataset.dockAdd = "true";
  dockAddBtn.textContent = "+ 添伙伴";
  const dockGreetBtn = document.createElement("button");
  dockGreetBtn.type = "button";
  dockGreetBtn.className = "browser-dock-btn";
  dockGreetBtn.dataset.dockGreet = "true";
  dockGreetBtn.textContent = "贴贴打招呼";
  const dockArrangeBtn = document.createElement("button");
  dockArrangeBtn.type = "button";
  dockArrangeBtn.className = "browser-dock-btn";
  dockArrangeBtn.dataset.dockArrange = "true";
  dockArrangeBtn.textContent = "排排坐";
  const dockWorkshopBtn = document.createElement("button");
  dockWorkshopBtn.type = "button";
  dockWorkshopBtn.className = "browser-dock-btn";
  dockWorkshopBtn.dataset.dockWorkshop = "true";
  dockWorkshopBtn.textContent = "桌宠工坊";
  const dockPluginsBtn = document.createElement("button");
  dockPluginsBtn.type = "button";
  dockPluginsBtn.className = "browser-dock-btn";
  dockPluginsBtn.dataset.dockPlugins = "true";
  dockPluginsBtn.textContent = "插件中心";
  crowdDock.append(
    dockCount,
    dockAddBtn,
    dockGreetBtn,
    dockArrangeBtn,
    dockPluginsBtn,
    dockWorkshopBtn,
  );
  appRoot.append(crowdDock);

  const syncDockAndRoster = () => {
    const total = 1 + buddies.length;
    dockCount.textContent = `桌面伙伴 ${total}/${MAX_CROWD_PETS}`;
    dockAddBtn.disabled = total >= MAX_CROWD_PETS;
    dockGreetBtn.hidden = total < 2;
    dockArrangeBtn.hidden = total < 2;
    const isCrowd = total >= 2;
    for (const slot of petSlots.values()) {
      slot.controller.setCrowdControlled(isCrowd);
    }
    browserModal?.setCrowdRoster(
      buildRosterItems(mainSettings, buddies),
      activePetId,
    );
  };

  let demoTimer: number | null = null;
  const triggerTypingDemo = () => {
    if (demoTimer !== null) window.clearInterval(demoTimer);
    let step = 0;
    demoTimer = window.setInterval(() => {
      const code = DEMO_SEQUENCE[step];
      if (!code) {
        if (demoTimer !== null) window.clearInterval(demoTimer);
        demoTimer = null;
        return;
      }
      for (const slot of petSlots.values()) {
        slot.controller.feedInput({ kind: "key_down", code, os: "web" });
      }
      window.setTimeout(() => {
        for (const slot of petSlots.values()) {
          slot.controller.feedInput({ kind: "key_up", code, os: "web" });
        }
      }, 75);
      step++;
    }, 105);
  };

  const openSettingsFor = (
    petId: string,
    tab?: WorkshopTab,
    checkUpdate = false,
  ) => {
    activePetId =
      petId === "main" || buddies.some((b) => b.id === petId) ? petId : "main";
    const active = getSettingsFor(activePetId);
    browserModal.setSettings(active);
    browserModal.setCrowdRoster(
      buildRosterItems(mainSettings, buddies),
      activePetId,
    );
    modalPreviewController.applySettings({ ...active, scale: 1 });
    modalPreviewController.setPaused(false);
    browserModal.setPropStates(
      modalPreviewController.getPropStates(),
      modalPreviewController.getActivePropStateId(),
    );
    browserModal.openModal(tab);
    if (checkUpdate) {
      void browserUpdater.runUpdateCheck(false);
    }
  };

  const computeBrowserEdgeContact = (
    rawX: number,
    rawY: number,
    size: number,
  ) => {
    const overhangX = Math.max(18, Math.min(38, size * 0.14));
    const overhangTop = Math.max(14, Math.min(32, size * 0.11));
    const overhangBottom = Math.max(10, Math.min(24, size * 0.08));
    const minX = -overhangX;
    const maxX = Math.max(minX, window.innerWidth - size + overhangX);
    const minY = -overhangTop;
    const maxY = Math.max(minY, window.innerHeight - size + overhangBottom);

    const cx = Math.max(minX, Math.min(maxX, rawX));
    const cy = Math.max(minY, Math.min(maxY, rawY));
    let nx = 0;
    let ny = 0;
    let maxDepth = 0;
    if (rawX < minX + 6) {
      const d = Math.min(0.92, 0.16 + Math.max(0, minX - rawX) / 52);
      nx -= d;
      maxDepth = Math.max(maxDepth, d);
    } else if (rawX > maxX - 6) {
      const d = Math.min(0.92, 0.16 + Math.max(0, rawX - maxX) / 52);
      nx += d;
      maxDepth = Math.max(maxDepth, d);
    }
    if (rawY < minY + 6) {
      const d = Math.min(0.92, 0.16 + Math.max(0, minY - rawY) / 52);
      ny -= d;
      maxDepth = Math.max(maxDepth, d);
    } else if (rawY > maxY - 6) {
      const d = Math.min(0.92, 0.16 + Math.max(0, rawY - maxY) / 52);
      ny += d;
      maxDepth = Math.max(maxDepth, d);
    }
    const len = Math.hypot(nx, ny);
    return {
      x: cx,
      y: cy,
      contact:
        maxDepth > 0.02 && len > 1e-4
          ? { nx: nx / len, ny: ny / len, depth: maxDepth }
          : null,
    };
  };

  const removeBrowserBuddy = (petId: string) => {
    const slot = petSlots.get(petId);
    const removed = buddies.find((b) => b.id === petId);
    if (slot) {
      slot.controller.destroy();
      slot.shell.remove();
      petSlots.delete(petId);
    }
    crowd.removeBody(petId);
    buddies = buddies.filter((b) => b.id !== petId);
    saveBuddies(buddies);
    if (activePetId === petId) {
      activePetId = "main";
      const active = getSettingsFor("main");
      browserModal?.setSettings(active);
      modalPreviewController?.applySettings({ ...active, scale: 1 });
    }
    syncDockAndRoster();
    if (removed) {
      petSlots.get("main")?.pill.showToast(`已送「${removed.name}」回家`);
      browserModal?.showToast(`已送「${removed.name}」回家`);
    }
  };

  const mountBrowserPet = (
    petId: string,
    petSettings: DeskSettings,
    isBuddy: boolean,
  ) => {
    const size = getPetSize();
    const spawn = crowd.computeSpawnPosition(size);
    const shell = document.createElement("div");
    shell.className = `deskpet-shell crowd-pet-shell${isBuddy ? " buddy-shell" : ""}`;
    shell.dataset.petId = petId;
    shell.style.width = `${size}px`;
    shell.style.height = `${size}px`;

    const stage = document.createElement("div");
    stage.className = "pet-stage";
    const petHost = document.createElement("div");
    petHost.className = "mofli-pet-host";
    stage.append(petHost);
    shell.append(stage);
    playground.append(shell);

    const slot: BrowserPetSlot = {
      id: petId,
      shell,
      controller: null as unknown as DeskPetController,
      pill: null as unknown as PetHoverPill,
      pos: { x: spawn.x, y: spawn.y },
      dragStart: { x: spawn.x, y: spawn.y },
    };
    applySlotTransform(slot);
    crowd.upsertBody(petId, spawn.x, spawn.y, size);

    slot.controller = new DeskPetController(
      stage,
      petHost,
      petSettings,
      {
        onSnapshot(snapshot, mode) {
          slot.pill?.setMode(mode);
          if (petId === "main") {
            browserPluginManager?.notifyPetSnapshot(
              slot.controller.getPluginSnapshot(),
            );
          }
          if (petId === activePetId) {
            browserModal?.updateTelemetry(
              snapshot.kpm,
              snapshot.sessionKeyCount,
              mode,
            );
          }
        },
        onDragStart() {
          slot.dragStart = { ...slot.pos };
          shell.style.zIndex = "6";
          crowd.handleDrag({
            id: petId,
            phase: "start",
            x: slot.pos.x,
            y: slot.pos.y,
            vxPx: 0,
            vyPx: 0,
            wallContact: null,
          });
        },
        onDragMove(dx, dy, vxPx, vyPx) {
          const curSize = getPetSize();
          const res = computeBrowserEdgeContact(
            slot.dragStart.x + dx,
            slot.dragStart.y + dy,
            curSize,
          );
          slot.pos.x = res.x;
          slot.pos.y = res.y;
          applySlotTransform(slot);
          crowd.handleDrag({
            id: petId,
            phase: "move",
            x: res.x,
            y: res.y,
            vxPx,
            vyPx,
            wallContact: res.contact,
          });
          if (petSlots.size === 1) {
            slot.controller.setEdgeContact(res.contact);
          }
        },
        onDragEnd(vxPx, vyPx) {
          shell.style.zIndex = "";
          crowd.handleDrag({
            id: petId,
            phase: "end",
            x: slot.pos.x,
            y: slot.pos.y,
            vxPx,
            vyPx,
            wallContact: null,
          });
        },
        onDoubleClick() {
          if (!isBuddy) {
            browserOverlayDock?.toggleQuickTray();
          }
        },
        onContextMenu() {
          if (!isBuddy) {
            browserOverlayDock?.closeQuickTray(true);
          }
          openSettingsFor(petId);
        },
      },
      petId,
    );

    slot.pill = new PetHoverPill(
      shell,
      false,
      {
        onOpenSettings() {
          browserOverlayDock?.closeQuickTray(true);
          openSettingsFor(petId);
        },
        onSleepToggle() {
          if (slot.controller.getMode() === "sleeping") slot.controller.wakeUp();
          else slot.controller.triggerSleepNow();
        },
        onToggleClickThrough() {},
        onSimulateKeyBurst() {
          triggerTypingDemo();
        },
        onOpenUpdate() {
          slot.pill.setAvailableUpdate(null);
          openSettingsFor("main", "prefs", true);
        },
        onDismissUpdate(version) {
          saveIgnoredUpdateVersion(version);
          slot.pill.showToast(`已暂时忽略 v${version}`);
        },
        onDismissBuddy: isBuddy ? () => removeBrowserBuddy(petId) : undefined,
      },
      isBuddy,
    );

    petSlots.set(petId, slot);
    return slot;
  };

  const addBrowserBuddy = () => {
    if (1 + buddies.length >= MAX_CROWD_PETS) {
      browserModal?.showToast(`最多同时养 ${MAX_CROWD_PETS} 只桌面伙伴`);
      petSlots.get("main")?.pill.showToast(`最多同时养 ${MAX_CROWD_PETS} 只伙伴`);
      return;
    }
    const slotId = allocateNextBuddySlot(buddies);
    if (!slotId) return;
    const usedPresets = [
      mainSettings.presetId,
      ...buddies.map((b) => b.settings.presetId),
    ];
    const buddy = createDefaultBuddyProfile(slotId, usedPresets, mainSettings);
    buddies = [...buddies, buddy];
    saveBuddies(buddies);
    const mounted = mountBrowserPet(buddy.id, buddy.settings, true);
    mounted.controller.applyCrowdDirective({
      id: buddy.id,
      impulse: { y: -1.15, squash: -0.36 },
      react: { intent: "happy", duration: 1.1 },
      cue: { kind: "heart", count: 2, scale: 0.94, duration: 1.1 },
    });
    crowd.nudgeFocus(buddy.id, 2.4);
    activePetId = buddy.id;
    syncDockAndRoster();
    if (browserModal.isOpen()) {
      browserModal.setSettings(buddy.settings);
      modalPreviewController.applySettings({ ...buddy.settings, scale: 1 });
      browserModal.setPropStates(
        modalPreviewController.getPropStates(),
        modalPreviewController.getActivePropStateId(),
      );
      browserModal.showToast(`新伙伴「${buddy.name}」已加入舞台！`);
    } else {
      mounted.pill.showToast(`新伙伴「${buddy.name}」来啦！`);
    }
  };

  const applyBrowserSettings = (next: DeskSettings) => {
    const prevGlobal = mainSettings;
    const scaleChanged = next.scale !== prevGlobal.scale;
    const globalChanged =
      scaleChanged ||
      next.clickThrough !== prevGlobal.clickThrough ||
      next.autoCheckUpdates !== prevGlobal.autoCheckUpdates ||
      next.idleSleepSeconds !== prevGlobal.idleSleepSeconds ||
      next.autonomousLife !== prevGlobal.autonomousLife ||
      next.visualCues !== prevGlobal.visualCues ||
      next.trackGaze !== prevGlobal.trackGaze ||
      next.gazeStrength !== prevGlobal.gazeStrength ||
      JSON.stringify(next.savedPresets) !== JSON.stringify(prevGlobal.savedPresets);

    if (activePetId === "main") {
      mainSettings = next;
      saveSettings(mainSettings);
      const mainSlotRef = petSlots.get("main");
      if (mainSlotRef) {
        mainSlotRef.controller.applySettings(mainSettings);
        mainSlotRef.shell.style.setProperty(
          "--pet-body-offset-x",
          `${mainSlotRef.controller.getBodyCenterOffsetPx()}px`,
        );
      }
      if (globalChanged && buddies.length > 0) {
        buddies = buddies.map((b) => {
          const merged = mergeSharedGlobalSettings(b.settings, mainSettings);
          petSlots.get(b.id)?.controller.applySettings(merged);
          return { ...b, settings: merged };
        });
        saveBuddies(buddies);
      }
    } else {
      buddies = buddies.map((b) => {
        if (b.id === activePetId) {
          petSlots.get(b.id)?.controller.applySettings(next);
          return { ...b, name: getPetDisplayName(next), settings: next };
        }
        if (globalChanged) {
          const merged = mergeSharedGlobalSettings(b.settings, next);
          petSlots.get(b.id)?.controller.applySettings(merged);
          return { ...b, settings: merged };
        }
        return b;
      });
      saveBuddies(buddies);
      if (globalChanged) {
        mainSettings = mergeSharedGlobalSettings(mainSettings, next);
        saveSettings(mainSettings);
        petSlots.get("main")?.controller.applySettings(mainSettings);
      }
    }

    if (scaleChanged) {
      const size = getPetSize();
      for (const slot of petSlots.values()) {
        slot.shell.style.width = `${size}px`;
        slot.shell.style.height = `${size}px`;
      }
      crowd.updateAllSizes(size);
    }

    const active = getSettingsFor(activePetId);
    browserModal.setSettings(active);
    modalPreviewController.applySettings({ ...active, scale: 1 });
    syncDockAndRoster();
  };

  browserModal = new DeskWorkshopUI(appRoot, mainSettings, "modal", {
    onChange(next) {
      applyBrowserSettings(next);
    },
    onClearCustom() {
      const targetSlot = petSlots.get(activePetId) ?? petSlots.get("main")!;
      targetSlot.controller.clearCustomConfig();
      const current = getSettingsFor(activePetId);
      applyBrowserSettings({ ...current, customConfig: null, customBundle: null });
    },
    async onRequestPermission() {
      const status = await bridge.requestPermission();
      browserModal.setPermission(status);
    },
    async onOpenSettings() {
      await bridge.openInputSettings();
    },
    async onToggleAutostart(enabled) {
      return bridge.setAutostartEnabled(enabled);
    },
    onDemoPrivacy() {
      for (const slot of petSlots.values()) {
        slot.controller.triggerPrivacyDemo(3400);
      }
      modalPreviewController.triggerPrivacyDemo(3400);
    },
    onCheckUpdate() {
      void browserUpdater.runUpdateCheck(false);
    },
    onInstallUpdate() {
      void browserUpdater.runInstallUpdate();
    },
    onOpenDownloadPage(url) {
      void browserUpdater.openDownloadPage(url);
    },
    onSkipUpdateVersion(version) {
      browserUpdater.skipUpdateVersion(version);
    },
    onPetDemo() {
      petSlots.get(activePetId)?.controller.petNow("crown");
      modalPreviewController.petNow("crown");
    },
    onPlayShow() {
      petSlots.get(activePetId)?.controller.playCuteAction();
      modalPreviewController.playCuteAction();
    },
    onTriggerPropState(stateId) {
      petSlots.get(activePetId)?.controller.triggerPropState(stateId);
      modalPreviewController.triggerPropState(stateId);
    },
    onSelectPet(petId) {
      activePetId =
        petId === "main" || buddies.some((b) => b.id === petId) ? petId : "main";
      const active = getSettingsFor(activePetId);
      browserModal.setSettings(active);
      modalPreviewController.applySettings({ ...active, scale: 1 });
      browserModal.setPropStates(
        modalPreviewController.getPropStates(),
        modalPreviewController.getActivePropStateId(),
      );
      syncDockAndRoster();
    },
    onAddBuddy() {
      addBrowserBuddy();
    },
    onRemoveBuddy(petId) {
      removeBrowserBuddy(petId);
    },
    onCrowdGreet() {
      crowd.triggerGroupGreet();
      modalPreviewController.petNow("crown");
      browserModal.showToast("全员贴贴打招呼！");
    },
    onArrangeCrowd() {
      crowd.arrangeLineup();
      browserModal.showToast("小伙伴已排排坐好啦");
    },
    onPluginCommand(command) {
      void browserPluginManager?.handleIpcCommand(command);
    },
    onResetPosition() {
      crowd.arrangeLineup();
    },
    onClose() {
      modalPreviewController.setPaused(true);
    },
  });

  modalPreviewController = createPreviewPet(
    browserModal.previewStageMount,
    mainSettings,
    {
      onPropStateChange(activeStateId, specs) {
        browserModal.setPropStates(specs, activeStateId);
      },
    },
  );
  browserModal.setPropStates(
    modalPreviewController.getPropStates(),
    modalPreviewController.getActivePropStateId(),
  );
  modalPreviewController.setPaused(true);

  browserUpdater = createUpdaterController(bridge, browserModal, (found) => {
    const mainPill = petSlots.get("main")?.pill;
    if (found) mainPill?.setAvailableUpdate(found.version, found.mode);
    else mainPill?.setAvailableUpdate(null);
  });

  void bridge.getPermission().then((st) => browserModal.setPermission(st));
  void bridge
    .getAutostartEnabled()
    .then((enabled) => browserModal.setAutostart(enabled))
    .catch(() => {});

  // Mount main pet + any saved buddies cleanly centered
  mountBrowserPet("main", mainSettings, false);
  for (const buddy of buddies) {
    mountBrowserPet(buddy.id, buddy.settings, true);
  }
  crowd.arrangeLineup();
  syncDockAndRoster();

  const mainSlot = petSlots.get("main");
  if (mainSlot) {
    mainSlot.shell.style.setProperty(
      "--pet-body-offset-x",
      `${mainSlot.controller.getBodyCenterOffsetPx()}px`,
    );
    browserOverlayDock = new PluginOverlayDock(
      mainSlot.shell,
      () => getPetSize(),
      {
        onAction(pluginId, slotId, actionId, itemId) {
          browserPluginManager?.handleOverlayInteraction(
            pluginId,
            slotId,
            actionId,
            itemId,
          );
        },
        onQuickAction(pluginId, actionId, payload) {
          void browserPluginManager?.invokePluginAction(
            pluginId,
            actionId,
            payload,
          );
        },
        onQuickTrayOpen() {
          mainSlot.controller.pluginImpulse("__quick_burst__", {
            y: -0.58,
            squash: -0.24,
          });
        },
        onOpenPluginsCenter() {
          openSettingsFor("main", "plugins");
        },
      },
    );
    browserOverlayDock.root.classList.add("browser-floating-dock");

    browserPluginManager = new PluginManager(mainSlot.controller, bridge, {
      onOverlayChange(cards) {
        browserOverlayDock?.setCards(cards);
      },
      onQuickActionsChange(actions) {
        browserOverlayDock?.setQuickActions(actions);
        mainSlot.pill.setQuickActionCount(actions.length);
      },
      onSnapshotChange(snapshot) {
        browserModal.setPluginSnapshot(snapshot);
      },
      onToast(message) {
        if (browserModal.isOpen()) browserModal.showToast(message);
        else mainSlot.pill.showToast(message);
      },
    });
    void browserPluginManager.init(BUILTIN_PLUGINS);
  }

  dockAddBtn.addEventListener("click", () => addBrowserBuddy());
  dockGreetBtn.addEventListener("click", () => crowd.triggerGroupGreet());
  dockArrangeBtn.addEventListener("click", () => crowd.arrangeLineup());
  dockPluginsBtn.addEventListener("click", () =>
    openSettingsFor(activePetId, "plugins"),
  );
  dockWorkshopBtn.addEventListener("click", () => openSettingsFor(activePetId));

  const hint = document.createElement("div");
  hint.className = "browser-hint";
  hint.textContent =
    "浏览器多宠预览：点击「+ 添伙伴」体验贴贴揉捏、桌球碰撞与对视爱心，右键任意桌宠打开独立工坊";
  appRoot.append(hint);

  window.addEventListener("resize", () => {
    crowd.setWorkArea({
      x: 0,
      y: 0,
      width: window.innerWidth,
      height: window.innerHeight,
    });
    crowd.updateAllSizes(getPetSize());
  });

  bridge.onInput((ev) => {
    for (const slot of petSlots.values()) {
      slot.controller.feedInput(ev);
    }
    if (browserModal.isOpen()) {
      modalPreviewController.feedInput(ev);
    }
  });

  bridge.onPrivacyShield((ev) => {
    for (const slot of petSlots.values()) {
      slot.controller.setPrivacyShield(ev.active);
    }
    modalPreviewController.setPrivacyShield(ev.active);
  });

  if (mainSettings.autoCheckUpdates) {
    window.setTimeout(
      () => void browserUpdater.runUpdateCheck(true),
      AUTO_CHECK_INITIAL_DELAY_MS,
    );
  }
}

async function bootstrap() {
  const appRoot = document.getElementById("app");
  if (!appRoot) throw new Error("Missing #app container");

  const bridge = await createDesktopBridge();
  const params = new URLSearchParams(window.location.search);
  const windowParam = params.get("window");

  if (windowParam === "settings" || bridge.windowLabel === "settings") {
    await bootstrapSettingsWindow(appRoot, bridge, params);
  } else if (
    bridge.isTauri &&
    (windowParam === "pet" || bridge.windowLabel.startsWith("pet-"))
  ) {
    const petId = params.get("petId") || bridge.windowLabel;
    await bootstrapBuddyPetWindow(appRoot, bridge, petId);
  } else if (bridge.isTauri) {
    await bootstrapMainPetWindow(appRoot, bridge);
  } else {
    await bootstrapBrowserPlayground(appRoot, bridge);
  }
}

void bootstrap().catch((err) => {
  console.error("Mofli bootstrap failed:", err);
  const appRoot = document.getElementById("app");
  if (!appRoot) return;
  document.body.classList.add("settings-window");
  const msg = err instanceof Error ? err.stack || err.message : String(err);
  appRoot.innerHTML = `<div style="padding:24px;font-family:system-ui,sans-serif;color:#221f1b;background:#f9f6f0;height:100%;overflow:auto"><h3 style="margin:0 0 8px">Mofli 桌宠启动异常</h3><pre style="white-space:pre-wrap;font-size:12px;color:#726b60">${msg.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c] ?? c)}</pre></div>`;
});
