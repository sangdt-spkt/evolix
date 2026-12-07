// Hide the console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // Started by git / ssh as the askpass program: answer and exit.
    if let Some(code) = evolix_lib::askpass_helper() {
        std::process::exit(code);
    }
    evolix_lib::run()
}
