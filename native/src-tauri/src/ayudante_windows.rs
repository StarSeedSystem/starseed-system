//! (TRM1129W-d2) Ayudante privilegiado Windows · registro como servicio Windows y comandos Tauri para órdenes tipadas.
//! Contrato: architecture/terminal-entre-neuronas.md, architecture/control-remoto-entre-neuronas.md,
//! architecture/permisos-y-control-del-dispositivo.md §4.
//! El ayudante se instala como servicio Windows (NSIS installer con UAC).
//! Ofrece órdenes tipadas (almacenes, servicios propios de StarSeed, actualizar, logs, reiniciar)
//! con guardas en la lógica pura y registro de solo-añadir.
//! TRM1129W-d2: habla con el binario ayudante.exe vía named pipe (\\.\pipe\starseed-ayudante).

use crate::acceso_equipo;
use crate::acceso_equipo_logica as ael;
use crate::ayudante_windows_logica as awl;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, Webview};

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
    // Por defecto: lista vacía (nadie puede formatear hasta que se configure)
    // En producción vendría de un archivo de configuración firmado.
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

/// Dónde se guarda el registro del ayudante.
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
    // También en enlaces.log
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

fn origen_de(webview: &Webview) -> String {
    crate::prestamo_ventana::origen_de_webview(webview)
}

// ─── Windows Service: instalación/desinstalación ───

/// Instala el ayudante como servicio Windows ejecutando el script PowerShell con UAC.
/// Solo Windows. En otros sistemas devuelve error descriptivo.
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

    // Evitar instalaciones concurrentes
    if INSTALANDO.swap(true, Ordering::SeqCst) {
        return Err("instalacion-en-curso".into());
    }

    let origen = origen_de(&webview);
    anotar_registro(
        &app,
        "instalacion-pedida",
        &origen,
        "la persona pidió instalar el ayudante como servicio",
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
                "Servicio Windows: ayudante instalado con autorización UAC",
            );
            Ok(estado(&app))
        }
        Err(e) => {
            anotar_registro(&app, "instalacion-fallida", &origen, &e);
            Err(e)
        }
    }
}

/// Desinstala el ayudante (quita el servicio Windows).
#[tauri::command]
pub async fn ayudante_desinstalar(
    app: AppHandle,
    webview: Webview,
) -> Result<EstadoAyudante, String> {
    if !crate::nativa::es_starseed_os(&app) || webview.label() != "main" {
        return Err("no-aplica".into());
    }
    if !origen_permitido(&origen_de(&webview)) {
        return Err("origen-no-permitido".into());
    }

    let origen = origen_de(&webview);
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
                "Servicio Windows: ayudante desinstalado",
            );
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
    pub disponible: bool, // Windows y StarSeed OS
    pub motivo: String,   // vacío si disponible
    pub version_contrato: u32,
}

#[tauri::command]
pub fn ayudante_estado(app: AppHandle) -> EstadoAyudante {
    estado(&app)
}

