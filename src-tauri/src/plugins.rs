use semver::Version;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

// Recovery must not inspect a backup while another command is promoting a package.
static PLUGIN_FILES: Mutex<()> = Mutex::new(());

const MAX_PLUGIN_FILE_BYTES: u64 = 512 * 1024;
const MOFLI_HOOK_MARKER: &str = "mofli.agent-monitor";
const PLUGIN_BACKUP_PREFIX: &str = ".mofli-previous-";
const PLUGIN_STAGING_PREFIX: &str = ".mofli-staging-";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalPluginRecord {
    pub id: String,
    pub dir_path: String,
    pub manifest_json: String,
    pub entry_code: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalPluginListResult {
    pub plugins_dir: String,
    pub records: Vec<ExternalPluginRecord>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigAssistRequest {
    pub target: String,
    pub action: String,
    pub endpoint_url: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigAssistResult {
    pub ok: bool,
    pub installed: bool,
    pub config_path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub backup_path: Option<String>,
    pub message: String,
}

fn resolve_plugins_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("无法解析应用数据目录: {e}"))?;
    let dir = base.join("plugins");
    if !dir.exists() {
        fs::create_dir_all(&dir).map_err(|e| format!("无法创建插件目录: {e}"))?;
    }
    recover_plugin_packages(&dir).map_err(|e| format!("恢复上次安装的插件失败: {e}"))?;
    Ok(dir)
}

fn recover_plugin_packages(plugins_dir: &Path) -> std::io::Result<()> {
    for entry in fs::read_dir(plugins_dir)? {
        let entry = entry?;
        let file_name = entry.file_name();
        let Some(folder) = file_name
            .to_str()
            .and_then(|name| name.strip_prefix(PLUGIN_BACKUP_PREFIX))
        else {
            continue;
        };
        if folder.is_empty() || folder.starts_with('.') || !entry.file_type()?.is_dir() {
            continue;
        }
        let target = plugins_dir.join(folder);
        if !target.try_exists()? {
            fs::rename(entry.path(), target)?;
        } else {
            // A surviving target means promotion finished before the previous process exited.
            let _ = fs::remove_dir_all(entry.path());
        }
    }
    Ok(())
}

fn copy_plugin_directory(source: &Path, destination: &Path) -> std::io::Result<()> {
    for entry in fs::read_dir(source)? {
        let entry = entry?;
        let target = destination.join(entry.file_name());
        let kind = entry.file_type()?;
        if kind.is_dir() {
            fs::create_dir(&target)?;
            copy_plugin_directory(&entry.path(), &target)?;
        } else if kind.is_file() {
            fs::copy(entry.path(), &target)?;
        } else {
            return Err(std::io::Error::other(
                "插件目录包含非普通文件，无法安全升级",
            ));
        }
    }
    Ok(())
}

fn write_plugin_package(
    target: &Path,
    entry: &Path,
    manifest_json: &str,
    entry_code: &str,
) -> std::io::Result<()> {
    let parent = target.parent().expect("plugin directory has a parent");
    let folder = target
        .file_name()
        .expect("plugin directory has a name")
        .to_string_lossy();
    let staged = parent.join(format!("{PLUGIN_STAGING_PREFIX}{folder}"));
    let backup = parent.join(format!("{PLUGIN_BACKUP_PREFIX}{folder}"));
    let exists = target.try_exists()?;
    if exists && !fs::symlink_metadata(target)?.is_dir() {
        return Err(std::io::Error::other("插件目录必须为普通目录"));
    }
    if staged.try_exists()? {
        fs::remove_dir_all(&staged)?;
    }
    if backup.try_exists()? {
        // A completed promotion may have left a backup after an interrupted cleanup.
        fs::remove_dir_all(&backup)?;
    }
    fs::create_dir(&staged)?;
    let result = (|| {
        if exists {
            copy_plugin_directory(target, &staged)?;
        }
        let staged_entry = staged.join(entry);
        if let Some(parent) = staged_entry.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(staged_entry, entry_code)?;
        fs::write(staged.join("manifest.json"), manifest_json)?;

        if exists {
            fs::rename(target, &backup)?;
        }
        if let Err(error) = fs::rename(&staged, target) {
            if exists {
                fs::rename(&backup, target)?;
            }
            return Err(error);
        }
        if exists {
            let _ = fs::remove_dir_all(&backup);
        }
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_dir_all(staged);
    }
    result
}

fn is_safe_relative_entry(rel: &str) -> bool {
    let trimmed = rel.trim();
    if trimmed.is_empty() || trimmed.len() > 120 {
        return false;
    }
    let path = Path::new(trimmed);
    if path.is_absolute() {
        return false;
    }
    for comp in path.components() {
        match comp {
            Component::Normal(_) | Component::CurDir => {}
            _ => return false,
        }
    }
    true
}

fn read_bounded_utf8(path: &Path) -> Result<String, String> {
    let meta = fs::metadata(path).map_err(|e| format!("无法读取文件信息: {e}"))?;
    if !meta.is_file() {
        return Err("目标不是常规文件".to_string());
    }
    if meta.len() > MAX_PLUGIN_FILE_BYTES {
        return Err(format!("文件体积超过上限 ({} KB)", MAX_PLUGIN_FILE_BYTES / 1024));
    }
    fs::read_to_string(path).map_err(|e| format!("读取 UTF-8 文件失败: {e}"))
}

#[tauri::command]
pub fn list_external_plugins(app: AppHandle) -> Result<ExternalPluginListResult, String> {
    let _files = PLUGIN_FILES.lock().map_err(|_| "插件文件操作异常")?;
    let plugins_dir = resolve_plugins_dir(&app)?;
    let mut records = Vec::new();

    let entries = fs::read_dir(&plugins_dir).map_err(|e| format!("读取插件目录失败: {e}"))?;
    for entry_res in entries {
        let Ok(entry) = entry_res else {
            continue;
        };
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let folder_name = entry.file_name().to_string_lossy().to_string();
        if folder_name.starts_with('.') {
            continue;
        }

        let manifest_path = path.join("manifest.json");
        if !manifest_path.is_file() {
            continue;
        }

        let dir_path = path.to_string_lossy().to_string();
        let manifest_json = match read_bounded_utf8(&manifest_path) {
            Ok(text) => text,
            Err(err) => {
                records.push(ExternalPluginRecord {
                    id: folder_name,
                    dir_path,
                    manifest_json: String::new(),
                    entry_code: String::new(),
                    error: Some(format!("读取 manifest.json 失败: {err}")),
                });
                continue;
            }
        };

        let parsed_manifest: Value = match serde_json::from_str(&manifest_json) {
            Ok(v) => v,
            Err(err) => {
                records.push(ExternalPluginRecord {
                    id: folder_name,
                    dir_path,
                    manifest_json,
                    entry_code: String::new(),
                    error: Some(format!("manifest.json 语法错误: {err}")),
                });
                continue;
            }
        };

        let plugin_id = parsed_manifest
            .get("id")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(&folder_name)
            .to_string();

        let entry_rel = parsed_manifest
            .get("entry")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("index.mjs");

        if !is_safe_relative_entry(entry_rel) {
            records.push(ExternalPluginRecord {
                id: plugin_id,
                dir_path,
                manifest_json,
                entry_code: String::new(),
                error: Some("manifest.entry 必须是插件目录内的安全相对路径".to_string()),
            });
            continue;
        }

        let entry_path = path.join(entry_rel);
        let canonical_dir = fs::canonicalize(&path).unwrap_or_else(|_| path.clone());
        let canonical_entry = match fs::canonicalize(&entry_path) {
            Ok(p) => p,
            Err(_) => {
                records.push(ExternalPluginRecord {
                    id: plugin_id,
                    dir_path,
                    manifest_json,
                    entry_code: String::new(),
                    error: Some(format!("找不到插件入口文件: {entry_rel}")),
                });
                continue;
            }
        };

        if !canonical_entry.starts_with(&canonical_dir) {
            records.push(ExternalPluginRecord {
                id: plugin_id,
                dir_path,
                manifest_json,
                entry_code: String::new(),
                error: Some("安全拦截：插件入口文件不能越出插件目录".to_string()),
            });
            continue;
        }

        match read_bounded_utf8(&canonical_entry) {
            Ok(entry_code) => {
                records.push(ExternalPluginRecord {
                    id: plugin_id,
                    dir_path,
                    manifest_json,
                    entry_code,
                    error: None,
                });
            }
            Err(err) => {
                records.push(ExternalPluginRecord {
                    id: plugin_id,
                    dir_path,
                    manifest_json,
                    entry_code: String::new(),
                    error: Some(format!("读取入口文件失败: {err}")),
                });
            }
        }
    }

    records.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(ExternalPluginListResult {
        plugins_dir: plugins_dir.to_string_lossy().to_string(),
        records,
    })
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallPluginResult {
    pub id: String,
    pub dir_path: String,
}

fn is_valid_plugin_id(id: &str) -> bool {
    let bytes = id.as_bytes();
    if bytes.len() < 2 || bytes.len() > 64 {
        return false;
    }
    if !bytes[0].is_ascii_alphanumeric() {
        return false;
    }
    bytes
        .iter()
        .all(|b| b.is_ascii_alphanumeric() || matches!(*b, b'.' | b'-' | b'_'))
        && !id.contains("..")
}

fn ensure_plugin_app_version(current: &Version, required: &str) -> Result<(), String> {
    let required = required.trim();
    let required = Version::parse(required.strip_prefix('v').unwrap_or(required))
        .map_err(|_| "插件清单的 minAppVersion 无效，请使用版本号（如 0.3.0）".to_string())?;
    if current.cmp_precedence(&required).is_lt() {
        return Err(format!(
            "此插件需要 Mofli 桌宠 {required} 或更高版本，当前版本为 {current}。请先更新客户端。"
        ));
    }
    Ok(())
}

#[tauri::command]
pub fn validate_plugin_compatibility(app: AppHandle, min_app_version: String) -> Result<(), String> {
    ensure_plugin_app_version(&app.package_info().version, &min_app_version)
}

#[tauri::command]
pub fn install_external_plugin(
    app: AppHandle,
    manifest_json: String,
    entry_code: String,
) -> Result<InstallPluginResult, String> {
    if manifest_json.len() as u64 > MAX_PLUGIN_FILE_BYTES
        || entry_code.len() as u64 > MAX_PLUGIN_FILE_BYTES
    {
        return Err(format!(
            "插件包体积超过安全上限 ({} KB)",
            MAX_PLUGIN_FILE_BYTES / 1024
        ));
    }

    let parsed: Value = serde_json::from_str(&manifest_json)
        .map_err(|e| format!("manifest.json 不是合法 JSON: {e}"))?;
    let plugin_id = parsed
        .get("id")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("");
    if !is_valid_plugin_id(plugin_id) {
        return Err("无效的插件 ID（仅支持字母、数字、点、横线与下划线）".to_string());
    }
    if let Some(required) = parsed.get("minAppVersion") {
        let required = required
            .as_str()
            .ok_or_else(|| "插件清单的 minAppVersion 必须是版本号字符串".to_string())?;
        ensure_plugin_app_version(&app.package_info().version, required)?;
    }

    let entry_rel = parsed
        .get("entry")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("index.mjs");
    if !is_safe_relative_entry(entry_rel) {
        return Err("插件入口路径不安全".to_string());
    }
    let entry_path = Path::new(entry_rel);
    if entry_path
        .components()
        .find_map(|component| match component {
            Component::Normal(name) => name.to_str(),
            _ => None,
        })
        .is_none_or(|name| name.eq_ignore_ascii_case("manifest.json"))
    {
        return Err("插件入口不能使用 manifest.json".to_string());
    }

    let _files = PLUGIN_FILES.lock().map_err(|_| "插件文件操作异常")?;
    let plugins_dir = resolve_plugins_dir(&app)?;
    let mut target_dir = plugins_dir.join(plugin_id);
    // A locally installed plugin may use a folder name different from its manifest ID.
    let mut existing = None;
    for file in fs::read_dir(&plugins_dir)
        .map_err(|e| format!("读取插件目录失败: {e}"))?
        .flatten()
    {
        if file.file_name().to_string_lossy().starts_with('.') || !file.path().is_dir() {
            continue;
        }
        let path = file.path();
        let installed_id = read_bounded_utf8(&path.join("manifest.json"))
            .ok()
            .and_then(|manifest| serde_json::from_str::<Value>(&manifest).ok())
            .and_then(|value| {
                value
                    .get("id")
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .map(str::to_owned)
            });
        if installed_id.as_deref() == Some(plugin_id) {
            if existing.replace(path).is_some() {
                return Err("发现多个同 ID 的插件目录，无法确定要升级的版本".to_string());
            }
        } else if installed_id.is_some()
            && target_dir
                .canonicalize()
                .ok()
                .is_some_and(|target| path.canonicalize().ok().as_ref() == Some(&target))
        {
            return Err("插件目录已被其他 ID 使用".to_string());
        }
    }
    if let Some(path) = existing {
        target_dir = path;
    }
    let pretty_manifest =
        serde_json::to_string_pretty(&parsed).unwrap_or_else(|_| manifest_json.clone());
    write_plugin_package(
        &target_dir,
        entry_path,
        &format!("{pretty_manifest}\n"),
        &entry_code,
    )
    .map_err(|e| format!("保存插件包失败: {e}"))?;

    Ok(InstallPluginResult {
        id: plugin_id.to_string(),
        dir_path: target_dir.to_string_lossy().to_string(),
    })
}

#[tauri::command]
pub fn remove_external_plugin(app: AppHandle, plugin_id: String) -> Result<(), String> {
    let clean = plugin_id.trim();
    if clean.is_empty() || clean.contains('/') || clean.contains('\\') || clean.contains("..") {
        return Err("无效的插件 ID".to_string());
    }
    let _files = PLUGIN_FILES.lock().map_err(|_| "插件文件操作异常")?;
    let plugins_dir = resolve_plugins_dir(&app)?;
    let entries = fs::read_dir(&plugins_dir).map_err(|e| format!("读取插件目录失败: {e}"))?;

    for entry_res in entries {
        let Ok(entry) = entry_res else {
            continue;
        };
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let folder_name = entry.file_name().to_string_lossy().to_string();
        let manifest_id = fs::read_to_string(path.join("manifest.json"))
            .ok()
            .and_then(|txt| serde_json::from_str::<Value>(&txt).ok())
            .and_then(|v| v.get("id").and_then(|i| i.as_str()).map(String::from));

        if folder_name == clean || manifest_id.as_deref() == Some(clean) {
            let backup = plugins_dir.join(format!("{PLUGIN_BACKUP_PREFIX}{folder_name}"));
            if backup
                .try_exists()
                .map_err(|e| format!("检查插件备份失败: {e}"))?
            {
                fs::remove_dir_all(&backup).map_err(|e| format!("移除插件备份失败: {e}"))?;
            }
            fs::remove_dir_all(&path).map_err(|e| format!("移除插件目录失败: {e}"))?;
            return Ok(());
        }
    }
    Err(format!("未找到本地插件: {clean}"))
}

#[tauri::command]
pub fn open_plugins_dir(app: AppHandle) -> Result<(), String> {
    let dir = {
        let _files = PLUGIN_FILES.lock().map_err(|_| "插件文件操作异常")?;
        resolve_plugins_dir(&app)?
    };
    let readme = dir.join("README.txt");
    if !readme.exists() {
        let _ = fs::write(
            &readme,
            "将第三方 Mofli 桌宠插件目录放置在此处（每个插件目录需包含 manifest.json 与 index.mjs），\n随后在「Mofli 桌宠工坊 -> 插件中心」点击「重新扫描」即可加载。\n",
        );
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("无法打开插件目录: {e}"))?;
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("无法打开插件目录: {e}"))?;
        return Ok(());
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        std::process::Command::new("xdg-open")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("无法打开插件目录: {e}"))?;
        Ok(())
    }
}

