#[cfg(any(windows, test))]
mod autostart;
mod gateway;
mod hosts;
mod input;
#[cfg(desktop)]
mod legacy_data;
mod plugins;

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

struct PendingStudioImportsState {
    ready: AtomicBool,
    queue: Mutex<Vec<gateway::StudioImportEventPayload>>,
}

fn parse_studio_deep_link(raw_url: &str) -> Option<(String, String)> {
    let parsed = url::Url::parse(raw_url.trim()).ok()?;
    if !parsed.scheme().eq_ignore_ascii_case("mofli-deskpet") {
        return None;
    }
    let action = parsed.host_str().unwrap_or("").trim().to_ascii_lowercase();
    let path_action = parsed.path().trim_matches('/').to_ascii_lowercase();
    if action != "import" && path_action != "import" {
        return None;
    }
    let mut id: Option<String> = None;
    let mut mode = "replace-main".to_string();
    for (k, v) in parsed.query_pairs() {
        if k == "id" {
            let trimmed = v.trim();
            if trimmed.len() >= 4
                && trimmed.len() <= 40
                && trimmed
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
            {
                id = Some(trimmed.to_string());
            }
        } else if k == "mode" {
            let m = v.trim();
            if matches!(m, "replace-main" | "add-buddy" | "save-preset") {
                mode = m.to_string();
            }
        }
    }
    id.map(|clean_id| (clean_id, mode))
}

fn dispatch_or_queue_studio_import(
    app: &AppHandle,
    payload: gateway::StudioImportEventPayload,
) {
    if let Some(state) = app.try_state::<PendingStudioImportsState>() {
        if let Ok(mut guard) = state.queue.lock() {
            if !state.ready.load(Ordering::Acquire) {
                guard.push(payload);
                return;
            }
        }
    }
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.emit("studio-import-creature", payload);
    }
}

fn handle_deep_link_url(app: &AppHandle, raw_url: &str) {
    let Some((creation_id, mode)) = parse_studio_deep_link(raw_url) else {
        return;
    };
    let app_handle = app.clone();
    tauri::async_runtime::spawn(async move {
        #[allow(deprecated)]
        let _ = rustls::crypto::ring::default_provider().install_default();

        let Ok(client) = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(12))
            .user_agent(concat!("Mofli-Deskpet/", env!("CARGO_PKG_VERSION")))
            .build()
        else {
            return;
        };

        for url in hosts::studio_creation_urls(&creation_id) {
            let Ok(resp) = client
                .get(&url)
                .header("Accept", "application/json")
                .send()
                .await
            else {
                continue;
            };
            if !resp.status().is_success() {
                continue;
            }
            let Ok(val) = resp.json::<serde_json::Value>().await else {
                continue;
            };
            let Some(bundle) = val.get("bundle").cloned() else {
                continue;
            };
            let name = val
                .get("name")
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());

            dispatch_or_queue_studio_import(
                &app_handle,
                gateway::StudioImportEventPayload {
                    request_id: String::new(),
                    bundle,
                    mode,
                    name,
                },
            );
            break;
        }
    });
}

