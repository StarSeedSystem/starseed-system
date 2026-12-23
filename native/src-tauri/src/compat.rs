//! (CMP1223A) Abre un programa de otro sistema con el motor que haya instalado en este aparato (contenedor de
//! Linux, Wine, Waydroid, QEMU o BoxCraft). Solo escritorio. En los teléfonos y en la web trabaja el Linux integrado, que corre
//! dentro de la página y no pasa por aquí.
//!
//! Reglas: exige «acceso al equipo» y un «sí» nativo cada vez; el programa recibe una COPIA en una carpeta propia
//! de esa apertura, nunca la carpeta personal (una imagen de sistema se abre donde está, solo para leer); no instala motores; no pasa por una terminal.
//! Lo puro está en `compat_logica.rs`. Contrato: architecture/programas-de-otros-sistemas-1223.md.

use crate::compat_logica as l;
use crate::{acceso_equipo, disco};
use base64::Engine;
use serde::Serialize;
use std::collections::HashSet;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex, MutexGuard, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_dialog::DialogExt;

pub const EVENTO_SALIDA: &str = "starseed://compat-salida";

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MotorInstalado {
    pub id: String,
    pub instalado: bool,
    pub aislado: bool,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct EstadoCompat {
    /// "macos" | "windows" | "linux"
    pub sistema: String,
    /// "aarch64" | "x86_64"
    pub arquitectura: String,
    /// Solo los motores que existen para este sistema.
    pub motores: Vec<MotorInstalado>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ArchivoCambiado {
    pub ruta: String,
    pub nombre: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ResultadoCompat {
    /// Código de salida del programa (None si se paró).
    pub codigo: Option<i32>,
    pub salida: String,
    pub parado: bool,
    /// Lo que el programa cambió o creó en su carpeta.
    pub cambiados: Vec<ArchivoCambiado>,
}

fn parados() -> MutexGuard<'static, HashSet<String>> {
    static P: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
    P.get_or_init(|| Mutex::new(HashSet::new())).lock().unwrap_or_else(|e| e.into_inner())
}

fn sistema() -> &'static str {
    std::env::consts::OS
}

fn buscar(app: &AppHandle, motor: l::Motor) -> Option<PathBuf> {
    l::buscar(motor, sistema(), app.path().home_dir().ok().as_deref(), Path::is_file)
}

/// Qué motores hay instalados. Solo mira si existen: no ejecuta nada.
#[tauri::command]
pub fn compat_estado(app: AppHandle) -> EstadoCompat {
    let motores = l::MOTORES
        .into_iter()
        .filter(|m| !m.rutas(sistema()).is_empty())
        .map(|m| MotorInstalado { id: m.id().into(), instalado: buscar(&app, m).is_some(), aislado: m.aislado() })
        .collect();
    EstadoCompat { sistema: sistema().into(), arquitectura: std::env::consts::ARCH.into(), motores }
}

/// Para la apertura `id` (la página lo elige al abrir).
#[tauri::command]
pub fn compat_parar(id: String) {
    parados().insert(id);
}

/// (nombre, tamaño, fecha) de los archivos sueltos de la carpeta.
fn foto(carpeta: &Path) -> HashSet<(String, u64, Option<SystemTime>)> {
    std::fs::read_dir(carpeta)
        .map(|d| {
            d.flatten()
                .filter_map(|e| {
                    // `symlink_metadata`: un enlace que deje el programa no se sigue ni se devuelve.
                    let m = std::fs::symlink_metadata(e.path()).ok()?;
                    m.is_file().then(|| (e.file_name().to_string_lossy().to_string(), m.len(), m.modified().ok()))
                })
                .collect()
        })
        .unwrap_or_default()
}

fn leer_en_hilo(mut r: impl Read + Send + 'static, salida: Arc<Mutex<String>>, app: AppHandle, id: String) -> std::thread::JoinHandle<()> {
    std::thread::spawn(move || {
        let mut b = [0u8; 8192];
        while let Ok(n) = r.read(&mut b) {
            if n == 0 {
                break;
            }
            let t = String::from_utf8_lossy(&b[..n]).to_string();
            let lleno = l::acumular(&mut salida.lock().unwrap_or_else(|e| e.into_inner()), &t);
            // Pasado el tope se sigue leyendo (si no, el programa se bloquearía), pero no se guarda ni se manda.
            if !lleno {
                let _ = app.emit(EVENTO_SALIDA, serde_json::json!({ "id": id, "texto": t }));
            }
        }
    })
}

fn correr(app: &AppHandle, id: &str, motor: l::Motor, programa: &Path, carpeta: &Path, ordenes: &[Vec<String>]) -> Result<ResultadoCompat, String> {
    let salida = Arc::new(Mutex::new(String::new()));
    let antes = foto(carpeta);
    let mut codigo = None;
    let mut parado = false;
    for (i, args) in ordenes.iter().enumerate() {
        let mut o = disco::orden(&programa.to_string_lossy());
        o.args(args).current_dir(carpeta).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
        if motor == l::Motor::Wine {
            // Un Windows propio de StarSeed OS: no toca el que la persona tenga en ~/.wine.
            let prefijo = raiz(app)?.join("wine");
            std::fs::create_dir_all(&prefijo).map_err(|e| e.to_string())?;
            o.env("WINEPREFIX", prefijo).env("WINEDEBUG", "-all");
        }
        let mut hijo = o.spawn().map_err(|e| format!("No se pudo abrir: {e}"))?;
        let hilos: Vec<_> = [
            hijo.stdout.take().map(|r| leer_en_hilo(r, salida.clone(), app.clone(), id.into())),
            hijo.stderr.take().map(|r| leer_en_hilo(r, salida.clone(), app.clone(), id.into())),
        ]
        .into_iter()
        .flatten()
        .collect();
        let fin = loop {
            match hijo.try_wait() {
                Ok(Some(s)) => break Some(s),
                Ok(None) => {}
                Err(e) => return Err(format!("Se perdió el programa: {e}")),
            }
            if parados().remove(id) {
                let _ = hijo.kill();
                let _ = hijo.wait();
                parado = true;
                break None;
            }
            std::thread::sleep(Duration::from_millis(150));
        };
        // Un nieto del programa puede quedarse con la salida abierta: solo se espera a los hilos si acabó solo.
        if fin.is_some() && motor != l::Motor::Wine {
            for h in hilos {
                let _ = h.join();
            }
        }
        codigo = fin.and_then(|s| s.code());
        if parado || (i + 1 < ordenes.len() && codigo != Some(0)) {
            break;
        }
    }
    let cambiados = foto(carpeta)
        .difference(&antes)
        .map(|(n, _, _)| ArchivoCambiado { ruta: carpeta.join(n).to_string_lossy().to_string(), nombre: n.clone() })
        .collect();
    let salida = salida.lock().unwrap_or_else(|e| e.into_inner()).clone();
    Ok(ResultadoCompat { codigo, salida, parado, cambiados })
}

fn raiz(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("otros-sistemas"))
}

