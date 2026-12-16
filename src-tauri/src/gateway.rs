use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{oneshot, watch};

const DEFAULT_PORT_START: u16 = 27520;
const DEFAULT_PORT_END: u16 = 27535;
const MAX_HEADER_BYTES: usize = 16 * 1024;
const MAX_BODY_BYTES: usize = 2 * 1024 * 1024;

static NEXT_REQ_ID: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegisteredRoute {
    pub plugin_id: String,
    pub route: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegisteredMcpTool {
    pub plugin_id: String,
    pub spec: Value,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GatewayInfo {
    pub running: bool,
    pub host: String,
    pub port: u16,
    pub base_url: String,
    pub mcp_url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct GatewayHttpEventPayload {
    request_id: String,
    plugin_id: String,
    route: String,
    method: String,
    body: Value,
    query: HashMap<String, String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GatewayHttpResponse {
    pub status: Option<u16>,
    pub body: Value,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct GatewayMcpCallEventPayload {
    request_id: String,
    plugin_id: String,
    tool_name: String,
    arguments: Value,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GatewayMcpCallResponse {
    pub is_error: Option<bool>,
    pub content: Value,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioImportEventPayload {
    pub request_id: String,
    pub bundle: Value,
    pub mode: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioImportResponse {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pet_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mode: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub custom_attachment_count: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub saved_preset_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioEquipEventPayload {
    pub request_id: String,
    pub kind: String,
    pub title: String,
    pub payload: Value,
    pub mode: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioEquipResponse {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub applied_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultSyncEventPayload {
    pub request_id: String,
    pub items: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultSyncResponse {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub synced_pets: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub synced_accessories: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub synced_props: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub synced_plugins: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total_synced: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub errors: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

struct GatewayInner {
    running: bool,
    port: u16,
    last_error: Option<String>,
    routes: Vec<RegisteredRoute>,
    mcp_tools: Vec<RegisteredMcpTool>,
    shutdown_tx: Option<watch::Sender<bool>>,
    pending_http: HashMap<String, oneshot::Sender<GatewayHttpResponse>>,
    pending_mcp: HashMap<String, oneshot::Sender<GatewayMcpCallResponse>>,
    pending_studio_import: HashMap<String, oneshot::Sender<StudioImportResponse>>,
    pending_studio_equip: HashMap<String, oneshot::Sender<StudioEquipResponse>>,
    pending_vault_sync: HashMap<String, oneshot::Sender<VaultSyncResponse>>,
}

pub struct GatewayState {
    inner: Arc<Mutex<GatewayInner>>,
}

impl GatewayState {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(Mutex::new(GatewayInner {
                running: false,
                port: DEFAULT_PORT_START,
                last_error: None,
                routes: Vec::new(),
                mcp_tools: Vec::new(),
                shutdown_tx: None,
                pending_http: HashMap::new(),
                pending_mcp: HashMap::new(),
                pending_studio_import: HashMap::new(),
                pending_studio_equip: HashMap::new(),
                pending_vault_sync: HashMap::new(),
            })),
        }
    }

    pub async fn ensure_started(&self, app: AppHandle) {
        let should_start = {
            let guard = self.inner.lock().unwrap();
            !guard.running
        };
        if !should_start {
            return;
        }
        start_listener_loop(app, Arc::clone(&self.inner)).await;
    }

    fn snapshot_info(&self) -> GatewayInfo {
        let guard = self.inner.lock().unwrap();
        let port = guard.port;
        GatewayInfo {
            running: guard.running,
            host: "127.0.0.1".to_string(),
            port,
            base_url: format!("http://127.0.0.1:{port}"),
            mcp_url: format!("http://127.0.0.1:{port}/mcp"),
            error: guard.last_error.clone(),
        }
    }
}

fn next_request_id(prefix: &str) -> String {
    let n = NEXT_REQ_ID.fetch_add(1, Ordering::Relaxed);
    format!("{prefix}-{n}")
}

fn parse_query_string(raw: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for pair in raw.split('&') {
        if pair.is_empty() {
            continue;
        }
        let mut parts = pair.splitn(2, '=');
        let k = parts.next().unwrap_or("").trim();
        let v = parts.next().unwrap_or("").trim();
        if !k.is_empty() {
            map.insert(k.to_string(), v.to_string());
        }
    }
    map
}

fn status_reason(code: u16) -> &'static str {
    match code {
        200 => "OK",
        202 => "Accepted",
        204 => "No Content",
        400 => "Bad Request",
        403 => "Forbidden",
        404 => "Not Found",
        405 => "Method Not Allowed",
        413 => "Payload Too Large",
        500 => "Internal Server Error",
        503 => "Service Unavailable",
        504 => "Gateway Timeout",
        _ => "OK",
    }
}

async fn write_http_response(
    stream: &mut TcpStream,
    status: u16,
    body_bytes: &[u8],
    content_type: &str,
) {
    let header = format!(
        "HTTP/1.1 {} {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Private-Network: true\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type, Authorization, Mcp-Session-Id\r\nConnection: close\r\n\r\n",
        status,
        status_reason(status),
        content_type,
        body_bytes.len()
    );
    let _ = stream.write_all(header.as_bytes()).await;
    if !body_bytes.is_empty() {
        let _ = stream.write_all(body_bytes).await;
    }
    let _ = stream.flush().await;
}

async fn write_json(stream: &mut TcpStream, status: u16, value: &Value) {
    let bytes = serde_json::to_vec(value).unwrap_or_else(|_| b"{}".to_vec());
    write_http_response(stream, status, &bytes, "application/json; charset=utf-8").await;
}

struct ParsedRequest {
    method: String,
    path: String,
    query: HashMap<String, String>,
    origin: Option<String>,
    body: Vec<u8>,
}

async fn read_http_request(stream: &mut TcpStream) -> Result<ParsedRequest, (u16, String)> {
    let mut buf: Vec<u8> = Vec::with_capacity(2048);
    let mut chunk = [0u8; 2048];
    let header_end: usize;

    loop {
        let read_res = tokio::time::timeout(Duration::from_secs(4), stream.read(&mut chunk)).await;
        let n = match read_res {
            Ok(Ok(0)) => return Err((400, "Empty request".to_string())),
            Ok(Ok(n)) => n,
            Ok(Err(e)) => return Err((400, format!("Read error: {e}"))),
            Err(_) => return Err((400, "Request timeout".to_string())),
        };
        buf.extend_from_slice(&chunk[..n]);
        if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            header_end = pos + 4;
            break;
        }
        if buf.len() > MAX_HEADER_BYTES {
            return Err((413, "Headers too large".to_string()));
        }
    }

    let header_str = String::from_utf8_lossy(&buf[..header_end]);
    let mut lines = header_str.split("\r\n");
    let request_line = lines.next().unwrap_or("");
    let mut req_parts = request_line.split_whitespace();
    let method = req_parts.next().unwrap_or("").to_uppercase();
    let raw_target = req_parts.next().unwrap_or("/");

    if method.is_empty() {
        return Err((400, "Malformed request line".to_string()));
    }

    let mut content_length: usize = 0;
    let mut origin: Option<String> = None;
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            let key = k.trim();
            if key.eq_ignore_ascii_case("content-length") {
                content_length = v.trim().parse::<usize>().unwrap_or(0);
            } else if key.eq_ignore_ascii_case("origin") {
                let val = v.trim();
                if !val.is_empty() {
                    origin = Some(val.to_string());
                }
            }
        }
    }

    if content_length > MAX_BODY_BYTES {
        return Err((413, format!("Body exceeds {} bytes", MAX_BODY_BYTES)));
    }

    let mut body = buf[header_end..].to_vec();
    while body.len() < content_length {
        let read_res = tokio::time::timeout(Duration::from_secs(4), stream.read(&mut chunk)).await;
        let n = match read_res {
            Ok(Ok(0)) => break,
            Ok(Ok(n)) => n,
            Ok(Err(e)) => return Err((400, format!("Body read error: {e}"))),
            Err(_) => return Err((400, "Body read timeout".to_string())),
        };
        body.extend_from_slice(&chunk[..n]);
        if body.len() > MAX_BODY_BYTES {
            return Err((413, format!("Body exceeds {} bytes", MAX_BODY_BYTES)));
        }
    }
    if content_length > 0 && body.len() > content_length {
        body.truncate(content_length);
    }

    let (path, query) = match raw_target.split_once('?') {
        Some((p, q)) => (p.to_string(), parse_query_string(q)),
        None => (raw_target.to_string(), HashMap::new()),
    };

    Ok(ParsedRequest {
        method,
        path,
        query,
        origin,
        body,
    })
}

async fn handle_mcp_request(
    app: &AppHandle,
    inner: &Arc<Mutex<GatewayInner>>,
    body_val: Value,
) -> (u16, Option<Value>) {
    let id = body_val.get("id").cloned();
    let method = body_val
        .get("method")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let params = body_val.get("params").cloned().unwrap_or_else(|| json!({}));

    if method == "notifications/initialized" || method.starts_with("notifications/") {
        return (202, None);
    }

    let rpc_id = id.unwrap_or(Value::Null);

    match method.as_str() {
        "initialize" => {
            let client_ver = params
                .get("protocolVersion")
                .and_then(|v| v.as_str())
                .unwrap_or("2024-11-05");
            let resp = json!({
                "jsonrpc": "2.0",
                "id": rpc_id,
                "result": {
                    "protocolVersion": client_ver,
                    "capabilities": {
                        "tools": { "listChanged": false }
                    },
                    "serverInfo": {
                        "name": "mofli-deskpet",
                        "version": app.package_info().version.to_string()
                    }
                }
            });
            (200, Some(resp))
        }
        "ping" => (
            200,
            Some(json!({
                "jsonrpc": "2.0",
                "id": rpc_id,
                "result": {}
            })),
        ),
        "tools/list" => {
            let tools: Vec<Value> = {
                let guard = inner.lock().unwrap();
                guard.mcp_tools.iter().map(|t| t.spec.clone()).collect()
            };
            (
                200,
                Some(json!({
                    "jsonrpc": "2.0",
                    "id": rpc_id,
                    "result": { "tools": tools }
                })),
            )
        }
        "tools/call" => {
            let tool_name = params
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            let arguments = params
                .get("arguments")
                .cloned()
                .unwrap_or_else(|| json!({}));

            let plugin_id = {
                let guard = inner.lock().unwrap();
                guard
                    .mcp_tools
                    .iter()
                    .find(|t| {
                        t.spec
                            .get("name")
                            .and_then(|n| n.as_str())
                            .map(|n| n == tool_name)
                            .unwrap_or(false)
                    })
                    .map(|t| t.plugin_id.clone())
            };

            let Some(plugin_id) = plugin_id else {
                return (
                    200,
                    Some(json!({
                        "jsonrpc": "2.0",
                        "id": rpc_id,
                        "error": {
                            "code": -32601,
                            "message": format!("Unknown MCP tool: {tool_name}")
                        }
                    })),
                );
            };

            let request_id = next_request_id("mcp");
            let (tx, rx) = oneshot::channel::<GatewayMcpCallResponse>();
            {
                let mut guard = inner.lock().unwrap();
                guard.pending_mcp.insert(request_id.clone(), tx);
            }

            let payload = GatewayMcpCallEventPayload {
                request_id: request_id.clone(),
                plugin_id,
                tool_name,
                arguments,
            };

            let emit_ok = app
                .get_webview_window("main")
                .map(|w| w.emit("plugin-gateway-mcp", payload).is_ok())
                .unwrap_or(false);

            if !emit_ok {
                let mut guard = inner.lock().unwrap();
                guard.pending_mcp.remove(&request_id);
                return (
                    200,
                    Some(json!({
                        "jsonrpc": "2.0",
                        "id": rpc_id,
                        "error": { "code": -32603, "message": "Main pet runtime unavailable" }
                    })),
                );
            }

            match tokio::time::timeout(Duration::from_secs(3), rx).await {
                Ok(Ok(res)) => (
                    200,
                    Some(json!({
                        "jsonrpc": "2.0",
                        "id": rpc_id,
                        "result": {
                            "content": res.content,
                            "isError": res.is_error.unwrap_or(false)
                        }
                    })),
                ),
                _ => {
                    let mut guard = inner.lock().unwrap();
                    guard.pending_mcp.remove(&request_id);
                    (
                        200,
                        Some(json!({
                            "jsonrpc": "2.0",
                            "id": rpc_id,
                            "error": { "code": -32603, "message": "Plugin MCP tool timed out" }
                        })),
                    )
                }
            }
        }
        _ => (
            200,
            Some(json!({
                "jsonrpc": "2.0",
                "id": rpc_id,
                "error": {
                    "code": -32601,
                    "message": format!("Method not found: {method}")
                }
            })),
        ),
    }
}

async fn handle_connection(
    mut stream: TcpStream,
    app: AppHandle,
    inner: Arc<Mutex<GatewayInner>>,
) {
    let req = match read_http_request(&mut stream).await {
        Ok(r) => r,
        Err((status, msg)) => {
            write_json(&mut stream, status, &json!({ "ok": false, "error": msg })).await;
            return;
        }
    };

    if req.method == "OPTIONS" {
        write_http_response(&mut stream, 204, b"", "text/plain").await;
        return;
    }

    let studio_req = matches!(
        req.path.as_str(),
        "/api/studio/import" | "/api/studio/equip" | "/api/vault/sync"
    );
    let studio_ready = app
        .try_state::<crate::PendingStudioImportsState>()
        .is_some_and(|state| state.ready.load(Ordering::Acquire));

    if req.path == "/health" && req.method == "GET" {
        let (port, routes, tools) = {
            let guard = inner.lock().unwrap();
            let routes: Vec<String> = guard
                .routes
                .iter()
                .map(|r| format!("/api/plugins/{}/{}", r.plugin_id, r.route))
                .collect();
            let tools: Vec<String> = guard
                .mcp_tools
                .iter()
                .filter_map(|t| t.spec.get("name").and_then(|v| v.as_str()).map(String::from))
                .collect();
            (guard.port, routes, tools)
        };
        write_json(
            &mut stream,
            if studio_ready { 200 } else { 503 },
            &json!({
                "ok": true,
                "app": "mofli-deskpet",
                "version": app.package_info().version.to_string(),
                "port": port,
                "ready": studio_ready,
                "studioImport": true,
                "studioEquip": true,
                "vaultSync": true,
                "routes": routes,
                "mcpTools": tools
            }),
        )
        .await;
        return;
    }

    if studio_req
        && req.method == "POST"
        && !studio_ready
        && req.origin.as_deref().is_none_or(crate::hosts::is_allowed_studio_origin)
    {
        write_json(
            &mut stream,
            503,
            &json!({ "ok": false, "error": "本地 Mofli 正在启动，请稍后重试。" }),
        )
        .await;
        return;
    }

    if req.path == "/api/studio/import" {
        if req.method != "POST" {
            write_json(
                &mut stream,
                405,
                &json!({ "ok": false, "error": "Studio import accepts POST JSON" }),
            )
            .await;
            return;
        }
        if let Some(ref orig) = req.origin {
            if !crate::hosts::is_allowed_studio_origin(orig) {
                write_json(
                    &mut stream,
                    403,
                    &json!({ "ok": false, "error": "来源站点未被授权导入桌宠" }),
                )
                .await;
                return;
            }
        }

        let body_val: Value = match serde_json::from_slice(&req.body) {
            Ok(v) => v,
            Err(e) => {
                write_json(
                    &mut stream,
                    400,
                    &json!({ "ok": false, "error": format!("无效的 JSON 数据: {e}") }),
                )
                .await;
                return;
            }
        };

        let bundle = body_val
            .get("bundle")
            .cloned()
            .unwrap_or_else(|| body_val.clone());
        let mode = body_val
            .get("mode")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .filter(|s| matches!(s.as_str(), "replace-main" | "add-buddy" | "save-preset"))
            .unwrap_or_else(|| "replace-main".to_string());
        let name = body_val
            .get("name")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());

        let request_id = next_request_id("studio");
        let (tx, rx) = oneshot::channel::<StudioImportResponse>();
        {
            let mut guard = inner.lock().unwrap();
            guard.pending_studio_import.insert(request_id.clone(), tx);
        }

        let payload = StudioImportEventPayload {
            request_id: request_id.clone(),
            bundle,
            mode,
            name,
        };

        let emit_ok = app
            .get_webview_window("main")
            .map(|w| w.emit("studio-import-creature", payload).is_ok())
            .unwrap_or(false);

        if !emit_ok {
            {
                let mut guard = inner.lock().unwrap();
                guard.pending_studio_import.remove(&request_id);
            }
            write_json(
                &mut stream,
                500,
                &json!({ "ok": false, "error": "本地桌宠主窗口尚未就绪" }),
            )
            .await;
            return;
        }

        match tokio::time::timeout(Duration::from_secs(4), rx).await {
            Ok(Ok(res)) => {
                let status = if res.ok { 200 } else { 400 };
                let val = serde_json::to_value(res).unwrap_or_else(|_| json!({ "ok": false }));
                write_json(&mut stream, status, &val).await;
            }
            _ => {
                {
                    let mut guard = inner.lock().unwrap();
                    guard.pending_studio_import.remove(&request_id);
                }
                write_json(
                    &mut stream,
                    504,
                    &json!({ "ok": false, "error": "本地桌宠导入响应超时" }),
                )
                .await;
            }
        }
        return;
    }

    if req.path == "/api/studio/equip" {
        if req.method != "POST" {
            write_json(
                &mut stream,
                405,
                &json!({ "ok": false, "error": "Studio equip accepts POST JSON" }),
            )
            .await;
            return;
        }
        if let Some(ref orig) = req.origin {
            if !crate::hosts::is_allowed_studio_origin(orig) {
                write_json(
                    &mut stream,
                    403,
                    &json!({ "ok": false, "error": "来源站点未被授权调用本地桌宠换装" }),
                )
                .await;
                return;
            }
        }

        let body_val: Value = match serde_json::from_slice(&req.body) {
            Ok(v) => v,
            Err(e) => {
                write_json(
                    &mut stream,
                    400,
                    &json!({ "ok": false, "error": format!("无效的 JSON 数据: {e}") }),
                )
                .await;
                return;
            }
        };

        let kind = body_val
            .get("kind")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .filter(|s| matches!(s.as_str(), "pet" | "accessory" | "prop" | "plugin"))
            .unwrap_or_default();
        if kind.is_empty() {
            write_json(
                &mut stream,
                400,
                &json!({ "ok": false, "error": "缺少有效的资源类型 (pet/accessory/prop/plugin)" }),
            )
            .await;
            return;
        }

        let title = body_val
            .get("title")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "云端资源".to_string());
        let payload_val = body_val.get("payload").cloned().unwrap_or(Value::Null);
        let mode = body_val
            .get("mode")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .filter(|s| matches!(s.as_str(), "replace-main" | "add-buddy" | "save-preset"))
            .unwrap_or_else(|| "replace-main".to_string());

        let request_id = next_request_id("equip");
        let (tx, rx) = oneshot::channel::<StudioEquipResponse>();
        {
            let mut guard = inner.lock().unwrap();
            guard.pending_studio_equip.insert(request_id.clone(), tx);
        }

        let event_payload = StudioEquipEventPayload {
            request_id: request_id.clone(),
            kind,
            title,
            payload: payload_val,
            mode,
        };

        let emit_ok = app
            .get_webview_window("main")
            .map(|w| w.emit("studio-equip-resource", event_payload).is_ok())
            .unwrap_or(false);

        if !emit_ok {
            {
                let mut guard = inner.lock().unwrap();
                guard.pending_studio_equip.remove(&request_id);
            }
            write_json(
                &mut stream,
                500,
                &json!({ "ok": false, "error": "本地桌宠主窗口尚未就绪" }),
            )
            .await;
            return;
        }

        match tokio::time::timeout(Duration::from_secs(6), rx).await {
            Ok(Ok(res)) => {
                let status = if res.ok { 200 } else { 400 };
                let val = serde_json::to_value(res).unwrap_or_else(|_| json!({ "ok": false }));
                write_json(&mut stream, status, &val).await;
            }
            _ => {
                {
                    let mut guard = inner.lock().unwrap();
                    guard.pending_studio_equip.remove(&request_id);
                }
                write_json(
                    &mut stream,
                    504,
                    &json!({ "ok": false, "error": "本地桌宠一键换装响应超时" }),
                )
                .await;
            }
        }
        return;
    }

    if req.path == "/api/vault/sync" {
        if req.method != "POST" {
            write_json(
                &mut stream,
                405,
                &json!({ "ok": false, "error": "Vault sync accepts POST JSON" }),
            )
            .await;
            return;
        }
        if let Some(ref orig) = req.origin {
            if !crate::hosts::is_allowed_studio_origin(orig) {
                write_json(
                    &mut stream,
                    403,
                    &json!({ "ok": false, "error": "来源站点未被授权同步云端仓库" }),
                )
                .await;
                return;
            }
        }

        let body_val: Value = match serde_json::from_slice(&req.body) {
            Ok(v) => v,
            Err(e) => {
                write_json(
                    &mut stream,
                    400,
                    &json!({ "ok": false, "error": format!("无效的 JSON 数据: {e}") }),
                )
                .await;
                return;
            }
        };

        let items = body_val
            .get("items")
            .cloned()
            .filter(|v| v.is_array())
            .unwrap_or_else(|| json!([]));

        let request_id = next_request_id("vault");
        let (tx, rx) = oneshot::channel::<VaultSyncResponse>();
        {
            let mut guard = inner.lock().unwrap();
            guard.pending_vault_sync.insert(request_id.clone(), tx);
        }

        let event_payload = VaultSyncEventPayload {
            request_id: request_id.clone(),
            items,
        };

        let emit_ok = app
            .get_webview_window("main")
            .map(|w| w.emit("vault-sync-items", event_payload).is_ok())
            .unwrap_or(false);

        if !emit_ok {
            {
                let mut guard = inner.lock().unwrap();
                guard.pending_vault_sync.remove(&request_id);
            }
            write_json(
                &mut stream,
                500,
                &json!({ "ok": false, "error": "本地桌宠主窗口尚未就绪" }),
            )
            .await;
            return;
        }

        match tokio::time::timeout(Duration::from_secs(10), rx).await {
            Ok(Ok(res)) => {
                let status = if res.ok { 200 } else { 400 };
                let val = serde_json::to_value(res).unwrap_or_else(|_| json!({ "ok": false }));
                write_json(&mut stream, status, &val).await;
            }
            _ => {
                {
                    let mut guard = inner.lock().unwrap();
                    guard.pending_vault_sync.remove(&request_id);
                }
                write_json(
                    &mut stream,
                    504,
                    &json!({ "ok": false, "error": "云端仓库同步响应超时" }),
                )
                .await;
            }
        }
        return;
    }

    if req.path == "/mcp" {
        if req.method != "POST" {
            write_json(
                &mut stream,
                405,
                &json!({ "ok": false, "error": "MCP endpoint accepts POST JSON-RPC 2.0" }),
            )
            .await;
            return;
        }
        let body_val: Value = match serde_json::from_slice(&req.body) {
            Ok(v) => v,
            Err(e) => {
                write_json(
                    &mut stream,
                    400,
                    &json!({
                        "jsonrpc": "2.0",
                        "id": Value::Null,
                        "error": { "code": -32700, "message": format!("Invalid JSON: {e}") }
                    }),
                )
                .await;
                return;
            }
        };
        let (status, maybe_json) = handle_mcp_request(&app, &inner, body_val).await;
        match maybe_json {
            Some(v) => write_json(&mut stream, status, &v).await,
            None => write_http_response(&mut stream, status, b"", "application/json").await,
        }
        return;
    }

    if let Some(rest) = req.path.strip_prefix("/api/plugins/") {
        let mut parts = rest.splitn(2, '/');
        let plugin_id = parts.next().unwrap_or("").trim().to_string();
        let route = parts
            .next()
            .unwrap_or("")
            .trim_start_matches('/')
            .trim_end_matches('/')
            .to_string();

        let matched = {
            let guard = inner.lock().unwrap();
            guard
                .routes
                .iter()
                .any(|r| r.plugin_id == plugin_id && r.route == route)
        };

        if !matched {
            write_json(
                &mut stream,
                404,
                &json!({ "ok": false, "error": format!("Route not registered: /api/plugins/{plugin_id}/{route}") }),
            )
            .await;
            return;
        }

        let body_val: Value = if req.body.is_empty() {
            json!({})
        } else {
            serde_json::from_slice(&req.body).unwrap_or_else(|_| {
                json!({ "rawText": String::from_utf8_lossy(&req.body).to_string() })
            })
        };

        let request_id = next_request_id("http");
        let (tx, rx) = oneshot::channel::<GatewayHttpResponse>();
        {
            let mut guard = inner.lock().unwrap();
            guard.pending_http.insert(request_id.clone(), tx);
        }

        let payload = GatewayHttpEventPayload {
            request_id: request_id.clone(),
            plugin_id,
            route,
            method: req.method,
            body: body_val,
            query: req.query,
        };

        let emit_ok = app
            .get_webview_window("main")
            .map(|w| w.emit("plugin-gateway-http", payload).is_ok())
            .unwrap_or(false);

        if !emit_ok {
            {
                let mut guard = inner.lock().unwrap();
                guard.pending_http.remove(&request_id);
            }
            write_json(
                &mut stream,
                500,
                &json!({ "ok": false, "error": "Main pet runtime unavailable" }),
            )
            .await;
            return;
        }

        match tokio::time::timeout(Duration::from_millis(2600), rx).await {
            Ok(Ok(res)) => {
                write_json(&mut stream, res.status.unwrap_or(200), &res.body).await;
            }
            _ => {
                {
                    let mut guard = inner.lock().unwrap();
                    guard.pending_http.remove(&request_id);
                }
                write_json(
                    &mut stream,
                    504,
                    &json!({ "ok": false, "error": "Plugin route timed out" }),
                )
                .await;
            }
        }
        return;
    }

    write_json(
        &mut stream,
        404,
        &json!({ "ok": false, "error": "Not found. Try GET /health, POST /mcp, or POST /api/plugins/<pluginId>/<route>" }),
    )
    .await;
}

async fn bind_loopback_listener() -> Result<(TcpListener, u16), String> {
    let mut last_err = String::from("端口绑定失败");
    for port in DEFAULT_PORT_START..=DEFAULT_PORT_END {
        match TcpListener::bind(("127.0.0.1", port)).await {
            Ok(listener) => return Ok((listener, port)),
            Err(e) => last_err = e.to_string(),
        }
    }
    Err(format!(
        "本地端口 {DEFAULT_PORT_START}-{DEFAULT_PORT_END} 均不可用: {last_err}"
    ))
}

#[tauri::command]
pub fn get_gateway_info(state: tauri::State<'_, GatewayState>) -> GatewayInfo {
    state.snapshot_info()
}

async fn start_listener_loop(app: AppHandle, inner: Arc<Mutex<GatewayInner>>) {
    match bind_loopback_listener().await {
        Ok((listener, port)) => {
            let (shutdown_tx, shutdown_rx) = watch::channel(false);
            {
                let mut guard = inner.lock().unwrap();
                if guard.running {
                    return;
                }
                guard.running = true;
                guard.port = port;
                guard.last_error = None;
                guard.shutdown_tx = Some(shutdown_tx);
            }

            let inner_clone = Arc::clone(&inner);
            let app_clone = app.clone();
            tauri::async_runtime::spawn(async move {
                loop {
                    if *shutdown_rx.borrow() {
                        break;
                    }
                    match tokio::time::timeout(Duration::from_millis(250), listener.accept()).await
                    {
                        Ok(Ok((stream, _addr))) => {
                            let app_h = app_clone.clone();
                            let inner_h = Arc::clone(&inner_clone);
                            tauri::async_runtime::spawn(async move {
                                handle_connection(stream, app_h, inner_h).await;
                            });
                        }
                        Ok(Err(_)) => {
                            tokio::time::sleep(Duration::from_millis(40)).await;
                        }
                        Err(_) => {
                            if shutdown_rx.has_changed().is_err() {
                                break;
                            }
                        }
                    }
                }
                if let Ok(mut guard) = inner_clone.lock() {
                    guard.running = false;
                }
            });
        }
        Err(err) => {
            let mut guard = inner.lock().unwrap();
            guard.running = false;
            guard.last_error = Some(err);
        }
    }
}

#[tauri::command]
pub async fn sync_gateway_registry(
    app: AppHandle,
    state: tauri::State<'_, GatewayState>,
    routes: Vec<RegisteredRoute>,
    mcp_tools: Vec<RegisteredMcpTool>,
) -> Result<GatewayInfo, String> {
    {
        let mut guard = state.inner.lock().unwrap();
        guard.routes = routes;
        guard.mcp_tools = mcp_tools;
    }

    // Keep loopback gateway running for built-in Studio Bridge (/health + /api/studio/import)
    state.ensure_started(app).await;
    Ok(state.snapshot_info())
}

#[tauri::command]
pub fn respond_studio_import(
    state: tauri::State<'_, GatewayState>,
    request_id: String,
    response: StudioImportResponse,
) -> Result<(), String> {
    let tx = {
        let mut guard = state.inner.lock().unwrap();
        guard.pending_studio_import.remove(&request_id)
    };
    if let Some(sender) = tx {
        let _ = sender.send(response);
    }
    Ok(())
}

#[tauri::command]
pub fn respond_studio_equip(
    state: tauri::State<'_, GatewayState>,
    request_id: String,
    response: StudioEquipResponse,
) -> Result<(), String> {
    let tx = {
        let mut guard = state.inner.lock().unwrap();
        guard.pending_studio_equip.remove(&request_id)
    };
    if let Some(sender) = tx {
        let _ = sender.send(response);
    }
    Ok(())
}

#[tauri::command]
pub fn respond_vault_sync(
    state: tauri::State<'_, GatewayState>,
    request_id: String,
    response: VaultSyncResponse,
) -> Result<(), String> {
    let tx = {
        let mut guard = state.inner.lock().unwrap();
        guard.pending_vault_sync.remove(&request_id)
    };
    if let Some(sender) = tx {
        let _ = sender.send(response);
    }
    Ok(())
}

#[tauri::command]
pub fn respond_gateway_http(
    state: tauri::State<'_, GatewayState>,
    request_id: String,
    response: GatewayHttpResponse,
) -> Result<(), String> {
    let tx = {
        let mut guard = state.inner.lock().unwrap();
        guard.pending_http.remove(&request_id)
    };
    if let Some(sender) = tx {
        let _ = sender.send(response);
    }
    Ok(())
}

#[tauri::command]
pub fn respond_gateway_mcp(
    state: tauri::State<'_, GatewayState>,
    request_id: String,
    response: GatewayMcpCallResponse,
) -> Result<(), String> {
    let tx = {
        let mut guard = state.inner.lock().unwrap();
        guard.pending_mcp.remove(&request_id)
    };
    if let Some(sender) = tx {
        let _ = sender.send(response);
    }
    Ok(())
}
