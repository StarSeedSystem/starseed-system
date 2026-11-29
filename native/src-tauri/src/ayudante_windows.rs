//! (TRM1125G / TRM1129W) Ayudante privilegiado Windows · registro como servicio Windows y comandos Tauri para órdenes tipadas.
//! Contrato: architecture/terminal-entre-neuronas.md, architecture/control-remoto-entre-neuronas.md,
//! architecture/permisos-y-control-del-dispositivo.md §4.
//! El ayudante se instala como servicio Windows (NSIS installer con UAC).
//! Ofrece órdenes tipadas (almacenes, servicios propios de StarSeed, actualizar, logs, reiniciar)
//! con guardas en la lógica pura y registro de solo-añadir.
//! La comunicación con el servicio se hace vía named pipe \\.\pipe\starseed-ayudante.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::os::windows::io::{AsRawHandle, FromRawHandle};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, Webview};
use windows::Win32::Foundation::{GENERIC_READ, GENERIC_WRITE, HANDLE};
use windows::Win32::System::IO::{CreateFileW, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING, PIPE_ACCESS_DUPLEX};
use windows::Win32::System::Pipes::{CallNamedPipeW, PIPE_READMODE_MESSAGE, PIPE_TYPE_MESSAGE, PIPE_WAIT};

// ─── Estado global ───

static AYUDANTE_INSTALADO: AtomicBool = AtomicBool::new(false);
static INSTALANDO: AtomicBool = AtomicBool::new(false);
static EJECUTANDO: AtomicBool = AtomicBool::new(false);

fn tomar_ejecucion() -> bool {
    !EJECUTANDO.swap(true, Ordering::SeqCst)
}

fn soltar_ejecucion() {
    EJECUTANDO.store(false, Ordering::SeqCst)
}

/// Series de discos autorizados para formatear (se carga desde configuración).
fn series_autorizadas(app: &AppHandle) -> Vec<String> {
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
    app.path().app_config_dir()
        .map(|d| d.join("ayudante-series-autorizadas.json"))
        .map_err(|e| format!("sin carpeta de configuración: {e}"))
}

/// Dónde se guarda el registro del ayudante (en la app, no en el servicio).
fn ruta_registro(app: &AppHandle) -> Option<PathBuf> {
    std::env::var_os("LOCALAPPDATA").or_else(|| std::env::var_os("APPDATA")).map(|h| {
        PathBuf::from(h).join("StarSeed OS/Logs/ayudante.log")
    })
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
    // También en enlaces.log
    let ruta_enlaces = std::env::var_os("LOCALAPPDATA").or_else(|| std::env::var_os("APPDATA"))
        .map(|h| PathBuf::from(h).join("StarSeed OS/Logs/enlaces.log"));
    if let Some(ruta) = ruta_enlaces {
        let linea = format!("{} [ayudante] {}", crate::ble::iso_utc(pared_ms()), crate::ble::linea_limpia(evento, 120));
        let _ = crate::ble::anexar_rotando(&ruta, &[linea], 4 * 1024 * 1024);
    }
}

fn pared_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn origen_de(webview: &Webview) -> String {
    crate::prestamo_ventana::origen_de_webview(webview)
}

const PIPE_NAME: &str = r"\\.\pipe\starseed-ayudante";
const PIPE_TIMEOUT_MS: u32 = 30_000;

// ─── Windows Service: instalación/desinstalación ───

/// Instala el ayudante como servicio Windows (el NSIS installer lo hace con UAC).
/// Este comando solo verifica que el servicio quedó instalado.
#[tauri::command]
pub async fn ayudante_instalar(app: AppHandle, webview: Webview) -> Result<EstadoAyudante, String> {
    if !crate::nativa::es_starseed_os(&app) {
        return Err("no-aplica".into());
    }
    if webview.label() != "main" {
        return Err("solo-ventana-principal".into());
    }
    if !origen_permitido(&origen_de(&webview)) {
        return Err("origen-no-permitido".into());
    }

    if INSTALANDO.swap(true, Ordering::SeqCst) {
        return Err("instalacion-en-curso".into());
    }

    let origen = origen_de(&webview);
    anotar_registro(&app, "instalacion-pedida", &origen, "la persona pidió instalar el ayudante como servicio");

    // El NSIS installer instala el servicio; aquí solo verificamos
    let resultado = verificar_servicio_existe().await;

    INSTALANDO.store(false, Ordering::SeqCst);

    match resultado {
        Ok(true) => {
            AYUDANTE_INSTALADO.store(true, Ordering::SeqCst);
            anotar_registro(&app, "instalado", &origen, "Servicio Windows: ayudante instalado con autorización UAC");
            Ok(estado(&app))
        }
        Ok(false) => {
            anotar_registro(&app, "instalacion-fallida", &origen, "El servicio no existe tras la instalación");
            Err("servicio-no-instalado".into())
        }
        Err(e) => {
            anotar_registro(&app, "instalacion-fallida", &origen, &e);
            Err(e)
        }
    }
}

