// ═══════════════════════════════════════════════════════════════════════════
// escritorio_linux — integración de escritorio de StarSeed OS en Linux
// (LNX1128A · 2026-11-29). Solo se compila en Linux.
// ---------------------------------------------------------------------------
// Pega la lógica pura de `escritorio_linux_logica` al sistema, sin sudo y de
// forma idempotente:
//   · deja el icono del paquete en `~/.local/share/icons/hicolor/<tamaño>/apps/`;
//   · escribe o completa `~/.local/share/applications/starseed-os.desktop`
//     (`Name=StarSeed OS`, `Icon=starseed-os`, `StartupWMClass=starseed-os`);
//   · refresca las cachés si las herramientas existen (nunca falla por eso);
//   · fija el título, el icono y la clase WM de la ventana;
//   · tras actualizar, relanza sin heredar `--segundo-plano` a ciegas y deja el
//     aviso «StarSeed OS se actualizó a la X» cuando toca seguir en segundo plano.
// Lo llama `lib.rs` al arrancar (y por tanto tras cada actualización, que reinicia).
// ═══════════════════════════════════════════════════════════════════════════

use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};

use crate::escritorio_linux_logica as logica;

/// PNG del icono de StarSeed OS incluido en el binario (fuente del paquete).
const ICONO_PNG: &[u8] = include_bytes!("../../icons-src/os.png");
/// Archivo donde se apunta la versión a la que se actualizó, para avisar al volver.
const ARCHIVO_AVISO: &str = "aviso-actualizacion.txt";

/// Integra la app en el escritorio y ajusta la ventana. Se llama desde `setup`.
pub fn integrar(app: &AppHandle) {
    fijar_ventana(app);
    // El trabajo de disco y de cachés no bloquea el arranque de la web.
    std::thread::spawn(|| {
        let Some(home) = casa() else {
            eprintln!("[escritorio] sin HOME: no se integra el .desktop ni el icono");
            return;
        };
        instalar_iconos(&home);
        // Si el paquete (.deb/.rpm) ya dejó un .desktop de sistema completo, no se
        // crea otro de usuario con el mismo nombre (saldrían dos en el menú).
        if !sistema_completo() {
            escribir_desktop(&home, &ruta_ejecutable(), logica::CLASE_WM);
        }
        refrescar_caches(&home);
    });
}

/// Título «StarSeed OS» e icono de ventana. Debe correr en el hilo principal.
pub fn fijar_ventana(app: &AppHandle) {
    let Some(ventana) = app.get_webview_window("main") else { return };
    let _ = ventana.set_title(logica::NOMBRE_APP);
    if let Some(icono) = app.default_window_icon() {
        let _ = ventana.set_icon(icono.clone());
    }
}

/// Fija la clase WM ANTES de crear la ventana. GTK la usa para `WM_CLASS` (X11)
/// y para el `app_id` (Wayland), de modo que coincide con `StartupWMClass`.
pub fn preparar_clase_wm() {
    gtk::glib::set_prgname(Some(logica::CLASE_WM));
    gtk::gdk::set_program_class(logica::CLASE_WM);
}

/// ¿Se arrancó con el sistema (`--segundo-plano`)?
pub fn arranque_automatico() -> bool {
    std::env::args_os().any(|a| a.to_string_lossy() == logica::ARG_SEGUNDO_PLANO)
}

fn casa() -> Option<PathBuf> {
    std::env::var_os("HOME").map(PathBuf::from).filter(|p| p.is_dir())
}

/// Ruta real del ejecutable: el AppImage exterior si se está ejecutando uno.
fn ruta_ejecutable() -> String {
    if let Some(appimage) = std::env::var_os("APPIMAGE") {
        if !appimage.is_empty() {
            return appimage.to_string_lossy().into_owned();
        }
    }
    std::env::current_exe()
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_else(|_| "starseed-native".to_string())
}

/// ¿El paquete instalado ya trae un .desktop de sistema con icono y clase WM?
fn sistema_completo() -> bool {
    ["starseed-native.desktop", "star-seed-os.desktop", "StarSeed OS.desktop"]
        .iter()
        .filter_map(|nombre| fs::read_to_string(Path::new("/usr/share/applications").join(nombre)).ok())
        .any(|texto| {
            let icono = logica::valor_clave(&texto, "Icon").unwrap_or_default();
            let clase = logica::valor_clave(&texto, "StartupWMClass").unwrap_or_default();
            !icono.trim().is_empty() && !clase.trim().is_empty()
        })
}