fn home_dir() -> Result<PathBuf, String> {
    #[cfg(target_os = "windows")]
    {
        std::env::var_os("USERPROFILE")
            .map(PathBuf::from)
            .ok_or_else(|| "无法读取用户主目录 USERPROFILE".to_string())
    }
    #[cfg(not(target_os = "windows"))]
    {
        std::env::var_os("HOME")
            .map(PathBuf::from)
            .ok_or_else(|| "无法读取用户主目录 HOME".to_string())
    }
}

fn validate_local_endpoint(endpoint_url: &str) -> Result<String, String> {
    let trimmed = endpoint_url.trim();
    if !(trimmed.starts_with("http://127.0.0.1:") || trimmed.starts_with("http://localhost:")) {
        return Err("配置助手仅允许指向本机 127.0.0.1 / localhost 网关地址".to_string());
    }
    if trimmed.contains('\'') || trimmed.contains('"') || trimmed.contains('`') || trimmed.contains('$') || trimmed.contains(';') || trimmed.contains('\n') {
        return Err("网关地址包含不安全字符".to_string());
    }
    Ok(trimmed.to_string())
}

fn build_hook_command(endpoint_url: &str, agent_tag: &str) -> String {
    let sep = if endpoint_url.contains('?') { "&" } else { "?" };
    let url = format!("{endpoint_url}{sep}agent={agent_tag}");
    #[cfg(target_os = "windows")]
    {
        format!(
            "curl.exe -sS -m 1 -X POST -H \"Content-Type: application/json\" --data-binary @- \"{url}\" >NUL 2>&1 || exit 0"
        )
    }
    #[cfg(not(target_os = "windows"))]
    {
        format!(
            "curl -sS -m 1 -X POST -H 'Content-Type: application/json' --data-binary @- '{url}' >/dev/null 2>&1 || true"
        )
    }
}