/// Desinstala el ayudante (quita el servicio Windows).
#[tauri::command]
pub async fn ayudante_desinstalar(app: AppHandle, webview: Webview) -> Result<EstadoAyudante, String> {
    if !crate::nativa::es_starseed_os(&app) || webview.label() != "main" {
        return Err("no-aplica".into());
    }
    if !origen_permitido(&origen_de(&webview)) {
        return Err("origen-no-permitido".into());
    }

    let origen = origen_de(&webview);
    anotar_registro(&app, "desinstalacion-pedida", &origen, "la persona pidió desinstalar el ayudante");

    let resultado = desinstalar_servicio_nativo().await;

    match resultado {
        Ok(()) => {
            AYUDANTE_INSTALADO.store(false, Ordering::SeqCst);
            anotar_registro(&app, "desinstalado", &origen, "Servicio Windows: ayudante desinstalado");
            Ok(estado(&app))
        }
        Err(e) => {
            anotar_registro(&app, "desinstalacion-fallida", &origen, &e);
            Err(e)
        }
    }
}

/// Estado actual del ayudante (para la web).
#[derive(Serialize, Clone)]
pub struct EstadoAyudante {
    pub instalado: bool,
    pub disponible: bool,
    pub motivo: String,
    pub version_contrato: u32,
}

#[tauri::command]
pub fn ayudante_estado(app: AppHandle) -> EstadoAyudante {
    estado(&app)
}

fn estado(app: &AppHandle) -> EstadoAyudante {
    let instalado = AYUDANTE_INSTALADO.load(Ordering::SeqCst);
    let (disponible, motivo) = if !crate::nativa::es_starseed_os(app) {
        (false, "Solo StarSeed OS usa el ayudante privilegiado".into())
    } else if !cfg!(target_os = "windows") {
        (false, "El ayudante como servicio Windows solo existe en Windows".into())
    } else {
        match verificar_servicio_existe_blocking() {
            Ok(existe) => {
                if existe != instalado {
                    AYUDANTE_INSTALADO.store(existe, Ordering::SeqCst);
                }
                (true, String::new())
            }
            Err(e) => (false, format!("error verificando servicio: {e}")),
        }
    };
    EstadoAyudante {
        instalado: AYUDANTE_INSTALADO.load(Ordering::SeqCst),
        disponible,
        motivo,
        version_contrato: VERSION_CONTRATO,
    }
}

/// Verifica si el servicio Windows existe (async).
async fn verificar_servicio_existe() -> Result<bool, String> {
    tokio::task::spawn_blocking(verificar_servicio_existe_blocking)
        .await
        .map_err(|e| format!("task join error: {e}"))?
}

/// Verifica si el servicio Windows existe (blocking).
fn verificar_servicio_existe_blocking() -> Result<bool, String> {
    let output = std::process::Command::new("sc.exe")
        .args(["query", SERVICIO_AYUDANTE])
        .output()
        .map_err(|e| format!("sc.exe query: {e}"))?;

    Ok(output.status.code() == Some(0))
}

/// Desinstala el servicio nativamente (llama a sc.exe delete).
async fn desinstalar_servicio_nativo() -> Result<(), String> {
    tokio::task::spawn_blocking(|| {
        let output = std::process::Command::new("sc.exe")
            .args(["stop", SERVICIO_AYUDANTE])
            .output()
            .map_err(|e| format!("sc.exe stop: {e}"))?;
        
        std::thread::sleep(Duration::from_millis(1000));
        
        let output = std::process::Command::new("sc.exe")
            .args(["delete", SERVICIO_AYUDANTE])
            .output()
            .map_err(|e| format!("sc.exe delete: {e}"))?;
        
        if output.status.code() != Some(0) && output.status.code() != Some(1060) {
            return Err(format!("sc.exe delete falló: {}", String::from_utf8_lossy(&output.stderr)));
        }
        Ok(())
    }).await.map_err(|e| format!("task join error: {e}"))?
}

