mod input;

use input::PermissionStatus;
use serde::Serialize;
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager};

const BASE_WINDOW_W: f64 = 172.0;
const BASE_WINDOW_H: f64 = 146.0;
const DRAWER_WINDOW_W: f64 = 352.0;
const DRAWER_WINDOW_H: f64 = 524.0;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AppMeta {
    version: String,
    updater_configured: bool,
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
    }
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
                new_y = new_y.clamp(my + 28.0, (my + mh - target_h - 8.0).max(my + 28.0));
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

#[tauri::command]
fn set_drawer_open(app: AppHandle, open: bool, scale: f64) -> Result<(), String> {
    let clamped = scale.clamp(0.65, 1.8);
    if open {
        resize_anchored_bottom_right(
            &app,
            DRAWER_WINDOW_W.max(BASE_WINDOW_W * clamped),
            DRAWER_WINDOW_H.max(BASE_WINDOW_H * clamped),
        )
    } else {
        resize_anchored_bottom_right(&app, BASE_WINDOW_W * clamped, BASE_WINDOW_H * clamped)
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
        MenuItem::with_id(app, "toggle-settings", "打开/关闭设置面板", true, None::<&str>)?;
    let toggle_lock =
        MenuItem::with_id(app, "toggle-click-through", "切换鼠标穿透锁定", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let toggle_keyboard =
        MenuItem::with_id(app, "toggle-keyboard", "显示/隐藏键盘配件", true, None::<&str>)?;
    let toggle_mouse =
        MenuItem::with_id(app, "toggle-mouse", "显示/隐藏鼠标配件", true, None::<&str>)?;
    let toggle_sleep = MenuItem::with_id(app, "toggle-sleep", "打盹 / 唤醒", true, None::<&str>)?;
    let reset_pos =
        MenuItem::with_id(app, "reset-position", "重置到右下角", true, None::<&str>)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let check_update = MenuItem::with_id(app, "check-update", "检查更新...", true, None::<&str>)?;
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
                action => {
                    if action == "check-update" {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.set_ignore_cursor_events(false);
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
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
                let app = tray.app_handle();
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.set_ignore_cursor_events(false);
                    let _ = win.show();
                    let _ = win.set_focus();
                }
                let _ = app.emit("deskpet-tray", "toggle-settings");
            }
        });

    if let Ok(tray_img) = Image::from_bytes(include_bytes!("../icons/tray.png")) {
        builder = builder.icon(tray_img);
    } else if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    let _tray = builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![
            get_app_meta,
            get_input_permission,
            request_input_permission,
            open_input_settings,
            set_click_through,
            set_window_scale,
            set_drawer_open,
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
