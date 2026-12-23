// ═══════════════════════════════════════════════════════════════════════════
// escritorio_linux — integración de escritorio de StarSeed OS en Linux (LNX1128 · 2026-11-28).
// Solo se compila en Linux. La decisión (qué escribir y qué respetar) vive en
// escritorio_linux_logica y se prueba allí; aquí solo hay E/S.
// ---------------------------------------------------------------------------
//   1. Al arrancar (y por tanto tras cada actualización, que relanza la app), si corre como
//      AppImage: instala los iconos embebidos en ~/.local/share/icons/hicolor/<t>x<t>/apps/,
//      escribe o completa ~/.local/share/applications/starseed-os.desktop (nombre «StarSeed OS»,
//      Icon, StartupWMClass, StartupNotify) y añade el icono al arranque automático.
//      Idempotente, sin sudo, sin pisar lo que la persona editó.
//   2. Pone el icono a la ventana principal (antes salía sin icono en la barra de tareas).
// ═══════════════════════════════════════════════════════════════════════════

#![allow(dead_code)]

use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use crate::escritorio_linux_logica as logica;
use tauri::{AppHandle, Manager};

const ARCHIVO_AUTOSTART: &str = "StarSeed OS.desktop";

/// Iconos embebidos (los genera `tauri icon` antes de compilar, igual que los del paquete).
fn iconos() -> [(u32, &'static [u8]); 5] {
    [
        (32, include_bytes!("../icons/32x32.png") as &'static [u8]),
        (64, include_bytes!("../icons/64x64.png") as &'static [u8]),
        (128, include_bytes!("../icons/128x128.png") as &'static [u8]),
        (256, include_bytes!("../icons/128x128@2x.png") as &'static [u8]),
        (512, include_bytes!("../icons/icon.png") as &'static [u8]),
    ]
}

pub(crate) fn dir_datos() -> Option<PathBuf> {
    if let Some(x) = std::env::var_os("XDG_DATA_HOME") {
        let p = PathBuf::from(x);
        if p.is_absolute() {
            return Some(p);
        }
    }
    std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local").join("share"))
}

fn dir_autostart() -> Option<PathBuf> {
    if let Some(x) = std::env::var_os("XDG_CONFIG_HOME") {
        let p = PathBuf::from(x);
        if p.is_absolute() {
            return Some(p.join("autostart"));
        }
    }
    std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config").join("autostart"))
}

/// Escribe `bytes` en `ruta` si el contenido es distinto (por un archivo temporal y renombrando).
/// Devuelve true si escribió.
pub(crate) fn escribir_si_distinto(ruta: &Path, bytes: &[u8]) -> bool {
    if fs::read(ruta).map(|b| b == bytes).unwrap_or(false) {
        return false;
    }
    if let Some(padre) = ruta.parent() {
        if fs::create_dir_all(padre).is_err() {
            return false;
        }
    }
    let mut tmp = ruta.as_os_str().to_os_string();
    tmp.push(".tmp-starseed");
    let tmp = PathBuf::from(tmp);
    if fs::write(&tmp, bytes).is_err() {
        return false;
    }
    if fs::rename(&tmp, ruta).is_err() {
        let _ = fs::remove_file(&tmp);
        return false;
    }
    true
}

/// ¿Existe todavía el programa del `Exec=` de este lanzador?
fn exec_existe(texto: &str) -> bool {
    for l in texto.lines() {
        if let Some(valor) = l.trim().strip_prefix("Exec=") {
            return logica::programa_de_exec(valor).map(|p| Path::new(&p).exists()).unwrap_or(false);
        }
    }
    false
}

fn comando_silencioso(programa: &str) -> Command {
    let mut c = Command::new(programa);
    c.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    // El entorno del AppImage (LD_LIBRARY_PATH…) no debe filtrarse a las herramientas del sistema.
    crate::entorno_hijos::aplicar_a_comando(&mut c);
    c
}

/// Refresca las cachés de menús e iconos; si las herramientas no están, no pasa nada.
pub(crate) fn refrescar_caches(datos: &Path) {
    let _ = comando_silencioso("update-desktop-database").arg(datos.join("applications")).status();
    let _ = comando_silencioso("gtk-update-icon-cache")
        .args(["-f", "-t"])
        .arg(datos.join("icons").join("hicolor"))
        .status();
}

/// (ABR1223) ¿Se usa aquí el gestor de archivos de esta ruta (Nautilus, Nemo o KDE)? Por su programa o su carpeta.
pub(crate) fn gestor_presente(relativa: &str) -> bool {
    let programas: &[&str] = match relativa.split('/').next() {
        Some("nautilus") => &["nautilus"],
        Some("nemo") => &["nemo"],
        _ => &["dolphin"],
    };
    std::env::var_os("PATH").is_some_and(|p| std::env::split_paths(&p).any(|d| programas.iter().any(|n| d.join(n).is_file())))
}

/// (ABR1223) Los iconos que nombran los menús; el .deb y el .rpm traen el suyo con otro nombre.
pub(crate) fn instalar_iconos(datos: &Path) {
    for (tam, bytes) in iconos() {
        escribir_si_distinto(&datos.join(logica::ruta_icono_relativa(tam)), bytes);
    }
}

/// Hace la integración. Devuelve true si cambió algo en disco.
pub fn integrar() -> bool {
    let appimage = std::env::var_os("APPIMAGE").map(|v| v.to_string_lossy().to_string());
    if appimage.is_none() {
        return false;
    }
    let Some(datos) = dir_datos() else { return false };
    let mut cambio = false;
    for (tam, bytes) in iconos() {
        if escribir_si_distinto(&datos.join(logica::ruta_icono_relativa(tam)), bytes) {
            cambio = true;
        }
    }
    let ruta_desktop = datos.join("applications").join(logica::ARCHIVO_DESKTOP);
    let actual = fs::read_to_string(&ruta_desktop).ok();
    let existe = actual.as_deref().map(exec_existe).unwrap_or(false);
    let ruta_auto = dir_autostart().map(|d| d.join(ARCHIVO_AUTOSTART));
    let auto_actual = ruta_auto.as_ref().and_then(|r| fs::read_to_string(r).ok());
    let plan = logica::planificar(appimage.as_deref(), actual.as_deref(), existe, auto_actual.as_deref());
    if let Some(texto) = plan.desktop {
        if escribir_si_distinto(&ruta_desktop, texto.as_bytes()) {
            let _ = fs::set_permissions(&ruta_desktop, fs::Permissions::from_mode(0o755));
            cambio = true;
        }
    }
    if let (Some(texto), Some(ruta)) = (plan.autostart, ruta_auto) {
        if escribir_si_distinto(&ruta, texto.as_bytes()) {
            cambio = true;
        }
    }
    if cambio {
        refrescar_caches(&datos);
    }
    cambio
}

/// Icono de la ventana: el PNG de 256 px embebido, decodificado a RGBA.
fn icono_ventana() -> Option<tauri::image::Image<'static>> {
    let (_, bytes) = iconos().into_iter().find(|(t, _)| *t == 256)?;
    let rgba = image::load_from_memory(bytes).ok()?.to_rgba8();
    let (ancho, alto) = rgba.dimensions();
    Some(tauri::image::Image::new_owned(rgba.into_raw(), ancho, alto))
}

/// Punto de entrada desde `lib.rs` (setup, solo StarSeed OS en Linux).
pub fn iniciar(app: &AppHandle) {
    if let Some(ventana) = app.get_webview_window("main") {
        if let Some(icono) = icono_ventana() {
            let _ = ventana.set_icon(icono);
        }
    }
    // La E/S de disco y las herramientas del sistema van en un hilo: no frenan el arranque.
    std::thread::spawn(|| {
        let cambio = integrar();
        eprintln!("[escritorio_linux] integración de escritorio {}", if cambio { "actualizada" } else { "al día" });
    });
}
