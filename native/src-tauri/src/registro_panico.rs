//! (DIR1129B) Un pánico de Rust ya no mata la app en silencio.
//!
//! El perfil de distribución quita los símbolos: de un cierre inesperado solo quedaba un informe del sistema con
//! direcciones sin nombre. Así cayó dos veces la 0.5.1-prueba.70 en la Mac (28-11 17:57 y 29-11 08:05, las dos en un hilo
//! de tokio) y no se pudo saber por qué; la segunda vez la app se quedó cerrada.
//!
//! (CIE1223A) Un mensaje «panic in a function that cannot unwind» en un hilo de tokio de la Mac era una excepción de WebKit
//! que wry ya captura, pero el perfil usaba `panic = "abort"` y la captura cerraba la app. Ahora el perfil es "unwind": un
//! pánico acaba con su hilo o su tarea, no con la app, y deja igual su línea.
//!
//! · El gancho deja UNA línea (hora, versión, hilo, archivo:línea y mensaje) en `panico.log`, junto a `enlaces.log`.
//!   No toma ningún cerrojo de la app: el hilo que cae puede tenerlo cogido.
//! · Al arrancar, lo que dejó el cierre anterior pasa a `enlaces.log` (de ahí lo recoge el registro espejo) y el archivo se
//!   guarda como `panico.anterior.log`.
//! · No cambia qué pasa después del pánico: se llama al gancho que hubiera. La línea puede ser de un hilo que cayó sin
//!   cerrar la app: por eso en `enlaces.log` sale como «panico-anterior» y no como un cierre seguro.

use std::path::PathBuf;
use std::sync::OnceLock;

pub const ARCHIVO: &str = "panico.log";
pub const ARCHIVO_ANTERIOR: &str = "panico.anterior.log";
/// Tope del mensaje guardado (un `unwrap` puede arrastrar un texto largo).
pub const TOPE_MENSAJE: usize = 400;
const TOPE_ARCHIVO: u64 = 64 * 1024;
/// Cuántas líneas del cierre anterior pasan a `enlaces.log`.
pub const LINEAS_AL_REGISTRO: usize = 3;

static CARPETA: OnceLock<PathBuf> = OnceLock::new();
static VERSION: OnceLock<String> = OnceLock::new();

/// Pura: la línea que se guarda. Una sola línea (sin caracteres de control) y con el mensaje acotado.
pub fn linea(iso: &str, version: &str, hilo: &str, lugar: &str, mensaje: &str) -> String {
    let limpio: String = mensaje.chars().map(|c| if c.is_control() { ' ' } else { c }).take(TOPE_MENSAJE).collect();
    let una = |s: &str| s.chars().map(|c| if c.is_control() || c == ' ' { '_' } else { c }).take(120).collect::<String>();
    format!("{iso} panico version={} hilo={} lugar={} mensaje={}", una(version), una(hilo), una(lugar), limpio.trim())
}

/// Pura: el mensaje de la carga de un pánico (`&str` o `String`); otra cosa → «(sin mensaje)».
pub fn mensaje_de_carga(carga: &(dyn std::any::Any + Send)) -> String {
    if let Some(s) = carga.downcast_ref::<&str>() {
        (*s).to_string()
    } else if let Some(s) = carga.downcast_ref::<String>() {
        s.clone()
    } else {
        "(sin mensaje)".to_string()
    }
}

/// Pura: de lo que dejó el cierre anterior, las últimas `n` líneas no vacías (en su orden).
pub fn ultimas(texto: &str, n: usize) -> Vec<String> {
    let todas: Vec<&str> = texto.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
    todas[todas.len().saturating_sub(n)..].iter().map(|l| (*l).to_string()).collect()
}

/// Antes de que la app sepa su carpeta de datos solo macOS tiene un sitio fijo para los registros.
fn carpeta_temprana() -> Option<PathBuf> {
    #[cfg(target_os = "macos")]
    {
        return std::env::var_os("HOME").map(|h| PathBuf::from(h).join("Library/Logs/app.starseed.os"));
    }
    #[allow(unreachable_code)]
    None
}

/// Lo PRIMERO de `run()`: desde aquí un pánico deja su línea (en macOS ya en archivo; en el resto, en cuanto `al_arrancar`
/// fije la carpeta).
pub fn instalar() {
    if let Some(c) = carpeta_temprana() {
        let _ = CARPETA.set(c);
    }
    let previo = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let hilo = std::thread::current();
        let lugar = info.location().map(|l| format!("{}:{}", l.file(), l.line())).unwrap_or_else(|| "?".to_string());
        let l = linea(
            &crate::ble::iso_utc(crate::ble::ahora_ms()),
            VERSION.get().map(String::as_str).unwrap_or("?"),
            hilo.name().unwrap_or("sin-nombre"),
            &lugar,
            &mensaje_de_carga(info.payload()),
        );
        if let Some(c) = CARPETA.get() {
            let _ = crate::ble::anexar_rotando(&c.join(ARCHIVO), &[l], TOPE_ARCHIVO);
        }
        previo(info);
    }));
}

