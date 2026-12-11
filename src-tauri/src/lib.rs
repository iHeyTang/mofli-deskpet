mod input;

use input::PermissionStatus;
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::window::Color;
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl, WebviewWindowBuilder,
    WindowEvent, Wry,
};

struct TrayUpdateMenuState {
    check_update_item: Mutex<Option<MenuItem<Wry>>>,
}

static SETTINGS_CREATING: AtomicBool = AtomicBool::new(false);

struct SettingsCreateGuard;
impl Drop for SettingsCreateGuard {
    fn drop(&mut self) {
        SETTINGS_CREATING.store(false, Ordering::Release);
    }
}

const BASE_WINDOW_W: f64 = 180.0;
const BASE_WINDOW_H: f64 = 180.0;
const SETTINGS_WINDOW_W: f64 = 860.0;
const SETTINGS_WINDOW_H: f64 = 620.0;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AppMeta {
    version: String,
    updater_configured: bool,
    platform: &'static str,
    arch: &'static str,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TelemetryPayload {
    kpm: u32,
    session_key_count: u32,
    mode: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct SettingsShowPayload {
    tab: Option<String>,
    check_update: bool,
}

fn has_updater_pubkey(app: &AppHandle) -> bool {
    app.config()
        .plugins
        .0
        .get("updater")
        .and_then(|v| v.get("pubkey"))
        .and_then(|v| v.as_str())
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false)
}

#[tauri::command]
fn get_app_meta(app: AppHandle) -> AppMeta {
    AppMeta {
        version: app.package_info().version.to_string(),
        updater_configured: has_updater_pubkey(&app),
        platform: std::env::consts::OS,
        arch: std::env::consts::ARCH,
    }
}

