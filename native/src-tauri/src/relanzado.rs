// ═══════════════════════════════════════════════════════════════════════════
// relanzado — reabrir la app tras una actualización sin heredar `--segundo-plano` a ciegas
// (LNX1128 · 2026-11-28). Solo escritorio. La decisión está en relanzado_logica (con pruebas).
// ---------------------------------------------------------------------------
//   · `reiniciar` sustituye a `app.restart()`: calcula los argumentos del proceso nuevo y lo
//     relanza con `tauri::process::restart` (que respeta la ruta del AppImage).
//   · `avisar_si_se_actualizo` lo llama el proceso nuevo al arrancar: si vino relanzado en
//     segundo plano tras actualizar, deja el aviso «StarSeed OS se actualizó a la X».
// ═══════════════════════════════════════════════════════════════════════════

use std::ffi::OsString;

use crate::relanzado_logica as logica;
use tauri::{AppHandle, Manager};

/// Reinicia la app (no vuelve). `pidio_persona`: la persona pulsó «Reiniciar ahora».
pub fn reiniciar(app: &AppHandle, pidio_persona: bool) -> ! {
    let mut env = app.env();
    let ventana_visible = app
        .get_webview_window("main")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false);
    let mut todos = env.args_os.clone().into_iter();
    let programa = todos.next();
    let resto: Vec<String> = todos.map(|a| a.to_string_lossy().to_string()).collect();
    let plan = logica::decidir_relanzado(&resto, pidio_persona, ventana_visible);
    let mut nuevos: Vec<OsString> = Vec::new();
    if let Some(p) = programa {
        nuevos.push(p);
    }
    nuevos.extend(plan.args.into_iter().map(OsString::from));
    env.args_os = nuevos;
    tauri::process::restart(&env)
}

/// Si este proceso es el relanzado en segundo plano tras actualizar, deja el aviso.
pub fn avisar_si_se_actualizo(app: &AppHandle) {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if !logica::es_relanzado_tras_actualizar(&args) {
        return;
    }
    use tauri_plugin_notification::NotificationExt;
    let version = app.package_info().version.to_string();
    let _ = app
        .notification()
        .builder()
        .title("StarSeed OS")
        .body(logica::texto_aviso(&version))
        .show();
}