fn value_contains_mofli_hook(val: &Value) -> bool {
    match val {
        Value::String(s) => s.contains(MOFLI_HOOK_MARKER),
        Value::Array(arr) => arr.iter().any(value_contains_mofli_hook),
        Value::Object(map) => map.values().any(value_contains_mofli_hook),
        _ => false,
    }
}

fn strip_mofli_hooks(hooks_obj: &mut Map<String, Value>) {
    let keys: Vec<String> = hooks_obj.keys().cloned().collect();
    for key in keys {
        let should_remove_key = if let Some(Value::Array(arr)) = hooks_obj.get_mut(&key) {
            arr.retain(|item| !value_contains_mofli_hook(item));
            arr.is_empty()
        } else {
            false
        };
        if should_remove_key {
            hooks_obj.remove(&key);
        }
    }
}

fn install_claude_like_hooks(
    root: &mut Map<String, Value>,
    events: &[(&str, bool)],
    command: &str,
) {
    let hooks_entry = root
        .entry("hooks".to_string())
        .or_insert_with(|| Value::Object(Map::new()));
    if !hooks_entry.is_object() {
        *hooks_entry = Value::Object(Map::new());
    }
    let hooks_obj = hooks_entry.as_object_mut().unwrap();
    strip_mofli_hooks(hooks_obj);

    for (event_name, needs_matcher) in events {
        let arr_entry = hooks_obj
            .entry((*event_name).to_string())
            .or_insert_with(|| Value::Array(Vec::new()));
        if !arr_entry.is_array() {
            *arr_entry = Value::Array(Vec::new());
        }
        let arr = arr_entry.as_array_mut().unwrap();
        let entry_obj = if *needs_matcher {
            json!({
                "matcher": "*",
                "hooks": [
                    {
                        "type": "command",
                        "command": command,
                        "timeout": 2
                    }
                ]
            })
        } else {
            json!({
                "hooks": [
                    {
                        "type": "command",
                        "command": command,
                        "timeout": 2
                    }
                ]
            })
        };
        arr.push(entry_obj);
    }
}