#[tauri::command]
async fn fetch_update_json(url: String) -> Result<String, String> {
    let trimmed = url.trim();
    const ALLOWED_PREFIXES: &[&str] = &[
        "https://mofli.superun.yun/latest.json",
        "https://data.jsdelivr.com/v1/packages/gh/iHeyTang/mofli-deskpet",
        "https://api.github.com/repos/iHeyTang/mofli-deskpet/",
    ];
    if !ALLOWED_PREFIXES.iter().any(|p| trimmed.starts_with(p)) {
        return Err("不允许的更新检测地址".to_string());
    }

    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(7))
        .user_agent(concat!("Mofli-Deskpet/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| format!("初始化网络请求失败: {e}"))?;

    let resp = client
        .get(trimmed)
        .header("Accept", "application/json, application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("网络请求失败: {e}"))?;

    let status = resp.status();
    if !status.is_success() {
        return Err(format!("HTTP {}", status.as_u16()));
    }

    let content_type = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();
    let text = resp
        .text()
        .await
        .map_err(|e| format!("读取响应失败: {e}"))?;

    // Guard against SPA HTML fallback pages (e.g. 200 text/html for missing JSON routes)
    let trimmed_body = text.trim_start();
    if content_type.contains("text/html") || trimmed_body.starts_with('<') {
        return Err("返回内容不是 JSON".to_string());
    }
    Ok(text)
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return Err("仅支持打开 http/https 链接".to_string());
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(trimmed)
            .spawn()
            .map_err(|e| format!("无法打开浏览器: {e}"))?;
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", trimmed])
            .spawn()
            .map_err(|e| format!("无法打开浏览器: {e}"))?;
        return Ok(());
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        std::process::Command::new("xdg-open")
            .arg(trimmed)
            .spawn()
            .map_err(|e| format!("无法打开浏览器: {e}"))?;
        Ok(())
    }
}

#[tauri::command]
fn set_tray_update_label(app: AppHandle, label: Option<String>) -> Result<(), String> {
    if let Some(state) = app.try_state::<TrayUpdateMenuState>() {
        if let Ok(guard) = state.check_update_item.lock() {
            if let Some(item) = guard.as_ref() {
                let text = label
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .unwrap_or("检查更新...");
                item.set_text(text).map_err(|e| e.to_string())?;
            }
        }
    }
    Ok(())
}

#[tauri::command]
fn get_input_permission() -> PermissionStatus {
    input::permission_status()
}

#[tauri::command]
fn request_input_permission() -> PermissionStatus {
    let _ = input::request_permission();
    input::permission_status()
}

#[tauri::command]
fn open_input_settings() {
    input::open_settings();
}

#[tauri::command]
fn get_autostart_enabled(app: AppHandle) -> Result<bool, String> {
    #[cfg(desktop)]
    {
        use tauri_plugin_autostart::ManagerExt;
        return app.autolaunch().is_enabled().map_err(|e| e.to_string());
    }
    #[cfg(not(desktop))]
    {
        let _ = app;
        Ok(false)
    }
}

#[tauri::command]
fn set_autostart_enabled(app: AppHandle, enabled: bool) -> Result<bool, String> {
    #[cfg(desktop)]
    {
        use tauri_plugin_autostart::ManagerExt;
        let manager = app.autolaunch();
        if enabled {
            manager.enable().map_err(|e| e.to_string())?;
        } else {
            manager.disable().map_err(|e| e.to_string())?;
        }
        return manager.is_enabled().map_err(|e| e.to_string());
    }
    #[cfg(not(desktop))]
    {
        let _ = (app, enabled);
        Ok(false)
    }
}

#[tauri::command]
fn set_click_through(app: AppHandle, enabled: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
        win.set_ignore_cursor_events(enabled)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn resize_anchored_bottom_right(
    app: &AppHandle,
    target_w: f64,
    target_h: f64,
) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
        let scale_factor = win.scale_factor().unwrap_or(1.0).max(0.5);
        let old_pos = win.outer_position().ok();
        let old_size = win.outer_size().ok();

        win.set_size(LogicalSize::new(target_w.round(), target_h.round()))
            .map_err(|e| e.to_string())?;

        if let (Some(pos), Some(size)) = (old_pos, old_size) {
            let old_w = size.width as f64 / scale_factor;
            let old_h = size.height as f64 / scale_factor;
            let mut new_x = (pos.x as f64 / scale_factor) + (old_w - target_w);
            let mut new_y = (pos.y as f64 / scale_factor) + (old_h - target_h);

            if let Ok(Some(monitor)) = win.current_monitor() {
                let ms = monitor.scale_factor().max(1.0);
                let mx = monitor.position().x as f64 / ms;
                let my = monitor.position().y as f64 / ms;
                let mw = monitor.size().width as f64 / ms;
                let mh = monitor.size().height as f64 / ms;
                new_x = new_x.clamp(mx + 8.0, (mx + mw - target_w - 8.0).max(mx + 8.0));
                new_y = new_y.clamp(my + 28.0, (my + mh - target_h - 8.0).max(my + 8.0));
            }
            let _ = win.set_position(LogicalPosition::new(new_x.round(), new_y.round()));
        }
    }
    Ok(())
}

#[tauri::command]
fn set_window_scale(app: AppHandle, scale: f64) -> Result<(), String> {
    let clamped = scale.clamp(0.65, 1.8);
    resize_anchored_bottom_right(&app, BASE_WINDOW_W * clamped, BASE_WINDOW_H * clamped)
}