/// En el arranque, con la carpeta de registros ya sabida: fija dónde escribir (si aún no) y la versión, y pasa a
/// `enlaces.log` lo que dejó el cierre anterior.
pub fn al_arrancar(carpeta: Option<PathBuf>, version: String) {
    if let Some(c) = carpeta {
        let _ = CARPETA.set(c);
    }
    let _ = VERSION.set(version);
    let Some(c) = CARPETA.get() else { return };
    let ruta = c.join(ARCHIVO);
    let Ok(texto) = std::fs::read_to_string(&ruta) else { return };
    let lineas = ultimas(&texto, LINEAS_AL_REGISTRO);
    if !lineas.is_empty() {
        crate::ble::ble_registro_anexar(lineas.iter().map(|l| format!("app panico-anterior {l}")).collect());
    }
    let _ = std::fs::rename(&ruta, c.join(ARCHIVO_ANTERIOR));
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn la_linea_es_una_sola_y_lleva_hilo_lugar_y_mensaje() {
        let l = linea("2026-11-29T14:04:24.000Z", "0.5.1-prueba.71", "tokio-rt-worker", "src/x.rs:10", "called `Option::unwrap()` on a `None` value");
        assert_eq!(l, "2026-11-29T14:04:24.000Z panico version=0.5.1-prueba.71 hilo=tokio-rt-worker lugar=src/x.rs:10 mensaje=called `Option::unwrap()` on a `None` value");
        let rara = linea("t", "v", "hilo con espacios", "a b:1", "uno\ndos\r\ttres");
        assert!(!rara.contains('\n') && !rara.contains('\r') && !rara.contains('\t'));
        assert!(rara.contains("hilo=hilo_con_espacios") && rara.contains("lugar=a_b:1") && rara.ends_with("mensaje=uno dos  tres"));
    }

    #[test]
    fn el_perfil_de_distribucion_no_cierra_la_app_por_una_excepcion_ya_capturada() {
        // `cargo test` siempre compila con "unwind": lo único que puede avisar de que vuelve el cierre es leer el perfil.
        let perfil = include_str!("../Cargo.toml").split("[profile.release]").nth(1).expect("falta [profile.release]");
        let panico = perfil.lines().find_map(|l| l.trim().strip_prefix("panic =")).map(str::trim);
        assert_eq!(panico, Some("\"unwind\""));
    }

    #[test]
    fn el_mensaje_se_acota() {
        let largo = "x".repeat(5_000);
        let l = linea("t", "v", "h", "l", &largo);
        assert!(l.ends_with(&"x".repeat(TOPE_MENSAJE)) && !l.ends_with(&"x".repeat(TOPE_MENSAJE + 1)));
    }

    #[test]
    fn la_carga_puede_ser_texto_fijo_o_formado_y_lo_demas_no_rompe() {
        assert_eq!(mensaje_de_carga(&"fijo"), "fijo");
        assert_eq!(mensaje_de_carga(&String::from("formado 7")), "formado 7");
        assert_eq!(mensaje_de_carga(&42u32), "(sin mensaje)");
    }

    #[test]
    fn del_cierre_anterior_pasan_las_ultimas_lineas_en_su_orden() {
        assert_eq!(ultimas("a\n\n b \nc\nd\n", 3), vec!["b", "c", "d"]);
        assert_eq!(ultimas("solo\n", 3), vec!["solo"]);
        assert!(ultimas("\n  \n", 3).is_empty());
        assert!(ultimas("a\nb", 0).is_empty());
    }

    #[test]
    fn el_gancho_escribe_y_el_arranque_archiva() {
        // Sin tocar el gancho global: se prueba lo que hace cada mitad con una carpeta propia.
        let dir = std::env::temp_dir().join(format!("starseed-panico-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let l = linea("t1", "v", "h", "src/y.rs:3", "boom");
        crate::ble::anexar_rotando(&dir.join(ARCHIVO), &[l.clone()], TOPE_ARCHIVO).unwrap();
        let texto = std::fs::read_to_string(dir.join(ARCHIVO)).unwrap();
        assert_eq!(ultimas(&texto, LINEAS_AL_REGISTRO), vec![l]);
        std::fs::rename(dir.join(ARCHIVO), dir.join(ARCHIVO_ANTERIOR)).unwrap();
        assert!(!dir.join(ARCHIVO).exists() && dir.join(ARCHIVO_ANTERIOR).is_file());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
