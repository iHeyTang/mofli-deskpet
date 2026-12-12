mod input;

use input::PermissionStatus;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Instant;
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

struct PetDragOrigin {
    start_x: f64,
    start_y: f64,
    win_w: f64,
    win_h: f64,
    last_x: f64,
    last_y: f64,
    last_at: Instant,
}

struct PetDragState {
    active: Mutex<HashMap<String, PetDragOrigin>>,
}

static SETTINGS_CREATING: AtomicBool = AtomicBool::new(false);

struct SettingsCreateGuard;
impl Drop for SettingsCreateGuard {
    fn drop(&mut self) {
        SETTINGS_CREATING.store(false, Ordering::Release);
    }
}

const BASE_WINDOW_W: f64 = 224.0;
const BASE_WINDOW_H: f64 = 224.0;
const SETTINGS_WINDOW_W: f64 = 860.0;
const SETTINGS_WINDOW_H: f64 = 620.0;
const ALL_PET_WINDOWS: &[&str] = &["main", "pet-1", "pet-2", "pet-3", "pet-4"];
const BUDDY_WINDOWS: &[&str] = &["pet-1", "pet-2", "pet-3", "pet-4"];

fn is_valid_pet_window(id: &str) -> bool {
    ALL_PET_WINDOWS.contains(&id)
}