// ─── CONSTANTES Y LÓGICA PURA (re-exportadas desde ayudante_windows_logica) ───

// Nombre del servicio del ayudante (Windows Service).
pub const SERVICIO_AYUDANTE: &str = "StarSeedAyudante";

// Versión del contrato de órdenes del ayudante.
pub const VERSION_CONTRATO: u32 = 1;

// Órdenes tipadas que ofrece el ayudante con privilegios.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum OrdenAyudante {
    AlmacenesEstado,
    AlmacenSalud,
    AlmacenFormatear,
    AlmacenMontar,
    AlmacenDesmontar,
    AlmacenVerificar,
    ServiciosEstado,
    ServicioIniciar,
    ServicioParar,
    ServicioReiniciar,
    ActualizarApp,
    LogsLeer,
    ReiniciarApp,
    TerminalAdministrador,
}

/// Resultado de ejecutar una orden del ayudante.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResultadoAyudante {
    pub exito: bool,
    pub salida: Option<String>,
    pub error: Option<String>,
    pub codigo: Option<i32>,
}

/// Parámetros para una orden del ayudante.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParametrosOrden {
    pub orden: OrdenAyudante,
    pub args: HashMap<String, String>,
    pub tiempo_max_ms: Option<u64>,
}

/// Límites de ejecución para el ayudante.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct LimitesAyudante {
    pub tiempo_max_ms: u64,
    pub salida_max_bytes: usize,
}

impl Default for LimitesAyudante {
    fn default() -> Self {
        Self {
            tiempo_max_ms: 60_000,
            salida_max_bytes: 500_000,
        }
    }
}

/// Decide si una orden del ayudante se permite ejecutar.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DecisionAyudante {
    pub permite: bool,
    pub motivo: Option<String>,
    pub requiere_confirmacion: bool,
}

// Re-exportar funciones de validación desde ayudante_windows_logica
pub use crate::ayudante_windows_logica::{
    decidir_orden, identificador_seguro, validar_formatear, validar_montar, validar_logs,
    validar_terminal_admin, llamador_autorizado, ruta_ejecutable_segura,
    SERVICIO_AYUDANTE as LOGICA_SERVICIO_AYUDANTE, VERSION_CONTRATO as LOGICA_VERSION_CONTRATO,
    OrdenAyudante as LogicaOrdenAyudante, ParametrosOrden as LogicaParametrosOrden,
    ResultadoAyudante as LogicaResultadoAyudante, LimitesAyudante as LogicaLimitesAyudante,
    DecisionAyudante as LogicaDecisionAyudante,
};

// ─── Comunicación con el servicio vía Named Pipe ───

/// Envía una orden al servicio vía named pipe y recibe la respuesta.
async fn enviar_orden_al_servicio(params: &ParametrosOrden) -> Result<ResultadoAyudante, String> {
    let request = serde_json::to_vec(params)
        .map_err(|e| format!("serialización: {e}"))?;
    
    let request_len = request.len() as u32;
    let mut request_with_len = Vec::with_capacity(4 + request.len());
    request_with_len.extend_from_slice(&request_len.to_le_bytes());
    request_with_len.extend_from_slice(&request);

    let mut response_buffer = vec![0u8; 65536];
    let mut bytes_read: u32 = 0;

    // Use CallNamedPipeW for synchronous communication with timeout
    let pipe_name_wide: Vec<u16> = PIPE_NAME.encode_utf16().chain(Some(0)).collect();
    
    let result = tokio::task::spawn_blocking(move || {
        unsafe {
            CallNamedPipeW(
                pipe_name_wide.as_ptr(),
                request_with_len.as_ptr() as *const _,
                request_with_len.len() as u32,
                response_buffer.as_mut_ptr() as *mut _,
                response_buffer.len() as u32,
                &mut bytes_read,
                PIPE_TIMEOUT_MS,
            )
        }
    }).await.map_err(|e| format!("task join error: {e}"))?;

    if !result.as_bool() {
        let err = std::io::Error::last_os_error();
        return Err(format!("CallNamedPipeW falló: {}", err));
    }

    response_buffer.truncate(bytes_read as usize);
    let response: ResultadoAyudante = serde_json::from_slice(&response_buffer)
        .map_err(|e| format!("deserialización respuesta: {e}"))?;
    
    Ok(response)
}