/// Deja el icono del paquete en cada tamaño de `hicolor` (idempotente).
fn instalar_iconos(home: &Path) {
    let base = home.join(".local/share/icons/hicolor");
    let mut destinos: Vec<PathBuf> = logica::TAMANOS_ICONO
        .iter()
        .map(|t| base.join(format!("{t}x{t}/apps")).join(format!("{}.png", logica::ID_ICONO)))
        .collect();
    destinos.push(base.join("scalable/apps").join(format!("{}.png", logica::ID_ICONO)));
    for destino in destinos {
        if fs::read(&destino).map(|b| b.as_slice() == ICONO_PNG).unwrap_or(false) {
            continue; // ya está igual: nada que hacer
        }
        if let Some(dir) = destino.parent() {
            if fs::create_dir_all(dir).is_err() {
                continue;
            }
        }
        if let Err(e) = fs::write(&destino, ICONO_PNG) {
            eprintln!("[escritorio] no se pudo escribir {}: {e}", destino.display());
        }
    }
}

/// Escribe o completa el .desktop sin pisar lo que la persona haya editado.
fn escribir_desktop(home: &Path, exec: &str, clase_wm: &str) {
    let ruta = home.join(logica::RUTA_DESKTOP);
    let existente = fs::read_to_string(&ruta).ok();
    let Some(contenido) = logica::completar_desktop(existente.as_deref(), exec, clase_wm, |p| Path::new(p).exists())
    else {
        return;
    };
    if let Some(dir) = ruta.parent() {
        let _ = fs::create_dir_all(dir);
    }
    if let Err(e) = fs::write(&ruta, contenido) {
        eprintln!("[escritorio] no se pudo escribir {}: {e}", ruta.display());
    }
}

/// Refresca las cachés del escritorio si las herramientas existen. Nunca falla.
fn refrescar_caches(home: &Path) {
    let apps = home.join(".local/share/applications");
    let iconos = home.join(".local/share/icons/hicolor");
    let _ = std::process::Command::new("update-desktop-database").arg(&apps).status();
    let _ = std::process::Command::new("gtk-update-icon-cache").args(["-f", "-t"]).arg(&iconos).status();
}

/// Apunta la versión a la que se acaba de actualizar (se avisa al volver).
pub fn marcar_actualizacion(app: &AppHandle, version: &str) {
    if let Ok(dir) = app.path().app_config_dir() {
        let _ = fs::create_dir_all(&dir);
        let _ = fs::write(dir.join(ARCHIVO_AVISO), version);
    }
}

/// Si quedó pendiente un aviso de actualización, lo muestra y lo borra.
/// Pulsarlo abre la ventana (lo atiende `avisos_mensajes`, dueño del `on_action`).
pub fn avisar_actualizacion_pendiente(app: &AppHandle) {
    let Ok(dir) = app.path().app_config_dir() else { return };
    let archivo = dir.join(ARCHIVO_AVISO);
    let Ok(texto) = fs::read_to_string(&archivo) else { return };
    let _ = fs::remove_file(&archivo);
    let Some(version) = logica::version_de_aviso(&texto) else { return };
    use tauri_plugin_notification::NotificationExt;
    let _ = app
        .notification()
        .builder()
        .title(logica::NOMBRE_APP)
        .body(logica::aviso_actualizado(&version))
        .extra("abrir-ventana", true)
        .show();
}

/// Relanza la app con los argumentos corregidos. `abrir_ventana=false` conserva
/// el segundo plano (y asegura el argumento una sola vez).
pub fn relanzar(app: &AppHandle, abrir_ventana: bool) {
    let exe = ruta_ejecutable();
    let actuales: Vec<String> = std::env::args_os()
        .skip(1)
        .map(|a: OsString| a.to_string_lossy().into_owned())
        .collect();
    let args = if abrir_ventana {
        logica::argumentos_con_ventana(&actuales)
    } else {
        logica::argumentos_en_segundo_plano(&actuales)
    };
    match std::process::Command::new(&exe).args(&args).spawn() {
        Ok(_) => std::process::exit(0),
        Err(e) => {
            eprintln!("[escritorio] no se pudo relanzar «{exe}»: {e}; se usa el reinicio de Tauri");
            app.restart();
        }
    }
}

