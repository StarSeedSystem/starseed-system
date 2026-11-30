//! (TRM1129W) Ayudante privilegiado Windows · la app habla con el servicio por su tubería.
//! Contrato: architecture/ayudante-privilegiado-estado.md §5.5 y §6, architecture/terminal-entre-neuronas.md.
//!
//! La app NUNCA lanza PowerShell ni ejecuta órdenes privilegiadas en su propio proceso: manda UNA
//! línea JSON (`al::ParametrosOrden`) a `\\.\pipe\starseed-ayudante`, el servicio la valida con la
//! misma lógica pura (`ayudante_windows_logica`), la ejecuta con la API de Windows o un ejecutable
//! del sistema y devuelve UNA línea JSON (`EjecutarResultado`). Antes de escribir en la tubería se
//! exige «acceso al equipo» (nivel administrador) con `acceso_equipo::exigir`.

use crate::acceso_equipo;
use crate::acceso_equipo_logica as ael;
use crate::ayudante_windows_logica as al;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, Webview};

/// Tubería con nombre del servicio (la misma que abre `ayudante-windows/src/pipe.rs`).
const PIPE_AYUDANTE: &str = r"\\.\pipe\starseed-ayudante";
/// Tope de espera de la respuesta del servicio si la orden no pide otro.
const TIEMPO_MAX_POR_DEFECTO_MS: u64 = 60_000;
/// Tope de la respuesta que acepta la app (una línea JSON).
const RESPUESTA_MAX_BYTES: u64 = 1_048_576;

static AYUDANTE_INSTALADO: AtomicBool = AtomicBool::new(false);
static INSTALANDO: AtomicBool = AtomicBool::new(false);
static EJECUTANDO: AtomicBool = AtomicBool::new(false);

fn tomar_ejecucion() -> bool {
    !EJECUTANDO.swap(true, Ordering::SeqCst)
}

fn soltar_ejecucion() {
    EJECUTANDO.store(false, Ordering::SeqCst);
}

// ─── Configuración, registro y estado ───

/// Series de discos autorizados para formatear (se carga desde configuración).
fn series_autorizadas(app: &AppHandle) -> Vec<String> {
    // Por defecto: lista vacía (nadie puede formatear hasta que se configure).
    if let Ok(ruta) = ruta_config(app) {
        if let Ok(texto) = std::fs::read_to_string(ruta) {
            if let Ok(v) = serde_json::from_str::<Vec<String>>(&texto) {
                return v;
            }
        }
    }
    Vec::new()
}

fn ruta_config(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|d| d.join("ayudante-series-autorizadas.json"))
        .map_err(|e| format!("sin carpeta de configuración: {e}"))
}

/// Dónde se guarda el registro del ayudante (lo escribe la app; el servicio escribe en ProgramData).
fn ruta_registro(app: &AppHandle) -> Option<PathBuf> {
    std::env::var_os("LOCALAPPDATA")
        .or_else(|| std::env::var_os("APPDATA"))
        .map(|h| PathBuf::from(h).join("StarSeed OS/Logs/ayudante.log"))
}

/// Escribe una línea en el registro encadenado del ayudante.
fn anotar_registro(app: &AppHandle, evento: &str, origen: &str, detalle: &str) {
    let t = crate::ble::iso_utc(pared_ms());
    if let Some(ruta) = ruta_registro(app) {
        if let Some(d) = ruta.parent() {
            let _ = std::fs::create_dir_all(d);
        }
        let anterior = std::fs::read_to_string(&ruta)
            .map(|t| ael::ultimo_hash(&t))
            .unwrap_or_else(|_| ael::INICIO_CADENA.to_string());
        let linea = ael::linea_registro(&anterior, &t, evento, origen, detalle);
        let _ = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&ruta)
            .and_then(|mut f| writeln!(f, "{linea}"));
    }
    let ruta_enlaces = std::env::var_os("LOCALAPPDATA")
        .or_else(|| std::env::var_os("APPDATA"))
        .map(|h| PathBuf::from(h).join("StarSeed OS/Logs/enlaces.log"));
    if let Some(ruta) = ruta_enlaces {
        let linea = format!(
            "{} [ayudante] {}",
            crate::ble::iso_utc(pared_ms()),
            crate::ble::linea_limpia(evento, 120)
        );
        let _ = crate::ble::anexar_rotando(&ruta, &[linea], 4 * 1024 * 1024);
    }
}

fn pared_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

// ─── Servicio Windows: instalar y desinstalar sin shell ───

