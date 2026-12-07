mod askpass;
#[cfg(test)]
mod bench;
mod cmd;
mod diff;
mod error;
mod find;
mod git;
mod model;
mod recent;
mod state;
mod term;
mod watch;

use state::AppState;
use tauri::{Emitter, Manager};

/// Askpass helper mode (see `askpass.rs`); `None` in a normal launch.
pub fn askpass_helper() -> Option<i32> {
    askpass::helper()
}

pub fn run() {
    let started = std::time::Instant::now();
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "evolix=info".into()),
        )
        .init();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .on_page_load(move |_, page| match page.event() {
            tauri::webview::PageLoadEvent::Started => {
                tracing::debug!("page load started {:?} after start", started.elapsed())
            }
            tauri::webview::PageLoadEvent::Finished => {
                tracing::info!("page loaded {:?} after start", started.elapsed())
            }
        })
        .manage(AppState::default())
        .setup(move |app| {
            tracing::debug!("setup {:?} after start", started.elapsed());
            let handle = app.handle().clone();
            let ask = askpass::serve(move |a| {
                let _ = handle.emit(askpass::EVENT, a);
            })?;
            app.manage(ask);
            Ok(())
        })
        .invoke_handler(cmd::handlers())
        .run(tauri::generate_context!())
        .expect("failed to run Evolix");
}
