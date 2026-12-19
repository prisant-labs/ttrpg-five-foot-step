// Spike only. A Tauri 2 shell that serves the one-file editor from its own files.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::io::Write;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::OnceLock;
use std::time::Instant;
use tauri::webview::{NewWindowResponse, WebviewWindowBuilder};
use tauri::{Manager, WebviewUrl};
use tauri_plugin_deep_link::DeepLinkExt;

static START: OnceLock<Instant> = OnceLock::new();
static WINDOWS: AtomicU32 = AtomicU32::new(0);
const INIT: &str = include_str!("../../spike-shell/init.js");

fn log(line: &str) {
    println!("{line}");
    if let Ok(p) = std::env::var("SPIKE_LOG") {
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(p) {
            let _ = writeln!(f, "{line}");
        }
    }
}

#[tauri::command]
fn spike_log(line: String) {
    log(&line);
}

#[tauri::command]
fn spike_mode() -> Option<String> {
    std::env::var("SPIKE_TEST").ok()
}

#[tauri::command]
fn spike_ready(origin: String, href: String) -> u128 {
    let ms = START.get().map(|s| s.elapsed().as_millis()).unwrap_or(0);
    log(&format!("READY ms={ms} origin={origin} href={href}"));
    ms
}

#[tauri::command]
fn spike_report(app: tauri::AppHandle, json: String) {
    log(&format!("SPIKE_REPORT {json}"));
    app.exit(0);
}

fn deep_link_received(urls: Vec<String>) {
    log(&format!("DEEPLINK rust {urls:?}"));
}

fn main() {
    START.set(Instant::now()).ok();
    let mut builder = tauri::Builder::default();
    builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
        log(&format!("SINGLE_INSTANCE argv={argv:?}"));
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.set_focus();
        }
    }));
    builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![spike_log, spike_mode, spike_ready, spike_report])
        .setup(|app| {
            let handle = app.handle().clone();
            // The scheme is registered for this run only when SPIKE_REGISTER_SCHEME is set (Windows and Linux).
            #[cfg(any(windows, target_os = "linux"))]
            if std::env::var("SPIKE_REGISTER_SCHEME").is_ok() {
                app.deep_link().register_all()?;
                log("scheme registered (register_all)");
            }
            if let Ok(Some(urls)) = app.deep_link().get_current() {
                deep_link_received(urls.iter().map(|u| u.to_string()).collect());
            }
            app.deep_link().on_open_url(|ev| deep_link_received(ev.urls().iter().map(|u| u.to_string()).collect()));

            let h2 = handle.clone();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Spike shell")
                .inner_size(1280.0, 800.0)
                .initialization_script(INIT)
                .on_new_window(move |url, features| {
                    let n = WINDOWS.fetch_add(1, Ordering::SeqCst) + 1;
                    log(&format!("NEW_WINDOW {url}"));
                    let w = WebviewWindowBuilder::new(&h2, format!("child-{n}"), WebviewUrl::External("about:blank".parse().unwrap()))
                        .window_features(features)
                        .initialization_script(INIT)
                        .title("Spike shell: Bird's-eye")
                        .build()
                        .unwrap();
                    NewWindowResponse::Create { window: w }
                })
                .build()?;

            // Watchdog for test mode.
            if let Ok(mode) = std::env::var("SPIKE_TEST") {
                let h = handle.clone();
                let secs = if mode == "deeplink" { 45 } else { 90 };
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(secs));
                    log(&format!("SPIKE_TIMEOUT mode={mode}"));
                    h.exit(2);
                });
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running the shell");
}