fn estado(app: &AppHandle) -> EstadoAyudante {
    let instalado = AYUDANTE_INSTALADO.load(Ordering::SeqCst);
    let (disponible, motivo) = if !crate::nativa::es_starseed_os(app) {
        (
            false,
            "Solo StarSeed OS usa el ayudante privilegiado".into(),
        )
    } else if !cfg!(target_os = "windows") {
        (
            false,
            "El ayudante como servicio Windows solo existe en Windows".into(),
        )
    } else {
        // Verificar si el servicio existe realmente
        match verificar_servicio_existe() {
            Ok(existe) => {
                if existe != instalado {
                    // Sincronizar estado si hay discrepancia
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
        version_contrato: awl::VERSION_CONTRATO,
    }
}

/// Verifica si el servicio Windows existe.
fn verificar_servicio_existe() -> Result<bool, String> {
    let output = Command::new("sc.exe")
        .args(["query", awl::SERVICIO_AYUDANTE])
        .output()
        .map_err(|e| format!("sc.exe query: {e}"))?;

    // sc query devuelve 0 si existe (running o stopped), 1060 si no existe
    Ok(output.status.code() == Some(0))
}

/// Instala el servicio Windows usando sc.exe.
/// Requiere que el ejecutable del ayudante exista en la ruta esperada.
async fn instalar_servicio_nativo(app: &AppHandle) -> Result<(), String> {
    // Obtener la ruta del ejecutable del ayudante (ayudante.exe en el directorio de recursos)
    let ruta_ejecutable = obtener_ruta_ayudante(app)?;

    // Verificar que el ejecutable existe
    if !std::path::Path::new(&ruta_ejecutable).exists() {
        return Err(format!(
            "el ejecutable del ayudante no existe en: {}",
            ruta_ejecutable
        ));
    }

    // Crear el servicio con sc.exe
    let output = Command::new("sc.exe")
        .args([
            "create",
            awl::SERVICIO_AYUDANTE,
            "binPath=",
            &ruta_ejecutable,
            "DisplayName=",
            "StarSeed Ayudante",
            "start=",
            "auto",
        ])
        .output()
        .map_err(|e| format!("sc.exe create: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("error creando el servicio: {}", stderr));
    }

    // Configurar recuperación: reiniciar en fallo
    let _ = Command::new("sc.exe")
        .args([
            "failure",
            awl::SERVICIO_AYUDANTE,
            "reset=",
            "86400",
            "actions=",
            "restart/60000/restart/60000/restart/60000",
        ])
        .output();

    // Iniciar el servicio
    let output = Command::new("sc.exe")
        .args(["start", awl::SERVICIO_AYUDANTE])
        .output()
        .map_err(|e| format!("sc.exe start: {e}"))?;

    // sc start devuelve 0 si éxito, 1056 si ya está corriendo
    if !output.status.success() && output.status.code() != Some(1056) {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("error iniciando el servicio: {}", stderr));
    }

    Ok(())
}

/// Desinstala el servicio Windows.
async fn desinstalar_servicio_nativo() -> Result<(), String> {
    // Detener el servicio si está corriendo
    let _ = Command::new("sc.exe")
        .args(["stop", awl::SERVICIO_AYUDANTE])
        .output();

    // Esperar a que se detenga (máx 10s)
    for _ in 0..20 {
        if let Ok(output) = Command::new("sc.exe")
            .args(["query", awl::SERVICIO_AYUDANTE])
            .output()
        {
            let stdout = String::from_utf8_lossy(&output.stdout);
            if !stdout.contains("RUNNING") {
                break;
            }
        }
        std::thread::sleep(std::time::Duration::from_millis(500));
    }

    // Borrar el servicio
    let output = Command::new("sc.exe")
        .args(["delete", awl::SERVICIO_AYUDANTE])
        .output()
        .map_err(|e| format!("sc.exe delete: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("error borrando el servicio: {}", stderr));
    }

    Ok(())
}

/// Obtiene la ruta del ejecutable del ayudante (ayudante.exe en resources).
fn obtener_ruta_ayudante(app: &AppHandle) -> Result<String, String> {
    app.path()
        .resource_dir()
        .map_err(|e| format!("resource_dir: {e}"))?
        .join("ayudante.exe")
        .to_string_lossy()
        .to_string()
        .into()
}

/// Genera el script PowerShell para instalar el servicio Windows.
/// El NSIS installer lo ejecuta con privilegios de administrador (UAC).
pub fn script_instalacion_servicio(ruta_ejecutable: &str) -> String {
    awl::script_instalacion_servicio(ruta_ejecutable).unwrap_or_else(|e| format!("error: {e}"))
}

/// Genera el script PowerShell para desinstalar el servicio Windows.
pub fn script_desinstalacion_servicio() -> String {
    awl::script_desinstalacion_servicio()
}

// ─── Ejecución de órdenes tipadas ───

#[derive(serde::Deserialize)]
pub struct EjecutarParams {
    orden: awl::OrdenAyudante,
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

/// Ejecuta una orden tipada del ayudante con privilegios vía named pipe.
/// Requiere «acceso al equipo» con nivel administrador.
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

    // Exigir «acceso al equipo» con nivel administrador antes de ejecutar
    let origen = match acceso_equipo::exigir(&app, &webview, "ejecutar orden del ayudante") {
        Ok(o) => o,
        Err(e) => return Err(e),
    };

    if !tomar_ejecucion() {
        return Err("ocupado".into());
    }

    let series = series_autorizadas(&app);
    let limites = awl::LimitesAyudante {
        tiempo_max_ms: params.tiempo_max_ms.unwrap_or(60_000),
        salida_max_bytes: 500_000,
    };

    let decision = awl::decidir_orden(
        &awl::ParametrosOrden {
            orden: params.orden,
            args: params.args.clone(),
            tiempo_max_ms: params.tiempo_max_ms,
        },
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

    // Si requiere confirmación, la página debe haberla pedido ANTES (orden firmada).
    // Aquí solo avisamos en el registro.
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
        "ejecutada",
        &origen,
        &format!(
            "[{:?}] {}",
            params.orden,
            serde_json::to_string(&params.args).unwrap_or_default()
        ),
    );

    // Enviar orden al ayudante vía named pipe
    let resultado = enviar_orden_pipe(&params, limites.tiempo_max_ms).await;

    let codigo_str = resultado
        .codigo
        .map(|c| c.to_string())
        .unwrap_or_else(|| "señal".into());
    anotar_registro(
        &app,
        "terminada",
        &origen,
        &format!("[{:?}] código {}", params.orden, codigo_str),
    );

    soltar_ejecucion();
    Ok(resultado)
}

// ─── Implementación de cada orden (PowerShell) ───

// ─── Comunicación con el ayudante vía named pipe ───

/// Estructura para enviar órdenes al ayudante vía named pipe.
#[derive(Serialize)]
struct PipeRequest {
    orden: awl::OrdenAyudante,
    args: HashMap<String, String>,
    tiempo_max_ms: u64,
}

/// Estructura para recibir respuesta del ayudante vía named pipe.
#[derive(Deserialize)]
struct PipeResponse {
    exito: bool,
    salida: Option<String>,
    error: Option<String>,
    codigo: Option<i32>,
}

/// Nombre del named pipe para comunicarse con el ayudante.
const PIPE_NAME: &str = r"\\.\pipe\starseed-ayudante";

/// Envía una orden al ayudante vía named pipe y espera la respuesta.
async fn enviar_orden_pipe(params: &EjecutarParams, timeout_ms: u64) -> EjecutarResultado {
    use std::fs::File;
    use std::io::{Read, Write};
    use std::os::windows::io::{AsRawHandle, FromRawHandle};
    use std::time::Duration;

    let timeout = Duration::from_millis(timeout_ms);

    // Conectar al named pipe
    let pipe_path = std::ffi::OsStr::new(PIPE_NAME);
    let mut pipe = match File::options().read(true).write(true).open(pipe_path) {
        Ok(f) => f,
        Err(e) => {
            return EjecutarResultado {
                exito: false,
                salida: None,
                error: Some(format!("no se pudo conectar al pipe {}: {}", PIPE_NAME, e)),
                codigo: None,
            };
        }
    };

    // Preparar la petición
    let request = PipeRequest {
        orden: params.orden,
        args: params.args.clone(),
        tiempo_max_ms: params.tiempo_max_ms.unwrap_or(60_000),
    };
    let request_json = match serde_json::to_string(&request) {
        Ok(s) => s,
        Err(e) => {
            return EjecutarResultado {
                exito: false,
                salida: None,
                error: Some(format!("error serializando petición: {}", e)),
                codigo: None,
            };
        }
    };

    // Enviar la petición (una línea JSON terminada en newline)
    let request_line = format!("{}\n", request_json);
    if let Err(e) = pipe.write_all(request_line.as_bytes()) {
        return EjecutarResultado {
            exito: false,
            salida: None,
            error: Some(format!("error escribiendo al pipe: {}", e)),
            codigo: None,
        };
    }
    if let Err(e) = pipe.flush() {
        return EjecutarResultado {
            exito: false,
            salida: None,
            error: Some(format!("error flush pipe: {}", e)),
            codigo: None,
        };
    }

    // Leer la respuesta con timeout
    let handle = pipe.as_raw_handle();
    let mut response_buf = String::new();
    let mut temp_buf = [0u8; 4096];
    let inicio = std::time::Instant::now();

    loop {
        if inicio.elapsed() >= timeout {
            return EjecutarResultado {
                exito: false,
                salida: None,
                error: Some("timeout esperando respuesta del ayudante".into()),
                codigo: None,
            };
        }

        // Usar ReadFile con timeout via overlapped I/O sería lo ideal,
        // pero para simplificar usamos read con un sleep corto.
        match pipe.read(&mut temp_buf) {
            Ok(0) => break, // EOF
            Ok(n) => {
                response_buf.push_str(&String::from_utf8_lossy(&temp_buf[..n]));
                if response_buf.contains('\n') {
                    break;
                }
            }
            Err(e)
                if e.kind() == std::io::ErrorKind::WouldBlock
                    || e.kind() == std::io::ErrorKind::TimedOut =>
            {
                std::thread::sleep(Duration::from_millis(10));
                continue;
            }
            Err(e) => {
                return EjecutarResultado {
                    exito: false,
                    salida: None,
                    error: Some(format!("error leyendo del pipe: {}", e)),
                    codigo: None,
                };
            }
        }
    }

    // Parsear la respuesta (primer línea JSON)
    let response_line = response_buf.lines().next().unwrap_or("");
    if response_line.is_empty() {
        return EjecutarResultado {
            exito: false,
            salida: None,
            error: Some("respuesta vacía del ayudante".into()),
            codigo: None,
        };
    }

    match serde_json::from_str::<PipeResponse>(response_line) {
        Ok(resp) => EjecutarResultado {
            exito: resp.exito,
            salida: resp.salida,
            error: resp.error,
            codigo: resp.codigo,
        },
        Err(e) => EjecutarResultado {
            exito: false,
            salida: None,
            error: Some(format!(
                "error parseando respuesta: {} (recibido: {})",
                e, response_line
            )),
            codigo: None,
        },
    }
}

fn error(msg: &str) -> EjecutarResultado {
    EjecutarResultado {
        exito: false,
        salida: None,
        error: Some(msg.into()),
        codigo: None,
    }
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
        let e = EstadoAyudante {
            instalado: true,
            disponible: true,
            motivo: String::new(),
            version_contrato: awl::VERSION_CONTRATO,
        };
        let json = serde_json::to_string(&e).unwrap();
        assert!(json.contains("\"instalado\":true"));
        assert!(json.contains("\"version_contrato\":1"));
    }

    #[test]
    fn ejecutar_params_deserializa() {
        let json = r#"{"orden":"almacenes_estado","args":{},"tiempo_max_ms":30000}"#;
        let p: EjecutarParams = serde_json::from_str(json).unwrap();
        assert_eq!(p.orden, awl::OrdenAyudante::AlmacenesEstado);
    }

    #[test]
    fn pipe_request_serializa() {
        let req = PipeRequest {
            orden: awl::OrdenAyudante::AlmacenesEstado,
            args: HashMap::new(),
            tiempo_max_ms: 30000,
        };
        let json = serde_json::to_string(&req).unwrap();
        assert!(json.contains("\"orden\":\"almacenes_estado\""));
        assert!(json.contains("\"tiempo_max_ms\":30000"));
    }

    #[test]
    fn pipe_response_deserializa() {
        let json = r#"{"exito":true,"salida":"ok","error":null,"codigo":0}"#;
        let resp: PipeResponse = serde_json::from_str(json).unwrap();
        assert!(resp.exito);
        assert_eq!(resp.salida, Some("ok".to_string()));
        assert_eq!(resp.codigo, Some(0));
    }
}
