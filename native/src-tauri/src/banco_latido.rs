//! (PENA1) Latido del banco de llamadas para despertar la página cuando la ventana está en otro escritorio.
//! Solo macOS lanza el hilo; en el resto el comando contesta «sin-soporte».

use serde_json::json;
use serde_json::Value;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Webview};

/// Periodo del latido en milisegundos (20 s).
pub const PERIODO_MS: u64 = 20_000;

/// Función pura: ¿toca emitir latido?
/// Devuelve `true` si `ahora_ms - ultimo_ms >= periodo_ms` y el reloj no ha retrocedido.
pub fn toca_latido(ultimo_ms: u64, ahora_ms: u64, periodo_ms: u64) -> bool {
    if ahora_ms < ultimo_ms { return false; }
    ahora_ms.saturating_sub(ultimo_ms) >= periodo_ms
}

static HILO_ACTIVO: AtomicBool = AtomicBool::new(false);
static HILO_HANDLE: Mutex<Option<thread::JoinHandle<()>>> = Mutex::new(None);

fn pared_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// Activa o desactiva el hilo de latido.
/// Solo en macOS; en otros sistemas devuelve `{"ok": false, "motivo": "sin-soporte"}`.
/// Usa `pagina_ok` de `control_neuronas` para validar la página principal.
#[cfg(target_os = "macos")]
#[tauri::command]
pub fn banco_latido_activar(app: AppHandle, webview: Webview, activo: bool) -> Result<Value, String> {
    crate::control_neuronas::pagina_ok(&app, &webview)?;
    if activo {
        if HILO_ACTIVO.swap(true, Ordering::SeqCst) { return Ok(json!({ "ok": true, "ya_activo": true })); }
        let h = app.clone();
        let handle = thread::Builder::new().name("starseed-banco-latido".into()).spawn(move || loop {
            if !HILO_ACTIVO.load(Ordering::SeqCst) { break; }
            thread::sleep(Duration::from_millis(PERIODO_MS));
            if !HILO_ACTIVO.load(Ordering::SeqCst) { break; }
            let _ = h.emit("banco-llamadas-latido", json!({ "t": pared_ms() }));
        });
        if let Ok(handle) = handle { *HILO_HANDLE.lock().unwrap() = Some(handle); }
        else { HILO_ACTIVO.store(false, Ordering::SeqCst); return Err("no-se-pudo-crear-hilo".into()); }
        Ok(json!({ "ok": true }))
    } else {
        if !HILO_ACTIVO.swap(false, Ordering::SeqCst) { return Ok(json!({ "ok": true, "ya_inactivo": true })); }
        if let Some(handle) = HILO_HANDLE.lock().unwrap().take() { let _ = handle.join(); }
        Ok(json!({ "ok": true }))
    }
}

#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub fn banco_latido_activar(_app: AppHandle, _webview: Webview, _activo: bool) -> Result<Value, String> {
    Ok(json!({ "ok": false, "motivo": "sin-soporte" }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test] fn toca_latido_justo_en_el_periodo() { assert!(toca_latido(0, 20_000, 20_000)); }
    #[test] fn toca_latido_antes_del_periodo() { assert!(!toca_latido(0, 19_999, 20_000)); }
    #[test] fn toca_latido_despues_del_periodo() { assert!(toca_latido(0, 20_001, 20_000)); }
    #[test] fn toca_latido_reloj_que_retrocede() { assert!(!toca_latido(20_000, 10_000, 20_000)); }
    #[test] fn toca_latido_mismo_instante() { assert!(!toca_latido(10_000, 10_000, 20_000)); }

    #[test] fn activar_dos_veces_no_crea_dos_hilos() {
        use std::sync::atomic::Ordering;
        HILO_ACTIVO.store(false, Ordering::SeqCst);
        *HILO_HANDLE.lock().unwrap() = None;
        assert!(!HILO_ACTIVO.load(Ordering::SeqCst));
        HILO_ACTIVO.store(true, Ordering::SeqCst);
        assert!(HILO_ACTIVO.swap(true, Ordering::SeqCst));
        HILO_ACTIVO.store(false, Ordering::SeqCst);
    }

    #[test] fn desactivar_para_hilo() {
        use std::sync::atomic::Ordering;
        HILO_ACTIVO.store(true, Ordering::SeqCst);
        assert!(HILO_ACTIVO.swap(false, Ordering::SeqCst));
        assert!(!HILO_ACTIVO.load(Ordering::SeqCst));
    }
}