/// Abre `nombre` con `motor`. Llega por `ruta` (un archivo del aparato) o por `datos` (base64, de la web). Si es una
/// imagen de sistema elegida en la web, sin ruta, la persona la señala en el selector del sistema.
#[tauri::command]
pub async fn compat_abrir(
    app: AppHandle,
    webview: tauri::Webview,
    id: String,
    motor: String,
    nombre: String,
    ruta: Option<String>,
    datos: Option<String>,
) -> Result<ResultadoCompat, String> {
    let origen = acceso_equipo::exigir(&app, &webview, "abrir programa de otro sistema")?;
    let motor = l::Motor::de(&motor).ok_or("StarSeed no conoce esa forma de abrirlo.")?;
    let programa = buscar(&app, motor).ok_or("Ese programa no está instalado en este aparato.")?;
    let nombre = l::nombre_limpio(&nombre);
    let ruta = if motor.sin_copia() && ruta.is_none() {
        let dialogo = app.dialog().file().set_title(format!("Señala la imagen «{nombre}»"));
        let elegida = tauri::async_runtime::spawn_blocking(move || dialogo.blocking_pick_file()).await.map_err(|e| e.to_string())?;
        let elegida = elegida.ok_or("No elegiste ninguna imagen.")?.into_path().map_err(|e| e.to_string())?;
        Some(elegida.to_string_lossy().to_string())
    } else {
        ruta
    };

    let marca = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    let carpeta = raiz(&app)?.join(format!("apertura-{marca}"));
    let destino = carpeta.join(&nombre);
    std::fs::create_dir_all(&carpeta).map_err(|e| e.to_string())?;
    let preparado = (|| -> Result<(String, Vec<Vec<String>>), String> {
        let visible = match (&ruta, &datos) {
            (Some(r), _) if motor.sin_copia() => {
                if !Path::new(r).is_absolute() || !Path::new(r).is_file() {
                    return Err("El archivo ya no está ahí.".into());
                }
                r.clone()
            }
            (Some(r), _) => {
                if !Path::new(r).is_file() {
                    return Err("El archivo ya no está ahí.".into());
                }
                std::fs::copy(r, &destino).map_err(|e| format!("No se pudo copiar: {e}"))?;
                r.clone()
            }
            (None, Some(d)) => {
                if d.len() / 4 * 3 > l::MAX_DATOS {
                    return Err("El archivo pesa demasiado para abrirlo así: ábrelo desde el explorador de archivos.".into());
                }
                let b = base64::engine::general_purpose::STANDARD.decode(d).map_err(|_| "El archivo llegó dañado.")?;
                std::fs::write(&destino, b).map_err(|e| e.to_string())?;
                nombre.clone()
            }
            (None, None) => return Err("Falta el archivo.".into()),
        };
        let (abierto, en_orden) = if motor.sin_copia() { (PathBuf::from(&visible), visible.as_str()) } else { (destino.clone(), nombre.as_str()) };
        let mut cabecera = [0u8; 80];
        let n = std::fs::File::open(&abierto).and_then(|mut f| f.read(&mut cabecera)).map_err(|e| e.to_string())?;
        let ordenes = l::ordenes(motor, &carpeta.to_string_lossy(), en_orden, &cabecera[..n])?;
        Ok((visible, ordenes))
    })();
    let (visible, ordenes) = match preparado {
        Ok(p) => p,
        Err(e) => {
            let _ = std::fs::remove_dir_all(&carpeta);
            return Err(e);
        }
    };

    let dijo = acceso_equipo::confirmar(&app, &webview, "StarSeed OS · ¿Abrir este programa?", l::aviso(motor, &visible, sistema()), "Abrir").await;
    if let Err(e) = dijo {
        let _ = std::fs::remove_dir_all(&carpeta);
        acceso_equipo::anotar(&app, "no abierto", &origen, &format!("{} · {nombre}", motor.id()));
        return Err(e);
    }
    acceso_equipo::anotar(&app, "abierto", &origen, &format!("{} · {nombre}", motor.id()));
    parados().remove(&id);
    let app2 = app.clone();
    let carpeta2 = carpeta.clone();
    let r = tauri::async_runtime::spawn_blocking(move || correr(&app2, &id, motor, &programa, &carpeta2, &ordenes))
        .await
        .map_err(|e| e.to_string())?;
    // Si no cambió nada no se guarda la copia; si cambió, la página la ofrece para guardarla o compartirla.
    if !matches!(&r, Ok(x) if !x.cambiados.is_empty()) {
        let _ = std::fs::remove_dir_all(&carpeta);
    }
    r
}