#[tauri::command]
fn take_pending_studio_imports(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, PendingStudioImportsState>,
) -> Vec<gateway::StudioImportEventPayload> {
    if window.label() != "main" {
        return Vec::new();
    }
    if let Ok(mut guard) = state.queue.lock() {
        state.ready.store(true, Ordering::Release);
        std::mem::take(&mut *guard)
    } else {
        Vec::new()
    }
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

#[derive(Debug, Clone, Copy)]
pub struct MainOverlayInsets {
    pub scale: f64,
    pub extra_left: f64,
    pub extra_right: f64,
    pub extra_top: f64,
}

pub struct MainOverlayState {
    pub inner: Mutex<MainOverlayInsets>,
}

pub fn main_overlay_insets(app: &AppHandle) -> (f64, f64, f64) {
    app.try_state::<MainOverlayState>()
        .and_then(|s| {
            s.inner
                .lock()
                .ok()
                .map(|g| (g.extra_left, g.extra_right, g.extra_top))
        })
        .unwrap_or((0.0, 0.0, 0.0))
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

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct WindowMotionPayload {
    x: f64,
    y: f64,
    vx: f64,
    vy: f64,
    contact: Option<BodyContactPayload>,
    parked: bool,
}

struct PetDragBounds {
    min_x: f64,
    max_x: f64,
    min_y: f64,
    max_y: f64,
}

impl PetDragBounds {
    fn new(area: &DesktopWorkArea, width: f64, height: f64, allow_partial: bool) -> Self {
        let (extra_x, extra_top, extra_bottom) = if allow_partial {
            // Keep at least 58% of each axis in the work area, including at a corner.
            (width * 0.42, height * 0.42, height * 0.42)
        } else {
            (
                (width * 0.14).clamp(18.0, 38.0),
                (height * 0.11).clamp(14.0, 32.0),
                (height * 0.08).clamp(10.0, 24.0),
            )
        };
        let min_x = area.x - extra_x;
        let min_y = area.y - extra_top;
        Self {
            min_x,
            max_x: (area.x + area.width - width + extra_x).max(min_x),
            min_y,
            max_y: (area.y + area.height - height + extra_bottom).max(min_y),
        }
    }

    fn contains(&self, x: f64, y: f64) -> bool {
        // Native positioning rounds to the nearest logical point.
        x >= self.min_x - 0.5
            && x <= self.max_x + 0.5
            && y >= self.min_y - 0.5
            && y <= self.max_y + 0.5
    }
}

#[cfg(test)]
#[test]
fn partial_pet_drag_keeps_a_grabbable_region_at_every_corner() {
    let area = DesktopWorkArea {
        x: -1080.0,
        y: 28.0,
        width: 1080.0,
        height: 1700.0,
    };
    for scale in [0.65, 1.0, 1.8] {
        let size = BASE_WINDOW_W * scale;
        let bounds = PetDragBounds::new(&area, size, size, true);
        let standard = PetDragBounds::new(&area, size, size, false);
        for x in [bounds.min_x, bounds.max_x] {
            for y in [bounds.min_y, bounds.max_y] {
                let visible_width = (x + size).min(area.x + area.width) - x.max(area.x);
                let visible_height = (y + size).min(area.y + area.height) - y.max(area.y);
                assert!(visible_width >= size * 0.57 && visible_width < size);
                assert!(visible_height >= size * 0.57 && visible_height < size);
                assert!(!standard.contains(x, y));
            }
        }
    }
}

fn has_updater_configured(app: &AppHandle) -> bool {
    let Some(updater) = app.config().plugins.0.get("updater") else {
        return false;
    };
    let has_pubkey = updater
        .get("pubkey")
        .and_then(|v| v.as_str())
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false);
    let has_endpoints = updater
        .get("endpoints")
        .and_then(|v| v.as_array())
        .map(|arr| !arr.is_empty())
        .unwrap_or(false);
    has_pubkey && has_endpoints
}

#[tauri::command]
fn get_app_meta(app: AppHandle) -> AppMeta {
    AppMeta {
        version: app.package_info().version.to_string(),
        updater_configured: has_updater_configured(&app),
        platform: std::env::consts::OS,
        arch: std::env::consts::ARCH,
    }
}

#[tauri::command]
async fn fetch_update_json(url: String) -> Result<String, String> {
    let trimmed = url.trim();
    if !hosts::is_allowed_update_url(trimmed) {
        return Err("不允许的更新检测地址".to_string());
    }

    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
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

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DownloadInstallerRequest {
    url: String,
    file_name: String,
    expected_size: Option<u64>,
    expected_sha256: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct InstallerDownloadProgressPayload {
    downloaded_bytes: u64,
    total_bytes: Option<u64>,
    percent: u8,
    stage: &'static str,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DownloadInstallerResult {
    file_path: String,
    file_name: String,
    verified_sha256: bool,
    reused_existing: bool,
}

fn sanitize_installer_filename(raw: &str) -> Result<String, String> {
    let name = raw.trim();
    if name.is_empty() || name.len() > 180 {
        return Err("无效的安装包文件名".to_string());
    }
    if name.contains('/')
        || name.contains('\\')
        || name.contains("..")
        || name.chars().any(|c| c.is_control())
    {
        return Err("安装包文件名包含非法路径字符".to_string());
    }
    let lower = name.to_ascii_lowercase();
    if !(lower.ends_with(".dmg") || lower.ends_with(".exe") || lower.ends_with(".msi")) {
        return Err("仅允许下载 .dmg / .exe / .msi 安装包".to_string());
    }
    Ok(name.to_string())
}

fn normalize_sha256(raw: Option<&str>) -> Result<Option<String>, String> {
    let Some(s) = raw.map(str::trim).filter(|s| !s.is_empty()) else {
        return Ok(None);
    };
    let lower = s.to_ascii_lowercase();
    if lower.len() != 64 || !lower.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("安装包 SHA-256 摘要格式无效".to_string());
    }
    Ok(Some(lower))
}

fn hex_lower(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        use std::fmt::Write;
        let _ = write!(&mut out, "{b:02x}");
    }
    out
}

fn file_matches_digest(
    path: &std::path::Path,
    expected_size: Option<u64>,
    expected_sha256: &str,
) -> Option<u64> {
    use sha2::{Digest, Sha256};
    use std::io::Read;

    let meta = std::fs::metadata(path).ok()?;
    if !meta.is_file() {
        return None;
    }
    let size = meta.len();
    if let Some(exp_size) = expected_size {
        if size != exp_size {
            return None;
        }
    }
    let mut file = std::fs::File::open(path).ok()?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let digest = hex_lower(&hasher.finalize());
    if digest == expected_sha256 {
        Some(size)
    } else {
        None
    }
}

fn open_local_installer(path: &std::path::Path) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(path)
            .spawn()
            .map_err(|e| format!("无法打开安装包: {e}"))?;
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let path_str = path.to_string_lossy().to_string();
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &path_str])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("无法启动安装程序: {e}"))?;
        return Ok(());
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        std::process::Command::new("xdg-open")
            .arg(path)
            .spawn()
            .map_err(|e| format!("无法打开安装包: {e}"))?;
        Ok(())
    }
}

