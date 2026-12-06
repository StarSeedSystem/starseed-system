//! (PENA1) Latido del banco de llamadas para mantener el sondeo vivo cuando la ventana está en otro escritorio.
//! Solo macOS lanza el hilo; en los demás sistemas el comando devuelve «sin-soporte».

use serde::Serialize;
use serde_json::json;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, Webview};

/// Período del latido en milisegundos (20 s).
pub const PERIODO_MS: u64 = 20_000;

/// Comprueba si ha pasado el período para emitir un nuevo latido.
/// Devuelve `true` si `ahora_ms - ultimo_ms >= periodo_ms`.
/// Si el reloj retrocede (`ahora_ms < ultimo_ms`), devuelve `false`.
pub fn toca_latido(ultimo_ms: u64, ahora_ms: u64, periodo_ms: u64) -> bool {
    if ahora_ms < ultimo_ms {
        return false;
    }
    ahora_ms.saturating_sub(ultimo_ms) >= periodo_ms
}

/// Estado global del hilo de latido (solo macOS).
#[cfg(target_os = "macos")]
static LATIDO_ACTIVO: OnceLock<AtomicBool> = OnceLock::new();
#[cfg(target_os = "macos")]
static LATIDO_HANDLE: OnceLock<Mutex<Option<thread::JoinHandle<()>>>> = OnceLock::new();

/// Tiempo de pared actual en milisegundos desde epoch.
fn ahora_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Guarda de página: la llamada debe venir de la ventana principal de StarSeed OS.
fn exigir_pagina(app: &AppHandle, webview: &Webview) -> Result<(), String> {
    if !crate::nativa::es_starseed_os(app) || webview.label() != "main" {
        return Err("no-aplica".into());
    }
    Ok(())
}

/// Comando: activa o desactiva el hilo de latido del banco de llamadas.
/// Solo en macOS arranca/para el hilo; en otros sistemas devuelve `{"ok": false, "motivo": "sin-soporte"}`.
#[tauri::command]
pub fn banco_latido_activar(
    app: AppHandle,
    webview: Webview,
    activo: bool,
) -> Result<serde_json::Value, String> {
    exigir_pagina(&app, &webview)?;

    #[cfg(target_os = "macos")]
    {
        let activo_flag = LATIDO_ACTIVO.get_or_init(|| AtomicBool::new(false));
        let handle_mutex = LATIDO_HANDLE.get_or_init(|| Mutex::new(None));

        if activo {
            // Si ya está activo, no hacer nada (idempotente).
            if activo_flag.load(Ordering::SeqCst) {
                return Ok(json!({ "ok": true, "ya_activo": true }));
            }
            activo_flag.store(true, Ordering::SeqCst);

            let app_clone = app.clone();
            let handle = thread::Builder::new()
                .name("starseed-banco-latido".into())
                .spawn(move || {
                    let mut ultimo = ahora_ms();
                    while LATIDO_ACTIVO.get().map(|f| f.load(Ordering::SeqCst)).unwrap_or(false) {
                        thread::sleep(Duration::from_millis(1000)); // comprobación cada 1 s
                        let ahora = ahora_ms();
                        if toca_latido(ultimo, ahora, PERIODO_MS) {
                            let _ = app_clone.emit("banco-llamadas-latido", json!({ "t": ahora }));
                            ultimo = ahora;
                        }
                    }
                })
                .map_err(|e| format!("No se pudo crear el hilo de latido: {e}"))?;

            *handle_mutex.lock().unwrap() = Some(handle);
            Ok(json!({ "ok": true }))
        } else {
            // Desactivar: poner la bandera a false y esperar al hilo.
            activo_flag.store(false, Ordering::SeqCst);
            if let Some(handle) = handle_mutex.lock().unwrap().take() {
                let _ = handle.join();
            }
            Ok(json!({ "ok": true }))
        }
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, webview, activo);
        Ok(json!({ "ok": false, "motivo": "sin-soporte" }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn toca_latido_justo_en_el_periodo() {
        assert!(toca_latido(0, PERIODO_MS, PERIODO_MS));
        assert!(toca_latido(1000, 1000 + PERIODO_MS, PERIODO_MS));
    }

    #[test]
    fn toca_latido_antes_del_periodo() {
        assert!(!toca_latido(0, PERIODO_MS - 1, PERIODO_MS));
        assert!(!toca_latido(1000, 1000 + PERIODO_MS - 1, PERIODO_MS));
    }

    #[test]
    fn toca_latido_reloj_retrocede() {
        assert!(!toca_latido(1000, 999, PERIODO_MS));
        assert!(!toca_latido(PERIODO_MS, 0, PERIODO_MS));
    }

    #[test]
    fn toca_latido_periodo_cero() {
        // período 0 => siempre true si ahora >= ultimo
        assert!(toca_latido(0, 0, 0));
        assert!(toca_latido(0, 1, 0));
        assert!(!toca_latido(1, 0, 0));
    }
}