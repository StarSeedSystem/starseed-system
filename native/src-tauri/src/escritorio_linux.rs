// ═══════════════════════════════════════════════════════════════════════════
// escritorio_linux — integración con el escritorio de Linux (LNX1128A).
// Contrato: este módulo. Solo se compila en Linux.
// ---------------------------------------------------------------------------
//   · al arrancar (y tras cada actualización, porque la app se reinicia): instala
//     el icono embebido en ~/.local/share/icons/hicolor/<tamaño>/apps/ y en
//     ~/.local/share/pixmaps, y escribe/COMPLETA ~/.local/share/applications/
//     starseed-os.desktop (sin sudo, idempotente). Respeta lo que la persona editó.
//   · fija el título, el icono de ventana y una clase WM estable (`starseed-os`)
//     que coincide con StartupWMClass (y con el app_id de Wayland).
//   · tras actualizar, decide si abre la ventana, se queda en segundo plano con un
//     aviso que la abre, o sigue como estaba (ver escritorio_linux_logica.rs).
// ═══════════════════════════════════════════════════════════════════════════

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use tauri::{AppHandle, Manager};

use crate::escritorio_linux_logica as logica;

const ARCHIVO_DESKTOP: &str = "starseed-os.desktop";
const ARCHIVO_INTENCION: &str = "reapertura.json";

/// Intención que deja el proceso que se reinicia para el siguiente arranque.
#[derive(serde::Serialize, serde::Deserialize, Default)]
#[serde(default)]
struct Intencion {
    mostrar: bool,
    version: Option<String>,
}

/// Antes de crear ninguna ventana: nombre y clase que verá el gestor de ventanas.
pub fn preparar_entorno() {
    gtk::glib::set_prgname(Some(logica::CLASE_WM));
    gtk::gdk::set_program_class(logica::CLASE_WM);
}

/// Título, icono y nombre de icono de la ventana principal (ya creada).
pub fn preparar_ventana(app: &AppHandle) {
    let Some(win) = app.get_webview_window("main") else { return };
    let _ = win.set_title(logica::NOMBRE);
    if let Some(icono) = app.default_window_icon() {
        let _ = win.set_icon(icono.clone());
    }
    if let Ok(gtk_win) = win.gtk_window() {
        use gtk::prelude::GtkWindowExt;
        gtk_win.set_icon_name(Some(logica::ID_ICONO));
    }
}

/// Punto de entrada desde el `setup` de Tauri (Linux, tras segundo_plano::iniciar).
pub fn iniciar(app: &AppHandle) {
    preparar_ventana(app);
    let icono = app.default_window_icon().map(|i| i.clone().to_owned());
    std::thread::spawn(move || integrar(icono));
    reapertura(app);
}

/// Ruta real del ejecutable: el AppImage si lo hay; si no, el binario instalado.
fn ruta_ejecutable() -> String {
    if let Ok(appimage) = std::env::var("APPIMAGE") {
        if !appimage.trim().is_empty() {
            return appimage;
        }
    }
    std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(|_| "starseed-native".to_string())
}

fn citar(ruta: &str) -> String {
    if ruta.chars().any(char::is_whitespace) || ruta.contains('"') {
        format!("\"{}\"", ruta.replace('"', "\\\""))
    } else {
        ruta.to_string()
    }
}

/// Escribe o completa el .desktop y los iconos; refresca las cachés si existen.
fn integrar(icono: Option<tauri::image::Image<'static>>) {
    let Some(home) = std::env::var_os("HOME").map(PathBuf::from) else { return };
    let exec = format!("{} %U", citar(&ruta_ejecutable()));
    let apps = home.join(".local/share/applications");
    let _ = fs::create_dir_all(&apps);
    let destino = apps.join(ARCHIVO_DESKTOP);
    let previo = fs::read_to_string(&destino).ok();
    let texto = logica::componer_desktop(previo.as_deref(), &exec, logica::CLASE_WM, |p| Path::new(p).exists());
    if previo.as_deref() != Some(texto.as_str()) {
        let _ = fs::write(&destino, texto);
    }
    if let Some(icono) = icono {
        instalar_icono(&home, &icono);
    }
    refrescar_caches(&home);
}

fn instalar_icono(home: &Path, icono: &tauri::image::Image<'_>) {
    let (w, h) = (icono.width(), icono.height());
    if w == 0 || h == 0 {
        return;
    }
    let Some(imagen) = image::RgbaImage::from_raw(w, h, icono.rgba().to_vec()) else { return };
    let dir = home.join(format!(".local/share/icons/hicolor/{w}x{h}/apps"));
    let _ = fs::create_dir_all(&dir);
    let _ = imagen.save(dir.join("starseed-os.png"));
    let pixmaps = home.join(".local/share/pixmaps");
    let _ = fs::create_dir_all(&pixmaps);
    let _ = imagen.save(pixmaps.join("starseed-os.png"));
}

fn refrescar_caches(home: &Path) {
    let apps = home.join(".local/share/applications");
    let _ = Command::new("update-desktop-database").arg(&apps).status();
    let hicolor = home.join(".local/share/icons/hicolor");
    if hicolor.join("index.theme").exists() {
        let _ = Command::new("gtk-update-icon-cache").arg("-f").arg("-t").arg(&hicolor).status();
    }
}

/// Deja anotado, antes de reiniciar, si la próxima vez toca abrir la ventana.
pub fn anotar_reapertura(app: &AppHandle, mostrar: bool, version: Option<&str>) {
    let Ok(dir) = app.path().app_config_dir() else { return };
    let _ = fs::create_dir_all(&dir);
    let intencion = Intencion { mostrar, version: version.map(str::to_string) };
    if let Ok(texto) = serde_json::to_string(&intencion) {
        let _ = fs::write(dir.join(ARCHIVO_INTENCION), texto);
    }
}

fn leer_y_consumir_intencion(app: &AppHandle) -> Option<Intencion> {
    let dir = app.path().app_config_dir().ok()?;
    let ruta = dir.join(ARCHIVO_INTENCION);
    let texto = fs::read_to_string(&ruta).ok()?;
    let _ = fs::remove_file(&ruta);
    serde_json::from_str(&texto).ok()
}

fn reapertura(app: &AppHandle) {
    let automatico = std::env::args().any(|a| a == crate::segundo_plano::ARG_SEGUNDO_PLANO);
    let intencion = leer_y_consumir_intencion(app);
    let (hubo, mostrar, version) = match &intencion {
        Some(i) => (true, i.mostrar, i.version.as_deref()),
        None => (false, false, None),
    };
    match logica::decidir_desde_intencion(hubo, mostrar, version, automatico) {
        logica::Reapertura::Mostrar => crate::segundo_plano::mostrar(app),
        logica::Reapertura::AvisoActualizado { version } => {
            ocultar(app);
            avisar_actualizado(app, &version);
        }
        logica::Reapertura::Normal => {}
    }
}

fn ocultar(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.hide();
    }
}

fn avisar_actualizado(app: &AppHandle, version: &str) {
    use tauri_plugin_notification::NotificationExt;
    // `ruta` la lee el manejador de avisos_mensajes: al pulsar, muestra la ventana.
    let _ = app
        .notification()
        .builder()
        .title("StarSeed OS se actualizó")
        .body(format!("StarSeed OS se actualizó a la {version}. Pulsa este aviso para abrir la ventana."))
        .extra("ruta", "/")
        .show();
}
