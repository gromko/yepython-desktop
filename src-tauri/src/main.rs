#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod splash;

use std::sync::atomic::{AtomicBool, AtomicU8};
use std::sync::Arc;

fn main() {
    // Shared state between splash thread and Tauri
    let splash_close = Arc::new(AtomicBool::new(false));
    let splash_progress = Arc::new(AtomicU8::new(0));

    // Spawn splash screen in a separate thread
    let splash_close_clone = splash_close.clone();
    let splash_progress_clone = splash_progress.clone();
    let splash_thread = std::thread::spawn(move || {
        splash::run_splash(splash_close_clone, splash_progress_clone);
    });

    // Give splash a moment to appear
    std::thread::sleep(std::time::Duration::from_millis(100));

    // Set initial progress
    splash_progress.store(10, std::sync::atomic::Ordering::Relaxed);

    // Run Tauri (blocks until app closes)
    // The setup hook in lib.rs will show the window and signal splash to close
    yepython_desktop_lib::run_with_splash(splash_close, splash_progress);

    // Wait for splash thread to finish
    let _ = splash_thread.join();
}