/// Must always be called off the main UI thread (e.g. via `spawn_blocking` or an `async` command).
/// On Windows, calling `WebviewWindowBuilder::build()` synchronously inside a Tauri command or
/// Win32 tray event handler deadlocks WebView2 initialization (wry#583), leaving a white window.
fn ensure_and_show_settings(
    app: &AppHandle,
    tab: Option<String>,
    check_update: bool,
) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.unminimize();
        let _ = win.center();
        let _ = win.show();
        let _ = win.set_focus();
        let _ = win.emit("settings-shown", SettingsShowPayload { tab, check_update });
        return Ok(());
    }

    if SETTINGS_CREATING
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return Ok(());
    }
    let _guard = SettingsCreateGuard;

    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.unminimize();
        let _ = win.center();
        let _ = win.show();
        let _ = win.set_focus();
        let _ = win.emit("settings-shown", SettingsShowPayload { tab, check_update });
        return Ok(());
    }

    let mut url = String::from("index.html?window=settings");
    if let Some(ref t) = tab {
        url.push_str("&tab=");
        url.push_str(t);
    }
    if check_update {
        url.push_str("&checkUpdate=1");
    }

    #[allow(unused_mut)]
    let mut builder = WebviewWindowBuilder::new(app, "settings", WebviewUrl::App(url.into()))
        .title("Mofli 桌宠工坊")
        .inner_size(SETTINGS_WINDOW_W, SETTINGS_WINDOW_H)
        .min_inner_size(760.0, 560.0)
        .background_color(Color(249, 246, 240, 255))
        .resizable(true)
        .decorations(true)
        .shadow(true)
        .center()
        .visible(true);

    #[cfg(target_os = "macos")]
    {
        builder = builder
            .title_bar_style(tauri::TitleBarStyle::Overlay)
            .hidden_title(true);
    }

    let win = builder.build().map_err(|e| e.to_string())?;
    let win_clone = win.clone();
    win.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = win_clone.emit("settings-hidden", ());
            let _ = win_clone.hide();
        }
    });

    let _ = win.set_focus();
    Ok(())
}

fn toggle_settings_window_inner(app: &AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("settings") {
        if win.is_visible().unwrap_or(false) {
            let _ = win.emit("settings-hidden", ());
            let _ = win.hide();
            return Ok(());
        }
    }
    ensure_and_show_settings(app, None, false)
}

fn spawn_open_settings(app: &AppHandle, tab: Option<String>, check_update: bool) {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _ = ensure_and_show_settings(&handle, tab, check_update);
    });
}

fn spawn_toggle_settings(app: &AppHandle) {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _ = toggle_settings_window_inner(&handle);
    });
}

#[tauri::command]
async fn open_settings_window(
    app: AppHandle,
    tab: Option<String>,
    check_update: Option<bool>,
) -> Result<(), String> {
    let check = check_update.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || ensure_and_show_settings(&app, tab, check))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn close_settings_window(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.emit("settings-hidden", ());
        let _ = win.hide();
    }
    Ok(())
}

#[tauri::command]
fn sync_settings(app: AppHandle, payload: String, source: String) -> Result<(), String> {
    if source != "main" {
        if let Some(main) = app.get_webview_window("main") {
            let _ = main.emit("deskpet-settings-sync", payload.clone());
        }
    }
    if source != "settings" {
        if let Some(settings) = app.get_webview_window("settings") {
            let _ = settings.emit("deskpet-settings-sync", payload);
        }
    }
    Ok(())
}

#[tauri::command]
fn send_pet_command(app: AppHandle, command: String) -> Result<(), String> {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.emit("deskpet-command", command);
    }
    Ok(())
}

#[tauri::command]
fn publish_telemetry(app: AppHandle, kpm: u32, session_key_count: u32, mode: String) {
    if let Some(settings) = app.get_webview_window("settings") {
        if settings.is_visible().unwrap_or(false) {
            let _ = settings.emit(
                "deskpet-telemetry",
                TelemetryPayload {
                    kpm,
                    session_key_count,
                    mode,
                },
            );
        }
    }
}

#[tauri::command]
fn reset_window_position(app: AppHandle) -> Result<(), String> {
    position_bottom_right(&app);
    Ok(())
}

