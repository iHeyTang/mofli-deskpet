import type {
  AppMetaInfo,
  GlobalInputEvent,
  InputPermissionStatus,
} from "../types.js";

export type TrayAction =
  | "toggle-settings"
  | "toggle-click-through"
  | "toggle-keyboard"
  | "toggle-mouse"
  | "toggle-sleep"
  | "check-update";

export interface PendingUpdate {
  version: string;
  body?: string;
  install(onProgress?: (percent: number) => void): Promise<void>;
}

export interface DesktopBridge {
  readonly isTauri: boolean;
  onInput(cb: (event: GlobalInputEvent) => void): () => void;
  onTrayAction(cb: (action: TrayAction) => void): () => void;
  getAppMeta(): Promise<AppMetaInfo>;
  checkForUpdate(): Promise<PendingUpdate | null>;
  getPermission(): Promise<InputPermissionStatus>;
  requestPermission(): Promise<InputPermissionStatus>;
  openInputSettings(): Promise<void>;
  setClickThrough(enabled: boolean): Promise<void>;
  setWindowScale(scale: number): Promise<void>;
  setDrawerOpen(open: boolean, scale: number): Promise<void>;
  startDragging(): Promise<void>;
  resetPosition(): Promise<void>;
}

function detectTauri(): boolean {
  return (
    typeof window !== "undefined" &&
    "__TAURI_INTERNALS__" in window &&
    Boolean((window as unknown as Record<string, unknown>).__TAURI_INTERNALS__)
  );
}

/**
 * Unified runtime bridge:
 * - Inside Tauri v2: receives global OS keyboard/mouse events from Rust + controls transparent window & tray.
 * - Inside a regular browser (npm run dev / preview): listens to window key/mouse events so the full pet
 *   can be interactively tested and visually verified without needing native hooks.
 */
export async function createDesktopBridge(): Promise<DesktopBridge> {
  const isTauri = detectTauri();

  if (isTauri) {
    const [{ invoke }, { listen }, { getCurrentWindow }] = await Promise.all([
      import("@tauri-apps/api/core"),
      import("@tauri-apps/api/event"),
      import("@tauri-apps/api/window"),
    ]);

    return {
      isTauri: true,
      onInput(cb) {
        let unlisten: (() => void) | null = null;
        let disposed = false;
        void listen<GlobalInputEvent>("deskpet-input", (event) => {
          cb(event.payload);
        }).then((fn) => {
          if (disposed) fn();
          else unlisten = fn;
        });
        return () => {
          disposed = true;
          unlisten?.();
        };
      },
      onTrayAction(cb) {
        let unlisten: (() => void) | null = null;
        let disposed = false;
        void listen<string>("deskpet-tray", (event) => {
          const action = event.payload as TrayAction;
          cb(action);
        }).then((fn) => {
          if (disposed) fn();
          else unlisten = fn;
        });
        return () => {
          disposed = true;
          unlisten?.();
        };
      },
      async getAppMeta() {
        return invoke<AppMetaInfo>("get_app_meta");
      },
      async checkForUpdate() {
        const [{ check }, { relaunch }] = await Promise.all([
          import("@tauri-apps/plugin-updater"),
          import("@tauri-apps/plugin-process"),
        ]);
        const update = await check();
        if (!update) return null;
        return {
          version: update.version,
          body: update.body ?? undefined,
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
                  onProgress?.(Math.min(100, Math.round((downloaded / total) * 100)));
                }
              } else if (event.event === "Finished") {
                onProgress?.(100);
              }
            });
            await relaunch();
          },
        };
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
      async setClickThrough(enabled) {
        await invoke("set_click_through", { enabled });
      },
      async setWindowScale(scale) {
        await invoke("set_window_scale", { scale });
      },
      async setDrawerOpen(open, scale) {
        await invoke("set_drawer_open", { open, scale });
      },
      async startDragging() {
        await getCurrentWindow().startDragging();
      },
      async resetPosition() {
        await invoke("reset_window_position");
      },
    };
  }

  // Browser preview fallback
  return {
    isTauri: false,
    onInput(cb) {
      const onKeyDown = (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA") return;
        cb({ kind: "key_down", code: e.code, os: "web" });
      };
      const onKeyUp = (e: KeyboardEvent) => {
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
    async getAppMeta() {
      return { version: "0.1.0", updaterConfigured: false };
    },
    async checkForUpdate() {
      return null;
    },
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
    async setClickThrough() {},
    async setWindowScale() {},
    async setDrawerOpen() {},
    async startDragging() {},
    async resetPosition() {},
  };
}
