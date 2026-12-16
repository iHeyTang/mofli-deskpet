import type {
  AppMetaInfo,
  CrowdWindowRect,
  DeskSettings,
  DesktopWorkArea,
  GlobalInputEvent,
  InputPermissionStatus,
  WindowMotionEvent,
} from "../types.js";
import type {
  ConfigAssistRequest,
  ConfigAssistResult,
  ExternalPluginRecord,
  GatewayHttpRequest,
  GatewayHttpResponse,
  GatewayInfo,
  GatewayMcpCallRequest,
  GatewayMcpCallResponse,
  McpToolSpec,
  PluginIpcCommand,
  PluginManagerSnapshot,
} from "../plugins/types.js";
import {
  buildReleaseTagUrl,
  fetchLatestUpdateChinaFirst,
  OFFICIAL_DOWNLOAD_PAGE_URL,
  OFFICIAL_WEBSITE_URL,
} from "./updater.js";

export type TrayAction =
  | "toggle-settings"
  | "toggle-click-through"
  | "toggle-keyboard"
  | "toggle-mouse"
  | "add-buddy"
  | "crowd-greet"
  | "reset-position"
  | "play-show"
  | "toggle-sleep"
  | "check-update"
  | "second-instance";

export type PetRemoteCommand =
  | "pet"
  | "play-show"
  | "toggle-sleep"
  | "demo-privacy"
  | `prop-state:${string}`;

export interface PrivacyShieldEvent {
  active: boolean;
  reason: string;
}

export interface TelemetryEvent {
  kpm: number;
  sessionKeyCount: number;
  mode: string;
}

export interface SettingsShowEvent {
  tab?: string | null;
  checkUpdate?: boolean;
  petId?: string | null;
}

export type UpdateDownloadStage = "downloading" | "verifying" | "opening";

export interface InstallerDownloadResult {
  filePath: string;
  fileName: string;
  verifiedSha256: boolean;
  reusedExisting: boolean;
}

export interface PendingUpdate {
  version: string;
  mode: "auto" | "installer" | "manual";
  body?: string;
  publishedAt?: string;
  releaseUrl: string;
  downloadUrl: string;
  websiteUrl: string;
  installerUrl?: string;
  assetName?: string;
  assetSizeBytes?: number;
  assetSha256?: string;
  mirrored?: boolean;
  fallbackReason?: string;
  install?(
    onProgress?: (percent: number, stage?: UpdateDownloadStage) => void,
  ): Promise<InstallerDownloadResult | void>;
}

export interface StudioImportRequest {
  requestId: string;
  bundle: unknown;
  mode: "replace-main" | "add-buddy" | "save-preset";
  name?: string;
}

export interface StudioImportResponse {
  ok: boolean;
  petName?: string;
  mode?: string;
  customAttachmentCount?: number;
  savedPresetId?: string;
  error?: string;
}

export interface StudioEquipRequest {
  requestId: string;
  kind: "pet" | "accessory" | "prop" | "plugin";
  title: string;
  payload: unknown;
  mode?: "replace-main" | "add-buddy" | "save-preset";
}

export interface StudioEquipResponse {
  ok: boolean;
  kind?: string;
  appliedName?: string;
  message?: string;
  error?: string;
}

export interface VaultSyncItemInput {
  id: string;
  kind: "pet" | "accessory" | "prop" | "plugin";
  title: string;
  description?: string;
  payload: Record<string, unknown>;
  previewMeta?: Record<string, unknown>;
}

export interface VaultSyncRequest {
  requestId: string;
  items: VaultSyncItemInput[];
}

export interface VaultSyncResponse {
  ok: boolean;
  syncedPets?: number;
  syncedAccessories?: number;
  syncedProps?: number;
  syncedPlugins?: number;
  totalSynced?: number;
  errors?: string[];
  error?: string;
}