/// Instala el ayudante como servicio Windows.
/// El instalador NSIS ya lo hace al instalar la app; este comando sirve para repararlo. Usa
/// `sc.exe` (ejecutable del sistema) con argumentos separados: nunca `cmd /c` ni PowerShell.
#[tauri::command]
pub async fn ayudante_instalar(app: AppHandle, webview: Webview) -> Result<EstadoAyudante, String> {
    let origen = acceso_equipo::exigir(&app, &webview, "instalar el ayudante privilegiado")?;

    if INSTALANDO.swap(true, Ordering::SeqCst) {
        return Err("instalacion-en-curso".into());
    }
    anotar_registro(
        &app,
        "instalacion-pedida",
        &origen,
        "la persona pidió instalar el servicio StarSeedAyudante",
    );

    let resultado = instalar_servicio_nativo(&app).await;
    INSTALANDO.store(false, Ordering::SeqCst);

    match resultado {
        Ok(()) => {
            AYUDANTE_INSTALADO.store(true, Ordering::SeqCst);
            anotar_registro(
                &app,
                "instalado",
                &origen,
                "servicio StarSeedAyudante instalado e iniciado",
            );
            Ok(estado(&app))
        }
        Err(e) => {
            anotar_registro(&app, "instalacion-fallida", &origen, &e);
            Err(e)
        }
    }
}

/// Desinstala el ayudante (para el servicio y lo borra).
#[tauri::command]
pub async fn ayudante_desinstalar(
    app: AppHandle,
    webview: Webview,
) -> Result<EstadoAyudante, String> {
    let origen = acceso_equipo::exigir(&app, &webview, "desinstalar el ayudante privilegiado")?;

    anotar_registro(
        &app,
        "desinstalacion-pedida",
        &origen,
        "la persona pidió desinstalar el ayudante",
    );
    let resultado = desinstalar_servicio_nativo().await;

    match resultado {
        Ok(()) => {
            AYUDANTE_INSTALADO.store(false, Ordering::SeqCst);
            anotar_registro(
                &app,
                "desinstalado",
                &origen,
                "servicio StarSeedAyudante desinstalado",
            );
            Ok(estado(&app))
        }
        Err(e) => {
            anotar_registro(&app, "desinstalacion-fallida", &origen, &e);
            Err(e)
        }
    }
}

/// Ruta del ejecutable del ayudante: la carpeta de recursos o, en la instalación NSIS, junto a la app.
fn ruta_ayudante_instalado(app: &AppHandle) -> Result<PathBuf, String> {
    if let Ok(dir) = app.path().resource_dir() {
        let ruta = dir.join("ayudante.exe");
        if ruta.exists() {
            return Ok(ruta);
        }
    }
    let exe = std::env::current_exe().map_err(|e| format!("sin ruta de la app: {e}"))?;
    let dir = exe.parent().ok_or("la app no tiene carpeta")?;
    Ok(dir.join("ayudante.exe"))
}

async fn instalar_servicio_nativo(app: &AppHandle) -> Result<(), String> {
    let ruta = ruta_ayudante_instalado(app)?;
    if !ruta.exists() {
        return Err(format!(
            "no está el ejecutable del ayudante en {}: reinstala StarSeed OS",
            ruta.display()
        ));
    }
    let ejecutable = ruta.to_string_lossy().to_string();

    // Idempotente: si ya existe, se para y se vuelve a crear.
    let _ = ejecutar_sc(&["stop", al::SERVICIO_AYUDANTE]);
    let _ = ejecutar_sc(&["delete", al::SERVICIO_AYUDANTE]);
    ejecutar_sc(&[
        "create",
        al::SERVICIO_AYUDANTE,
        "binPath=",
        ejecutable.as_str(),
        "DisplayName=",
        "StarSeed Ayudante",
        "start=",
        "auto",
    ])?;
    ejecutar_sc(&["start", al::SERVICIO_AYUDANTE])
}

async fn desinstalar_servicio_nativo() -> Result<(), String> {
    let _ = ejecutar_sc(&["stop", al::SERVICIO_AYUDANTE]);
    ejecutar_sc(&["delete", al::SERVICIO_AYUDANTE])
}

/// Ejecuta `sc.exe` con argumentos separados (sin shell). Devuelve el error del sistema si falla.
fn ejecutar_sc(args: &[&str]) -> Result<(), String> {
    let salida = Command::new("sc.exe")
        .args(args)
        .output()
        .map_err(|e| format!("no se pudo ejecutar sc.exe: {e}"))?;
    if salida.status.success() {
        return Ok(());
    }
    let stderr = String::from_utf8_lossy(&salida.stderr).trim().to_string();
    let detalle = if stderr.is_empty() {
        String::from_utf8_lossy(&salida.stdout).trim().to_string()
    } else {
        stderr
    };
    Err(format!(
        "sc.exe {} falló (código {}): {}",
        args.first().copied().unwrap_or(""),
        salida.status.code().unwrap_or(-1),
        detalle
    ))
}

