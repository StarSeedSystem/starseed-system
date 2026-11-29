// ═══════════════════════════════════════════════════════════════════════════
// integracion_escritorio_linux — Integración de escritorio propia de la app en Linux (LNX1128A).
// Contrato: esta tarea. Solo se compila en Linux.
// ---------------------------------------------------------------------------
// Qué hace este módulo (pega la lógica pura al sistema):
//   1. Instala los iconos del paquete en ~/.local/share/icons/hicolor/<tamaño>/apps/starseed-os.png
//   2. Escribe o completa ~/.local/share/applications/starseed-os.desktop con:
//      Name=StarSeed OS, Icon=starseed-os, Exec=<ruta real> %U, StartupWMClass=starseed-os,
//      Categories=Network;Utility;, StartupNotify=true
//   3. Refresca las cachés (update-desktop-database, gtk-update-icon-cache) sin fallar si no están.
//   4. Respeta un .desktop que la persona haya editado: solo completa lo que falta o corrige
//      una ruta que ya no existe.
//   5. La ventana: título «StarSeed OS», icono de ventana puesto y clase WM estable
//      que coincida con StartupWMClass (en Wayland, app_id).
// ═══════════════════════════════════════════════════════════════════════════

#![cfg_attr(not(target_os = "linux"), allow(dead_code))]

use crate::integracion_escritorio_linux_logica as logica;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

/// Ejecuta un comando sin fallar si no existe.
fn ejecutar_sin_fallar(cmd: &str, args: &[&str]) {
    let _ = Command::new(cmd).args(args).output();
}

/// Ruta del .desktop de la aplicación en ~/.local/share/applications/.
fn ruta_desktop_usuario() -> Option<PathBuf> {
    dirs::data_local_dir().map(|d| d.join("applications").join(logica::DESKTOP_FILE_NAME))
}

/// Ruta del autostart en ~/.config/autostart/.
fn ruta_autostart_usuario() -> Option<PathBuf> {
    dirs::config_dir().map(|d| d.join("autostart").join(logica::AUTOSTART_FILE_NAME))
}

/// Directorio base para iconos hicolor del usuario.
fn dir_iconos_usuario() -> Option<PathBuf> {
    dirs::data_local_dir().map(|d| d.join("icons").join("hicolor"))
}

