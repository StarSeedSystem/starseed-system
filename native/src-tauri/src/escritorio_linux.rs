// ═══════════════════════════════════════════════════════════════════════════
// escritorio_linux — integración real con el escritorio de Linux (LNX1128A).
// Solo se compila en Linux. La lógica (qué se escribe y cuándo se respeta lo
// que editó la persona) vive en `escritorio_linux_logica` y se prueba aparte.
// ---------------------------------------------------------------------------
// Qué hace, al arrancar y tras cada actualización, sin sudo e idempotente:
//   · fija la clase WM estable (`starseed-os`) y el título «StarSeed OS»;
//   · instala los iconos del paquete en el tema hicolor del usuario;
//   · escribe/completa `~/.local/share/applications/starseed-os.desktop`;
//   · refresca las cachés de escritorio e iconos si están disponibles;
//   · deja una marca para que, al volver de una actualización, la ventana
//     aparezca si estaba visible o se quede en la bandeja con un aviso.
// ═══════════════════════════════════════════════════════════════════════════

#![allow(dead_code)]

use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use tauri::{AppHandle, Manager};

use crate::escritorio_linux_logica as l;

const ICONO_32: &[u8] = include_bytes!("../icons/32x32.png");
const ICONO_128: &[u8] = include_bytes!("../icons/128x128.png");
const ICONO_256: &[u8] = include_bytes!("../icons/128x128@2x.png");

/// Archivo pequeño en `<app_config_dir>` que sobrevive al reinicio de la app.
const ARCHIVO_MARCA: &str = "reapertura.json";

/// Fija la clase WM ANTES de crear la primera ventana. Así `StartupWMClass`
/// del `.desktop` coincide siempre, tanto en X11 como en el `app_id` de Wayland.
pub fn preparar_clase_wm() {
    gtk::glib::set_prgname(Some(l::CLASE_WM));
    gtk::glib::set_application_name(l::CLASE_WM);
}

fn casa() -> Option<PathBuf> {
    std::env::var_os("HOME").map(PathBuf::from).filter(|p| !p.as_os_str().is_empty())
}

fn exec_real() -> String {
    let exe = std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(|_| "starseed-native".to_string());
    let appimage = std::env::var("APPIMAGE").ok();
    l::exec_de_lanzamiento(appimage.as_deref(), &exe)
}

fn instalar_icono(casa: &Path, tamano: u32, bytes: &[u8]) {
    let ruta = PathBuf::from(l::ruta_icono(&casa.to_string_lossy(), tamano));
    if let Ok(actual) = fs::read(&ruta) {
        if actual == bytes {
            return; // ya está igual: no se toca
        }
    }
    if let Some(dir) = ruta.parent() {
        if fs::create_dir_all(dir).is_err() {
            return;
        }
    }
    let _ = fs::write(&ruta, bytes);
}

fn instalar_iconos(casa: &Path) {
    instalar_icono(casa, 32, ICONO_32);
    instalar_icono(casa, 128, ICONO_128);
    instalar_icono(casa, 256, ICONO_256);
}

fn exec_vigente(existente: Option<&str>) -> bool {
    let Some(texto) = existente else { return false };
    texto
        .lines()
        .find_map(|linea| l::ruta_de_exec(linea))
        .map(|ruta| !ruta.trim().is_empty() && Path::new(ruta.trim()).exists())
        .unwrap_or(false)
}

fn escribir_desktop(casa: &Path, exec: &str) {
    let ruta = PathBuf::from(l::ruta_desktop(&casa.to_string_lossy()));
    let existente = fs::read_to_string(&ruta).ok();
    let vigente = exec_vigente(existente.as_deref());
    let datos = l::DatosDesktop {
        exec,
        nombre: l::NOMBRE_APP,
        icono: l::NOMBRE_ICONO,
        clase_wm: l::CLASE_WM,
    };
    let nuevo = l::fusionar_desktop(existente.as_deref(), &datos, vigente);
    if existente.as_deref() == Some(nuevo.as_str()) {
        return; // idempotente: mismo contenido, ni se reescribe
    }
    if let Some(dir) = ruta.parent() {
        if fs::create_dir_all(dir).is_err() {
            return;
        }
    }
    let _ = fs::write(&ruta, nuevo);
}

fn refrescar_caches(casa: &Path) {
    let aplicaciones = casa.join(".local/share/applications");
    let _ = Command::new("update-desktop-database")
        .arg(&aplicaciones)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
    let hicolor = casa.join(".local/share/icons/hicolor");
    let _ = Command::new("gtk-update-icon-cache")
        .args(["-f", "-t"])
        .arg(&hicolor)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}

/// En .deb/.rpm el paquete deja «StarSeed OS.desktop» (nombre del producto), que
/// no coincide con el `app_id`/`WM_CLASS` de la ventana. Nuestra entrada
/// «starseed-os.desktop» sí coincide: se oculta la del paquete para no duplicar
/// el icono en el menú, salvo que la persona ya tenga un archivo con ese nombre.
fn ocultar_duplicado_del_paquete(casa: &Path) {
    let sistema = Path::new("/usr/share/applications").join(l::DESKTOP_DEL_PAQUETE);
    let usuario = casa.join(".local/share/applications").join(l::DESKTOP_DEL_PAQUETE);
    if !l::debe_ocultar_paquete(sistema.exists(), usuario.exists()) {
        return;
    }
    if let Some(dir) = usuario.parent() {
        let _ = fs::create_dir_all(dir);
    }
    let _ = fs::write(&usuario, l::CONTENIDO_OCULTO);
}

fn poner_ventana(app: &AppHandle) {
    let Some(win) = app.get_webview_window("main") else { return };
    let _ = win.set_title(l::NOMBRE_APP);
    if let Some(icono) = app.default_window_icon() {
        let _ = win.set_icon(icono.clone());
    }
}

/// Punto de entrada: deja el escritorio listo. Nunca falla (todo es best-effort).
pub fn integrar(app: &AppHandle) {
    let Some(casa) = casa() else { return };
    instalar_iconos(&casa);
    escribir_desktop(&casa, &exec_real());
    ocultar_duplicado_del_paquete(&casa);
    refrescar_caches(&casa);
    poner_ventana(app);
}

/// Deja anotado qué debe pasar al volver del reinicio por actualización.
pub fn anotar_reapertura(app: &AppHandle, reapertura: l::Reapertura, version: &str) {
    let Ok(dir) = app.path().app_config_dir() else { return };
    let _ = fs::create_dir_all(&dir);
    let marca = l::MarcaReinicio {
        mostrar: reapertura == l::Reapertura::Mostrar,
        version: version.to_string(),
    };
    let _ = fs::write(dir.join(ARCHIVO_MARCA), l::serializar_marca(&marca));
}

/// Al arrancar: aplica la marca (si la hay) y la borra. Si toca segundo plano,
/// deja el aviso «StarSeed OS se actualizó a la X», que abre la app al pulsarlo.
pub fn aplicar_reapertura(app: &AppHandle) {
    let Ok(dir) = app.path().app_config_dir() else { return };
    let ruta = dir.join(ARCHIVO_MARCA);
    let Ok(texto) = fs::read_to_string(&ruta) else { return };
    let _ = fs::remove_file(&ruta);
    let Some(marca) = l::leer_marca(&texto) else { return };
    if marca.mostrar {
        crate::segundo_plano::mostrar(app);
        return;
    }
    use tauri_plugin_notification::NotificationExt;
    let _ = app
        .notification()
        .builder()
        .title(l::NOMBRE_APP)
        .body(l::texto_actualizada(&marca.version))
        .extra("ruta", "/")
        .show();
}