#[tauri::command]
async fn download_and_open_installer(
    app: AppHandle,
    req: DownloadInstallerRequest,
) -> Result<DownloadInstallerResult, String> {
    use sha2::{Digest, Sha256};
    use std::io::Write;

    const MAX_INSTALLER_BYTES: u64 = 256 * 1024 * 1024;

    let trimmed_url = req.url.trim();
    if !hosts::is_allowed_download_url(trimmed_url) {
        return Err("不允许的安装包下载地址".to_string());
    }
    let safe_name = sanitize_installer_filename(&req.file_name)?;
    let expected_sha = normalize_sha256(req.expected_sha256.as_deref())?;

    let target_dir = app
        .path()
        .download_dir()
        .ok()
        .unwrap_or_else(|| std::env::temp_dir().join("MofliDeskpetUpdates"));
    std::fs::create_dir_all(&target_dir).map_err(|e| format!("创建下载目录失败: {e}"))?;

    let final_path = target_dir.join(&safe_name);
    let emit_progress = |downloaded_bytes: u64, total_bytes: Option<u64>, percent: u8, stage| {
        let _ = app.emit(
            "deskpet-update-download-progress",
            InstallerDownloadProgressPayload {
                downloaded_bytes,
                total_bytes,
                percent,
                stage,
            },
        );
    };

    // Reuse an already-downloaded file only when SHA-256 matches the official manifest.
    if let Some(ref exp_sha) = expected_sha {
        if let Some(existing_size) = file_matches_digest(&final_path, req.expected_size, exp_sha) {
            emit_progress(existing_size, Some(existing_size), 100, "opening");
            open_local_installer(&final_path)?;
            return Ok(DownloadInstallerResult {
                file_path: final_path.to_string_lossy().to_string(),
                file_name: safe_name,
                verified_sha256: true,
                reused_existing: true,
            });
        }
    }

    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();

    let redirect_policy = reqwest::redirect::Policy::custom(|attempt| {
        if attempt.previous().len() >= 5 {
            attempt.error("下载重定向次数过多")
        } else if hosts::is_allowed_download_url(attempt.url().as_str()) {
            attempt.follow()
        } else {
            attempt.error("不允许的下载跳转地址")
        }
    });

    let client = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(15))
        .redirect(redirect_policy)
        .user_agent(concat!("Mofli-Deskpet/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| format!("初始化下载请求失败: {e}"))?;

    emit_progress(0, req.expected_size, 0, "downloading");

    let mut resp = client
        .get(trimmed_url)
        .send()
        .await
        .map_err(|e| format!("下载请求失败: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("安装包下载失败（HTTP {}）", resp.status().as_u16()));
    }

    let total_bytes = resp.content_length().or(req.expected_size);
    let part_path = target_dir.join(format!("{safe_name}.mofli-part"));
    let _ = std::fs::remove_file(&part_path);

    let file = std::fs::File::create(&part_path).map_err(|e| format!("无法创建临时安装包: {e}"))?;
    let mut writer = std::io::BufWriter::with_capacity(64 * 1024, file);
    let mut hasher = Sha256::new();
    let mut downloaded_bytes: u64 = 0;
    let mut last_percent: u8 = 0;
    let mut last_emit = Instant::now();

    let download_result: Result<(), String> = async {
        while let Some(chunk) = resp
            .chunk()
            .await
            .map_err(|e| format!("下载流中断: {e}"))?
        {
            downloaded_bytes = downloaded_bytes.saturating_add(chunk.len() as u64);
            if downloaded_bytes > MAX_INSTALLER_BYTES {
                return Err("安装包体积超出安全限制".to_string());
            }
            writer
                .write_all(&chunk)
                .map_err(|e| format!("写入安装包失败: {e}"))?;
            hasher.update(&chunk);

            let percent = match total_bytes {
                Some(total) if total > 0 => {
                    ((downloaded_bytes.saturating_mul(98)) / total).min(98) as u8
                }
                _ => last_percent.saturating_add(1).min(95),
            };
            if percent > last_percent || last_emit.elapsed().as_millis() >= 120 {
                last_percent = percent;
                last_emit = Instant::now();
                emit_progress(downloaded_bytes, total_bytes, percent, "downloading");
            }
        }
        writer
            .flush()
            .map_err(|e| format!("保存安装包失败: {e}"))?;
        Ok(())
    }
    .await;

    drop(writer);
    if let Err(err) = download_result {
        let _ = std::fs::remove_file(&part_path);
        return Err(err);
    }

    if downloaded_bytes == 0 {
        let _ = std::fs::remove_file(&part_path);
        return Err("下载的安装包为空".to_string());
    }

    emit_progress(downloaded_bytes, total_bytes, 99, "verifying");

    if let Some(exp_size) = req.expected_size {
        if downloaded_bytes != exp_size {
            let _ = std::fs::remove_file(&part_path);
            return Err(format!(
                "安装包大小校验失败（预期 {exp_size} 字节，实际 {downloaded_bytes} 字节）"
            ));
        }
    }

    let mut verified_sha256 = false;
    if let Some(ref exp_sha) = expected_sha {
        let actual_sha = hex_lower(&hasher.finalize());
        if &actual_sha != exp_sha {
            let _ = std::fs::remove_file(&part_path);
            return Err("安装包 SHA-256 校验未通过，已自动删除".to_string());
        }
        verified_sha256 = true;
    }

    if final_path.exists() {
        let _ = std::fs::remove_file(&final_path);
    }
    std::fs::rename(&part_path, &final_path).map_err(|e| {
        let _ = std::fs::remove_file(&part_path);
        format!("保存安装包失败: {e}")
    })?;

    emit_progress(downloaded_bytes, total_bytes, 100, "opening");
    open_local_installer(&final_path)?;

    Ok(DownloadInstallerResult {
        file_path: final_path.to_string_lossy().to_string(),
        file_name: safe_name,
        verified_sha256,
        reused_existing: false,
    })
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
        let enabled = app.autolaunch().is_enabled().map_err(|e| e.to_string())?;
        #[cfg(windows)]
        if enabled {
            return autostart::targets_current_exe(&app.package_info().name)
                .map_err(|e| e.to_string());
        }
        return Ok(enabled);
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
        return get_autostart_enabled(app);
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
    let (extra_left, extra_right, extra_top) =
        if let Some(state) = app.try_state::<MainOverlayState>() {
            if let Ok(mut guard) = state.inner.lock() {
                guard.scale = clamped;
                (guard.extra_left, guard.extra_right, guard.extra_top)
            } else {
                (0.0, 0.0, 0.0)
            }
        } else {
            (0.0, 0.0, 0.0)
        };
    let target_w = BASE_WINDOW_W * clamped;
    let target_h = BASE_WINDOW_H * clamped;
    for id in ALL_PET_WINDOWS {
        if *id == "main" {
            let _ = resize_pet_window_anchored(
                &app,
                id,
                target_w + extra_left + extra_right,
                target_h + extra_top,
            );
        } else {
            let _ = resize_pet_window_anchored(&app, id, target_w, target_h);
        }
    }
    Ok(())
}

#[tauri::command]
fn set_main_overlay_insets(
    app: AppHandle,
    extra_left: f64,
    extra_right: f64,
    extra_top: f64,
) -> Result<(), String> {
    let clamped_left = extra_left.clamp(0.0, 220.0).round();
    let clamped_right = extra_right.clamp(0.0, 220.0).round();
    let clamped_top = extra_top.clamp(0.0, 360.0).round();

    let (scale, prev_left, prev_top) = if let Some(state) = app.try_state::<MainOverlayState>() {
        if let Ok(mut guard) = state.inner.lock() {
            if (guard.extra_left - clamped_left).abs() < 0.5
                && (guard.extra_right - clamped_right).abs() < 0.5
                && (guard.extra_top - clamped_top).abs() < 0.5
            {
                return Ok(());
            }
            let prev_l = guard.extra_left;
            let prev_t = guard.extra_top;
            guard.extra_left = clamped_left;
            guard.extra_right = clamped_right;
            guard.extra_top = clamped_top;
            (guard.scale, prev_l, prev_t)
        } else {
            (1.0, 0.0, 0.0)
        }
    } else {
        (1.0, 0.0, 0.0)
    };

    if let Some(win) = app.get_webview_window("main") {
        let scale_factor = win.scale_factor().unwrap_or(1.0).max(0.5);
        let old_pos = win.outer_position().ok();
        let target_w = (BASE_WINDOW_W * scale + clamped_left + clamped_right).round();
        let target_h = (BASE_WINDOW_H * scale + clamped_top).round();

        win.set_size(LogicalSize::new(target_w, target_h))
            .map_err(|e| e.to_string())?;

        if let Some(pos) = old_pos {
            // Preserve the exact screen coordinates of the pet box (win_pos + prev_insets)
            let pet_x = (pos.x as f64 / scale_factor) + prev_left;
            let pet_y = (pos.y as f64 / scale_factor) + prev_top;
            let mut new_x = pet_x - clamped_left;
            let mut new_y = pet_y - clamped_top;

            if let Ok(Some(monitor)) = win.current_monitor() {
                let ms = monitor.scale_factor().max(1.0);
                let wa = monitor.work_area();
                let mx = wa.position.x as f64 / ms;
                let my = wa.position.y as f64 / ms;
                let mw = wa.size.width as f64 / ms;
                let mh = wa.size.height as f64 / ms;
                let area = DesktopWorkArea {
                    x: mx,
                    y: my,
                    width: mw,
                    height: mh,
                };
                let standard =
                    PetDragBounds::new(&area, BASE_WINDOW_W * scale, BASE_WINDOW_H * scale, false);
                // Resizing a plugin overlay must preserve a pet parked beyond the usual drag range.
                if !cfg!(target_os = "macos") || standard.contains(pet_x, pet_y) {
                    new_x = new_x.clamp(mx + 4.0, (mx + mw - target_w - 4.0).max(mx + 4.0));
                    new_y = new_y.clamp(my + 4.0, (my + mh - target_h + 16.0).max(my + 4.0));
                }
            }
            let _ = win.set_position(LogicalPosition::new(new_x.round(), new_y.round()));
        }
    }
    Ok(())
}

#[tauri::command]
fn sync_plugin_snapshot(app: AppHandle, payload: String) -> Result<(), String> {
    if let Some(settings) = app.get_webview_window("settings") {
        let _ = settings.emit("deskpet-plugin-snapshot", payload);
    }
    Ok(())
}

#[tauri::command]
fn send_plugin_command(app: AppHandle, payload: String) -> Result<(), String> {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.emit("deskpet-plugin-command", payload);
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
    let (extra_left, extra_right, extra_top) = if id == "main" {
        main_overlay_insets(app)
    } else {
        (0.0, 0.0, 0.0)
    };
    let pet_w = (size.width as f64 / scale - extra_left - extra_right).max(80.0);
    Some(CrowdWindowRect {
        id: id.to_string(),
        x: pos.x as f64 / scale + extra_left,
        y: pos.y as f64 / scale + extra_top,
        size: pet_w,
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
        .accept_first_mouse(true)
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
    let (extra_left, _extra_right, extra_top) = main_overlay_insets(&app);
    for upd in updates {
        if !is_valid_pet_window(&upd.id) {
            continue;
        }
        if let Some(win) = app.get_webview_window(&upd.id) {
            let (ox, oy) = if upd.id == "main" {
                (extra_left, extra_top)
            } else {
                (0.0, 0.0)
            };
            let _ = win.set_position(LogicalPosition::new(
                (upd.x - ox).round(),
                (upd.y - oy).round(),
            ));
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
        .min_inner_size(780.0, 560.0)
        .background_color(Color(249, 246, 240, 255))
        .resizable(true)
        .shadow(true)
        .center()
        .visible(true);

    #[cfg(target_os = "macos")]
    {
        builder = builder
            .decorations(true)
            .title_bar_style(tauri::TitleBarStyle::Overlay)
            .hidden_title(true);
    }

    #[cfg(not(target_os = "macos"))]
    {
        builder = builder.decorations(false);
    }

    let win = builder.build().map_err(|e| e.to_string())?;
    let win_clone = win.clone();
    let last_maximized = std::sync::Arc::new(AtomicBool::new(false));
    let last_max_clone = last_maximized.clone();
    win.on_window_event(move |event| match event {
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            let _ = win_clone.emit("settings-hidden", ());
            let _ = win_clone.hide();
        }
        WindowEvent::Resized(_) => {
            if let Ok(is_max) = win_clone.is_maximized() {
                let prev = last_max_clone.swap(is_max, Ordering::AcqRel);
                if prev != is_max {
                    let _ = win_clone.emit("settings-maximized", is_max);
                }
            }
        }
        _ => {}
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
fn minimize_settings_window(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.minimize();
    }
    Ok(())
}

#[tauri::command]
fn toggle_maximize_settings_window(app: AppHandle) -> Result<bool, String> {
    if let Some(win) = app.get_webview_window("settings") {
        let currently_max = win.is_maximized().unwrap_or(false);
        if currently_max {
            let _ = win.unmaximize();
            let _ = win.emit("settings-maximized", false);
            return Ok(false);
        } else {
            let _ = win.maximize();
            let _ = win.emit("settings-maximized", true);
            return Ok(true);
        }
    }
    Ok(false)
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
    let (extra_left, extra_right, extra_top) = if id == "main" {
        main_overlay_insets(&app)
    } else {
        (0.0, 0.0, 0.0)
    };
    let start_x = pos.x as f64 / scale + extra_left;
    let start_y = pos.y as f64 / scale + extra_top;
    let win_w = (size.width as f64 / scale - extra_left - extra_right).max(80.0);
    let win_h = (size.height as f64 / scale - extra_top).max(80.0);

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
/// - Keeps a grabbable portion in the active monitor's work area at an outer edge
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
        return Ok(WindowMotionPayload::default());
    };

    let (desired_x, desired_y, win_w, win_h, vx, vy) = {
        let Some(state) = app.try_state::<PetDragState>() else {
            return Ok(WindowMotionPayload::default());
        };
        let Ok(mut guard) = state.active.lock() else {
            return Ok(WindowMotionPayload::default());
        };
        let Some(origin) = guard.get_mut(&id) else {
            return Ok(WindowMotionPayload::default());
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
    let mut parked = false;

    if let Some(mon) = active_mon {
        let ms = mon.scale_factor().max(1.0);
        let wa = mon.work_area();
        let wx = wa.position.x as f64 / ms;
        let wy = wa.position.y as f64 / ms;
        let ww = wa.size.width as f64 / ms;
        let wh = wa.size.height as f64 / ms;

        let area = DesktopWorkArea {
            x: wx,
            y: wy,
            width: ww,
            height: wh,
        };
        let allow_partial = cfg!(target_os = "macos");

        let screen_x = mon.position().x as f64 / ms;
        let screen_y = mon.position().y as f64 / ms;
        let screen_right = screen_x + mon.size().width as f64 / ms;
        let screen_bottom = screen_y + mon.size().height as f64 / ms;
        let mut has_left_mon = false;
        let mut has_right_mon = false;
        let mut has_top_mon = false;
        let mut has_bottom_mon = false;
        for other in &monitors {
            let other_scale = other.scale_factor().max(1.0);
            let x = other.position().x as f64 / other_scale;
            let y = other.position().y as f64 / other_scale;
            let right = x + other.size().width as f64 / other_scale;
            let bottom = y + other.size().height as f64 / other_scale;

            if allow_partial {
                // Suppress an outer edge only along a shared portion of two physical displays.
                let same_row = cy >= y && cy < bottom;
                let same_column = cx >= x && cx < right;
                has_left_mon |= same_row && (right - screen_x).abs() <= 1.0;
                has_right_mon |= same_row && (x - screen_right).abs() <= 1.0;
                has_top_mon |= same_column && (bottom - screen_y).abs() <= 1.0;
                has_bottom_mon |= same_column && (y - screen_bottom).abs() <= 1.0;
            } else {
                has_left_mon |= right <= wx + 8.0;
                has_right_mon |= x >= wx + ww - 8.0;
                has_top_mon |= bottom <= wy + 8.0;
                has_bottom_mon |= y >= wy + wh - 8.0;
            }
        }

        let PetDragBounds {
            min_x,
            max_x,
            min_y,
            max_y,
        } = PetDragBounds::new(&area, win_w, win_h, allow_partial);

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

        if allow_partial {
            let standard = PetDragBounds::new(&area, win_w, win_h, false);
            parked = (!has_left_mon && clamped_x < standard.min_x - 0.5)
                || (!has_right_mon && clamped_x > standard.max_x + 0.5)
                || (!has_top_mon && clamped_y < standard.min_y - 0.5)
                || (!has_bottom_mon && clamped_y > standard.max_y + 0.5);
        }
    }

    let (extra_left, _extra_right, extra_top) = if id == "main" {
        main_overlay_insets(&app)
    } else {
        (0.0, 0.0, 0.0)
    };
    let _ = win.set_position(LogicalPosition::new(
        (clamped_x - extra_left).round(),
        (clamped_y - extra_top).round(),
    ));
    Ok(WindowMotionPayload {
        x: clamped_x,
        y: clamped_y,
        vx,
        vy,
        contact,
        parked,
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
            .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
                let mut handled_deep_link = false;
                for arg in &args {
                    if arg.starts_with("mofli-deskpet://") {
                        handle_deep_link_url(app, arg);
                        handled_deep_link = true;
                    }
                }
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.unminimize();
                    let _ = win.show();
                    let _ = win.set_focus();
                }
                if !handled_deep_link {
                    let _ = app.emit("deskpet-tray", "second-instance");
                }
            }))
            .plugin(tauri_plugin_autostart::init(
                tauri_plugin_autostart::MacosLauncher::LaunchAgent,
                None,
            ))
            .plugin(
                tauri::plugin::Builder::<_, ()>::new("legacy-data")
                    // Plugin initialization runs before Tauri creates the main WebView.
                    .setup(|app, _| legacy_data::migrate(app))
                    .build(),
            );
    }

    builder
        .manage(TrayUpdateMenuState {
            check_update_item: Mutex::new(None),
        })
        .manage(PendingStudioImportsState {
            ready: AtomicBool::new(false),
            queue: Mutex::new(Vec::new()),
        })
        .manage(PetDragState {
            active: Mutex::new(HashMap::new()),
        })
        .manage(MainOverlayState {
            inner: Mutex::new(MainOverlayInsets {
                scale: 1.0,
                extra_left: 0.0,
                extra_right: 0.0,
                extra_top: 0.0,
            }),
        })
        .manage(gateway::GatewayState::new())
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![
            get_app_meta,
            fetch_update_json,
            download_and_open_installer,
            open_external_url,
            set_tray_update_label,
            get_input_permission,
            request_input_permission,
            open_input_settings,
            get_autostart_enabled,
            set_autostart_enabled,
            set_click_through,
            set_window_scale,
            set_main_overlay_insets,
            sync_plugin_snapshot,
            send_plugin_command,
            gateway::get_gateway_info,
            gateway::sync_gateway_registry,
            gateway::respond_gateway_http,
            gateway::respond_gateway_mcp,
            gateway::respond_studio_import,
            gateway::respond_studio_equip,
            gateway::respond_vault_sync,
            take_pending_studio_imports,
            plugins::list_external_plugins,
            plugins::validate_plugin_compatibility,
            plugins::install_external_plugin,
            plugins::remove_external_plugin,
            plugins::open_plugins_dir,
            plugins::apply_config_assist,
            get_desktop_work_area,
            get_pet_window_rects,
            spawn_buddy_window,
            close_buddy_window,
            sync_crowd_positions,
            emit_crowd_event,
            open_settings_window,
            close_settings_window,
            minimize_settings_window,
            toggle_maximize_settings_window,
            sync_settings,
            send_pet_command,
            publish_telemetry,
            reset_window_position,
            begin_pet_drag,
            update_pet_drag,
            end_pet_drag,
        ])
        .on_page_load(|webview, payload| {
            if webview.label() == "main"
                && matches!(payload.event(), tauri::webview::PageLoadEvent::Started)
            {
                if let Some(state) = webview.try_state::<PendingStudioImportsState>() {
                    state.ready.store(false, Ordering::Release);
                }
            }
        })
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            if has_updater_configured(app.handle()) {
                app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;
            }

            position_bottom_right(app.handle());
            setup_tray(app)?;
            input::spawn_listener(app.handle().clone());

            // Always start loopback Studio & Plugin gateway so website 1-click import works immediately
            let gw_app = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                if let Some(gw) = gw_app.try_state::<gateway::GatewayState>() {
                    gw.ensure_started(gw_app.clone()).await;
                }
            });

            // Handle any mofli-deskpet:// deep link passed on cold launch (Windows/Linux)
            for arg in std::env::args().skip(1) {
                if arg.starts_with("mofli-deskpet://") {
                    handle_deep_link_url(app.handle(), &arg);
                }
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Mofli")
        .run(|app_handle, event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = event {
                for url in urls {
                    handle_deep_link_url(app_handle, url.as_str());
                }
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (app_handle, event);
        });
}

#[cfg(test)]
mod updater_tests {
    use super::*;

    #[test]
    fn sanitizes_installer_filenames_strictly() {
        assert_eq!(
            sanitize_installer_filename("Mofli.Deskpet_0.2.0_aarch64.dmg").unwrap(),
            "Mofli.Deskpet_0.2.0_aarch64.dmg"
        );
        assert_eq!(
            sanitize_installer_filename("Mofli.Deskpet_0.2.0_x64-setup.exe").unwrap(),
            "Mofli.Deskpet_0.2.0_x64-setup.exe"
        );
        assert!(sanitize_installer_filename("../evil.dmg").is_err());
        assert!(sanitize_installer_filename("a/b.dmg").is_err());
        assert!(sanitize_installer_filename("script.sh").is_err());
    }

    #[test]
    fn validates_optional_sha256_digests() {
        let valid = "8A9084094936A40CAA9BEAF80567DA77B6FBB5688A8308EDB0A63A5EFA48B625";
        assert_eq!(
            normalize_sha256(Some(valid)).unwrap().as_deref(),
            Some("8a9084094936a40caa9beaf80567da77b6fbb5688a8308edb0a63a5efa48b625")
        );
        assert_eq!(normalize_sha256(None).unwrap(), None);
        assert_eq!(normalize_sha256(Some("   ")).unwrap(), None);
        assert!(normalize_sha256(Some("not-hex")).is_err());
        assert!(normalize_sha256(Some("abcd")).is_err());
    }

    #[test]
    fn parses_valid_studio_deep_links() {
        assert_eq!(
            parse_studio_deep_link("mofli-deskpet://import?id=mf_abc12345&mode=add-buddy"),
            Some(("mf_abc12345".to_string(), "add-buddy".to_string()))
        );
        assert_eq!(
            parse_studio_deep_link("mofli-deskpet://import?id=mf_abc12345"),
            Some(("mf_abc12345".to_string(), "replace-main".to_string()))
        );
        assert_eq!(parse_studio_deep_link("mofli-deskpet://import?id=../bad"), None);
        assert_eq!(parse_studio_deep_link("https://mofli.superun.yun/studio"), None);
    }
}
