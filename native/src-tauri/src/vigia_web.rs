//! (AUT1129) Vigía del contenido web: si la página de la ventana principal muere o se cuelga, la app la recarga sola.
//! La lógica (tiempos, tope de 3 recargas en 10 min, «me rindo») es pura y está en `vigia_web_logica.rs`.
//!
//! · `web_latido`: la web lo llama cada 15 s (`src/lib/nativa/latido-web.ts`, montado en el layout raíz). En todas
//!   las plataformas; solo cuenta el de la ventana «main».
//! · Hilo `web-vigia` (escritorio, solo StarSeed OS): con el servidor local sirviendo y la ventana en él, si no hay
//!   latido (75 s visible / 4 min oculta) sondea la página por `eval`; si tampoco contesta en 15 s, la lleva a la
//!   entrada del servidor local (la misma que al arrancar) y anota `web-vigia recarga motivo=sin-latido`.
//! · Linux: la señal `web-process-terminated` de WebKitGTK → `web-proceso-terminado motivo=…` y `reload()`.
//!   macOS: tauri-runtime-wry 2.12.5 ya recarga solo al morir el proceso de contenido (`webViewWebContentProcessDidTerminate`).
//!   Windows: wry 0.57 no atiende `ProcessFailed` de WebView2 → lo cubre el latido.

use crate::vigia_web_logica as l;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;

static ULTIMO_LATIDO_MS: AtomicU64 = AtomicU64::new(0);
static ULTIMA_RECARGA_MS: AtomicU64 = AtomicU64::new(0);
static RENDIDO: AtomicBool = AtomicBool::new(false);
static RECARGAS: Mutex<Vec<u64>> = Mutex::new(Vec::new());

fn ahora_ms() -> u64 {
    crate::ble::ahora_ms()
}

fn anotar(linea: String) {
    eprintln!("[vigia-web] {linea}");
    crate::ble::ble_registro_anexar(vec![linea]);
}

/// (AUT1129) La página sigue viva. Ligero: guarda la hora y rearma el vigía si se había rendido.
#[tauri::command]
pub fn web_latido(webview: tauri::Webview) -> u64 {
    let ahora = ahora_ms();
    if webview.label() == "main" {
        ULTIMO_LATIDO_MS.store(ahora, Ordering::SeqCst);
        if RENDIDO.swap(false, Ordering::SeqCst) {
            anotar("web-vigia rearmado: la página vuelve a latir".into());
        }
    }
    ahora
}

/// Apunta una recarga hecha (por la señal o por el vigía) y decide si se puede hacer otra. Nunca entra en pánico:
/// un cerrojo envenenado se recupera.
fn pedir_recarga(ahora: u64) -> (l::Decision, usize) {
    let mut r = RECARGAS.lock().unwrap_or_else(|e| e.into_inner());
    l::podar(&mut r, ahora);
    let previas = r.len();
    let d = l::decidir_recarga(&r, ahora, RENDIDO.load(Ordering::SeqCst));
    match d {
        l::Decision::Recargar => {
            r.push(ahora);
            ULTIMA_RECARGA_MS.store(ahora, Ordering::SeqCst);
        }
        l::Decision::Rendirse => RENDIDO.store(true, Ordering::SeqCst),
        _ => {}
    }
    (d, previas)
}

#[cfg(desktop)]
pub use escritorio::iniciar;

#[cfg(desktop)]
mod escritorio {
    use super::*;
    use tauri::{AppHandle, Manager};

    /// Desde el `setup` (escritorio, solo StarSeed OS: Nexus y Café no llevan servidor local).
    pub fn iniciar(app: &AppHandle) {
        #[cfg(target_os = "linux")]
        linux::enganchar(app);
        let app = app.clone();
        let _ = std::thread::Builder::new().name("web-vigia".into()).spawn(move || bucle(app));
    }

    fn bucle(app: AppHandle) {
        let mut vigilable_antes = false;
        let mut desde_ms = ahora_ms();
        let mut sondeo_ms: Option<u64> = None;
        loop {
            std::thread::sleep(std::time::Duration::from_millis(l::PASO_VIGIA_MS));
            if crate::servidor_local::apagando() {
                return;
            }
            let ahora = ahora_ms();
            let ventana = app.get_webview_window("main");
            let destino = ventana.as_ref().and_then(|_| crate::servidor_local::destino_recuperacion(&app));
            let vigilable = destino.is_some();
            if vigilable && !vigilable_antes {
                // Recién servido (arranque, relevo, vuelta atrás): la página tiene su margen entero para latir.
                desde_ms = ahora;
                sondeo_ms = None;
            }
            vigilable_antes = vigilable;
            let (Some(v), Some(destino)) = (ventana, destino) else { continue };
            let visible = v.is_visible().unwrap_or(true) && !v.is_minimized().unwrap_or(false);
            let referencia = ULTIMO_LATIDO_MS
                .load(Ordering::SeqCst)
                .max(ULTIMA_RECARGA_MS.load(Ordering::SeqCst))
                .max(desde_ms);
            let vista = l::Vista { ahora_ms: ahora, referencia_ms: referencia, visible, vigilable };
            let recargas = RECARGAS.lock().map(|r| r.clone()).unwrap_or_default();
            match l::decidir(&vista, &recargas, RENDIDO.load(Ordering::SeqCst), sondeo_ms) {
                l::Decision::Nada => {}
                l::Decision::Sondear => {
                    sondeo_ms = Some(ahora);
                    let _ = v.eval(l::GUION_SONDEO);
                }
                l::Decision::Recargar | l::Decision::Rendirse => {
                    let (d, previas) = pedir_recarga(ahora);
                    anotar(l::linea_vigia(d, ahora.saturating_sub(referencia), visible, previas));
                    sondeo_ms = None;
                    if d == l::Decision::Recargar {
                        let _ = v.navigate(destino);
                    }
                }
            }
        }
    }

    /// Linux: WebKitGTK avisa cuando muere su proceso web (fallo, memoria o cierre pedido por la app).
    #[cfg(target_os = "linux")]
    mod linux {
        use super::*;
        use webkit2gtk::{WebProcessTerminationReason as Razon, WebViewExt};

        pub fn enganchar(app: &AppHandle) {
            let Some(v) = app.get_webview_window("main") else { return };
            let r = v.with_webview(|pw| {
                pw.inner().connect_web_process_terminated(|vista, razon| {
                    let t = match razon {
                        Razon::Crashed => l::Terminacion::Fallo,
                        Razon::ExceededMemoryLimit => l::Terminacion::Memoria,
                        Razon::TerminatedByApi => l::Terminacion::PorLaApp,
                        otra => l::Terminacion::Otra(otra.into_glib_i32()),
                    };
                    if !t.recargar() {
                        anotar(l::linea_terminado(t, l::Decision::Nada));
                        return;
                    }
                    let (d, _) = pedir_recarga(ahora_ms());
                    anotar(l::linea_terminado(t, d));
                    if d == l::Decision::Recargar {
                        // Un `reload()` tras la muerte del proceso lanza uno nuevo con la misma dirección.
                        vista.reload();
                    }
                });
            });
            if let Err(e) = r {
                anotar(format!("web-vigia sin señal de WebKitGTK: {e}"));
            }
        }

        trait CodigoGlib {
            fn into_glib_i32(self) -> i32;
        }
        impl CodigoGlib for Razon {
            fn into_glib_i32(self) -> i32 {
                use webkit2gtk::glib::translate::IntoGlib;
                self.into_glib()
            }
        }
    }
}