/// Estado actual del ayudante (para la web).
#[derive(Serialize, Clone)]
pub struct EstadoAyudante {
    pub instalado: bool,
    pub disponible: bool, // Windows y StarSeed OS
    pub motivo: String,   // vacío si disponible
    pub version_contrato: u32,
}

#[tauri::command]
pub fn ayudante_estado(app: AppHandle) -> EstadoAyudante {
    estado(&app)
}

fn estado(app: &AppHandle) -> EstadoAyudante {
    let (disponible, motivo) = if !crate::nativa::es_starseed_os(app) {
        (
            false,
            "Solo StarSeed OS usa el ayudante privilegiado".to_string(),
        )
    } else if !cfg!(target_os = "windows") {
        (
            false,
            "El ayudante como servicio solo existe en Windows".to_string(),
        )
    } else {
        // El servicio es la verdad: se sincroniza el estado con lo que ve `sc.exe query`.
        match verificar_servicio_existe() {
            Ok(existe) => {
                AYUDANTE_INSTALADO.store(existe, Ordering::SeqCst);
                (true, String::new())
            }
            Err(e) => (false, format!("error verificando el servicio: {e}")),
        }
    };
    EstadoAyudante {
        instalado: AYUDANTE_INSTALADO.load(Ordering::SeqCst),
        disponible,
        motivo,
        version_contrato: al::VERSION_CONTRATO,
    }
}

/// Verifica si el servicio Windows existe (`sc.exe query`; código 0 si existe, 1060 si no).
fn verificar_servicio_existe() -> Result<bool, String> {
    let salida = Command::new("sc.exe")
        .args(["query", al::SERVICIO_AYUDANTE])
        .output()
        .map_err(|e| format!("sc.exe query: {e}"))?;
    Ok(salida.status.code() == Some(0))
}

// ─── Ejecución de órdenes por la tubería ───

#[derive(Deserialize)]
pub struct EjecutarParams {
    orden: al::OrdenAyudante,
    args: HashMap<String, String>,
    tiempo_max_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EjecutarResultado {
    exito: bool,
    salida: Option<String>,
    error: Option<String>,
    codigo: Option<i32>,
}

/// Ejecuta una orden tipada del ayudante con privilegios.
/// Exige «acceso al equipo» (nivel administrador) ANTES de validar y de escribir en la tubería.
#[tauri::command]
pub async fn ayudante_ejecutar(
    app: AppHandle,
    webview: Webview,
    params: EjecutarParams,
) -> Result<EjecutarResultado, String> {
    // Puerta de acceso al equipo primero: sin concesión no se envía ni un byte al servicio.
    let origen = acceso_equipo::exigir(
        &app,
        &webview,
        "ejecutar orden del ayudante (nivel administrador)",
    )?;

    if !tomar_ejecucion() {
        return Err("ocupado".into());
    }

    let series = series_autorizadas(&app);
    let tiempo_max_ms = params.tiempo_max_ms.unwrap_or(TIEMPO_MAX_POR_DEFECTO_MS);
    let limites = al::LimitesAyudante {
        tiempo_max_ms,
        salida_max_bytes: 500_000,
    };
    let peticion = al::ParametrosOrden {
        orden: params.orden,
        args: params.args.clone(),
        tiempo_max_ms: params.tiempo_max_ms,
    };

    // La misma lógica pura que el servicio volverá a aplicar: la app no confía en la web.
    let decision = al::decidir_orden(
        &peticion,
        AYUDANTE_INSTALADO.load(Ordering::SeqCst),
        &series,
        limites,
    );

    if !decision.permite {
        soltar_ejecucion();
        anotar_registro(
            &app,
            "rechazada",
            &origen,
            &format!(
                "[{:?}] {}",
                params.orden,
                decision.motivo.clone().unwrap_or_default()
            ),
        );
        return Err(decision
            .motivo
            .unwrap_or_else(|| "orden no permitida".into()));
    }

    if decision.requiere_confirmacion {
        anotar_registro(
            &app,
            "a-confirmar",
            &origen,
            &format!(
                "[{:?}] {}",
                params.orden,
                serde_json::to_string(&params.args).unwrap_or_default()
            ),
        );
    }
    anotar_registro(
        &app,
        "enviada",
        &origen,
        &format!(
            "[{:?}] {}",
            params.orden,
            serde_json::to_string(&params.args).unwrap_or_default()
        ),
    );

    let resultado = hablar_con_tuberia(peticion, tiempo_max_ms).await;

    let codigo = resultado
        .as_ref()
        .ok()
        .and_then(|r| r.codigo)
        .map(|c| c.to_string())
        .unwrap_or_else(|| "sin-código".into());
    anotar_registro(
        &app,
        "terminada",
        &origen,
        &format!("[{:?}] código {}", params.orden, codigo),
    );

    soltar_ejecucion();
    resultado
}

/// Manda la orden al servicio y espera su respuesta con tiempo límite (una línea JSON cada una).
async fn hablar_con_tuberia(
    peticion: al::ParametrosOrden,
    tiempo_max_ms: u64,
) -> Result<EjecutarResultado, String> {
    tauri::async_runtime::spawn_blocking(move || enviar_y_leer(&peticion, tiempo_max_ms))
        .await
        .map_err(|e| format!("no se pudo abrir el hilo de la tubería: {e}"))?
}

/// Abre la tubería, escribe la orden y lee la respuesta. El reloj lo pone `enviar_y_leer`.
fn enviar_y_leer(
    peticion: &al::ParametrosOrden,
    tiempo_max_ms: u64,
) -> Result<EjecutarResultado, String> {
    let linea = serde_json::to_string(peticion)
        .map_err(|e| format!("no se pudo serializar la orden: {e}"))?;
    let ruta = PIPE_AYUDANTE.to_string();

    // La lectura de una tubería puede quedarse colgada: se hace en un hilo y se corta por reloj.
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let _ = tx.send(intercambiar(&ruta, &linea));
    });

    match rx.recv_timeout(Duration::from_millis(tiempo_max_ms)) {
        Ok(resultado) => resultado,
        Err(mpsc::RecvTimeoutError::Timeout) => Err(format!(
            "el ayudante no respondió en {tiempo_max_ms} ms (¿servicio parado?)"
        )),
        Err(mpsc::RecvTimeoutError::Disconnected) => {
            Err("el hilo de la tubería terminó sin respuesta".into())
        }
    }
}

