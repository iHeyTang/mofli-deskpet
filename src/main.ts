import "./styles.css";
import {
  createDesktopBridge,
  type DesktopBridge,
  type PendingUpdate,
} from "./bridge/desktop.js";
import { DeskPetController } from "./pet/controller.js";
import { loadSettings, saveSettings } from "./pet/presets.js";
import type { AppMetaInfo, DeskSettings } from "./types.js";
import { DeskWorkshopUI, type WorkshopTab } from "./ui/controls.js";
import { PetHoverPill } from "./ui/pet-pill.js";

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

function createPreviewPet(
  mount: HTMLElement,
  settings: DeskSettings,
): DeskPetController {
  const stage = document.createElement("div");
  stage.className = "pet-stage workshop-preview-stage";
  const petHost = document.createElement("div");
  petHost.className = "mofli-pet-host";
  const deskHost = document.createElement("div");
  deskHost.className = "desk-overlay-host";
  stage.append(petHost, deskHost);
  mount.append(stage);

  // Preview always uses fixed scale=1 inside its showcase frame so changing
  // desktop pet scale doesn't shrink/clip the studio preview.
  return new DeskPetController(stage, petHost, deskHost, {
    ...settings,
    scale: 1,
  });
}

function createUpdaterController(
  bridge: DesktopBridge,
  workshop: DeskWorkshopUI,
) {
  let appMeta: AppMetaInfo = { version: "0.1.2", updaterConfigured: false };
  let pendingUpdate: PendingUpdate | null = null;

  const runUpdateCheck = async (silent = false) => {
    if (!bridge.isTauri || !appMeta.updaterConfigured) {
      if (!silent) {
        workshop.setUpdateState({ kind: "unconfigured" });
        workshop.showToast("当前版本未配置更新公钥");
      }
      return;
    }
    workshop.setUpdateState({ kind: "checking" });
    try {
      const found = await bridge.checkForUpdate();
      pendingUpdate = found;
      if (found) {
        workshop.setUpdateState({
          kind: "available",
          version: found.version,
          body: found.body,
        });
        workshop.showToast(`发现新版本 v${found.version}`);
      } else {
        workshop.setUpdateState({ kind: "up-to-date" });
        if (!silent) workshop.showToast("当前已是最新版本");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "检查更新失败";
      workshop.setUpdateState({ kind: "error", message: msg });
      if (!silent) workshop.showToast("检查更新失败，请稍后重试");
    }
  };

  const runInstallUpdate = async () => {
    if (!pendingUpdate) return;
    workshop.setUpdateState({ kind: "downloading", progress: 0 });
    try {
      await pendingUpdate.install((progress) => {
        workshop.setUpdateState({ kind: "downloading", progress });
      });
    } catch (err) {
      workshop.setUpdateState({
        kind: "error",
        message: err instanceof Error ? err.message : "更新安装失败",
      });
    }
  };

  void bridge.getAppMeta().then((meta) => {
    appMeta = meta;
    workshop.setAppMeta(meta);
  });

  return { runUpdateCheck, runInstallUpdate };
}

/**
 * Standalone native Settings Workshop window (?window=settings in Tauri).
 * Completely independent from the pocket desktop pet window so the pet never
 * jumps or loses its corner position, with authentic OS window shadows.
 */
async function bootstrapSettingsWindow(
  appRoot: HTMLElement,
  bridge: DesktopBridge,
  params: URLSearchParams,
) {
  document.body.classList.add("settings-window");

  let settings: DeskSettings = loadSettings();
  let previewController!: DeskPetController;
  let updater!: ReturnType<typeof createUpdaterController>;

  const applyAndSync = (next: DeskSettings) => {
    settings = next;
    saveSettings(settings);
    previewController.applySettings({ ...settings, scale: 1 });
    workshop.setSettings(settings);
    void bridge.syncSettings(settings, "settings");
  };

  const workshop = new DeskWorkshopUI(appRoot, settings, "window", {
    onChange(next) {
      applyAndSync(next);
    },
    onImportJson(text) {
      const imported = previewController.importStudioJson(text);
      applyAndSync({ ...settings, presetId: "custom", customConfig: imported });
    },
    onClearCustom() {
      previewController.clearCustomConfig();
      applyAndSync({ ...settings, customConfig: null });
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
      void bridge.sendPetCommand("demo-privacy");
    },
    onCheckUpdate() {
      void updater.runUpdateCheck(false);
    },
    onInstallUpdate() {
      void updater.runInstallUpdate();
    },
    onPetDemo() {
      previewController.petNow("crown");
      void bridge.sendPetCommand("pet");
    },
    onResetPosition() {
      void bridge.resetPosition();
    },
    onClose() {
      void bridge.closeSettingsWindow();
    },
    onStartDrag() {
      void bridge.startDragging();
    },
  });

  previewController = createPreviewPet(workshop.previewStageMount, settings);
  updater = createUpdaterController(bridge, workshop);

  const initialTab = params.get("tab") as WorkshopTab | null;
  if (
    initialTab === "appearance" ||
    initialTab === "desk" ||
    initialTab === "prefs"
  ) {
    workshop.setTab(initialTab);
  }
  if (params.get("checkUpdate") === "1") {
    window.setTimeout(() => void updater.runUpdateCheck(false), 350);
  }

  // Feed live global input into the studio preview too while visible
  bridge.onInput((ev) => previewController.feedInput(ev));
  bridge.onPrivacyShield((ev) => {
    previewController.setPrivacyShield(ev.active);
    void bridge.getPermission().then((st) => workshop.setPermission(st));
  });

  bridge.onTelemetry((t) => {
    workshop.updateTelemetry(t.kpm, t.sessionKeyCount, t.mode);
  });

  bridge.onSettingsSync((incoming) => {
    settings = incoming;
    previewController.applySettings({ ...settings, scale: 1 });
    workshop.setSettings(settings);
  });

  bridge.onSettingsShown((payload) => {
    settings = loadSettings();
    previewController.applySettings({ ...settings, scale: 1 });
    previewController.setPaused(false);
    workshop.setSettings(settings);
    if (
      payload.tab === "appearance" ||
      payload.tab === "desk" ||
      payload.tab === "prefs"
    ) {
      workshop.setTab(payload.tab);
    }
    workshop.playEnterAnimation();
    if (payload.checkUpdate) {
      void updater.runUpdateCheck(false);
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
 * Pocket transparent desktop pet window ("main" in Tauri, or full preview in Browser).
 */
async function bootstrapPetWindow(
  appRoot: HTMLElement,
  bridge: DesktopBridge,
) {
  if (!bridge.isTauri) {
    document.body.classList.add("browser-preview");
  }

  let settings: DeskSettings = loadSettings();

  const shell = document.createElement("div");
  shell.className = "deskpet-shell";

  const stage = document.createElement("div");
  stage.className = "pet-stage";

  const petHost = document.createElement("div");
  petHost.className = "mofli-pet-host";

  const deskHost = document.createElement("div");
  deskHost.className = "desk-overlay-host";

  stage.append(petHost, deskHost);
  shell.append(stage);
  appRoot.append(shell);

  let pill!: PetHoverPill;
  let browserModal: DeskWorkshopUI | null = null;
  let modalPreviewController: DeskPetController | null = null;

  const openSettings = (tab?: WorkshopTab, checkUpdate = false) => {
    if (bridge.isTauri) {
      void bridge.openSettingsWindow(tab, checkUpdate);
    } else if (browserModal) {
      browserModal.setSettings(settings);
      modalPreviewController?.applySettings({ ...settings, scale: 1 });
      modalPreviewController?.setPaused(false);
      browserModal.openModal(tab);
    }
  };

  const controller = new DeskPetController(stage, petHost, deskHost, settings, {
    onSnapshot(snapshot, mode) {
      pill?.setMode(mode);
      if (bridge.isTauri) {
        bridge.publishTelemetry(snapshot.kpm, snapshot.sessionKeyCount, mode);
      } else {
        browserModal?.updateTelemetry(
          snapshot.kpm,
          snapshot.sessionKeyCount,
          mode,
        );
      }
    },
    onStartDrag() {
      if (bridge.isTauri) {
        void bridge.startDragging();
      }
    },
    onContextMenu() {
      openSettings();
    },
  });

  const applySettingsLocal = (next: DeskSettings, broadcastToSettings: boolean) => {
    const scaleChanged = next.scale !== settings.scale;
    const lockChanged = next.clickThrough !== settings.clickThrough;
    settings = next;
    saveSettings(settings);
    controller.applySettings(settings);
    pill?.setClickThrough(settings.clickThrough);
    browserModal?.setSettings(settings);
    modalPreviewController?.applySettings({ ...settings, scale: 1 });

    if (scaleChanged && bridge.isTauri) {
      void bridge.setWindowScale(settings.scale);
    }
    if (lockChanged && bridge.isTauri) {
      void bridge.setClickThrough(settings.clickThrough);
    }
    if (broadcastToSettings && bridge.isTauri) {
      void bridge.syncSettings(settings, "main");
    }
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
      controller.feedInput({ kind: "key_down", code, os: "web" });
      window.setTimeout(() => {
        controller.feedInput({ kind: "key_up", code, os: "web" });
      }, 75);
      step++;
    }, 105);
  };

  pill = new PetHoverPill(shell, bridge.isTauri, {
    onOpenSettings() {
      openSettings();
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
    onSimulateKeyBurst() {
      triggerTypingDemo();
    },
  });
  pill.setClickThrough(settings.clickThrough);

  // Browser preview mounts the same two-column Workshop as a smooth centered modal
  if (!bridge.isTauri) {
    let updater!: ReturnType<typeof createUpdaterController>;
    browserModal = new DeskWorkshopUI(appRoot, settings, "modal", {
      onChange(next) {
        applySettingsLocal(next, false);
      },
      onImportJson(text) {
        const imported = controller.importStudioJson(text);
        applySettingsLocal(
          { ...settings, presetId: "custom", customConfig: imported },
          false,
        );
      },
      onClearCustom() {
        controller.clearCustomConfig();
        applySettingsLocal({ ...settings, customConfig: null }, false);
      },
      async onRequestPermission() {
        const status = await bridge.requestPermission();
        browserModal?.setPermission(status);
      },
      async onOpenSettings() {
        await bridge.openInputSettings();
      },
      async onToggleAutostart(enabled) {
        return bridge.setAutostartEnabled(enabled);
      },
      onDemoPrivacy() {
        controller.triggerPrivacyDemo(3400);
        modalPreviewController?.triggerPrivacyDemo(3400);
      },
      onCheckUpdate() {
        void updater.runUpdateCheck(false);
      },
      onInstallUpdate() {
        void updater.runInstallUpdate();
      },
      onPetDemo() {
        controller.petNow("crown");
        modalPreviewController?.petNow("crown");
      },
      onResetPosition() {
        void bridge.resetPosition();
      },
      onClose() {
        modalPreviewController?.setPaused(true);
      },
    });
    modalPreviewController = createPreviewPet(
      browserModal.previewStageMount,
      settings,
    );
    modalPreviewController.setPaused(true);
    updater = createUpdaterController(bridge, browserModal);
    void bridge.getPermission().then((st) => browserModal?.setPermission(st));
    void bridge
      .getAutostartEnabled()
      .then((enabled) => browserModal?.setAutostart(enabled))
      .catch(() => {});

    const hint = document.createElement("div");
    hint.className = "browser-hint";
    hint.textContent =
      "浏览器预览模式：直接敲击键盘、移动/点击鼠标，或右键打开独立设置工坊";
    appRoot.append(hint);
  }

  if (bridge.isTauri && settings.scale !== 1) {
    void bridge.setWindowScale(settings.scale);
  }

  // Feed OS or browser global input events directly into the reactive controller
  bridge.onInput((ev) => {
    controller.feedInput(ev);
    if (browserModal?.isOpen()) {
      modalPreviewController?.feedInput(ev);
    }
  });

  bridge.onPrivacyShield((ev) => {
    controller.setPrivacyShield(ev.active);
    modalPreviewController?.setPrivacyShield(ev.active);
  });

  // Receive live changes pushed from the standalone Settings Workshop window
  bridge.onSettingsSync((incoming) => {
    applySettingsLocal(incoming, false);
  });

  bridge.onPetCommand((cmd) => {
    if (cmd === "pet") {
      controller.petNow("crown");
    } else if (cmd === "toggle-sleep") {
      if (controller.getMode() === "sleeping") controller.wakeUp();
      else controller.triggerSleepNow();
    } else if (cmd === "demo-privacy") {
      controller.triggerPrivacyDemo(3400);
    }
  });

  // Respond to macOS Menu Bar / Windows System Tray commands
  bridge.onTrayAction((action) => {
    if (action === "toggle-click-through") {
      applySettingsLocal(
        { ...settings, clickThrough: !settings.clickThrough },
        true,
      );
    } else if (action === "toggle-keyboard") {
      applySettingsLocal(
        { ...settings, showKeyboard: !settings.showKeyboard },
        true,
      );
    } else if (action === "toggle-mouse") {
      applySettingsLocal(
        { ...settings, showMouse: !settings.showMouse },
        true,
      );
    } else if (action === "toggle-sleep") {
      if (controller.getMode() === "sleeping") controller.wakeUp();
      else controller.triggerSleepNow();
    } else if (action === "second-instance") {
      if (controller.getMode() === "sleeping") controller.wakeUp();
      controller.petNow("crown");
      pill.showToast("Mofli 桌宠已在运行");
    }
  });
}

async function bootstrap() {
  const appRoot = document.getElementById("app");
  if (!appRoot) throw new Error("Missing #app container");

  const bridge = await createDesktopBridge();
  const params = new URLSearchParams(window.location.search);

  if (params.get("window") === "settings" || bridge.windowLabel === "settings") {
    await bootstrapSettingsWindow(appRoot, bridge, params);
  } else {
    await bootstrapPetWindow(appRoot, bridge);
  }
}

void bootstrap().catch((err) => {
  console.error("Mofli Deskpet bootstrap failed:", err);
  const appRoot = document.getElementById("app");
  if (!appRoot) return;
  document.body.classList.add("settings-window");
  const msg = err instanceof Error ? err.stack || err.message : String(err);
  appRoot.innerHTML = `<div style="padding:24px;font-family:system-ui,sans-serif;color:#221f1b;background:#f9f6f0;height:100%;overflow:auto"><h3 style="margin:0 0 8px">Mofli 桌宠启动异常</h3><pre style="white-space:pre-wrap;font-size:12px;color:#726b60">${msg.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c] ?? c)}</pre></div>`;
});