fn position_bottom_right(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        if let Ok(Some(monitor)) = win.current_monitor() {
            let scale = monitor.scale_factor().max(1.0);
            let mon_pos = monitor.position();
            let mon_size = monitor.size();
            let win_size = win
                .outer_size()
                .map(|s| (s.width as f64 / scale, s.height as f64 / scale))
                .unwrap_or((BASE_WINDOW_W, BASE_WINDOW_H));
            let x = (mon_pos.x as f64 / scale) + (mon_size.width as f64 / scale) - win_size.0 - 28.0;
            let y = (mon_pos.y as f64 / scale) + (mon_size.height as f64 / scale) - win_size.1 - 54.0;
            let _ = win.set_position(LogicalPosition::new(x.max(16.0), y.max(40.0)));
        }
    }
}

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let toggle_settings =
        MenuItem::with_id(app, "toggle-settings", "打开/关闭设置工坊", true, None::<&str>)?;
    let toggle_lock =
        MenuItem::with_id(app, "toggle-click-through", "切换鼠标穿透锁定", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let toggle_keyboard =
        MenuItem::with_id(app, "toggle-keyboard", "显示/隐藏键盘配件", true, None::<&str>)?;
    let toggle_mouse =
        MenuItem::with_id(app, "toggle-mouse", "显示/隐藏鼠标配件", true, None::<&str>)?;
    let toggle_sleep = MenuItem::with_id(app, "toggle-sleep", "打盹 / 唤醒", true, None::<&str>)?;
    let reset_pos =
        MenuItem::with_id(app, "reset-position", "重置桌宠到右下角", true, None::<&str>)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let check_update = MenuItem::with_id(app, "check-update", "检查更新...", true, None::<&str>)?;
    if let Some(state) = app.try_state::<TrayUpdateMenuState>() {
        if let Ok(mut guard) = state.check_update_item.lock() {
            *guard = Some(check_update.clone());
        }
    }
    let quit = MenuItem::with_id(app, "quit", "退出 Mofli 桌宠", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &toggle_settings,
            &toggle_lock,
            &sep1,
            &toggle_keyboard,
            &toggle_mouse,
            &toggle_sleep,
            &reset_pos,
            &sep2,
            &check_update,
            &quit,
        ],
    )?;

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("Mofli 毛绒桌宠猫")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            match id {
                "quit" => app.exit(0),
                "reset-position" => position_bottom_right(app),
                "toggle-settings" => {
                    spawn_toggle_settings(app);
                }
                "check-update" => {
                    spawn_open_settings(app, Some("prefs".into()), true);
                }
                action => {
                    let _ = app.emit("deskpet-tray", action);
                }
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                spawn_toggle_settings(tray.app_handle());
            }
        });

    #[cfg(target_os = "macos")]
    {
        if let Ok(tray_img) = Image::from_bytes(include_bytes!("../icons/tray.png")) {
            builder = builder.icon_templated(tray_img);
        } else if let Some(icon) = app.default_window_icon() {
            builder = builder.icon(icon.clone());
        }
    }

    #[cfg(not(target_os = "macos"))]
    {
        if let Ok(tray_img) = Image::from_bytes(include_bytes!("../icons/tray-win.png")) {
            builder = builder.icon(tray_img);
        } else if let Some(icon) = app.default_window_icon() {
            builder = builder.icon(icon.clone());
        }
    }

    let _tray = builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder
            .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.unminimize();
                    let _ = win.show();
                    let _ = win.set_focus();
                }
                let _ = app.emit("deskpet-tray", "second-instance");
            }))
            .plugin(tauri_plugin_autostart::init(
                tauri_plugin_autostart::MacosLauncher::LaunchAgent,
                None,
            ));
    }

    builder
        .manage(TrayUpdateMenuState {
            check_update_item: Mutex::new(None),
        })
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![
            get_app_meta,
            fetch_update_json,
            open_external_url,
            set_tray_update_label,
            get_input_permission,
            request_input_permission,
            open_input_settings,
            get_autostart_enabled,
            set_autostart_enabled,
            set_click_through,
            set_window_scale,
            open_settings_window,
            close_settings_window,
            sync_settings,
            send_pet_command,
            publish_telemetry,
            reset_window_position,
        ])
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            if has_updater_pubkey(app.handle()) {
                app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;
            }

            position_bottom_right(app.handle());
            setup_tray(app)?;
            input::spawn_listener(app.handle().clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Mofli Deskpet");
}