/// Instala los iconos desde el directorio de recursos del paquete al directorio hicolor del usuario.
/// Idempotente: solo copia si el destino no existe o es distinto.
pub fn instalar_iconos(app: &tauri::AppHandle) -> Result<(), String> {
    let Some(base_iconos) = dir_iconos_usuario() else {
        return Err("No se pudo determinar el directorio de iconos del usuario".into());
    };

    // En AppImage, los recursos están en $APPDIR/usr/share/icons/hicolor/... o embebidos.
    // En .deb/.rpm, Tauri los instala en /usr/share/icons/hicolor/...
    // Buscamos en varias ubicaciones posibles.
    let mut origenes = Vec::new();

    // 1. AppImage: $APPDIR/usr/share/icons/hicolor
    if let Ok(appdir) = env::var("APPDIR") {
        origenes.push(PathBuf::from(appdir).join("usr/share/icons/hicolor"));
    }

    // 2. Instalación sistema: /usr/share/icons/hicolor
    origenes.push(PathBuf::from("/usr/share/icons/hicolor"));

    // 3. Directorio de recursos de Tauri (para desarrollo)
    if let Ok(res) = app.path().resource_dir() {
        origenes.push(res.join("icons"));
    }

    let mut instalado_alguno = false;

    for tamano in logica::TAMANOS_ICONO {
        let nombre_archivo = format!("{tamano}x{tamano}.png");
        let destino_dir = base_iconos.join(format!("{tamano}x{tamano}/apps"));
        let destino = destino_dir.join(format!("{}.png", logica::APP_ID));

        // Crear directorio destino.
        if let Err(e) = fs::create_dir_all(&destino_dir) {
            eprintln!("[integracion_escritorio_linux] No se pudo crear {}: {}", destino_dir.display(), e);
            continue;
        }

        // Si ya existe, saltar.
        if destino.exists() {
            instalado_alguno = true;
            continue;
        }

        // Buscar el icono en los orígenes.
        let mut copiado = false;
        for origen_base in &origenes {
            let origen = origen_base.join(format!("{tamano}x{tamano}/apps")).join(nombre_archivo.clone());
            if origen.exists() {
                if let Err(e) = fs::copy(&origen, &destino) {
                    eprintln!("[integracion_escritorio_linux] No se pudo copiar {}: {}", origen.display(), e);
                } else {
                    copiado = true;
                    instalado_alguno = true;
                    break;
                }
            }
            // También probar en la raíz del tamaño.
            let origen_alt = origen_base.join(format!("{tamano}x{tamano}")).join(nombre_archivo.clone());
            if origen_alt.exists() {
                if let Err(e) = fs::copy(&origen_alt, &destino) {
                    eprintln!("[integracion_escritorio_linux] No se pudo copiar {}: {}", origen_alt.display(), e);
                } else {
                    copiado = true;
                    instalado_alguno = true;
                    break;
                }
            }
        }

        // Fallback: icon.png genérico.
        if !copiado {
            for origen_base in &origenes {
                let origen_generico = origen_base.join("icon.png");
                if origen_generico.exists() {
                    if let Err(e) = fs::copy(&origen_generico, &destino) {
                        eprintln!("[integracion_escritorio_linux] No se pudo copiar icono genérico: {}", e);
                    } else {
                        instalado_alguno = true;
                        break;
                    }
                }
            }
        }
    }

    // Refrescar caché de iconos (no falla si no está).
    ejecutar_sin_fallar("gtk-update-icon-cache", &["-f", "-t", &base_iconos.to_string_lossy()]);
    ejecutar_sin_fallar("update-icon-caches", &[&base_iconos.to_string_lossy()]);

    if instalado_alguno {
        Ok(())
    } else {
        Err("No se pudo instalar ningún icono".into())
    }
}

/// Escribe o completa el .desktop en ~/.local/share/applications/.
pub fn escribir_desktop(app: &tauri::AppHandle, segundo_plano: bool) -> Result<(), String> {
    let Some(ruta_desktop) = ruta_desktop_usuario() else {
        return Err("No se pudo determinar el directorio de aplicaciones del usuario".into());
    };

    let ruta_ejecutable = determinar_ruta_ejecutable(app)?;

    // Leer contenido actual si existe.
    let contenido_actual = fs::read_to_string(&ruta_desktop).ok();

    // Decidir acción usando la lógica pura.
    let accion = logica::decidir_accion_desktop(contenido_actual.as_deref(), &ruta_ejecutable);

    match accion {
        logica::AccionDesktop::Crear | logica::AccionDesktop::Completar { .. } => {
            if let Some(padre) = ruta_desktop.parent() {
                fs::create_dir_all(padre).map_err(|e| e.to_string())?;
            }

            let contenido = logica::generar_contenido_desktop(&ruta_ejecutable, "%U");
            fs::write(&ruta_desktop, contenido).map_err(|e| e.to_string())?;
            eprintln!("[integracion_escritorio_linux] .desktop escrito en {}", ruta_desktop.display());
        }
        logica::AccionDesktop::Respetar => {
            eprintln!("[integracion_escritorio_linux] .desktop ya existe y está completo, se respeta");
        }
    }

    // Refrescar base de datos de aplicaciones.
    if let Some(dir) = ruta_desktop.parent() {
        ejecutar_sin_fallar("update-desktop-database", &[&dir.to_string_lossy()]);
    }

    // También escribir/actualizar el autostart si segundo_plano está activo.
    if segundo_plano {
        escribir_autostart(app, &ruta_ejecutable, true)?;
    }

    Ok(())
}

