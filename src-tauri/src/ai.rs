//! Yapay zekâyla kategori simgesi (Faz 13, isteğe bağlı).
//!
//! Kullanıcı kendi Google AI Studio (Gemini) anahtarını girer. Anahtar veri klasörüne ya da
//! arayüze hiç girmez: işletim sisteminin kimlik deposunda (Windows Kimlik Bilgisi Yöneticisi,
//! macOS Anahtar Zinciri, Linux Secret Service) durur, isteği yalnız bu modül yapar. Gemini'ye
//! giden tek şey kullanıcının yazdığı kısa tariftir (ör. "elektrik"); para verisi gitmez.
//! Dönen metin güvenilmezdir: arayüz `iconSvg.ts` ile beyaz listeden yeniden kurar.

use serde_json::{Value, json};
use std::time::Duration;

const SERVICE: &str = "scrye";
const USER: &str = "gemini-api-key";
/// Ücretsiz kotası olan kararlı model önce; bulunamazsa (404) sıradaki denenir.
const MODELS: [&str; 2] = ["gemini-3.1-flash-lite", "gemini-3-flash-preview"];
const ENDPOINT: &str = "https://generativelanguage.googleapis.com/v1beta/models";

const INSTRUCTION: &str = "You design one minimal line icon for a personal finance app, in the \
style of Lucide icons. The user describes the subject, possibly in Turkish. First pick the single \
most recognisable concrete object for it (\"pizza\" -> a pizza slice with crust and toppings, \
\"elektrik\" -> a lightning bolt, \"kira\" -> a house), then draw its familiar silhouette, \
never an abstract shape. Reply with ONLY one SVG element and nothing else: \
<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\">...</svg>. Use only path, \
circle, ellipse, rect, line, polyline, polygon and g. Strokes only: no fill, no text, no \
transform, no style, no colors, no gradients. 2 to 8 shapes, coordinates within 2..22, \
simple and recognisable at 20 pixels.";

/// Az örnekli yönlendirme: tarif → beklenen biçimde SVG (elle çizildi, Lucide'den kopya değil).
const EXAMPLES: [(&str, &str); 3] = [
    (
        "kahve",
        r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M4 9h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 11h2a2 2 0 0 1 0 4h-2"/><path d="M8 3v3"/><path d="M12 3v3"/></svg>"#,
    ),
    (
        "market alışverişi",
        r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="9" cy="20" r="1.5"/><circle cx="17" cy="20" r="1.5"/><path d="M2 3h3l2.5 12h11l2-8H6.2"/></svg>"#,
    ),
    (
        "otobüs",
        r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="15" rx="2"/><path d="M4 11h16"/><path d="M7 18v3"/><path d="M17 18v3"/><circle cx="8" cy="14.5" r="1"/><circle cx="16" cy="14.5" r="1"/></svg>"#,
    ),
];

/// Örnekler kullanıcı/model sırasıyla, en sonda gerçek tarif.
fn contents(prompt: &str) -> Value {
    let mut turns: Vec<Value> = Vec::new();
    for (ask, svg) in EXAMPLES {
        turns.push(json!({ "role": "user", "parts": [{ "text": ask }] }));
        turns.push(json!({ "role": "model", "parts": [{ "text": svg }] }));
    }
    turns.push(json!({ "role": "user", "parts": [{ "text": prompt }] }));
    Value::Array(turns)
}

fn entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, USER).map_err(|e| format!("store:{e}"))
}

fn read_key() -> Result<Option<String>, String> {
    match entry()?.get_password() {
        Ok(k) => Ok(Some(k)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("store:{e}")),
    }
}

/// Anahtar kayıtlı mı (değeri arayüze dönmez).
#[tauri::command]
pub fn ai_key_status() -> Result<bool, String> {
    Ok(read_key()?.is_some())
}

#[tauri::command]
pub fn ai_key_set(key: String) -> Result<(), String> {
    let key = key.trim();
    if key.is_empty() || key.len() > 200 || key.chars().any(|c| c.is_whitespace()) {
        return Err("key_format".into());
    }
    entry()?.set_password(key).map_err(|e| format!("store:{e}"))
}

#[tauri::command]
pub fn ai_key_delete() -> Result<(), String> {
    match entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("store:{e}")),
    }
}

