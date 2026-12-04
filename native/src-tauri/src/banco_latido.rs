//! (PENA1) Latido del banco de llamadas para que la página siga sondeando con la ventana en otro escritorio.
//! macOS frena los timers de la página si la ventana no está a la vista; este hilo en Rust emite
//! un evento cada 20 s para despertar a la página. En otras plataformas el comando devuelve "sin-soporte".

use serde::Serialize;
use serde_json::Value;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Webview};

/// Período del latido en milisegundos (20 s).
pub const PERIODO_MS: u64 = 20_000;

/// Nombre del evento que recibe la página (Aurora) vía
/// `window.__TAURI__.event.listen('banco-llamadas-latido', cb)`.
pub const EVENTO_LATIDO: &str = "banco-llamadas-latido";

/// Payload del evento de latido.
#[derive(Serialize, Clone)]
struct LatidoPayload {
    t: u64,
}

/// Guarda de página: la orden solo procede si viene de la ventana principal de StarSeed OS.
fn exigir_pagina(app: &AppHandle, webview: &Webview) -> Result<(), String> {
    if !crate::nativa::es_starseed_os(app) || webview.label() != "main" {
        return Err("no-aplica".into());
    }
    Ok(())
}

/// Hilo del latido: estado compartido para asegurar una sola instancia.
struct LatidoEstado {
    activo: AtomicBool,
    handle: Mutex<Option<thread::JoinHandle<()>>>,
}

/// Tiempo de pared (epoch ms) — copia local para no depender de `control_neuronas::pared_ms` (privada).
fn pared_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

impl LatidoEstado {
    fn global() -> &'static LatidoEstado {
        static INST: OnceLock<LatidoEstado> = OnceLock::new();
        INST.get_or_init(|| LatidoEstado {
            activo: AtomicBool::new(false),
            handle: Mutex::new(None),
        })
    }
}

/// Función pura: decide si toca emitir un latido.
/// Devuelve `true` si `ahora_ms - ultimo_ms >= periodo_ms`, salvo que el reloj retroceda.
pub fn toca_latido(ultimo_ms: u64, ahora_ms: u64, periodo_ms: u64) -> bool {
    if ahora_ms < ultimo_ms {
        return false;
    }
    ahora_ms.saturating_sub(ultimo_ms) >= periodo_ms
}

/// Comando Tauri: activa o desactiva el hilo de latido (solo macOS).
/// En otras plataformas devuelve `{"ok": false, "motivo": "sin-soporte"}`.
#[tauri::command]
pub fn banco_latido_activar(app: AppHandle, webview: Webview, activo: bool) -> Result<Value, String> {
    exigir_pagina(&app, &webview)?;

    #[cfg(target_os = "macos")]
    {
        let estado = LatidoEstado::global();

        if activo {
            // Si ya está activo, no hacer nada (idempotente).
            if estado.activo.swap(true, Ordering::SeqCst) {
                return Ok(serde_json::json!({ "ok": true, "ya_activo": true }));
            }

            let app_clone = app.clone();
            let h = thread::Builder::new()
                .name("starseed-banco-latido".into())
                .spawn(move || loop {
                    // Comprobar si se pidió parar antes de dormir.
                    if !estado.activo.load(Ordering::SeqCst) {
                        break;
                    }
                    thread::sleep(Duration::from_millis(PERIODO_MS));
                    if !estado.activo.load(Ordering::SeqCst) {
                        break;
                    }
                    let ahora_ms = pared_ms();
                    let _ = app_clone.emit(
                        EVENTO_LATIDO,
                        LatidoPayload { t: ahora_ms },
                    );
                });

            match h {
                Ok(handle) => {
                    *estado.handle.lock().unwrap() = Some(handle);
                    Ok(serde_json::json!({ "ok": true }))
                }
                Err(e) => {
                    estado.activo.store(false, Ordering::SeqCst);
                    Err(format!("no se pudo arrancar el hilo: {e}"))
                }
            }
        } else {
            // Desactivar: señalar parada y esperar al hilo.
            if !estado.activo.swap(false, Ordering::SeqCst) {
                return Ok(serde_json::json!({ "ok": true, "ya_inactivo": true }));
            }
            if let Some(handle) = estado.handle.lock().unwrap().take() {
                let _ = handle.join();
            }
            Ok(serde_json::json!({ "ok": true }))
        }
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, webview, activo);
        Ok(serde_json::json!({ "ok": false, "motivo": "sin-soporte" }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn toca_latido_justo_en_el_periodo() {
        assert!(toca_latido(0, PERIODO_MS, PERIODO_MS));
    }

    #[test]
    fn toca_latido_antes_del_periodo() {
        assert!(!toca_latido(0, PERIODO_MS - 1, PERIODO_MS));
    }

    #[test]
    fn toca_latido_despues_del_periodo() {
        assert!(toca_latido(0, PERIODO_MS + 1, PERIODO_MS));
    }

    #[test]
    fn toca_latido_reloj_retrocede() {
        assert!(!toca_latido(1000, 500, PERIODO_MS));
    }

    #[test]
    fn toca_latido_periodo_personalizado() {
        assert!(toca_latido(0, 1000, 1000));
        assert!(!toca_latido(0, 999, 1000));
    }
}