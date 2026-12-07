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

pub fn run() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "evolix=info".into()),
        )
        .init();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(AppState::default())
        .invoke_handler(cmd::handlers())
        .run(tauri::generate_context!())
        .expect("failed to run Evolix");
}