/// Lucide'den uygun hazır simge adları: modelin ham metni (ör. "pizza, slice, utensils").
/// Arayüz adları kendi Lucide listesiyle doğrular; bilinmeyen ad atılır. Hata kodları `ai_icon` gibi.
const NAMES_INSTRUCTION: &str = "You pick icons from the Lucide icon set (lucide.dev) for a \
personal finance app category. The user describes the category, possibly in Turkish. Reply \
with ONLY up to 5 existing Lucide icon names in kebab-case, best match first, separated by \
commas, nothing else. Prefer the literal object (\"pizza\" -> pizza), then close alternatives.";

#[tauri::command]
pub async fn ai_icon_names(prompt: String) -> Result<String, String> {
    let prompt = clean_prompt(prompt)?;
    let body = json!({
        "systemInstruction": { "parts": [{ "text": NAMES_INSTRUCTION }] },
        "contents": [{ "role": "user", "parts": [{ "text": prompt }] }],
        "generationConfig": { "temperature": 0.2, "maxOutputTokens": 1024 },
    });
    generate(&body).await
}

/// Tariften simge ister; modelin ham metnini döner (arayüz temizler). Hata kodları:
/// `key_missing`, `prompt`, `key_invalid`, `quota`, `network`, `empty`, `http:<durum>`.
#[tauri::command]
pub async fn ai_icon(prompt: String) -> Result<String, String> {
    let prompt = clean_prompt(prompt)?;
    let body = json!({
        "systemInstruction": { "parts": [{ "text": INSTRUCTION }] },
        "contents": contents(&prompt),
        // Arayüz aynı tarifi birkaç kez ister (aday seçimi): çeşitlilik için sıcaklık yüksek.
        "generationConfig": { "temperature": 0.9, "maxOutputTokens": 4096 },
    });
    generate(&body).await
}

fn clean_prompt(prompt: String) -> Result<String, String> {
    let prompt = prompt.trim().to_string();
    if prompt.is_empty() || prompt.chars().count() > 200 {
        return Err("prompt".into());
    }
    Ok(prompt)
}

/// Gemini'ye tek istek; model bulunamazsa (404) sıradakini dener.
async fn generate(body: &Value) -> Result<String, String> {
    let key = read_key()?.ok_or("key_missing")?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|_| "network")?;
    let mut last = String::from("network");
    for model in MODELS {
        let res = client
            .post(format!("{ENDPOINT}/{model}:generateContent"))
            .header("x-goog-api-key", &key)
            .json(body)
            .send()
            .await
            .map_err(|_| "network")?;
        let status = res.status().as_u16();
        match status {
            200 => {
                let v: Value = res.json().await.map_err(|_| "empty")?;
                return text_of(&v).ok_or_else(|| "empty".into());
            }
            404 => {
                last = format!("http:{status}");
                continue;
            }
            400 | 401 | 403 => {
                let text = res.text().await.unwrap_or_default();
                return Err(if text.contains("API_KEY") || status != 400 {
                    "key_invalid".into()
                } else {
                    format!("http:{status}")
                });
            }
            429 => return Err("quota".into()),
            _ => return Err(format!("http:{status}")),
        }
    }
    Err(last)
}

/// `candidates[0].content.parts[*].text` birleşimi.
fn text_of(v: &Value) -> Option<String> {
    let parts = v.pointer("/candidates/0/content/parts")?.as_array()?;
    let text: String = parts
        .iter()
        .filter_map(|p| p.get("text").and_then(Value::as_str))
        .collect();
    (!text.trim().is_empty()).then_some(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ornekler_sirayla_ve_tarif_en_sonda() {
        let c = contents("pizza");
        let a = c.as_array().unwrap();
        assert_eq!(a.len(), EXAMPLES.len() * 2 + 1);
        assert_eq!(a[1]["role"], "model");
        assert!(
            a[1]["parts"][0]["text"]
                .as_str()
                .unwrap()
                .starts_with("<svg")
        );
        assert_eq!(a.last().unwrap()["parts"][0]["text"], "pizza");
    }

    #[test]
    fn metin_parcalari_birlesir() {
        let v = json!({ "candidates": [{ "content": { "parts": [{ "text": "<svg>" }, { "text": "</svg>" }] } }] });
        assert_eq!(text_of(&v).as_deref(), Some("<svg></svg>"));
        assert_eq!(text_of(&json!({ "candidates": [] })), None);
        let empty = json!({ "candidates": [{ "content": { "parts": [{ "text": "  " }] } }] });
        assert_eq!(text_of(&empty), None);
    }
}