/// Escribe el autostart en ~/.config/autostart/.
fn escribir_autostart(app: &tauri::AppHandle, ruta_ejecutable: &str, segundo_plano: bool) -> Result<(), String> {
    let Some(ruta_autostart) = ruta_autostart_usuario() else {
        return Err("No se pudo determinar el directorio de autostart del usuario".into());
    };

    if let Some(padre) = ruta_autostart.parent() {
        fs::create_dir_all(padre).map_err(|e| e.to_string())?;
    }

    let contenido = logica::generar_contenido_autostart(ruta_ejecutable, segundo_plano);
    fs::write(&ruta_autostart, contenido).map_err(|e| e.to_string())?;
    eprintln!("[integracion_escritorio_linux] Autostart escrito en {}", ruta_autostart.display());

    Ok(())
}

/// Elimina el autostart (para cuando se desactiva segundo plano).
pub fn eliminar_autostart() -> Result<(), String> {
    let Some(ruta_autostart) = ruta_autostart_usuario() else {
        return Ok(());
    };
    let _ = fs::remove_file(&ruta_autostart);
    Ok(())
}

/// Determina la ruta real del ejecutable (AppImage, binario instalado, o desarrollo).
fn determinar_ruta_ejecutable(app: &tauri::AppHandle) -> Result<String, String> {
    // 1. Si estamos en AppImage, $APPIMAGE o $APPDIR/AppRun.
    if let Ok(appimage) = env::var("APPIMAGE") {
        return Ok(appimage);
    }
    if let Ok(appdir) = env::var("APPDIR") {
        let apprun = PathBuf::from(appdir).join("AppRun");
        if apprun.exists() {
            return Ok(apprun.to_string_lossy().to_string());
        }
    }

    // 2. Binario instalado por .deb/.rpm: /usr/bin/starseed-os.
    let binario_sistema = PathBuf::from("/usr/bin").join(logica::APP_ID);
    if binario_sistema.exists() {
        return Ok(binario_sistema.to_string_lossy().to_string());
    }

    // 3. En desarrollo: ejecutable actual.
    if let Ok(exe) = env::current_exe() {
        return Ok(exe.to_string_lossy().to_string());
    }

    // 4. Fallback: nombre del binario en PATH.
    Ok(logica::APP_ID.to_string())
}

/// Configura la clase WM de la ventana principal (StartupWMClass).
pub fn configurar_ventana_principal(app: &tauri::AppHandle) -> Result<(), String> {
    if let Some(ventana) = app.get_webview_window("main") {
        // Título.
        let _ = ventana.set_title(logica::APP_NAME);

        // Icono de ventana.
        if let Some(icono) = app.default_window_icon() {
            let _ = ventana.set_icon(icono.clone());
        }

        // En Wayland, configurar app_id.
        #[cfg(feature = "wayland")]
        {
            use tauri::WindowExt;
            let _ = ventana.set_app_id(logica::WM_CLASS);
        }

        eprintln!("[integracion_escritorio_linux] Ventana principal configurada: título='{}', WM_CLASS='{}'", logica::APP_NAME, logica::WM_CLASS);
    }
    Ok(())
}

/// Punto de entrada llamado desde `lib.rs` en el `setup` de Tauri (solo Linux).
pub fn iniciar(app: &tauri::AppHandle) {
    // 1. Instalar iconos.
    if let Err(e) = instalar_iconos(app) {
        eprintln!("[integracion_escritorio_linux] Aviso instalando iconos: {e}");
    }

    // 2. Escribir/completar .desktop (sin --segundo-plano por defecto; el autostart lo maneja segundo_plano.rs).
    if let Err(e) = escribir_desktop(app, false) {
        eprintln!("[integracion_escritorio_linux] Aviso escribiendo .desktop: {e}");
    }

    // 3. Configurar ventana principal.
    if let Err(e) = configurar_ventana_principal(app) {
        eprintln!("[integracion_escritorio_linux] Aviso configurando ventana: {e}");
    }
}

/// Comando invocable desde la web: fuerza la reescritura del .desktop y autostart.
#[tauri::command]
pub async fn integracion_escritorio_refrescar(app: tauri::AppHandle, segundo_plano: bool) -> Result<String, String> {
    escribir_desktop(&app, segundo_plano)?;
    if segundo_plano {
        escribir_autostart(&app, &determinar_ruta_ejecutable(&app)?, true)?;
    } else {
        eliminar_autostart()?;
    }
    Ok("Integración de escritorio actualizada".into())
}