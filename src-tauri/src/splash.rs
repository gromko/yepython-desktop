// Splash screen using minifb — shows logo and progress bar before WebView loads.
// This provides immediate visual feedback during WebView2 initialization on Windows.

use minifb::{Key, Window, WindowOptions};
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::Arc;

// Embed the logo directly in the binary
const LOGO_PNG: &[u8] = include_bytes!("../../web/logo.png");

const SPLASH_WIDTH: usize = 600;
const SPLASH_HEIGHT: usize = 400;

// Colors (0x00RRGGBB format for minifb)
const COLOR_BG: u32 = 0x00ffffff;      // White background
const COLOR_LOGO_BG: u32 = 0x00ffffff; // White behind logo
const COLOR_BAR_BG: u32 = 0x00e0e0e0;  // Light gray progress bar background
const COLOR_BAR_FG: u32 = 0x004a9eff;  // Blue progress bar fill
const COLOR_TEXT: u32 = 0x00333333;    // Dark gray text
const COLOR_BORDER: u32 = 0x00c8c8c8;  // Thin window border

/// Load a PNG image from bytes and return (width, height, RGB buffer)
fn load_png_from_bytes(bytes: &[u8]) -> Option<(usize, usize, Vec<u32>)> {
    let img = image::load_from_memory(bytes).ok()?;
    let rgba = img.to_rgba8();
    let (w, h) = rgba.dimensions();
    let mut buffer = Vec::with_capacity((w * h) as usize);
    for pixel in rgba.pixels() {
        // minifb uses 0x00RRGGBB (no alpha)
        // Blend with white background
        let alpha = pixel[3] as u32;
        let r = ((pixel[0] as u32 * alpha + 255 * (255 - alpha)) / 255) as u8;
        let g = ((pixel[1] as u32 * alpha + 255 * (255 - alpha)) / 255) as u8;
        let b = ((pixel[2] as u32 * alpha + 255 * (255 - alpha)) / 255) as u8;
        buffer.push(((r as u32) << 16) | ((g as u32) << 8) | (b as u32));
    }
    Some((w as usize, h as usize, buffer))
}

/// Draw a filled rectangle
fn fill_rect(buffer: &mut [u32], width: usize, height: usize, x: usize, y: usize, w: usize, h: usize, color: u32) {
    for dy in 0..h {
        for dx in 0..w {
            let px = x + dx;
            let py = y + dy;
            if px < width && py < height {
                buffer[py * width + px] = color;
            }
        }
    }
}

/// Draw the logo centered in the buffer
fn draw_logo(buffer: &mut [u32], width: usize, height: usize, logo_w: usize, logo_h: usize, logo_data: &[u32]) {
    let offset_x = (width - logo_w) / 2;
    let offset_y = 60; // Position near top
    for y in 0..logo_h {
        for x in 0..logo_w {
            let px = offset_x + x;
            let py = offset_y + y;
            if px < width && py < height {
                buffer[py * width + px] = logo_data[y * logo_w + x];
            }
        }
    }
}

/// Draw a simple text string (very basic 5x7 font for digits and few letters)
fn draw_text(buffer: &mut [u32], width: usize, height: usize, text: &str, start_x: usize, start_y: usize, color: u32) {
    // Simple 3x5 pixel font for digits 0-9 and %
    let char_width = 4;
    let spacing = 1;

    for (i, ch) in text.chars().enumerate() {
        let char_x = start_x + i * (char_width + spacing);
        let glyph = match ch {
            '0' => ["111", "101", "101", "101", "111"],
            '1' => ["010", "110", "010", "010", "111"],
            '2' => ["111", "001", "111", "100", "111"],
            '3' => ["111", "001", "111", "001", "111"],
            '4' => ["101", "101", "111", "001", "001"],
            '5' => ["111", "100", "111", "001", "111"],
            '6' => ["111", "100", "111", "101", "111"],
            '7' => ["111", "001", "010", "010", "010"],
            '8' => ["111", "101", "111", "101", "111"],
            '9' => ["111", "101", "111", "001", "111"],
            '%' => ["101", "001", "010", "100", "101"],
            ' ' => ["000", "000", "000", "000", "000"],
            _ => ["000", "000", "000", "000", "000"],
        };

        for (gy, row) in glyph.iter().enumerate() {
            for (gx, pixel) in row.chars().enumerate() {
                if pixel == '1' {
                    let px = char_x + gx;
                    let py = start_y + gy;
                    if px < width && py < height {
                        buffer[py * width + px] = color;
                    }
                }
            }
        }
    }
}