// ─── Ejecución de órdenes tipadas (vía named pipe) ───

#[derive(Deserialize)]
pub struct EjecutarParams {
    orden: OrdenAyudante,
    args: HashMap<String, String>,
    tiempo_max_ms: Option<u64>,
}

#[derive(Serialize)]
pub struct EjecutarResultado {
    exito: bool,
    salida: Option<String>,
    error: Option<String>,
    codigo: Option<i32>,
}

/// Ejecuta una orden tipada del ayudante con privilegios.
/// Requiere "acceso al equipo" con nivel administrador ANTES de enviar nada al servicio.
#[tauri::command]
pub async fn ayudante_ejecutar(
    app: AppHandle,
    webview: Webview,
    params: EjecutarParams,
) -> Result<EjecutarResultado, String> {
    if !crate::nativa::es_starseed_os(&app) || webview.label() != "main" {
        return Err("no-aplica".into());
    }
    if !origen_permitido(&origen_de(&webview)) {
        return Err("origen-no-permitido".into());
    }

    // Exigir "acceso al equipo" CON NIVEL ADMINISTRADOR antes de enviar nada
    let origen = acceso_equipo::exigir_con_nivel(&app, &webview, "ayudante_ejecutar", acceso_equipo_logica::Nivel::Administrador)?;

    if !tomar_ejecucion() {
        return Err("ocupado".into());
    }

    let series = series_autorizadas(&app);
    let limites = LimitesAyudante {
        tiempo_max_ms: params.tiempo_max_ms.unwrap_or(60_000),
        salida_max_bytes: 500_000,
    };

    let params_orden = ParametrosOrden {
        orden: params.orden,
        args: params.args.clone(),
        tiempo_max_ms: params.tiempo_max_ms,
    };

    let decision = decidir_orden(&params_orden, AYUDANTE_INSTALADO.load(Ordering::SeqCst), &series, limites);

    if !decision.permite {
        soltar_ejecucion();
        anotar_registro(&app, "rechazada", &origen, &format!("[{:?}] {}", params.orden, decision.motivo.clone().unwrap_or_default()));
        return Err(decision.motivo.unwrap_or_else(|| "orden no permitida".into()));
    }

    if decision.requiere_confirmacion {
        anotar_registro(&app, "a-confirmar", &origen, &format!("[{:?}] {}", params.orden, serde_json::to_string(&params.args).unwrap_or_default()));
    }

    anotar_registro(&app, "ejecutada", &origen, &format!("[{:?}] {}", params.orden, serde_json::to_string(&params.args).unwrap_or_default()));

    // Enviar al servicio vía named pipe
    let resultado = match enviar_orden_al_servicio(&params_orden).await {
        Ok(r) => r,
        Err(e) => {
            let error_result = ResultadoAyudante {
                exito: false,
                salida: None,
                error: Some(e.clone()),
                codigo: Some(-1),
            };
            anotar_registro(&app, "error-comunicacion", &origen, &e);
            error_result
        }
    };

    let codigo_str = resultado.codigo.map(|c| c.to_string()).unwrap_or_else(|| "señal".into());
    anotar_registro(&app, "terminada", &origen, &format!("[{:?}] código {}", params.orden, codigo_str));

    soltar_ejecucion();
    Ok(EjecutarResultado {
        exito: resultado.exito,
        salida: resultado.salida,
        error: resultado.error,
        codigo: resultado.codigo,
    })
}

// ─── Helpers compartidos ───

fn origen_permitido(origen: &str) -> bool {
    crate::prestamo_ventana_logica::origen_puede_prestar(origen)
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn estado_ayudante_serializa() {
        let e = EstadoAyudante { instalado: true, disponible: true, motivo: String::new(), version_contrato: 1 };
        let json = serde_json::to_string(&e).unwrap();
        assert!(json.contains("\"instalado\":true"));
        assert!(json.contains("\"version_contrato\":1"));
    }

    #[test]
    fn ejecutar_params_deserializa() {
        let json = r#"{"orden":"almacenes_estado","args":{},"tiempo_max_ms":30000}"#;
        let p: EjecutarParams = serde_json::from_str(json).unwrap();
        assert_eq!(p.orden, OrdenAyudante::AlmacenesEstado);
    }
}