fn intercambiar(ruta: &str, linea: &str) -> Result<EjecutarResultado, String> {
    let mut archivo = std::fs::OpenOptions::new()
        .read(true)
        .write(true)
        .open(ruta)
        .map_err(|e| format!("no se pudo abrir la tubería {ruta}: {e}"))?;

    archivo
        .write_all(linea.as_bytes())
        .map_err(|e| format!("no se pudo enviar la orden: {e}"))?;
    archivo
        .write_all(b"\n")
        .map_err(|e| format!("no se pudo cerrar la orden: {e}"))?;
    archivo
        .flush()
        .map_err(|e| format!("no se pudo vaciar la orden: {e}"))?;

    let mut lector = BufReader::new(archivo).take(RESPUESTA_MAX_BYTES);
    let mut respuesta = String::new();
    lector
        .read_line(&mut respuesta)
        .map_err(|e| format!("no se pudo leer la respuesta: {e}"))?;

    let respuesta = respuesta.trim();
    if respuesta.is_empty() {
        return Err("el ayudante devolvió una respuesta vacía".into());
    }
    serde_json::from_str(respuesta).map_err(|e| format!("respuesta del ayudante ilegible: {e}"))
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn peticion() -> al::ParametrosOrden {
        let mut args = HashMap::new();
        args.insert("serie".into(), "ABC123".into());
        al::ParametrosOrden {
            orden: al::OrdenAyudante::AlmacenSalud,
            args,
            tiempo_max_ms: Some(5_000),
        }
    }

    #[test]
    fn la_tuberia_es_la_del_servicio() {
        assert_eq!(PIPE_AYUDANTE, r"\\.\pipe\starseed-ayudante");
    }

    #[test]
    fn la_orden_viaja_como_una_linea_json() {
        let linea = serde_json::to_string(&peticion()).unwrap();
        assert!(!linea.contains('\n'), "la orden debe ser una sola línea");
        assert!(linea.contains("\"orden\":\"almacen_salud\""));
        assert!(linea.contains("\"serie\":\"ABC123\""));
    }

    #[test]
    fn la_respuesta_del_servicio_se_lee() {
        let r: EjecutarResultado =
            serde_json::from_str(r#"{"exito":true,"salida":"ok","error":null,"codigo":0}"#)
                .unwrap();
        assert!(r.exito);
        assert_eq!(r.codigo, Some(0));
        assert_eq!(r.salida.as_deref(), Some("ok"));
    }

    #[test]
    fn la_app_usa_la_misma_logica_pura_que_el_servicio() {
        let series = vec!["ABC123".to_string()];
        let limites = al::LimitesAyudante::default();
        assert!(al::decidir_orden(&peticion(), true, &series, limites).permite);
        assert!(!al::decidir_orden(&peticion(), false, &series, limites).permite);
        assert!(al::identificador_seguro("ABC123"));
        assert!(!al::identificador_seguro("A;B"));
    }
}