#[tauri::command]
pub fn apply_config_assist(req: ConfigAssistRequest) -> Result<ConfigAssistResult, String> {
    let home = home_dir()?;
    let (config_path, agent_tag, hook_events): (PathBuf, &str, &[(&str, bool)]) =
        match req.target.as_str() {
            "claude-code" => (
                home.join(".claude").join("settings.json"),
                "claude-code",
                &[
                    ("UserPromptSubmit", false),
                    ("PreToolUse", true),
                    ("PostToolUse", true),
                    ("Notification", false),
                    ("Stop", false),
                ],
            ),
            "gemini-cli" => (
                home.join(".gemini").join("settings.json"),
                "gemini-cli",
                &[
                    ("BeforeAgent", false),
                    ("BeforeTool", true),
                    ("AfterTool", true),
                    ("Notification", false),
                    ("AfterAgent", false),
                ],
            ),
            other => {
                return Err(format!("配置助手暂不支持自动写入目标: {other}"));
            }
        };

    let path_str = config_path.to_string_lossy().to_string();

    if req.action == "status" {
        let installed = fs::read_to_string(&config_path)
            .ok()
            .and_then(|s| serde_json::from_str::<Value>(&s).ok())
            .and_then(|v| v.get("hooks").cloned())
            .map(|h| value_contains_mofli_hook(&h))
            .unwrap_or(false);
        return Ok(ConfigAssistResult {
            ok: true,
            installed,
            config_path: path_str,
            backup_path: None,
            message: if installed {
                "已检测到 Mofli 联动 Hook 配置".to_string()
            } else {
                "尚未写入 Mofli 联动 Hook".to_string()
            },
        });
    }

    let mut root_obj: Map<String, Value> = if config_path.exists() {
        let raw = fs::read_to_string(&config_path)
            .map_err(|e| format!("读取配置文件失败 ({path_str}): {e}"))?;
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            Map::new()
        } else {
            let parsed: Value = serde_json::from_str(trimmed)
                .map_err(|e| format!("原有配置文件不是合法 JSON，已中止写入以防损坏: {e}"))?;
            parsed
                .as_object()
                .cloned()
                .ok_or_else(|| "原有配置文件根节点不是 JSON 对象".to_string())?
        }
    } else {
        Map::new()
    };

    let mut backup_path: Option<String> = None;
    if config_path.exists() {
        let bak = config_path.with_extension("json.mofli.bak");
        fs::copy(&config_path, &bak).map_err(|e| format!("创建备份失败: {e}"))?;
        backup_path = Some(bak.to_string_lossy().to_string());
    } else if let Some(parent) = config_path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建配置目录失败: {e}"))?;
    }

    if req.action == "install" {
        let safe_url = validate_local_endpoint(&req.endpoint_url)?;
        let cmd = build_hook_command(&safe_url, agent_tag);
        install_claude_like_hooks(&mut root_obj, hook_events, &cmd);
        let serialized = serde_json::to_string_pretty(&Value::Object(root_obj))
            .map_err(|e| format!("序列化配置失败: {e}"))?;
        fs::write(&config_path, format!("{serialized}\n"))
            .map_err(|e| format!("写入配置文件失败: {e}"))?;
        return Ok(ConfigAssistResult {
            ok: true,
            installed: true,
            config_path: path_str,
            backup_path,
            message: "已安全合并写入 Mofli 联动 Hook（原有配置已备份）".to_string(),
        });
    }

    if req.action == "uninstall" {
        if let Some(Value::Object(hooks_obj)) = root_obj.get_mut("hooks") {
            strip_mofli_hooks(hooks_obj);
        }
        let serialized = serde_json::to_string_pretty(&Value::Object(root_obj))
            .map_err(|e| format!("序列化配置失败: {e}"))?;
        fs::write(&config_path, format!("{serialized}\n"))
            .map_err(|e| format!("写回配置文件失败: {e}"))?;
        return Ok(ConfigAssistResult {
            ok: true,
            installed: false,
            config_path: path_str,
            backup_path,
            message: "已移除 Mofli 联动 Hook（其余配置保持不变）".to_string(),
        });
    }

    Err(format!("未知的配置助手动作: {}", req.action))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checks_plugin_minimum_version_by_semver_precedence() {
        let current = Version::parse("0.3.10+local").unwrap();
        for required in ["0.2.0", "0.3.9", " v0.3.10 ", "0.3.10+release", "0.3.10-rc.1"] {
            assert!(ensure_plugin_app_version(&current, required).is_ok());
        }
        let error = ensure_plugin_app_version(&current, "0.3.11").unwrap_err();
        assert!(error.contains("0.3.11") && error.contains("0.3.10+local"));

        let prerelease = Version::parse("0.3.10-rc.2").unwrap();
        assert!(ensure_plugin_app_version(&prerelease, "0.3.10").is_err());
        assert!(ensure_plugin_app_version(&prerelease, "0.3.10-rc.10").is_err());
        assert!(ensure_plugin_app_version(&prerelease, "0.3.10-rc.1").is_ok());
    }

    #[test]
    fn rejects_invalid_plugin_minimum_versions() {
        let current = Version::new(0, 3, 0);
        for required in ["", "0.3", ">=0.3.0", "0.03.0"] {
            let error = ensure_plugin_app_version(&current, required).unwrap_err();
            assert!(error.contains("minAppVersion"));
        }
    }

    #[test]
    fn rejects_unsafe_plugin_entries() {
        assert!(is_safe_relative_entry("index.mjs"));
        assert!(is_safe_relative_entry("dist/main.js"));
        assert!(!is_safe_relative_entry("../escape.mjs"));
        assert!(!is_safe_relative_entry("/etc/passwd"));
        assert!(!is_safe_relative_entry(""));
    }

    #[test]
    fn validates_plugin_ids_strictly() {
        assert!(is_valid_plugin_id("mofli.health-buddy"));
        assert!(is_valid_plugin_id("community_timer-v2"));
        assert!(!is_valid_plugin_id("a"));
        assert!(!is_valid_plugin_id(".hidden"));
        assert!(!is_valid_plugin_id("foo..bar"));
        assert!(!is_valid_plugin_id("../escape"));
        assert!(!is_valid_plugin_id("bad/id"));
    }

    #[test]
    fn failed_package_write_keeps_previous_files() -> std::io::Result<()> {
        let root =
            std::env::temp_dir().join(format!("mofli-plugin-write-test-{}", std::process::id()));
        fs::create_dir(&root)?;
        let result = (|| {
            let target = root.join("example.plugin");
            write_plugin_package(&target, Path::new("index.mjs"), "old manifest", "old code")?;
            fs::write(target.join("notes.txt"), "local file")?;
            assert!(write_plugin_package(
                &target,
                Path::new("notes.txt/index.mjs"),
                "new manifest",
                "new code"
            )
            .is_err());
            assert_eq!(
                fs::read_to_string(target.join("manifest.json"))?,
                "old manifest"
            );
            assert_eq!(fs::read_to_string(target.join("index.mjs"))?, "old code");
            write_plugin_package(
                &target,
                Path::new("src/main.mjs"),
                "new manifest",
                "new code",
            )?;
            assert_eq!(fs::read_to_string(target.join("src/main.mjs"))?, "new code");
            assert_eq!(fs::read_to_string(target.join("notes.txt"))?, "local file");
            Ok(())
        })();
        let cleanup = fs::remove_dir_all(&root);
        result.and(cleanup)
    }

    #[test]
    fn restores_previous_package_after_interrupted_promotion() -> std::io::Result<()> {
        let root =
            std::env::temp_dir().join(format!("mofli-plugin-recovery-test-{}", std::process::id()));
        fs::create_dir(&root)?;
        let result = (|| {
            let target = root.join("example.plugin");
            let backup = root.join(format!("{PLUGIN_BACKUP_PREFIX}example.plugin"));
            write_plugin_package(&target, Path::new("index.mjs"), "old manifest", "old code")?;
            fs::rename(&target, &backup)?;
            recover_plugin_packages(&root)?;
            assert_eq!(fs::read_to_string(target.join("index.mjs"))?, "old code");
            assert!(!backup.exists());

            fs::rename(&target, &backup)?;
            fs::create_dir(&target)?;
            fs::write(target.join("index.mjs"), "committed code")?;
            recover_plugin_packages(&root)?;
            assert_eq!(
                fs::read_to_string(target.join("index.mjs"))?,
                "committed code"
            );
            assert!(!backup.exists());
            Ok(())
        })();
        let cleanup = fs::remove_dir_all(&root);
        result.and(cleanup)
    }

    #[test]
    fn validates_loopback_endpoints_only() {
        assert!(validate_local_endpoint(
            "http://127.0.0.1:27520/api/plugins/mofli.agent-monitor/event"
        )
        .is_ok());
        assert!(validate_local_endpoint("https://evil.example.com/hook").is_err());
        assert!(validate_local_endpoint("http://127.0.0.1:27520/x;rm -rf /").is_err());
    }

    #[test]
    fn install_and_strip_preserves_existing_user_hooks() {
        let mut root = json!({
            "theme": "warm",
            "hooks": {
                "PreToolUse": [
                    {
                        "matcher": "Bash",
                        "hooks": [{ "type": "command", "command": "echo user-custom-hook" }]
                    }
                ]
            }
        })
        .as_object()
        .unwrap()
        .clone();

        let cmd = build_hook_command(
            "http://127.0.0.1:27520/api/plugins/mofli.agent-monitor/event",
            "claude-code",
        );
        install_claude_like_hooks(&mut root, &[("PreToolUse", true), ("Stop", false)], &cmd);

        let pre = root["hooks"]["PreToolUse"].as_array().unwrap();
        assert_eq!(pre.len(), 2);
        assert!(value_contains_mofli_hook(&root["hooks"]));

        strip_mofli_hooks(root["hooks"].as_object_mut().unwrap());
        let pre_after = root["hooks"]["PreToolUse"].as_array().unwrap();
        assert_eq!(pre_after.len(), 1);
        assert!(!value_contains_mofli_hook(&root["hooks"]));
        assert!(root["hooks"].get("Stop").is_none());
        assert_eq!(root["theme"], "warm");
    }
}