fn is_valid_buddy_window(id: &str) -> bool {
    BUDDY_WINDOWS.contains(&id)
}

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
    pet_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopWorkArea {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct CrowdWindowRect {
    id: String,
    x: f64,
    y: f64,
    size: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CrowdPosUpdate {
    id: String,
    x: f64,
    y: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct BodyContactPayload {
    nx: f64,
    ny: f64,
    depth: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct WindowMotionPayload {
    x: f64,
    y: f64,
    vx: f64,
    vy: f64,
    contact: Option<BodyContactPayload>,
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
    for id in ALL_PET_WINDOWS {
        if let Some(win) = app.get_webview_window(id) {
            win.set_ignore_cursor_events(enabled)
                .map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

fn resize_pet_window_anchored(
    app: &AppHandle,
    window_id: &str,
    target_w: f64,
    target_h: f64,
) -> Result<(), String> {
    if let Some(win) = app.get_webview_window(window_id) {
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
                let wa = monitor.work_area();
                let mx = wa.position.x as f64 / ms;
                let my = wa.position.y as f64 / ms;
                let mw = wa.size.width as f64 / ms;
                let mh = wa.size.height as f64 / ms;
                new_x = new_x.clamp(mx - 24.0, (mx + mw - target_w + 24.0).max(mx - 24.0));
                new_y = new_y.clamp(my - 16.0, (my + mh - target_h + 16.0).max(my - 16.0));
            }
            let _ = win.set_position(LogicalPosition::new(new_x.round(), new_y.round()));
        }
    }
    Ok(())
}

#[tauri::command]
fn set_window_scale(app: AppHandle, scale: f64) -> Result<(), String> {
    let clamped = scale.clamp(0.65, 1.8);
    let target_w = BASE_WINDOW_W * clamped;
    let target_h = BASE_WINDOW_H * clamped;
    for id in ALL_PET_WINDOWS {
        let _ = resize_pet_window_anchored(&app, id, target_w, target_h);
    }
    Ok(())
}

#[tauri::command]
fn get_desktop_work_area(app: AppHandle) -> Result<DesktopWorkArea, String> {
    let mon = app
        .get_webview_window("main")
        .and_then(|w| w.current_monitor().ok().flatten().or_else(|| w.primary_monitor().ok().flatten()));
    if let Some(m) = mon {
        let ms = m.scale_factor().max(1.0);
        let wa = m.work_area();
        return Ok(DesktopWorkArea {
            x: wa.position.x as f64 / ms,
            y: wa.position.y as f64 / ms,
            width: wa.size.width as f64 / ms,
            height: wa.size.height as f64 / ms,
        });
    }
    Ok(DesktopWorkArea {
        x: 0.0,
        y: 28.0,
        width: 1440.0,
        height: 860.0,
    })
}

fn read_pet_window_rect(app: &AppHandle, id: &str) -> Option<CrowdWindowRect> {
    let win = app.get_webview_window(id)?;
    let scale = win.scale_factor().unwrap_or(1.0).max(0.5);
    let pos = win.outer_position().ok()?;
    let size = win.outer_size().ok()?;
    Some(CrowdWindowRect {
        id: id.to_string(),
        x: pos.x as f64 / scale,
        y: pos.y as f64 / scale,
        size: (size.width as f64 / scale).max(80.0),
    })
}

#[tauri::command]
fn get_pet_window_rects(app: AppHandle) -> Vec<CrowdWindowRect> {
    ALL_PET_WINDOWS
        .iter()
        .filter_map(|id| read_pet_window_rect(&app, id))
        .collect()
}

fn ensure_buddy_window_inner(
    app: &AppHandle,
    id: String,
    x: f64,
    y: f64,
    scale: f64,
) -> Result<CrowdWindowRect, String> {
    if !is_valid_buddy_window(&id) {
        return Err(format!("无效的小伙伴窗口 ID: {id}"));
    }
    let clamped_scale = scale.clamp(0.65, 1.8);
    let win_size = (BASE_WINDOW_W * clamped_scale).round();

    if let Some(existing) = app.get_webview_window(&id) {
        let _ = existing.unminimize();
        let _ = existing.set_size(LogicalSize::new(win_size, win_size));
        let _ = existing.set_position(LogicalPosition::new(x.round(), y.round()));
        let _ = existing.show();
        return Ok(read_pet_window_rect(app, &id).unwrap_or(CrowdWindowRect {
            id,
            x,
            y,
            size: win_size,
        }));
    }

    let url = format!("index.html?window=pet&petId={id}");
    let builder = WebviewWindowBuilder::new(app, &id, WebviewUrl::App(url.into()))
        .title("Mofli 桌宠伙伴")
        .inner_size(win_size, win_size)
        .position(x.round(), y.round())
        .resizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible_on_all_workspaces(true)
        .focused(false)
        .visible(true);

    let win = builder.build().map_err(|e| e.to_string())?;
    let _ = win.set_position(LogicalPosition::new(x.round(), y.round()));
    Ok(read_pet_window_rect(app, &id).unwrap_or(CrowdWindowRect {
        id,
        x,
        y,
        size: win_size,
    }))
}

#[tauri::command]
async fn spawn_buddy_window(
    app: AppHandle,
    id: String,
    x: f64,
    y: f64,
    scale: f64,
) -> Result<CrowdWindowRect, String> {
    tauri::async_runtime::spawn_blocking(move || ensure_buddy_window_inner(&app, id, x, y, scale))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn close_buddy_window(app: AppHandle, id: String) -> Result<(), String> {
    if !is_valid_buddy_window(&id) {
        return Err(format!("不可关闭主桌宠窗口: {id}"));
    }
    if let Some(state) = app.try_state::<PetDragState>() {
        if let Ok(mut guard) = state.active.lock() {
            guard.remove(&id);
        }
    }
    if let Some(win) = app.get_webview_window(&id) {
        let _ = win.close();
    }
    Ok(())
}

#[tauri::command]
fn sync_crowd_positions(app: AppHandle, updates: Vec<CrowdPosUpdate>) -> Result<(), String> {
    for upd in updates {
        if !is_valid_pet_window(&upd.id) {
            continue;
        }
        if let Some(win) = app.get_webview_window(&upd.id) {
            let _ = win.set_position(LogicalPosition::new(upd.x.round(), upd.y.round()));
        }
    }
    Ok(())
}

#[tauri::command]
fn emit_crowd_event(
    app: AppHandle,
    event: String,
    payload: String,
    target: Option<String>,
) -> Result<(), String> {
    if let Some(label) = target {
        if let Some(win) = app.get_webview_window(&label) {
            let _ = win.emit(&event, payload);
        }
        return Ok(());
    }
    let _ = app.emit(&event, payload);
    Ok(())
}

/// Must always be called off the main UI thread (e.g. via `spawn_blocking` or an `async` command).
/// On Windows, calling `WebviewWindowBuilder::build()` synchronously inside a Tauri command or
/// Win32 tray event handler deadlocks WebView2 initialization (wry#583), leaving a white window.
fn ensure_and_show_settings(
    app: &AppHandle,
    tab: Option<String>,
    check_update: bool,
    pet_id: Option<String>,
) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.unminimize();
        let _ = win.center();
        let _ = win.show();
        let _ = win.set_focus();
        let _ = win.emit(
            "settings-shown",
            SettingsShowPayload {
                tab,
                check_update,
                pet_id,
            },
        );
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
        let _ = win.emit(
            "settings-shown",
            SettingsShowPayload {
                tab,
                check_update,
                pet_id,
            },
        );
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
    if let Some(ref pid) = pet_id {
        if is_valid_pet_window(pid) {
            url.push_str("&petId=");
            url.push_str(pid);
        }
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
    ensure_and_show_settings(app, None, false, None)
}

fn spawn_open_settings(
    app: &AppHandle,
    tab: Option<String>,
    check_update: bool,
    pet_id: Option<String>,
) {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _ = ensure_and_show_settings(&handle, tab, check_update, pet_id);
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
    pet_id: Option<String>,
) -> Result<(), String> {
    let check = check_update.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || {
        ensure_and_show_settings(&app, tab, check, pet_id)
    })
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
fn send_pet_command(
    app: AppHandle,
    command: String,
    target: Option<String>,
) -> Result<(), String> {
    match target.as_deref() {
        Some("all") => {
            for id in ALL_PET_WINDOWS {
                if let Some(win) = app.get_webview_window(id) {
                    let _ = win.emit("deskpet-command", command.clone());
                }
            }
        }
        Some(label) if is_valid_pet_window(label) => {
            if let Some(win) = app.get_webview_window(label) {
                let _ = win.emit("deskpet-command", command);
            }
        }
        _ => {
            if let Some(main) = app.get_webview_window("main") {
                let _ = main.emit("deskpet-command", command);
            }
        }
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
    let _ = app.emit("deskpet-tray", "reset-position");
    Ok(())
}

fn position_bottom_right(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        if let Ok(Some(monitor)) = win.current_monitor() {
            let scale = monitor.scale_factor().max(1.0);
            let wa = monitor.work_area();
            let wa_x = wa.position.x as f64 / scale;
            let wa_y = wa.position.y as f64 / scale;
            let wa_w = wa.size.width as f64 / scale;
            let wa_h = wa.size.height as f64 / scale;
            let win_size = win
                .outer_size()
                .map(|s| (s.width as f64 / scale, s.height as f64 / scale))
                .unwrap_or((BASE_WINDOW_W, BASE_WINDOW_H));
            let x = wa_x + wa_w - win_size.0 - 18.0;
            let y = wa_y + wa_h - win_size.1 - 18.0;
            let _ = win.set_position(LogicalPosition::new(
                x.max(wa_x + 8.0).round(),
                y.max(wa_y + 8.0).round(),
            ));
        }
    }
}

#[tauri::command]
fn begin_pet_drag(app: AppHandle, window_id: Option<String>) -> Result<CrowdWindowRect, String> {
    let id = window_id
        .filter(|s| is_valid_pet_window(s))
        .unwrap_or_else(|| "main".to_string());
    let Some(win) = app.get_webview_window(&id) else {
        return Ok(CrowdWindowRect {
            id,
            x: 0.0,
            y: 0.0,
            size: BASE_WINDOW_W,
        });
    };
    let scale = win.scale_factor().unwrap_or(1.0).max(0.5);
    let pos = win.outer_position().map_err(|e| e.to_string())?;
    let size = win.outer_size().map_err(|e| e.to_string())?;
    let start_x = pos.x as f64 / scale;
    let start_y = pos.y as f64 / scale;
    let win_w = size.width as f64 / scale;
    let win_h = size.height as f64 / scale;

    if let Some(state) = app.try_state::<PetDragState>() {
        if let Ok(mut guard) = state.active.lock() {
            guard.insert(
                id.clone(),
                PetDragOrigin {
                    start_x,
                    start_y,
                    win_w,
                    win_h,
                    last_x: start_x,
                    last_y: start_y,
                    last_at: Instant::now(),
                },
            );
        }
    }
    Ok(CrowdWindowRect {
        id,
        x: start_x,
        y: start_y,
        size: win_w,
    })
}

/// Real-time 60fps non-blocking pet window drag:
/// - Moves the window directly without triggering macOS's modal `performWindowDragWithEvent:` loop
/// - Clamps cleanly to the active monitor's `work_area()` (respecting Menu Bar & Dock)
/// - Converts edge overshoot into smooth soft-body mochi squish (`contact.depth` 0..0.92)
#[tauri::command]
fn update_pet_drag(
    app: AppHandle,
    window_id: Option<String>,
    dx: f64,
    dy: f64,
) -> Result<WindowMotionPayload, String> {
    let id = window_id
        .filter(|s| is_valid_pet_window(s))
        .unwrap_or_else(|| "main".to_string());
    let Some(win) = app.get_webview_window(&id) else {
        return Ok(WindowMotionPayload {
            x: 0.0,
            y: 0.0,
            vx: 0.0,
            vy: 0.0,
            contact: None,
        });
    };

    let (desired_x, desired_y, win_w, win_h, vx, vy) = {
        let Some(state) = app.try_state::<PetDragState>() else {
            return Ok(WindowMotionPayload {
                x: 0.0,
                y: 0.0,
                vx: 0.0,
                vy: 0.0,
                contact: None,
            });
        };
        let Ok(mut guard) = state.active.lock() else {
            return Ok(WindowMotionPayload {
                x: 0.0,
                y: 0.0,
                vx: 0.0,
                vy: 0.0,
                contact: None,
            });
        };
        let Some(origin) = guard.get_mut(&id) else {
            return Ok(WindowMotionPayload {
                x: 0.0,
                y: 0.0,
                vx: 0.0,
                vy: 0.0,
                contact: None,
            });
        };

        let target_x = origin.start_x + dx;
        let target_y = origin.start_y + dy;
        let now = Instant::now();
        let dt = now.duration_since(origin.last_at).as_secs_f64().max(0.008);
        let raw_vx = (((target_x - origin.last_x) / origin.win_w.max(100.0)) / dt * 1.35)
            .clamp(-3.8, 3.8);
        let raw_vy = (((target_y - origin.last_y) / origin.win_h.max(100.0)) / dt * 1.35)
            .clamp(-3.8, 3.8);
        origin.last_x = target_x;
        origin.last_y = target_y;
        origin.last_at = now;
        (target_x, target_y, origin.win_w, origin.win_h, raw_vx, raw_vy)
    };

    let monitors = win.available_monitors().unwrap_or_default();
    let cx = desired_x + win_w * 0.5;
    let cy = desired_y + win_h * 0.5;

    let active_mon = monitors
        .iter()
        .find(|m| {
            let ms = m.scale_factor().max(1.0);
            let mx = m.position().x as f64 / ms;
            let my = m.position().y as f64 / ms;
            let mw = m.size().width as f64 / ms;
            let mh = m.size().height as f64 / ms;
            cx >= mx && cx <= mx + mw && cy >= my && cy <= my + mh
        })
        .cloned()
        .or_else(|| win.current_monitor().ok().flatten());

    let mut clamped_x = desired_x;
    let mut clamped_y = desired_y;
    let mut contact: Option<BodyContactPayload> = None;

    if let Some(mon) = active_mon {
        let ms = mon.scale_factor().max(1.0);
        let wa = mon.work_area();
        let wx = wa.position.x as f64 / ms;
        let wy = wa.position.y as f64 / ms;
        let ww = wa.size.width as f64 / ms;
        let wh = wa.size.height as f64 / ms;

        // Check whether another display exists adjacent to each edge so multi-monitor dragging stays seamless
        let has_left_mon = monitors.iter().any(|m| {
            let s = m.scale_factor().max(1.0);
            let mx = m.position().x as f64 / s;
            let mw = m.size().width as f64 / s;
            (mx + mw) <= wx + 8.0
        });
        let has_right_mon = monitors.iter().any(|m| {
            let s = m.scale_factor().max(1.0);
            let mx = m.position().x as f64 / s;
            mx >= wx + ww - 8.0
        });
        let has_top_mon = monitors.iter().any(|m| {
            let s = m.scale_factor().max(1.0);
            let my = m.position().y as f64 / s;
            let mh = m.size().height as f64 / s;
            (my + mh) <= wy + 8.0
        });
        let has_bottom_mon = monitors.iter().any(|m| {
            let s = m.scale_factor().max(1.0);
            let my = m.position().y as f64 / s;
            my >= wy + wh - 8.0
        });

        // Allow slight transparent-padding overhang so the pet's visible body presses flush against the bezel
        let overhang_x = (win_w * 0.14).clamp(18.0, 38.0);
        let overhang_top = (win_h * 0.11).clamp(14.0, 32.0);
        let overhang_bottom = (win_h * 0.08).clamp(10.0, 24.0);

        let min_x = wx - overhang_x;
        let max_x = (wx + ww - win_w + overhang_x).max(min_x);
        let min_y = wy - overhang_top;
        let max_y = (wy + wh - win_h + overhang_bottom).max(min_y);

        let mut nx = 0.0_f64;
        let mut ny = 0.0_f64;
        let mut max_depth = 0.0_f64;

        if !has_left_mon && desired_x < min_x + 6.0 {
            let over = (min_x - desired_x).max(0.0);
            let depth = (0.16 + over / 52.0).clamp(0.0, 0.92);
            nx -= depth;
            max_depth = max_depth.max(depth);
            clamped_x = desired_x.max(min_x);
        } else if !has_right_mon && desired_x > max_x - 6.0 {
            let over = (desired_x - max_x).max(0.0);
            let depth = (0.16 + over / 52.0).clamp(0.0, 0.92);
            nx += depth;
            max_depth = max_depth.max(depth);
            clamped_x = desired_x.min(max_x);
        }

        if !has_top_mon && desired_y < min_y + 6.0 {
            let over = (min_y - desired_y).max(0.0);
            let depth = (0.16 + over / 52.0).clamp(0.0, 0.92);
            ny -= depth;
            max_depth = max_depth.max(depth);
            clamped_y = desired_y.max(min_y);
        } else if !has_bottom_mon && desired_y > max_y - 6.0 {
            let over = (desired_y - max_y).max(0.0);
            let depth = (0.16 + over / 52.0).clamp(0.0, 0.92);
            ny += depth;
            max_depth = max_depth.max(depth);
            clamped_y = desired_y.min(max_y);
        }

        let len = (nx * nx + ny * ny).sqrt();
        if max_depth > 0.02 && len > 1e-4 {
            contact = Some(BodyContactPayload {
                nx: nx / len,
                ny: ny / len,
                depth: max_depth,
            });
        }
    }

    let _ = win.set_position(LogicalPosition::new(clamped_x.round(), clamped_y.round()));
    Ok(WindowMotionPayload {
        x: clamped_x,
        y: clamped_y,
        vx,
        vy,
        contact,
    })
}

#[tauri::command]
fn end_pet_drag(app: AppHandle, window_id: Option<String>) -> Result<(), String> {
    let id = window_id
        .filter(|s| is_valid_pet_window(s))
        .unwrap_or_else(|| "main".to_string());
    if let Some(state) = app.try_state::<PetDragState>() {
        if let Ok(mut guard) = state.active.lock() {
            guard.remove(&id);
        }
    }
    Ok(())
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
    let play_show = MenuItem::with_id(app, "play-show", "来段小表演", true, None::<&str>)?;
    let add_buddy = MenuItem::with_id(app, "add-buddy", "添一只小伙伴", true, None::<&str>)?;
    let crowd_greet =
        MenuItem::with_id(app, "crowd-greet", "全员贴贴打招呼", true, None::<&str>)?;
    let toggle_sleep = MenuItem::with_id(app, "toggle-sleep", "打盹 / 唤醒", true, None::<&str>)?;
    let reset_pos =
        MenuItem::with_id(app, "reset-position", "重置桌宠排排坐", true, None::<&str>)?;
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
            &add_buddy,
            &crowd_greet,
            &play_show,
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
                "reset-position" => {
                    position_bottom_right(app);
                    let _ = app.emit("deskpet-tray", "reset-position");
                }
                "toggle-settings" => {
                    spawn_toggle_settings(app);
                }
                "check-update" => {
                    spawn_open_settings(app, Some("prefs".into()), true, None);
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
        .manage(PetDragState {
            active: Mutex::new(HashMap::new()),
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
            get_desktop_work_area,
            get_pet_window_rects,
            spawn_buddy_window,
            close_buddy_window,
            sync_crowd_positions,
            emit_crowd_event,
            open_settings_window,
            close_settings_window,
            sync_settings,
            send_pet_command,
            publish_telemetry,
            reset_window_position,
            begin_pet_drag,
            update_pet_drag,
            end_pet_drag,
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