/// Main splash screen loop. Runs in the calling thread.
/// Returns when the close flag is set or the window is closed by the user.
pub fn run_splash(close_flag: Arc<AtomicBool>, progress: Arc<AtomicU8>) {
    // Load logo from embedded bytes
    let (logo_w, logo_h, logo_data) = match load_png_from_bytes(LOGO_PNG) {
        Some(data) => data,
        None => {
            eprintln!("Could not load embedded logo");
            return;
        }
    };

    // Scale logo down if too big (max 300px wide)
    let (disp_w, disp_h, disp_data) = if logo_w > 300 {
        let scale = 300.0 / logo_w as f32;
        let new_w = 300;
        let new_h = (logo_h as f32 * scale) as usize;
        let mut scaled = vec![COLOR_LOGO_BG; new_w * new_h];
        for y in 0..new_h {
            for x in 0..new_w {
                let src_x = (x as f32 / scale) as usize;
                let src_y = (y as f32 / scale) as usize;
                if src_x < logo_w && src_y < logo_h {
                    scaled[y * new_w + x] = logo_data[src_y * logo_w + src_x];
                }
            }
        }
        (new_w, new_h, scaled)
    } else {
        (logo_w, logo_h, logo_data)
    };

    let mut window = match Window::new(
        "ЄPython — завантаження",
        SPLASH_WIDTH,
        SPLASH_HEIGHT,
        WindowOptions {
            borderless: true,
            title: false,
            resize: false,
            ..Default::default()
        },
    ) {
        Ok(w) => w,
        Err(e) => {
            eprintln!("Could not create splash window: {}", e);
            return;
        }
    };

    window.set_target_fps(60);

    let mut buffer = vec![COLOR_BG; SPLASH_WIDTH * SPLASH_HEIGHT];

    while window.is_open() && !window.is_key_down(Key::Escape) && !close_flag.load(Ordering::Relaxed) {
        let progress_val = progress.load(Ordering::Relaxed);

        // Clear background
        for pixel in buffer.iter_mut() {
            *pixel = COLOR_BG;
        }

        // Draw logo background (white rounded rect effect)
        let logo_bg_w = disp_w + 40;
        let logo_bg_h = disp_h + 40;
        let logo_bg_x = (SPLASH_WIDTH - logo_bg_w) / 2;
        let logo_bg_y = 40;
        fill_rect(&mut buffer, SPLASH_WIDTH, SPLASH_HEIGHT, logo_bg_x, logo_bg_y, logo_bg_w, logo_bg_h, COLOR_LOGO_BG);

        // Draw logo
        draw_logo(&mut buffer, SPLASH_WIDTH, SPLASH_HEIGHT, disp_w, disp_h, &disp_data);

        // Draw app name below logo (simple text)
        // Note: minifb doesn't have built-in text rendering, so we skip text for now
        // The logo itself contains the app name

        // Draw progress bar background
        let bar_width = 400;
        let bar_height = 5;
        let bar_x = (SPLASH_WIDTH - bar_width) / 2;
        let bar_y = SPLASH_HEIGHT - 60;
        fill_rect(&mut buffer, SPLASH_WIDTH, SPLASH_HEIGHT, bar_x, bar_y, bar_width, bar_height, COLOR_BAR_BG);

        // Draw progress bar fill
        let fill_width = (bar_width * progress_val as usize) / 100;
        if fill_width > 0 {
            fill_rect(&mut buffer, SPLASH_WIDTH, SPLASH_HEIGHT, bar_x, bar_y, fill_width, bar_height, COLOR_BAR_FG);
        }

        // Draw progress percentage text
        let progress_text = format!("{}%", progress_val);
        let text_x = bar_x + bar_width / 2 - (progress_text.len() * 4) / 2;
        let text_y = bar_y - 12;
        draw_text(&mut buffer, SPLASH_WIDTH, SPLASH_HEIGHT, &progress_text, text_x, text_y, COLOR_TEXT);

        // Тонка рамка по периметру (вікно без системної рамки)
        fill_rect(&mut buffer, SPLASH_WIDTH, SPLASH_HEIGHT, 0, 0, SPLASH_WIDTH, 1, COLOR_BORDER);
        fill_rect(&mut buffer, SPLASH_WIDTH, SPLASH_HEIGHT, 0, SPLASH_HEIGHT - 1, SPLASH_WIDTH, 1, COLOR_BORDER);
        fill_rect(&mut buffer, SPLASH_WIDTH, SPLASH_HEIGHT, 0, 0, 1, SPLASH_HEIGHT, COLOR_BORDER);
        fill_rect(&mut buffer, SPLASH_WIDTH, SPLASH_HEIGHT, SPLASH_WIDTH - 1, 0, 1, SPLASH_HEIGHT, COLOR_BORDER);

        window.update_with_buffer(&buffer, SPLASH_WIDTH, SPLASH_HEIGHT).ok();
    }
}