export interface DesktopBridge {
  readonly isTauri: boolean;
  readonly windowLabel: string;
  onInput(cb: (event: GlobalInputEvent) => void): () => void;
  onTrayAction(cb: (action: TrayAction) => void): () => void;
  onSettingsSync(cb: (next: DeskSettings) => void): () => void;
  onPetCommand(cb: (cmd: PetRemoteCommand) => void): () => void;
  onTelemetry(cb: (t: TelemetryEvent) => void): () => void;
  onPrivacyShield(cb: (ev: PrivacyShieldEvent) => void): () => void;
  onSettingsShown(cb: (payload: SettingsShowEvent) => void): () => void;
  onSettingsHidden(cb: () => void): () => void;
  onSettingsMaximized(cb: (maximized: boolean) => void): () => void;
  getAppMeta(): Promise<AppMetaInfo>;
  checkForUpdate(meta?: AppMetaInfo): Promise<PendingUpdate | null>;
  openExternalUrl(url: string): Promise<void>;
  setTrayUpdateLabel(label: string | null): Promise<void>;
  getPermission(): Promise<InputPermissionStatus>;
  requestPermission(): Promise<InputPermissionStatus>;
  openInputSettings(): Promise<void>;
  getAutostartEnabled(): Promise<boolean>;
  setAutostartEnabled(enabled: boolean): Promise<boolean>;
  setClickThrough(enabled: boolean): Promise<void>;
  setWindowScale(scale: number): Promise<void>;
  setMainOverlayInsets(
    extraLeft: number,
    extraRight: number,
    extraTop: number,
  ): Promise<void>;
  getGatewayInfo(): Promise<GatewayInfo>;
  syncGatewayRegistry(
    routes: readonly { pluginId: string; route: string }[],
    mcpTools: readonly { pluginId: string; spec: McpToolSpec }[],
  ): Promise<GatewayInfo>;
  onGatewayHttpRequest(cb: (req: GatewayHttpRequest) => void): () => void;
  respondGatewayHttp(
    requestId: string,
    response: GatewayHttpResponse,
  ): Promise<void>;
  onGatewayMcpCall(cb: (req: GatewayMcpCallRequest) => void): () => void;
  respondGatewayMcp(
    requestId: string,
    response: GatewayMcpCallResponse,
  ): Promise<void>;
  onStudioImport(cb: (req: StudioImportRequest) => void): Promise<() => void>;
  respondStudioImport(
    requestId: string,
    response: StudioImportResponse,
  ): Promise<void>;
  takePendingStudioImports(): Promise<StudioImportRequest[]>;
  onStudioEquip(cb: (req: StudioEquipRequest) => void): Promise<() => void>;
  respondStudioEquip(
    requestId: string,
    response: StudioEquipResponse,
  ): Promise<void>;
  onVaultSync(cb: (req: VaultSyncRequest) => void): Promise<() => void>;
  respondVaultSync(
    requestId: string,
    response: VaultSyncResponse,
  ): Promise<void>;
  listExternalPlugins(): Promise<{
    pluginsDir: string | null;
    records: ExternalPluginRecord[];
  }>;
  validatePluginCompatibility(minAppVersion: string): Promise<void>;
  installExternalPlugin(
    manifestJson: string,
    entryCode: string,
  ): Promise<{ id: string; dirPath: string }>;
  removeExternalPlugin(pluginId: string): Promise<void>;
  openPluginsDir(): Promise<void>;
  applyConfigAssist(req: ConfigAssistRequest): Promise<ConfigAssistResult>;
  syncPluginSnapshot(snapshot: PluginManagerSnapshot): Promise<void>;
  onPluginSnapshot(cb: (snapshot: PluginManagerSnapshot) => void): () => void;
  sendPluginCommand(command: PluginIpcCommand): Promise<void>;
  onPluginCommand(cb: (command: PluginIpcCommand) => void): () => void;
  getDesktopWorkArea(): Promise<DesktopWorkArea>;
  getPetWindowRects(): Promise<CrowdWindowRect[]>;
  spawnBuddyWindow(
    id: string,
    x: number,
    y: number,
    scale: number,
  ): Promise<CrowdWindowRect>;
  closeBuddyWindow(id: string): Promise<void>;
  syncCrowdPositions(
    updates: { id: string; x: number; y: number }[],
  ): Promise<void>;
  emitCrowdEvent(
    event: string,
    payload: unknown,
    target?: string,
  ): Promise<void>;
  onCrowdEvent<T>(event: string, cb: (payload: T) => void): () => void;
  openSettingsWindow(
    tab?: string,
    checkUpdate?: boolean,
    petId?: string,
  ): Promise<void>;
  closeSettingsWindow(): Promise<void>;
  minimizeSettingsWindow(): Promise<void>;
  toggleMaximizeSettingsWindow(): Promise<boolean>;
  syncSettings(next: DeskSettings, source: "main" | "settings"): Promise<void>;
  sendPetCommand(command: PetRemoteCommand, target?: string): Promise<void>;
  publishTelemetry(kpm: number, sessionKeyCount: number, mode: string): void;
  startDragging(): Promise<void>;
  beginPetDrag(windowId?: string): Promise<CrowdWindowRect>;
  updatePetDrag(
    dx: number,
    dy: number,
    windowId?: string,
  ): Promise<WindowMotionEvent>;
  endPetDrag(windowId?: string): Promise<void>;
  resetPosition(): Promise<void>;
}

