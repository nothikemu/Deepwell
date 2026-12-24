// Hide the console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod saves;

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            saves::save_read,
            saves::save_write,
            saves::save_slots,
            saves::save_remove,
            saves::save_export
        ])
        .run(tauri::generate_context!())
        .expect("the window could not open");
}
