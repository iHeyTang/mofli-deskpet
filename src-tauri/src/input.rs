use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter, Manager};

pub static HOOK_RUNNING: AtomicBool = AtomicBool::new(false);
pub static PRIVACY_SHIELD_ACTIVE: AtomicBool = AtomicBool::new(false);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrivacyShieldPayload {
    pub active: bool,
    pub reason: &'static str,
}

fn emit_privacy_shield(app: &AppHandle, active: bool, reason: &'static str) {
    let _ = app.emit("deskpet-privacy-shield", PrivacyShieldPayload { active, reason });
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum GlobalInputPayload {
    KeyDown {
        code: String,
        os: &'static str,
        keycode: u32,
    },
    KeyUp {
        code: String,
        os: &'static str,
        keycode: u32,
    },
    MouseMove {
        #[serde(rename = "screenX")]
        screen_x: f64,
        #[serde(rename = "screenY")]
        screen_y: f64,
        #[serde(rename = "relX")]
        rel_x: f64,
        #[serde(rename = "relY")]
        rel_y: f64,
        #[serde(rename = "cursorX")]
        cursor_x: f64,
        #[serde(rename = "cursorY")]
        cursor_y: f64,
    },
    MouseDown {
        button: &'static str,
    },
    MouseUp {
        button: &'static str,
    },
    MouseScroll {
        #[serde(rename = "deltaY")]
        delta_y: f64,
    },
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PermissionStatus {
    pub platform: &'static str,
    pub granted: bool,
    pub secure_input_active: bool,
    pub hook_running: bool,
    pub note: String,
}

fn compute_relative_gaze(
    app: &AppHandle,
    cursor_x: f64,
    cursor_y: f64,
    screen_w: f64,
    screen_h: f64,
) -> (f64, f64) {
    if let Some(win) = app.get_webview_window("main") {
        if let (Ok(pos), Ok(size)) = (win.outer_position(), win.outer_size()) {
            let scale = win.scale_factor().unwrap_or(1.0).max(0.5);
            let (extra_left, extra_right, extra_top) = crate::main_overlay_insets(app);
            let pet_x = pos.x as f64 / scale + extra_left;
            let pet_y = pos.y as f64 / scale + extra_top;
            let pet_w = (size.width as f64 / scale - extra_left - extra_right).max(80.0);
            let pet_h = (size.height as f64 / scale - extra_top).max(80.0);
            let cx = pet_x + pet_w * 0.5;
            let cy = pet_y + pet_h * 0.42;
            let radius_x = (screen_w * 0.35).max(260.0);
            let radius_y = (screen_h * 0.35).max(220.0);
            let rx = ((cursor_x - cx) / radius_x).clamp(-1.0, 1.0);
            let ry = ((cursor_y - cy) / radius_y).clamp(-1.0, 1.0);
            return (rx, ry);
        }
    }
    let rx = ((cursor_x / screen_w.max(1.0)) * 2.0 - 1.0).clamp(-1.0, 1.0);
    let ry = ((cursor_y / screen_h.max(1.0)) * 2.0 - 1.0).clamp(-1.0, 1.0);
    (rx, ry)
}

fn emit_input(app: &AppHandle, payload: GlobalInputPayload) {
    let _ = app.emit("deskpet-input", payload);
}

// ============================================================================
// macOS Implementation (CoreGraphics Listen-Only CGEventTap + Carbon SecureInput)
// ============================================================================
#[cfg(target_os = "macos")]
mod platform {
    use super::*;
    use std::ffi::c_void;
    use std::time::{Duration, Instant};

    #[repr(C)]
    #[derive(Copy, Clone)]
    struct CGPoint {
        x: f64,
        y: f64,
    }

    #[repr(C)]
    #[derive(Copy, Clone)]
    struct CGSize {
        width: f64,
        height: f64,
    }

    #[repr(C)]
    #[derive(Copy, Clone)]
    struct CGRect {
        origin: CGPoint,
        size: CGSize,
    }

    type CGEventTapProxy = *mut c_void;
    type CGEventRef = *mut c_void;
    type CFMachPortRef = *mut c_void;
    type CFRunLoopSourceRef = *mut c_void;
    type CFRunLoopRef = *mut c_void;

    type CGEventTapCallBack = extern "C" fn(
        proxy: CGEventTapProxy,
        event_type: u32,
        event: CGEventRef,
        user_info: *mut c_void,
    ) -> CGEventRef;

    const K_CG_HID_EVENT_TAP: u32 = 0;
    const K_CG_HEAD_INSERT_EVENT_TAP: u32 = 0;
    const K_CG_EVENT_TAP_OPTION_LISTEN_ONLY: u32 = 1;

    const K_CG_EVENT_LEFT_MOUSE_DOWN: u32 = 1;
    const K_CG_EVENT_LEFT_MOUSE_UP: u32 = 2;
    const K_CG_EVENT_RIGHT_MOUSE_DOWN: u32 = 3;
    const K_CG_EVENT_RIGHT_MOUSE_UP: u32 = 4;
    const K_CG_EVENT_MOUSE_MOVED: u32 = 5;
    const K_CG_EVENT_LEFT_MOUSE_DRAGGED: u32 = 6;
    const K_CG_EVENT_RIGHT_MOUSE_DRAGGED: u32 = 7;
    const K_CG_EVENT_KEY_DOWN: u32 = 10;
    const K_CG_EVENT_KEY_UP: u32 = 11;
    const K_CG_EVENT_FLAGS_CHANGED: u32 = 12;
    const K_CG_EVENT_SCROLL_WHEEL: u32 = 22;
    const K_CG_EVENT_TAP_DISABLED_BY_TIMEOUT: u32 = 0xFFFF_FFFE;
    const K_CG_EVENT_TAP_DISABLED_BY_USER_INPUT: u32 = 0xFFFF_FFFF;

    const K_CG_KEYBOARD_EVENT_KEYCODE: u32 = 9;
    const K_CG_SCROLL_WHEEL_DELTA_AXIS_1: u32 = 11;

    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" {
        fn CGPreflightListenEventAccess() -> bool;
        fn CGRequestListenEventAccess() -> bool;
        fn CGEventTapCreate(
            tap: u32,
            place: u32,
            options: u32,
            events_of_interest: u64,
            callback: CGEventTapCallBack,
            user_info: *mut c_void,
        ) -> CFMachPortRef;
        fn CGEventTapEnable(tap: CFMachPortRef, enable: bool);
        fn CGEventCreate(source: *const c_void) -> CGEventRef;
        fn CGEventGetIntegerValueField(event: CGEventRef, field: u32) -> i64;
        fn CGEventGetFlags(event: CGEventRef) -> u64;
        fn CGEventGetLocation(event: CGEventRef) -> CGPoint;
        fn CGMainDisplayID() -> u32;
        fn CGDisplayBounds(display: u32) -> CGRect;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        static kCFRunLoopCommonModes: *const c_void;
        fn CFMachPortCreateRunLoopSource(
            allocator: *const c_void,
            port: CFMachPortRef,
            order: isize,
        ) -> CFRunLoopSourceRef;
        fn CFRunLoopGetCurrent() -> CFRunLoopRef;
        fn CFRunLoopAddSource(
            rl: CFRunLoopRef,
            source: CFRunLoopSourceRef,
            mode: *const c_void,
        );
        fn CFRunLoopRun();
        fn CFRelease(cf: *const c_void);
    }

    #[link(name = "Carbon", kind = "framework")]
    extern "C" {
        fn IsSecureEventInputEnabled() -> u8;
    }

    struct TapState {
        app: AppHandle,
        tap: CFMachPortRef,
        last_move: Instant,
        last_flags: u64,
    }

    pub fn is_secure_input() -> bool {
        unsafe { IsSecureEventInputEnabled() != 0 }
    }

    pub fn permission_status() -> PermissionStatus {
        let granted = unsafe { CGPreflightListenEventAccess() };
        let secure = is_secure_input();
        let running = HOOK_RUNNING.load(Ordering::Relaxed);
        let note = if granted {
            if secure {
                "检测到密码 / 敏感输入，猫猫已捂住眼睛并暂停监听按键".to_string()
            } else {
                "已获得 macOS 输入监控权限（仅读取物理键位；密码框自动捂眼并停止监听）".to_string()
            }
        } else {
            "请在「系统设置 → 隐私与安全性 → 输入监控」中勾选本应用，以响应全局按键".to_string()
        };
        PermissionStatus {
            platform: "macos",
            granted,
            secure_input_active: secure,
            hook_running: running,
            note,
        }
    }

    pub fn request_permission() -> bool {
        unsafe { CGRequestListenEventAccess() }
    }

    pub fn open_settings() {
        let _ = std::process::Command::new("open")
            .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent")
            .spawn();
    }

    fn modifier_flag_mask(keycode: u32) -> u64 {
        match keycode {
            56 | 60 => 0x0002_0000, // Shift
            59 | 62 => 0x0004_0000, // Control
            58 | 61 => 0x0008_0000, // Option
            55 | 54 => 0x0010_0000, // Command
            57 => 0x0001_0000,      // CapsLock
            _ => 0,
        }
    }

    fn emit_cursor_location(app: &AppHandle, loc: CGPoint) {
        let bounds = unsafe { CGDisplayBounds(CGMainDisplayID()) };
        let w = bounds.size.width.max(1.0);
        let h = bounds.size.height.max(1.0);
        let screen_x = (((loc.x - bounds.origin.x) / w) * 2.0 - 1.0).clamp(-1.0, 1.0);
        let screen_y = (((loc.y - bounds.origin.y) / h) * 2.0 - 1.0).clamp(-1.0, 1.0);
        let (rel_x, rel_y) = compute_relative_gaze(app, loc.x, loc.y, w, h);
        emit_input(
            app,
            GlobalInputPayload::MouseMove {
                screen_x,
                screen_y,
                rel_x,
                rel_y,
                cursor_x: loc.x,
                cursor_y: loc.y,
            },
        );
    }

    extern "C" fn tap_callback(
        _proxy: CGEventTapProxy,
        event_type: u32,
        event: CGEventRef,
        user_info: *mut c_void,
    ) -> CGEventRef {
        if user_info.is_null() {
            return event;
        }
        let state = unsafe { &mut *(user_info as *mut TapState) };

        if event_type == K_CG_EVENT_TAP_DISABLED_BY_TIMEOUT
            || event_type == K_CG_EVENT_TAP_DISABLED_BY_USER_INPUT
        {
            if !state.tap.is_null() {
                unsafe { CGEventTapEnable(state.tap, true) };
            }
            return event;
        }

        match event_type {
            K_CG_EVENT_KEY_DOWN => {
                if !is_secure_input() {
                    let keycode =
                        unsafe { CGEventGetIntegerValueField(event, K_CG_KEYBOARD_EVENT_KEYCODE) }
                            as u32;
                    emit_input(
                        &state.app,
                        GlobalInputPayload::KeyDown {
                            code: format!("MacKey{keycode}"),
                            os: "macos",
                            keycode,
                        },
                    );
                }
            }
            K_CG_EVENT_KEY_UP => {
                if !is_secure_input() {
                    let keycode =
                        unsafe { CGEventGetIntegerValueField(event, K_CG_KEYBOARD_EVENT_KEYCODE) }
                            as u32;
                    emit_input(
                        &state.app,
                        GlobalInputPayload::KeyUp {
                            code: format!("MacKey{keycode}"),
                            os: "macos",
                            keycode,
                        },
                    );
                }
            }
            K_CG_EVENT_FLAGS_CHANGED => {
                if !is_secure_input() {
                    let keycode =
                        unsafe { CGEventGetIntegerValueField(event, K_CG_KEYBOARD_EVENT_KEYCODE) }
                            as u32;
                    let flags = unsafe { CGEventGetFlags(event) };
                    let mask = modifier_flag_mask(keycode);
                    if mask != 0 {
                        let is_down = (flags & mask) != 0;
                        let was_down = (state.last_flags & mask) != 0;
                        if is_down != was_down {
                            emit_input(
                                &state.app,
                                if is_down {
                                    GlobalInputPayload::KeyDown {
                                        code: format!("MacMod{keycode}"),
                                        os: "macos",
                                        keycode,
                                    }
                                } else {
                                    GlobalInputPayload::KeyUp {
                                        code: format!("MacMod{keycode}"),
                                        os: "macos",
                                        keycode,
                                    }
                                },
                            );
                        }
                    }
                    state.last_flags = flags;
                }
            }
            K_CG_EVENT_MOUSE_MOVED
            | K_CG_EVENT_LEFT_MOUSE_DRAGGED
            | K_CG_EVENT_RIGHT_MOUSE_DRAGGED => {
                if state.last_move.elapsed() >= Duration::from_millis(16) {
                    state.last_move = Instant::now();
                    let loc = unsafe { CGEventGetLocation(event) };
                    emit_cursor_location(&state.app, loc);
                }
            }
            K_CG_EVENT_LEFT_MOUSE_DOWN => {
                emit_input(&state.app, GlobalInputPayload::MouseDown { button: "left" });
            }
            K_CG_EVENT_LEFT_MOUSE_UP => {
                emit_input(&state.app, GlobalInputPayload::MouseUp { button: "left" });
            }
            K_CG_EVENT_RIGHT_MOUSE_DOWN => {
                emit_input(&state.app, GlobalInputPayload::MouseDown { button: "right" });
            }
            K_CG_EVENT_RIGHT_MOUSE_UP => {
                emit_input(&state.app, GlobalInputPayload::MouseUp { button: "right" });
            }
            K_CG_EVENT_SCROLL_WHEEL => {
                let delta =
                    unsafe { CGEventGetIntegerValueField(event, K_CG_SCROLL_WHEEL_DELTA_AXIS_1) }
                        as f64;
                if delta.abs() > 0.0 {
                    emit_input(
                        &state.app,
                        GlobalInputPayload::MouseScroll { delta_y: delta },
                    );
                }
            }
            _ => {}
        }

        event
    }

    pub fn spawn_listener(app: AppHandle) {
        // Lightweight macOS Secure Event Input watcher (~5.5Hz): detects password fields,
        // sudo prompts, 1Password, Keychain, etc. immediately so the cat covers its eyes
        // and keyboard listening halts completely until sensitive input ends.
        let privacy_app = app.clone();
        std::thread::Builder::new()
            .name("mofli-macos-privacy".into())
            .spawn(move || {
                let mut last = false;
                loop {
                    let active = is_secure_input();
                    if active != last {
                        last = active;
                        PRIVACY_SHIELD_ACTIVE.store(active, Ordering::Relaxed);
                        emit_privacy_shield(
                            &privacy_app,
                            active,
                            if active { "secure_input" } else { "normal" },
                        );
                    }
                    std::thread::sleep(Duration::from_millis(180));
                }
            })
            .ok();

        std::thread::Builder::new()
            .name("mofli-macos-input".into())
            .spawn(move || {
                let mask: u64 = (1 << K_CG_EVENT_KEY_DOWN)
                    | (1 << K_CG_EVENT_KEY_UP)
                    | (1 << K_CG_EVENT_FLAGS_CHANGED)
                    | (1 << K_CG_EVENT_MOUSE_MOVED)
                    | (1 << K_CG_EVENT_LEFT_MOUSE_DOWN)
                    | (1 << K_CG_EVENT_LEFT_MOUSE_UP)
                    | (1 << K_CG_EVENT_RIGHT_MOUSE_DOWN)
                    | (1 << K_CG_EVENT_RIGHT_MOUSE_UP)
                    | (1 << K_CG_EVENT_LEFT_MOUSE_DRAGGED)
                    | (1 << K_CG_EVENT_RIGHT_MOUSE_DRAGGED)
                    | (1 << K_CG_EVENT_SCROLL_WHEEL);

                let mut last_poll_pos: Option<(f64, f64)> = None;
                let mut retry_counter = 0u32;

                loop {
                    let state_box = Box::new(TapState {
                        app: app.clone(),
                        tap: std::ptr::null_mut(),
                        last_move: Instant::now(),
                        last_flags: 0,
                    });
                    let state_ptr = Box::into_raw(state_box);

                    let tap = unsafe {
                        CGEventTapCreate(
                            K_CG_HID_EVENT_TAP,
                            K_CG_HEAD_INSERT_EVENT_TAP,
                            K_CG_EVENT_TAP_OPTION_LISTEN_ONLY,
                            mask,
                            tap_callback,
                            state_ptr as *mut c_void,
                        )
                    };

                    if !tap.is_null() {
                        unsafe {
                            (*state_ptr).tap = tap;
                            let source = CFMachPortCreateRunLoopSource(std::ptr::null(), tap, 0);
                            if !source.is_null() {
                                let rl = CFRunLoopGetCurrent();
                                CFRunLoopAddSource(rl, source, kCFRunLoopCommonModes);
                                CGEventTapEnable(tap, true);
                                HOOK_RUNNING.store(true, Ordering::Relaxed);
                                CFRunLoopRun();
                                CFRelease(source as *const c_void);
                            }
                            CFRelease(tap as *const c_void);
                            drop(Box::from_raw(state_ptr));
                        }
                        HOOK_RUNNING.store(false, Ordering::Relaxed);
                    } else {
                        unsafe { drop(Box::from_raw(state_ptr)) };
                        HOOK_RUNNING.store(false, Ordering::Relaxed);

                        // Even before Input Monitoring is granted, gently poll cursor position
                        // at ~25Hz so the fluffy cat immediately follows your mouse on first launch!
                        for _ in 0..45 {
                            unsafe {
                                let ev = CGEventCreate(std::ptr::null());
                                if !ev.is_null() {
                                    let loc = CGEventGetLocation(ev);
                                    CFRelease(ev as *const c_void);
                                    let changed = match last_poll_pos {
                                        Some((px, py)) => {
                                            (loc.x - px).abs() > 1.0 || (loc.y - py).abs() > 1.0
                                        }
                                        None => true,
                                    };
                                    if changed {
                                        last_poll_pos = Some((loc.x, loc.y));
                                        emit_cursor_location(&app, loc);
                                    }
                                }
                            }
                            std::thread::sleep(Duration::from_millis(40));
                            retry_counter = retry_counter.wrapping_add(1);
                            if retry_counter % 45 == 0
                                && unsafe { CGPreflightListenEventAccess() }
                            {
                                break;
                            }
                        }
                    }
                }
            })
            .ok();
    }
}

// ============================================================================
// Windows Implementation (Win32 Low-Level Hooks WH_KEYBOARD_LL + WH_MOUSE_LL)
// ============================================================================
#[cfg(target_os = "windows")]
mod platform {
    use super::*;
    use std::sync::Mutex;
    use std::time::{Duration, Instant};
    use windows_sys::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CallNextHookEx, DispatchMessageW, GetClassNameW, GetForegroundWindow, GetGUIThreadInfo,
        GetMessageW, GetSystemMetrics, GetWindowLongW, GetWindowTextW, GetWindowThreadProcessId,
        SendMessageTimeoutW, SetWindowsHookExW, TranslateMessage, UnhookWindowsHookEx,
        ES_PASSWORD, GUITHREADINFO, GWL_STYLE, KBDLLHOOKSTRUCT, MSG, MSLLHOOKSTRUCT,
        SMTO_ABORTIFHUNG, SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN,
        SM_YVIRTUALSCREEN, WH_KEYBOARD_LL, WH_MOUSE_LL, WM_KEYDOWN, WM_KEYUP, WM_LBUTTONDOWN,
        WM_LBUTTONUP, WM_MOUSEMOVE, WM_MOUSEWHEEL, WM_RBUTTONDOWN, WM_RBUTTONUP, WM_SYSKEYDOWN,
        WM_SYSKEYUP,
    };

    const EM_GETPASSWORDCHAR: u32 = 0x00D2;

    static APP_HANDLE: Mutex<Option<AppHandle>> = Mutex::new(None);
    static LAST_MOVE: Mutex<Option<Instant>> = Mutex::new(None);

    unsafe fn read_window_text(hwnd: windows_sys::Win32::Foundation::HWND) -> String {
        let mut buf = [0u16; 256];
        let len = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
        if len > 0 {
            String::from_utf16_lossy(&buf[..len as usize])
        } else {
            String::new()
        }
    }

    unsafe fn read_window_class(hwnd: windows_sys::Win32::Foundation::HWND) -> String {
        let mut buf = [0u16; 128];
        let len = GetClassNameW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
        if len > 0 {
            String::from_utf16_lossy(&buf[..len as usize])
        } else {
            String::new()
        }
    }

    fn is_sensitive_window_text(title_lower: &str, class_lower: &str) -> bool {
        if class_lower.contains("credential") {
            return true;
        }
        const KEYWORDS: &[&str] = &[
            "1password",
            "bitwarden",
            "keepass",
            "enpass",
            "dashlane",
            "lastpass",
            "credential",
            "windows security",
            "windows 安全",
            "输入密码",
            "密码",
            "口令",
            "passkey",
            "unlock vault",
            "解锁密码",
            "password",
        ];
        KEYWORDS.iter().any(|k| title_lower.contains(k))
    }

    unsafe fn detect_windows_sensitive_input() -> bool {
        let fg = GetForegroundWindow();
        if fg.is_null() {
            return false;
        }

        // 1. Check focused control's Win32 password style / password mask char
        let mut pid: u32 = 0;
        let tid = GetWindowThreadProcessId(fg, &mut pid);
        if tid != 0 {
            let mut gti: GUITHREADINFO = std::mem::zeroed();
            gti.cbSize = std::mem::size_of::<GUITHREADINFO>() as u32;
            if GetGUIThreadInfo(tid, &mut gti) != 0 && !gti.hwndFocus.is_null() {
                let style = GetWindowLongW(gti.hwndFocus, GWL_STYLE);
                if (style & ES_PASSWORD) != 0 {
                    return true;
                }
                let mut pw_char: usize = 0;
                let ok = SendMessageTimeoutW(
                    gti.hwndFocus,
                    EM_GETPASSWORDCHAR,
                    0,
                    0,
                    SMTO_ABORTIFHUNG,
                    35,
                    &mut pw_char,
                );
                if ok != 0 && pw_char != 0 {
                    return true;
                }
            }
        }

        // 2. Check foreground window title & class for password managers / Windows Security / password dialogs
        let title_lower = read_window_text(fg).to_lowercase();
        let class_lower = read_window_class(fg).to_lowercase();
        is_sensitive_window_text(&title_lower, &class_lower)
    }

    pub fn permission_status() -> PermissionStatus {
        let secure = PRIVACY_SHIELD_ACTIVE.load(Ordering::Relaxed);
        PermissionStatus {
            platform: "windows",
            granted: true,
            secure_input_active: secure,
            hook_running: HOOK_RUNNING.load(Ordering::Relaxed),
            note: if secure {
                "检测到密码 / 敏感输入，猫猫已捂住眼睛并暂停监听按键".to_string()
            } else {
                "Windows 全局键鼠响应已开启（仅读取虚拟键码；遇到密码框自动捂眼并停止监听）"
                    .to_string()
            },
        }
    }

    pub fn request_permission() -> bool {
        true
    }

    pub fn open_settings() {}

    unsafe extern "system" fn keyboard_proc(
        code: i32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        if code >= 0 && lparam != 0 && !PRIVACY_SHIELD_ACTIVE.load(Ordering::Relaxed) {
            let kb = &*(lparam as *const KBDLLHOOKSTRUCT);
            let msg = wparam as u32;
            if let Ok(guard) = APP_HANDLE.lock() {
                if let Some(app) = guard.as_ref() {
                    if msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN {
                        emit_input(
                            app,
                            GlobalInputPayload::KeyDown {
                                code: format!("WinVK{}", kb.vkCode),
                                os: "windows",
                                keycode: kb.vkCode,
                            },
                        );
                    } else if msg == WM_KEYUP || msg == WM_SYSKEYUP {
                        emit_input(
                            app,
                            GlobalInputPayload::KeyUp {
                                code: format!("WinVK{}", kb.vkCode),
                                os: "windows",
                                keycode: kb.vkCode,
                            },
                        );
                    }
                }
            }
        }
        CallNextHookEx(std::ptr::null_mut(), code, wparam, lparam)
    }

    unsafe extern "system" fn mouse_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if code >= 0 && lparam != 0 {
            let ms = &*(lparam as *const MSLLHOOKSTRUCT);
            let msg = wparam as u32;
            if let Ok(guard) = APP_HANDLE.lock() {
                if let Some(app) = guard.as_ref() {
                    match msg {
                        WM_MOUSEMOVE => {
                            let should_emit = LAST_MOVE
                                .lock()
                                .map(|mut lm| {
                                    let ok = lm
                                        .map(|t| t.elapsed() >= Duration::from_millis(16))
                                        .unwrap_or(true);
                                    if ok {
                                        *lm = Some(Instant::now());
                                    }
                                    ok
                                })
                                .unwrap_or(true);
                            if should_emit {
                                let vx = GetSystemMetrics(SM_XVIRTUALSCREEN) as f64;
                                let vy = GetSystemMetrics(SM_YVIRTUALSCREEN) as f64;
                                let vw = (GetSystemMetrics(SM_CXVIRTUALSCREEN) as f64).max(1.0);
                                let vh = (GetSystemMetrics(SM_CYVIRTUALSCREEN) as f64).max(1.0);
                                let sx = (((ms.pt.x as f64 - vx) / vw) * 2.0 - 1.0).clamp(-1.0, 1.0);
                                let sy = (((ms.pt.y as f64 - vy) / vh) * 2.0 - 1.0).clamp(-1.0, 1.0);
                                let scale = app
                                    .get_webview_window("main")
                                    .and_then(|w| w.scale_factor().ok())
                                    .unwrap_or(1.0)
                                    .max(0.5);
                                let logical_cx = ms.pt.x as f64 / scale;
                                let logical_cy = ms.pt.y as f64 / scale;
                                let (rx, ry) =
                                    compute_relative_gaze(app, logical_cx, logical_cy, vw / scale, vh / scale);
                                emit_input(
                                    app,
                                    GlobalInputPayload::MouseMove {
                                        screen_x: sx,
                                        screen_y: sy,
                                        rel_x: rx,
                                        rel_y: ry,
                                        cursor_x: logical_cx,
                                        cursor_y: logical_cy,
                                    },
                                );
                            }
                        }
                        WM_LBUTTONDOWN => {
                            emit_input(app, GlobalInputPayload::MouseDown { button: "left" });
                        }
                        WM_LBUTTONUP => {
                            emit_input(app, GlobalInputPayload::MouseUp { button: "left" });
                        }
                        WM_RBUTTONDOWN => {
                            emit_input(app, GlobalInputPayload::MouseDown { button: "right" });
                        }
                        WM_RBUTTONUP => {
                            emit_input(app, GlobalInputPayload::MouseUp { button: "right" });
                        }
                        WM_MOUSEWHEEL => {
                            let delta = ((ms.mouseData >> 16) as i16) as f64 / 120.0;
                            emit_input(app, GlobalInputPayload::MouseScroll { delta_y: delta });
                        }
                        _ => {}
                    }
                }
            }
        }
        CallNextHookEx(std::ptr::null_mut(), code, wparam, lparam)
    }

    pub fn spawn_listener(app: AppHandle) {
        let privacy_app = app.clone();
        std::thread::Builder::new()
            .name("mofli-win-privacy".into())
            .spawn(move || {
                let mut last = false;
                loop {
                    let active = unsafe { detect_windows_sensitive_input() };
                    if active != last {
                        last = active;
                        PRIVACY_SHIELD_ACTIVE.store(active, Ordering::Relaxed);
                        emit_privacy_shield(
                            &privacy_app,
                            active,
                            if active { "secure_input" } else { "normal" },
                        );
                    }
                    std::thread::sleep(Duration::from_millis(220));
                }
            })
            .ok();

        if let Ok(mut slot) = APP_HANDLE.lock() {
            *slot = Some(app);
        }
        std::thread::Builder::new()
            .name("mofli-win-input".into())
            .spawn(|| unsafe {
                let hmod = GetModuleHandleW(std::ptr::null());
                let kb_hook = SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard_proc), hmod, 0);
                let ms_hook = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_proc), hmod, 0);
                HOOK_RUNNING.store(!kb_hook.is_null() || !ms_hook.is_null(), Ordering::Relaxed);

                let mut msg: MSG = std::mem::zeroed();
                while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {
                    TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }

                if !kb_hook.is_null() {
                    UnhookWindowsHookEx(kb_hook);
                }
                if !ms_hook.is_null() {
                    UnhookWindowsHookEx(ms_hook);
                }
                HOOK_RUNNING.store(false, Ordering::Relaxed);
            })
            .ok();
    }
}

// ============================================================================
// Fallback for other OSes (Linux etc.)
// ============================================================================
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
mod platform {
    use super::*;

    pub fn permission_status() -> PermissionStatus {
        PermissionStatus {
            platform: "web",
            granted: false,
            secure_input_active: false,
            hook_running: false,
            note: "当前系统暂未启用原生全局监听，仅支持窗口内交互".to_string(),
        }
    }

    pub fn request_permission() -> bool {
        false
    }

    pub fn open_settings() {}

    pub fn spawn_listener(_app: AppHandle) {}
}

pub fn permission_status() -> PermissionStatus {
    platform::permission_status()
}

pub fn request_permission() -> bool {
    platform::request_permission()
}

pub fn open_settings() {
    platform::open_settings();
}

pub fn spawn_listener(app: AppHandle) {
    platform::spawn_listener(app);
}
