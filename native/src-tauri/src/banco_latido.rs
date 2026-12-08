//! (PENA1) Latido del banco de llamadas para que el sondeo siga vivo con la ventana en otro escritorio (macOS).
//! El hilo nativo emite un evento cada 20 s; la página lo escucha y rearma su temporizador.

use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Webview};

/// Periodo del latido en milisegundos (20 s).
pub const PERIODO_MS: u64 = 20_000;

/// Resultado de activar/desactivar el latido.
#[derive(Serialize)]
pub struct BancoLatidoResultado {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub motivo: Option<String>,
}

/// Comprueba si ha pasado el periodo desde el último latido.
/// Devuelve `true` si `ahora_ms - ultimo_ms >= periodo_ms`.
/// Si el reloj retrocede (`ahora_ms < ultimo_ms`), devuelve `false`.
pub fn toca_latido(ultimo_ms: u64, ahora_ms: u64, periodo_ms: u64) -> bool {
    if ahora_ms < ultimo_ms {
        return false;
    }
    ahora_ms.saturating_sub(ultimo_ms) >= periodo_ms
}

/// Guarda del hilo: evita arrancar dos hilos a la vez.
static HILLO_ACTIVO: AtomicBool = AtomicBool::new(false);
static HILLO_HANDLE: OnceLock<Mutex<Option<thread::JoinHandle<()>>>> = OnceLock::new();

/// Copia de `control_neuronas.rs`: comprueba que la página es la principal de StarSeed OS.
fn pagina_ok(app: &AppHandle, webview: &Webview) -> Result<(), String> {
    if !crate::nativa::es_starseed_os(app) || webview.label() != "main" {
        return Err("no-aplica".into());
    }
    Ok(())
}

/// Comando Tauri: activa o desactiva el hilo de latido (solo macOS).
#[tauri::command]
pub fn banco_latido_activar(
    app: AppHandle,
    webview: Webview,
    activo: bool,
) -> Result<BancoLatidoResultado, String> {
    pagina_ok(&app, &webview)?;

    #[cfg(target_os = "macos")]
    {
        if activo {
            // Intenta arrancar el hilo (solo uno a la vez).
            if HILLO_ACTIVO.swap(true, Ordering::SeqCst) {
                return Ok(BancoLatidoResultado {
                    ok: true,
                    motivo: Some("ya-activo".into()),
                });
            }

            let app_clone = app.clone();
            let handle = thread::Builder::new()
                .name("starseed-banco-latido".into())
                .spawn(move || loop {
                    // Si nos pidieron parar, salimos.
                    if !HILLO_ACTIVO.load(Ordering::SeqCst) {
                        break;
                    }
                    thread::sleep(Duration::from_millis(PERIODO_MS));
                    if !HILLO_ACTIVO.load(Ordering::SeqCst) {
                        break;
                    }
                    let ahora_ms = SystemTime::now()
                        .duration_since(UNIX_EPOCH)
                        .map(|d| d.as_millis() as u64)
                        .unwrap_or(0);
                    let _ = app_clone.emit("banco-llamadas-latido", serde_json::json!({ "t": ahora_ms }));
                })
                .map_err(|e| format!("no se pudo arrancar el hilo: {e}"))?;

            let _ = HILLO_HANDLE.get_or_init(|| Mutex::new(None)).lock().unwrap().insert(handle);
            Ok(BancoLatidoResultado { ok: true, motivo: None })
        } else {
            // Para el hilo.
            if !HILLO_ACTIVO.swap(false, Ordering::SeqCst) {
                return Ok(BancoLatidoResultado {
                    ok: true,
                    motivo: Some("ya-inactivo".into()),
                });
            }
            if let Some(mutex) = HILLO_HANDLE.get() {
                if let Ok(mut guard) = mutex.lock() {
                    if let Some(handle) = guard.take() {
                        let _ = handle.join();
                    }
                }
            }
            Ok(BancoLatidoResultado { ok: true, motivo: None })
        }
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, webview, activo);
        Ok(BancoLatidoResultado {
            ok: false,
            motivo: Some("sin-soporte".into()),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn toca_latido_en_el_periodo_exacto() {
        assert!(toca_latido(0, 20_000, 20_000));
    }

    #[test]
    fn toca_latido_antes_del_periodo() {
        assert!(!toca_latido(0, 19_999, 20_000));
    }

    #[test]
    fn toca_latido_despues_del_periodo() {
        assert!(toca_latido(0, 20_001, 20_000));
    }

    #[test]
    fn toca_latido_reloj_retrocede() {
        assert!(!toca_latido(20_000, 10_000, 20_000));
    }

    #[test]
    fn toca_latido_periodo_cero() {
        assert!(toca_latido(0, 0, 0));
        assert!(toca_latido(100, 100, 0));
    }

    #[test]
    fn toca_latido_ultimo_mayor_que_ahora() {
        assert!(!toca_latido(100, 50, 10));
    }
}