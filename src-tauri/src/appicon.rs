//! Embed the five 256 px window icons from `icons/temalar/`.
//! The executable, shortcuts, and installer use the default `gece` icon.

use tauri::{WebviewWindow, image::Image};

fn bytes_for(theme: &str) -> Option<&'static [u8]> {
    match theme {
        "gece" => Some(include_bytes!("../icons/temalar/gece.png")),
        "gun" => Some(include_bytes!("../icons/temalar/gun.png")),
        "limon" => Some(include_bytes!("../icons/temalar/limon.png")),
        "deniz" => Some(include_bytes!("../icons/temalar/deniz.png")),
        "alacakaranlik" => Some(include_bytes!("../icons/temalar/alacakaranlik.png")),
        _ => None,
    }
}

/// Sets the calling window's icon. Returns an error for unknown themes.
#[tauri::command]
pub fn app_icon_set(window: WebviewWindow, theme: String) -> Result<(), String> {
    let bytes = bytes_for(&theme).ok_or_else(|| format!("Bilinmeyen tema: {theme}"))?;
    let image = Image::from_bytes(bytes).map_err(|e| e.to_string())?;
    window.set_icon(image).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_theme_has_a_decodable_png() {
        for theme in ["gece", "gun", "limon", "deniz", "alacakaranlik"] {
            let bytes = bytes_for(theme).expect(theme);
            assert!(Image::from_bytes(bytes).is_ok(), "{theme} çözülemedi");
        }
        assert!(bytes_for("lacivert").is_none());
    }
}
