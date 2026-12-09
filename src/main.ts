import "./styles.css";
import { createDesktopBridge, type PendingUpdate } from "./bridge/desktop.js";
import { DeskPetController } from "./pet/controller.js";
import { loadSettings, saveSettings } from "./pet/presets.js";
import type { AppMetaInfo, DeskSettings } from "./types.js";
import { DeskControlsUI } from "./ui/controls.js";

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

async function bootstrap() {
  const appRoot = document.getElementById("app");
  if (!appRoot) throw new Error("Missing #app container");

  const bridge = await createDesktopBridge();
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

  let controls: DeskControlsUI | null = null;

  const controller = new DeskPetController(stage, petHost, deskHost, settings, {
    onSnapshot(snapshot, mode) {
      controls?.updateTelemetry(snapshot, mode);
    },
    onStartDrag() {
      if (bridge.isTauri && !controls?.isOpen()) {
        void bridge.startDragging();
      }
    },
    onContextMenu() {
      controls?.toggle(true);
    },
  });

  const applyAndPersist = (next: DeskSettings) => {
    const scaleChanged = next.scale !== settings.scale;
    const lockChanged = next.clickThrough !== settings.clickThrough;
    settings = next;
    saveSettings(settings);
    controller.applySettings(settings);
    controls?.setSettings(settings);

    if (scaleChanged && bridge.isTauri && !controls?.isOpen()) {
      void bridge.setWindowScale(settings.scale);
    }
    if (lockChanged && bridge.isTauri) {
      void bridge.setClickThrough(settings.clickThrough);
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

  let appMeta: AppMetaInfo = { version: "0.1.0", updaterConfigured: false };
  let pendingUpdate: PendingUpdate | null = null;

  const runUpdateCheck = async (silent = false) => {
    if (!bridge.isTauri || !appMeta.updaterConfigured) {
      if (!silent) {
        controls?.setUpdateState({ kind: "unconfigured" });
        controls?.showToast("当前版本未配置更新公钥");
      }
      return;
    }
    controls?.setUpdateState({ kind: "checking" });
    try {
      const found = await bridge.checkForUpdate();
      pendingUpdate = found;
      if (found) {
        controls?.setUpdateState({
          kind: "available",
          version: found.version,
          body: found.body,
        });
        controls?.showToast(`发现新版本 v${found.version}`);
      } else {
        controls?.setUpdateState({ kind: "up-to-date" });
        if (!silent) controls?.showToast("当前已是最新版本");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "检查更新失败";
      controls?.setUpdateState({ kind: "error", message: msg });
      if (!silent) controls?.showToast("检查更新失败，请稍后重试");
    }
  };

  const runInstallUpdate = async () => {
    if (!pendingUpdate) return;
    controls?.setUpdateState({ kind: "downloading", progress: 0 });
    try {
      await pendingUpdate.install((progress) => {
        controls?.setUpdateState({ kind: "downloading", progress });
      });
    } catch (err) {
      controls?.setUpdateState({
        kind: "error",
        message: err instanceof Error ? err.message : "更新安装失败",
      });
    }
  };

  controls = new DeskControlsUI(shell, settings, bridge.isTauri, {
    onChange(next) {
      applyAndPersist(next);
    },
    onImportJson(text) {
      const imported = controller.importStudioJson(text);
      settings = { ...settings, customConfig: imported };
      saveSettings(settings);
      controls?.setSettings(settings);
    },
    onClearCustom() {
      controller.clearCustomConfig();
      settings = { ...settings, customConfig: null };
      saveSettings(settings);
      controls?.setSettings(settings);
    },
    async onRequestPermission() {
      const status = await bridge.requestPermission();
      controls?.setPermission(status);
    },
    async onOpenSettings() {
      await bridge.openInputSettings();
    },
    onCheckUpdate() {
      void runUpdateCheck(false);
    },
    onInstallUpdate() {
      void runInstallUpdate();
    },
    onSleepToggle() {
      if (controller.getMode() === "sleeping") controller.wakeUp();
      else controller.triggerSleepNow();
    },
    onPetDemo() {
      controller.petNow("crown");
    },
    onSimulateKeyBurst() {
      triggerTypingDemo();
    },
    onDrawerToggle(open) {
      if (bridge.isTauri) {
        void bridge.setDrawerOpen(open, settings.scale);
      }
    },
  });

  if (bridge.isTauri && settings.scale !== 1) {
    void bridge.setWindowScale(settings.scale);
  }

  // Feed OS or browser global input events directly into the reactive controller
  bridge.onInput((ev) => controller.feedInput(ev));

  // Respond to macOS Menu Bar / Windows System Tray commands
  bridge.onTrayAction((action) => {
    if (action === "toggle-settings") {
      if (settings.clickThrough) {
        applyAndPersist({ ...settings, clickThrough: false });
      }
      controls?.toggle();
    } else if (action === "toggle-click-through") {
      const nextLock = !settings.clickThrough;
      if (nextLock) controls?.toggle(false);
      applyAndPersist({ ...settings, clickThrough: nextLock });
    } else if (action === "toggle-keyboard") {
      applyAndPersist({ ...settings, showKeyboard: !settings.showKeyboard });
    } else if (action === "toggle-mouse") {
      applyAndPersist({ ...settings, showMouse: !settings.showMouse });
    } else if (action === "toggle-sleep") {
      if (controller.getMode() === "sleeping") controller.wakeUp();
      else controller.triggerSleepNow();
    } else if (action === "check-update") {
      if (settings.clickThrough) {
        applyAndPersist({ ...settings, clickThrough: false });
      }
      controls?.openTab("prefs");
      void runUpdateCheck(false);
    }
  });

  void bridge.getAppMeta().then((meta) => {
    appMeta = meta;
    controls?.setAppMeta(meta);
    // Quietly check for updates 6s after launch when signed updater is configured
    if (bridge.isTauri && meta.updaterConfigured) {
      window.setTimeout(() => void runUpdateCheck(true), 6000);
    }
  });

  const refreshPermission = async () => {
    const status = await bridge.getPermission();
    controls?.setPermission(status);
  };
  void refreshPermission();
  if (bridge.isTauri) {
    window.setInterval(() => void refreshPermission(), 3500);
  } else {
    const hint = document.createElement("div");
    hint.className = "browser-hint";
    hint.textContent =
      "浏览器预览模式：直接敲击键盘、移动/点击/滚轮鼠标，或点击毛绒猫本体互动（右键打开设置）";
    appRoot.append(hint);
  }
}

void bootstrap();