function detectTauri(): boolean {
  return (
    typeof window !== "undefined" &&
    "__TAURI_INTERNALS__" in window &&
    Boolean((window as unknown as Record<string, unknown>).__TAURI_INTERNALS__)
  );
}

function makeTauriListener<T>(
  listenFn: typeof import("@tauri-apps/api/event").listen,
  eventName: string,
  cb: (payload: T) => void,
): () => void {
  let unlisten: (() => void) | null = null;
  let disposed = false;
  void listenFn<T>(eventName, (event) => {
    cb(event.payload);
  }).then((fn) => {
    if (disposed) fn();
    else unlisten = fn;
  });
  return () => {
    disposed = true;
    unlisten?.();
  };
}

/**
 * Unified runtime bridge:
 * - Inside Tauri v2: receives global OS keyboard/mouse events from Rust + coordinates the
 *   transparent desktop pet window ("main") and standalone Settings Workshop window ("settings").
 * - Inside a regular browser (npm run dev / preview): listens to window key/mouse events so the full
 *   pet and Workshop modal can be interactively tested without native hooks.
 */
export async function createDesktopBridge(): Promise<DesktopBridge> {
  const isTauri = detectTauri();

  if (isTauri) {
    const [{ invoke }, { listen }, { getCurrentWindow }] = await Promise.all([
      import("@tauri-apps/api/core"),
      import("@tauri-apps/api/event"),
      import("@tauri-apps/api/window"),
    ]);

    const currentWin = getCurrentWindow();

    return {
      isTauri: true,
      windowLabel: currentWin.label,
      onInput(cb) {
        return makeTauriListener<GlobalInputEvent>(listen, "deskpet-input", cb);
      },
      onTrayAction(cb) {
        return makeTauriListener<string>(listen, "deskpet-tray", (raw) =>
          cb(raw as TrayAction),
        );
      },
      onSettingsSync(cb) {
        return makeTauriListener<string>(
          listen,
          "deskpet-settings-sync",
          (json) => {
            try {
              cb(JSON.parse(json) as DeskSettings);
            } catch {
              // Ignore malformed sync payload
            }
          },
        );
      },
      onPetCommand(cb) {
        return makeTauriListener<string>(listen, "deskpet-command", (raw) =>
          cb(raw as PetRemoteCommand),
        );
      },
      onTelemetry(cb) {
        return makeTauriListener<TelemetryEvent>(
          listen,
          "deskpet-telemetry",
          cb,
        );
      },
      onPrivacyShield(cb) {
        return makeTauriListener<PrivacyShieldEvent>(
          listen,
          "deskpet-privacy-shield",
          cb,
        );
      },
      onSettingsShown(cb) {
        return makeTauriListener<SettingsShowEvent>(
          listen,
          "settings-shown",
          cb,
        );
      },
      onSettingsHidden(cb) {
        return makeTauriListener<void>(listen, "settings-hidden", () => cb());
      },
      onSettingsMaximized(cb) {
        return makeTauriListener<boolean>(listen, "settings-maximized", cb);
      },
      async getAppMeta() {
        return invoke<AppMetaInfo>("get_app_meta");
      },
      async checkForUpdate(providedMeta) {
        const meta = providedMeta ?? (await invoke<AppMetaInfo>("get_app_meta"));
        let fallbackReason: string | undefined;

        if (meta.updaterConfigured) {
          try {
            const [{ check }, { relaunch }] = await Promise.all([
              import("@tauri-apps/plugin-updater"),
              import("@tauri-apps/plugin-process"),
            ]);
            const update = await check();
            if (update) {
              const releaseUrl = buildReleaseTagUrl(update.version);
              return {
                version: update.version,
                mode: "auto",
                body: update.body ?? undefined,
                releaseUrl,
                downloadUrl: OFFICIAL_DOWNLOAD_PAGE_URL,
                websiteUrl: OFFICIAL_WEBSITE_URL,
                async install(onProgress) {
                  let total = 0;
                  let downloaded = 0;
                  await update.downloadAndInstall((event) => {
                    if (event.event === "Started") {
                      total = event.data.contentLength ?? 0;
                      onProgress?.(0);
                    } else if (event.event === "Progress") {
                      downloaded += event.data.chunkLength;
                      if (total > 0) {
                        onProgress?.(
                          Math.min(100, Math.round((downloaded / total) * 100)),
                        );
                      }
                    } else if (event.event === "Finished") {
                      onProgress?.(100);
                    }
                  });
                  await relaunch();
                },
              };
            }
            return null;
          } catch (err) {
            fallbackReason =
              err instanceof Error
                ? `自动热更新通道暂不可用，已切换为官方安装包下载（${err.message}）`
                : "自动热更新通道暂不可用，已切换为官方安装包下载";
          }
        }

        const nativeFetch = (url: string) =>
          invoke<string>("fetch_update_json", { url });
        const candidate = await fetchLatestUpdateChinaFirst(meta, nativeFetch);
        if (!candidate) return null;

        if (candidate.installerUrl && candidate.assetName) {
          const installerUrl = candidate.installerUrl;
          const fileName = candidate.assetName;
          const expectedSize = candidate.assetSizeBytes ?? null;
          const expectedSha256 = candidate.assetSha256 ?? null;
          return {
            ...candidate,
            mode: "installer",
            fallbackReason:
              fallbackReason && meta.updaterConfigured ? fallbackReason : undefined,
            async install(onProgress) {
              const unlisten = await listen<{
                percent: number;
                stage?: UpdateDownloadStage;
              }>("deskpet-update-download-progress", (event) => {
                onProgress?.(event.payload.percent, event.payload.stage);
              });
              try {
                return await invoke<InstallerDownloadResult>(
                  "download_and_open_installer",
                  {
                    req: {
                      url: installerUrl,
                      fileName,
                      expectedSize,
                      expectedSha256,
                    },
                  },
                );
              } finally {
                unlisten();
              }
            },
          };
        }

        return {
          ...candidate,
          mode: "manual",
          fallbackReason:
            fallbackReason ?? "请前往官网下载页选择对应系统的最新安装包",
        };
      },
      async openExternalUrl(url) {
        await invoke("open_external_url", { url });
      },
      async setTrayUpdateLabel(label) {
        await invoke("set_tray_update_label", { label });
      },
      async getPermission() {
        return invoke<InputPermissionStatus>("get_input_permission");
      },
      async requestPermission() {
        return invoke<InputPermissionStatus>("request_input_permission");
      },
      async openInputSettings() {
        await invoke("open_input_settings");
      },
      async getAutostartEnabled() {
        return invoke<boolean>("get_autostart_enabled");
      },
      async setAutostartEnabled(enabled) {
        return invoke<boolean>("set_autostart_enabled", { enabled });
      },
      async setClickThrough(enabled) {
        await invoke("set_click_through", { enabled });
      },
      async setWindowScale(scale) {
        await invoke("set_window_scale", { scale });
      },
      async setMainOverlayInsets(extraLeft, extraRight, extraTop) {
        await invoke("set_main_overlay_insets", {
          extraLeft,
          extraRight,
          extraTop,
        });
      },
      async getGatewayInfo() {
        return invoke<GatewayInfo>("get_gateway_info");
      },
      async syncGatewayRegistry(routes, mcpTools) {
        return invoke<GatewayInfo>("sync_gateway_registry", {
          routes,
          mcpTools,
        });
      },
      onGatewayHttpRequest(cb) {
        return makeTauriListener<GatewayHttpRequest>(
          listen,
          "plugin-gateway-http",
          cb,
        );
      },
      async respondGatewayHttp(requestId, response) {
        await invoke("respond_gateway_http", { requestId, response });
      },
      onGatewayMcpCall(cb) {
        return makeTauriListener<GatewayMcpCallRequest>(
          listen,
          "plugin-gateway-mcp",
          cb,
        );
      },
      async respondGatewayMcp(requestId, response) {
        await invoke("respond_gateway_mcp", { requestId, response });
      },
      onStudioImport(cb) {
        return listen<StudioImportRequest>("studio-import-creature", ({ payload }) => cb(payload));
      },
      async respondStudioImport(requestId, response) {
        if (!requestId) return;
        await invoke("respond_studio_import", { requestId, response });
      },
      async takePendingStudioImports() {
        return invoke<StudioImportRequest[]>("take_pending_studio_imports");
      },
      onStudioEquip(cb) {
        return listen<StudioEquipRequest>("studio-equip-resource", ({ payload }) => cb(payload));
      },
      async respondStudioEquip(requestId, response) {
        if (!requestId) return;
        await invoke("respond_studio_equip", { requestId, response });
      },
      onVaultSync(cb) {
        return listen<VaultSyncRequest>("vault-sync-items", ({ payload }) => cb(payload));
      },
      async respondVaultSync(requestId, response) {
        if (!requestId) return;
        await invoke("respond_vault_sync", { requestId, response });
      },
      async listExternalPlugins() {
        return invoke<{
          pluginsDir: string | null;
          records: ExternalPluginRecord[];
        }>("list_external_plugins");
      },
      async validatePluginCompatibility(minAppVersion) {
        await invoke("validate_plugin_compatibility", { minAppVersion });
      },
      async installExternalPlugin(manifestJson, entryCode) {
        return invoke<{ id: string; dirPath: string }>(
          "install_external_plugin",
          { manifestJson, entryCode },
        );
      },
      async removeExternalPlugin(pluginId) {
        await invoke("remove_external_plugin", { pluginId });
      },
      async openPluginsDir() {
        await invoke("open_plugins_dir");
      },
      async applyConfigAssist(req) {
        return invoke<ConfigAssistResult>("apply_config_assist", { req });
      },
      async syncPluginSnapshot(snapshot) {
        await invoke("sync_plugin_snapshot", {
          payload: JSON.stringify(snapshot),
        });
      },
      onPluginSnapshot(cb) {
        return makeTauriListener<string>(
          listen,
          "deskpet-plugin-snapshot",
          (raw) => {
            try {
              cb(JSON.parse(raw) as PluginManagerSnapshot);
            } catch {
              // Ignore malformed plugin snapshot
            }
          },
        );
      },
      async sendPluginCommand(command) {
        await invoke("send_plugin_command", {
          payload: JSON.stringify(command),
        });
      },
      onPluginCommand(cb) {
        return makeTauriListener<string>(
          listen,
          "deskpet-plugin-command",
          (raw) => {
            try {
              cb(JSON.parse(raw) as PluginIpcCommand);
            } catch {
              // Ignore malformed plugin command
            }
          },
        );
      },
      async getDesktopWorkArea() {
        return invoke<DesktopWorkArea>("get_desktop_work_area");
      },
      async getPetWindowRects() {
        return invoke<CrowdWindowRect[]>("get_pet_window_rects");
      },
      async spawnBuddyWindow(id, x, y, scale) {
        return invoke<CrowdWindowRect>("spawn_buddy_window", {
          id,
          x,
          y,
          scale,
        });
      },
      async closeBuddyWindow(id) {
        await invoke("close_buddy_window", { id });
      },
      async syncCrowdPositions(updates) {
        await invoke("sync_crowd_positions", { updates });
      },
      async emitCrowdEvent(event, payload, target) {
        await invoke("emit_crowd_event", {
          event,
          payload: JSON.stringify(payload),
          target: target ?? null,
        });
      },
      onCrowdEvent<T>(event: string, cb: (payload: T) => void) {
        return makeTauriListener<string>(listen, event, (raw) => {
          try {
            cb(JSON.parse(raw) as T);
          } catch {
            // Ignore malformed crowd event payload
          }
        });
      },
      async openSettingsWindow(tab, checkUpdate = false, petId) {
        await invoke("open_settings_window", {
          tab: tab ?? null,
          checkUpdate,
          petId: petId ?? null,
        });
      },
      async closeSettingsWindow() {
        await invoke("close_settings_window");
      },
      async minimizeSettingsWindow() {
        await invoke("minimize_settings_window");
      },
      async toggleMaximizeSettingsWindow() {
        return invoke<boolean>("toggle_maximize_settings_window");
      },
      async syncSettings(next, source) {
        await invoke("sync_settings", {
          payload: JSON.stringify(next),
          source,
        });
      },
      async sendPetCommand(command, target) {
        await invoke("send_pet_command", {
          command,
          target: target ?? null,
        });
      },
      publishTelemetry(kpm, sessionKeyCount, mode) {
        void invoke("publish_telemetry", { kpm, sessionKeyCount, mode });
      },
      async startDragging() {
        await getCurrentWindow().startDragging();
      },
      async beginPetDrag(windowId) {
        return invoke<CrowdWindowRect>("begin_pet_drag", {
          windowId: windowId ?? null,
        });
      },
      async updatePetDrag(dx, dy, windowId) {
        return invoke<WindowMotionEvent>("update_pet_drag", {
          dx,
          dy,
          windowId: windowId ?? null,
        });
      },
      async endPetDrag(windowId) {
        await invoke("end_pet_drag", { windowId: windowId ?? null });
      },
      async resetPosition() {
        await invoke("reset_window_position");
      },
    };
  }

  // Browser preview fallback
  return {
    isTauri: false,
    windowLabel: "main",
    onInput(cb) {
      const onKeyDown = (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA") return;
        cb({ kind: "key_down", code: e.code, os: "web" });
      };
      const onKeyUp = (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA") return;
        cb({ kind: "key_up", code: e.code, os: "web" });
      };
      const onPointerMove = (e: PointerEvent) => {
        const w = Math.max(1, window.innerWidth);
        const h = Math.max(1, window.innerHeight);
        const sx = (e.clientX / w) * 2 - 1;
        const sy = (e.clientY / h) * 2 - 1;
        cb({
          kind: "mouse_move",
          screenX: sx,
          screenY: sy,
          relX: sx,
          relY: sy,
          clientX: e.clientX,
          clientY: e.clientY,
        });
      };
      const onPointerDown = (e: PointerEvent) => {
        const button =
          e.button === 2 ? "right" : e.button === 1 ? "middle" : "left";
        cb({ kind: "mouse_down", button });
      };
      const onPointerUp = (e: PointerEvent) => {
        const button =
          e.button === 2 ? "right" : e.button === 1 ? "middle" : "left";
        cb({ kind: "mouse_up", button });
      };
      const onWheel = (e: WheelEvent) => {
        cb({ kind: "mouse_scroll", deltaY: -Math.sign(e.deltaY) * 1.4 });
      };

      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);
      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerdown", onPointerDown);
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("wheel", onWheel, { passive: true });

      return () => {
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("keyup", onKeyUp);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerdown", onPointerDown);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("wheel", onWheel);
      };
    },
    onTrayAction() {
      return () => {};
    },
    onSettingsSync() {
      return () => {};
    },
    onPetCommand() {
      return () => {};
    },
    onTelemetry() {
      return () => {};
    },
    onPrivacyShield(cb) {
      let last = false;
      const checkFocus = () => {
        const el = document.activeElement as HTMLInputElement | null;
        const isPassword = Boolean(
          el?.tagName === "INPUT" && el.type.toLowerCase() === "password",
        );
        if (isPassword === last) return;
        last = isPassword;
        cb({ active: isPassword, reason: isPassword ? "password_field" : "normal" });
      };
      window.addEventListener("focusin", checkFocus);
      window.addEventListener("focusout", checkFocus);
      return () => {
        window.removeEventListener("focusin", checkFocus);
        window.removeEventListener("focusout", checkFocus);
      };
    },
    onSettingsShown() {
      return () => {};
    },
    onSettingsHidden() {
      return () => {};
    },
    onSettingsMaximized() {
      return () => {};
    },
    async getAppMeta() {
      return {
        version: "0.3.0",
        updaterConfigured: false,
        platform: "web",
        arch: "web",
      };
    },
    async checkForUpdate(providedMeta) {
      const meta = providedMeta ?? {
        version: "0.3.0",
        updaterConfigured: false,
        platform: "web" as const,
        arch: "web",
      };
      const manual = await fetchLatestUpdateChinaFirst(meta);
      if (!manual) return null;
      return {
        ...manual,
        mode: "manual",
        fallbackReason: "浏览器预览模式不支持自动安装，请前往官网手动下载最新版",
      };
    },
    async openExternalUrl(url) {
      window.open(url, "_blank", "noopener,noreferrer");
    },
    async setTrayUpdateLabel() {},
    async getPermission() {
      return {
        platform: "web",
        granted: true,
        secureInputActive: false,
        hookRunning: true,
        note: "浏览器预览模式：直接敲键盘、移动/点击鼠标即可体验实时联动",
      };
    },
    async requestPermission() {
      return {
        platform: "web",
        granted: true,
        secureInputActive: false,
        hookRunning: true,
        note: "浏览器预览模式：直接敲键盘、移动/点击鼠标即可体验实时联动",
      };
    },
    async openInputSettings() {},
    async getAutostartEnabled() {
      return localStorage.getItem("mofli.deskpet.autostart.preview") === "1";
    },
    async setAutostartEnabled(enabled) {
      localStorage.setItem("mofli.deskpet.autostart.preview", enabled ? "1" : "0");
      return enabled;
    },
    async setClickThrough() {},
    async setWindowScale() {},
    async setMainOverlayInsets() {},
    async getGatewayInfo() {
      return {
        running: false,
        host: "127.0.0.1",
        port: 27520,
        baseUrl: "http://127.0.0.1:27520",
        mcpUrl: "http://127.0.0.1:27520/mcp",
      };
    },
    async syncGatewayRegistry() {
      return {
        running: false,
        host: "127.0.0.1",
        port: 27520,
        baseUrl: "http://127.0.0.1:27520",
        mcpUrl: "http://127.0.0.1:27520/mcp",
      };
    },
    onGatewayHttpRequest() {
      return () => {};
    },
    async respondGatewayHttp() {},
    onGatewayMcpCall() {
      return () => {};
    },
    async respondGatewayMcp() {},
    async onStudioImport() {
      return () => {};
    },
    async respondStudioImport() {},
    async takePendingStudioImports() {
      return [];
    },
    async onStudioEquip() {
      return () => {};
    },
    async respondStudioEquip() {},
    async onVaultSync() {
      return () => {};
    },
    async respondVaultSync() {},
    async listExternalPlugins() {
      try {
        const raw = localStorage.getItem("mofli.deskpet.web.externalPlugins.v1");
        const parsed = raw ? (JSON.parse(raw) as ExternalPluginRecord[]) : [];
        return {
          pluginsDir: "浏览器本地存储（桌面端映射至应用插件目录）",
          records: Array.isArray(parsed) ? parsed : [],
        };
      } catch {
        return { pluginsDir: null, records: [] };
      }
    },
    // A browser preview has no installed desktop client version.
    async validatePluginCompatibility() {},
    async installExternalPlugin(manifestJson, entryCode) {
      const parsed = JSON.parse(manifestJson) as { id?: string };
      const id = String(parsed.id ?? "").trim();
      if (!id) throw new Error("manifest.id 不能为空");
      const raw = localStorage.getItem("mofli.deskpet.web.externalPlugins.v1");
      const list: ExternalPluginRecord[] = raw ? JSON.parse(raw) : [];
      const next = list.filter((item) => item.id !== id);
      next.push({
        id,
        dirPath: `localStorage://plugins/${id}`,
        manifestJson,
        entryCode,
      });
      localStorage.setItem(
        "mofli.deskpet.web.externalPlugins.v1",
        JSON.stringify(next),
      );
      return { id, dirPath: `localStorage://plugins/${id}` };
    },
    async removeExternalPlugin(pluginId) {
      try {
        const raw = localStorage.getItem("mofli.deskpet.web.externalPlugins.v1");
        const list: ExternalPluginRecord[] = raw ? JSON.parse(raw) : [];
        localStorage.setItem(
          "mofli.deskpet.web.externalPlugins.v1",
          JSON.stringify(list.filter((item) => item.id !== pluginId)),
        );
      } catch {
        // Ignore
      }
    },
    async openPluginsDir() {},
    async applyConfigAssist(req) {
      return {
        ok: false,
        installed: false,
        configPath: "",
        message: `浏览器预览模式不支持自动修改本地配置文件（${req.target}），请在桌面客户端中使用或复制配置片段手动粘贴。`,
      };
    },
    async syncPluginSnapshot() {},
    onPluginSnapshot() {
      return () => {};
    },
    async sendPluginCommand() {},
    onPluginCommand() {
      return () => {};
    },
    async getDesktopWorkArea() {
      return {
        x: 0,
        y: 0,
        width: window.innerWidth,
        height: window.innerHeight,
      };
    },
    async getPetWindowRects() {
      return [];
    },
    async spawnBuddyWindow(id, x, y, scale) {
      return { id, x, y, size: Math.round(224 * scale) };
    },
    async closeBuddyWindow() {},
    async syncCrowdPositions() {},
    async emitCrowdEvent() {},
    onCrowdEvent() {
      return () => {};
    },
    async openSettingsWindow() {},
    async closeSettingsWindow() {},
    async minimizeSettingsWindow() {},
    async toggleMaximizeSettingsWindow() {
      return false;
    },
    async syncSettings() {},
    async sendPetCommand() {},
    publishTelemetry() {},
    async startDragging() {},
    async beginPetDrag(windowId) {
      return { id: windowId ?? "main", x: 0, y: 0, size: 224 };
    },
    async updatePetDrag() {
      return { vx: 0, vy: 0, contact: null };
    },
    async endPetDrag() {},
    async resetPosition() {},
  };
}
