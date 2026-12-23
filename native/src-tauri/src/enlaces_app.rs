// ═══════════════════════════════════════════════════════════════════════════
// enlaces_app — los enlaces `starseed://` que abren esta app (INT1222-M, 2026-12-22).
// ---------------------------------------------------------------------------
// Contrato: architecture/internet-gratuito-malla-1222.md §4.
//
// La ventana de bienvenida del Wi-Fi gratuito ofrece «Ya lo tengo: abrir StarSeed OS». El esquema estaba
// declarado solo para escritorio y nadie escuchaba el enlace: en Android no abría nada y en los demás la
// app se quedaba donde estuviera.
//
// Un enlace lo puede escribir cualquier página, así que NUNCA se navega a lo que trae: solo se reconoce una
// lista cerrada y cada enlace tiene su ruta fija aquí. Uno desconocido, como mucho, enseña la ventana.
//
//   · macOS y Android: llega por el plugin (`on_open_url`), también con la app ya abierta.
//   · Linux y Windows: el sistema lanza OTRO proceso con el enlace como argumento; si ya hay una app
//     abierta, `instancia_unica.rs` se lo pasa y ese proceso sale.
//   · Al abrir la app desde cero la web aún no escucha: la ruta queda pendiente (`avisos_mensajes.rs`).
// ═══════════════════════════════════════════════════════════════════════════

/// Lo que ofrece la ventana del Wi-Fi gratuito (`abrirApp` en deploy/internet-gratuito/portal.mjs).
pub const ENLACE_INTERNET: &str = "starseed://malla/internet-gratuito";
/// La pantalla de la app que abre ese enlace.
pub const RUTA_INTERNET: &str = "/red-mesh?vista=internet";
/// (ABR1223) Lo lanza AbrirConStarSeed.kt cuando ya copió lo que la persona abrió o compartió. No lleva datos:
/// la pantalla enseña lo que haya en el buzón de la app, así que otra app que lo use solo abre esa pantalla.
pub const ENLACE_ARCHIVOS: &str = "starseed://malla/abrir-con";
const MAX_ENLACE: usize = 200;

/// La ruta de la web que abre un enlace, o None si no es de la lista. Pura.
pub fn ruta_de_enlace(enlace: &str) -> Option<&'static str> {
    let e = enlace.trim();
    if e.len() > MAX_ENLACE {
        return None;
    }
    let sin_extras = e.split(['?', '#']).next().unwrap_or(e).trim_end_matches('/');
    if sin_extras.eq_ignore_ascii_case(ENLACE_ARCHIVOS) {
        return Some(crate::archivos_abiertos_logica::RUTA_ABRIR);
    }
    sin_extras.eq_ignore_ascii_case(ENLACE_INTERNET).then_some(RUTA_INTERNET)
}

/// Enseña la app en la ruta de ese enlace (o solo la enseña si no lo conoce).
fn abrir(app: &tauri::AppHandle, enlace: &str) {
    #[cfg(desktop)]
    crate::segundo_plano::mostrar(app);
    if let Some(ruta) = ruta_de_enlace(enlace) {
        crate::avisos_mensajes::abrir_ruta(app, ruta);
    }
}

/// Se llama una vez en el `setup`, solo en StarSeed OS.
pub fn iniciar(app: &tauri::AppHandle) {
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Arc;
    use tauri_plugin_deep_link::DeepLinkExt;

    let atendido = Arc::new(AtomicBool::new(false));
    let (h, visto) = (app.clone(), atendido.clone());
    app.deep_link().on_open_url(move |evento| {
        visto.store(true, Ordering::SeqCst);
        for url in evento.urls() {
            abrir(&h, url.as_str());
        }
    });

    // El enlace que ABRIÓ la app: en Linux y Windows ya está en los argumentos; en Android el plugin lo lee
    // al crear la página, después de este `setup`, y si nadie escuchaba solo lo guarda.
    let h = app.clone();
    let _ = std::thread::Builder::new().name("starseed-enlaces".into()).spawn(move || {
        #[cfg(target_os = "linux")]
        {
            // Una AppImage no pasa por ningún instalador que registre el esquema; con el .deb no cambia nada.
            let _ = h.deep_link().register_all();
        }
        let esperas: &[u64] = if cfg!(target_os = "android") { &[1_500, 2_500, 5_000] } else { &[0] };
        for ms in esperas {
            std::thread::sleep(std::time::Duration::from_millis(*ms));
            if atendido.load(Ordering::SeqCst) {
                return;
            }
            if let Ok(Some(urls)) = h.deep_link().get_current() {
                for url in urls {
                    abrir(&h, url.as_str());
                }
                return;
            }
        }
    });
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn solo_la_lista_cerrada_abre_una_ruta() {
        for bueno in [ENLACE_INTERNET, " starseed://malla/internet-gratuito\n", "starseed://malla/internet-gratuito/", "STARSEED://Malla/internet-gratuito?desde=wifi#x"] {
            assert_eq!(ruta_de_enlace(bueno), Some(RUTA_INTERNET), "{bueno}");
        }
        for malo in [
            "",
            "starseed://",
            "starseed://malla",
            "starseed://malla/internet-gratuito/../../settings",
            "starseed://malla/internet-gratuito-2",
            "starseed://ajustes?ruta=/settings",
            "https://malla/internet-gratuito",
            "javascript:alert(1)",
            "/red-mesh?vista=internet",
        ] {
            assert_eq!(ruta_de_enlace(malo), None, "{malo}");
        }
        assert_eq!(ruta_de_enlace(ENLACE_ARCHIVOS), Some("/abrir-con"));
        assert_eq!(ruta_de_enlace("starseed://malla/abrir-con?ruta=/etc/passwd"), Some("/abrir-con"), "lo que traiga el enlace se ignora");
        assert_eq!(ruta_de_enlace(&format!("{ENLACE_INTERNET}?{}", "x".repeat(300))), None);
        assert!(crate::avisos_mensajes::ruta_valida(RUTA_INTERNET));
    }
}
