//! (TRM1125G) Ayudante privilegiado Windows · registro como servicio Windows y comandos Tauri para órdenes tipadas.
//! Contrato: architecture/terminal-entre-neuronas.md, architecture/control-remoto-entre-neuronas.md,
//! architecture/permisos-y-control-del-dispositivo.md §4.
//! El ayudante se instala como servicio Windows (NSIS installer con UAC).
//! Ofrece órdenes tipadas (almacenes, servicios propios de StarSeed, actualizar, logs, reiniciar)
//! con guardas en la lógica pura y registro de solo-añadir.
//! La app habla con el servicio vía named pipe \\.\pipe\starseed-ayudante (no PowerShell directo).

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::os::windows::io::{AsRawHandle, FromRawHandle};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, Webview};

// Named pipe constants
const PIPE_NAME: &str = r"\\.\pipe\starseed-ayudante";
const PIPE_TIMEOUT_MS: u64 = 30_000;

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

/// Dónde se guarda el registro del ayudante.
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

    if INSTALANDO.swap(true, Ordering::SeqCst) {
        return Err("instalacion-en-curso".into());
    }

    let origen = origen_de(&webview);
    anotar_registro(&app, "instalacion-pedida", &origen, "la persona pidió instalar el ayudante como servicio");

    let resultado = instalar_servicio_nativo(&app).await;

    INSTALANDO.store(false, Ordering::SeqCst);

    match resultado {
        Ok(()) => {
            AYUDANTE_INSTALADO.store(true, Ordering::SeqCst);
            anotar_registro(&app, "instalado", &origen, "Servicio Windows: ayudante instalado con autorización UAC");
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
        match verificar_servicio_existe() {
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

/// Verifica si el servicio Windows existe.
fn verificar_servicio_existe() -> Result<bool, String> {
    let output = std::process::Command::new("sc.exe")
        .args(["query", SERVICIO_AYUDANTE])
        .output()
        .map_err(|e| format!("sc.exe query: {e}"))?;
    Ok(output.status.code() == Some(0))
}

// CONSTANTES Y LÓGICA PURA del ayudante (fusionadas de ayudante_windows_logica.rs)

/// Nombre del servicio del ayudante (Windows Service).
pub const SERVICIO_AYUDANTE: &str = "StarSeedAyudante";

/// Versión del contrato de órdenes del ayudante.
pub const VERSION_CONTRATO: u32 = 1;

/// Órdenes tipadas que ofrece el ayudante con privilegios.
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

/// Parámetros para una orden del ayudante (vienen de la orden firmada).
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

pub fn decidir_orden(
    params: &ParametrosOrden,
    ayudante_registrado: bool,
    series_autorizadas: &[String],
    limites: LimitesAyudante,
) -> DecisionAyudante {
    if !ayudante_registrado {
        return DecisionAyudante {
            permite: false,
            motivo: Some("el ayudante privilegiado no está instalado como servicio en este Windows (falta autorización de administrador/UAC)".into()),
            requiere_confirmacion: false,
        };
    }

    match params.orden {
        OrdenAyudante::AlmacenFormatear => {
            let serie = params.args.get("serie").cloned().unwrap_or_default();
            if serie.is_empty() {
                return DecisionAyudante {
                    permite: false,
                    motivo: Some("falta el argumento 'serie' para formatear".into()),
                    requiere_confirmacion: false,
                };
            }
            if !identificador_seguro(&serie) {
                return DecisionAyudante {
                    permite: false,
                    motivo: Some("la serie lleva caracteres no permitidos".into()),
                    requiere_confirmacion: false,
                };
            }
            if !series_autorizadas.contains(&serie) {
                return DecisionAyudante {
                    permite: false,
                    motivo: Some(format!("la serie '{}' no está autorizada para formatear", serie)),
                    requiere_confirmacion: false,
                };
            }
            DecisionAyudante {
                permite: true,
                motivo: None,
                requiere_confirmacion: true,
            }
        }
        OrdenAyudante::TerminalAdministrador => DecisionAyudante {
            permite: false,
            motivo: Some("el ayudante no ejecuta shell libre: solo órdenes tipadas de la lista cerrada".into()),
            requiere_confirmacion: false,
        },
        OrdenAyudante::AlmacenSalud
        | OrdenAyudante::AlmacenMontar
        | OrdenAyudante::AlmacenDesmontar
        | OrdenAyudante::AlmacenVerificar => {
            let serie = params.args.get("serie").cloned().unwrap_or_default();
            if !identificador_seguro(&serie) {
                return DecisionAyudante {
                    permite: false,
                    motivo: Some("falta la 'serie' o lleva caracteres no permitidos".into()),
                    requiere_confirmacion: false,
                };
            }
            DecisionAyudante {
                permite: true,
                motivo: None,
                requiere_confirmacion: false,
            }
        }
        OrdenAyudante::ActualizarApp | OrdenAyudante::ReiniciarApp => DecisionAyudante {
            permite: true,
            motivo: None,
            requiere_confirmacion: true,
        },
        OrdenAyudante::ServicioIniciar | OrdenAyudante::ServicioParar | OrdenAyudante::ServicioReiniciar => {
            let nombre = params.args.get("servicio").cloned().unwrap_or_default();
            if !nombre.starts_with("StarSeed") || !identificador_seguro(&nombre) {
                return DecisionAyudante {
                    permite: false,
                    motivo: Some("solo se pueden gestionar servicios 'StarSeed*'".into()),
                    requiere_confirmacion: false,
                };
            }
            DecisionAyudante {
                permite: true,
                motivo: None,
                requiere_confirmacion: false,
            }
        }
        _ => DecisionAyudante {
            permite: true,
            motivo: None,
            requiere_confirmacion: false,
        },
    }
}

/// Un identificador (serie, nombre de servicio) solo lleva letras, cifras y `_ - .` (máx 64).
pub fn identificador_seguro(texto: &str) -> bool {
    !texto.is_empty()
        && texto.len() <= 64
        && texto.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.'))
}

/// Valida los argumentos para `AlmacenFormatear`.
pub fn validar_formatear(args: &HashMap<String, String>) -> Result<(String, String, String), String> {
    let serie = args.get("serie").ok_or("falta 'serie'")?.clone();
    let formato = args.get("formato").unwrap_or(&"NTFS".to_string()).clone();
    let nombre = args.get("nombre").unwrap_or(&"StarSeed".to_string()).clone();
    if !identificador_seguro(&serie) {
        return Err("serie vacía o con caracteres no permitidos".into());
    }
    if !identificador_seguro(&nombre) {
        return Err("nombre de volumen con caracteres no permitidos".into());
    }
    let formato_upper = formato.to_uppercase();
    if !matches!(formato_upper.as_str(), "NTFS" | "REFS" | "EXFAT" | "FAT32" | "FAT") {
        return Err(format!("formato '{}' no soportado en Windows (use NTFS, ReFS, exFAT, FAT32)", formato));
    }
    Ok((serie, formato_upper, nombre))
}

/// Valida los argumentos para `AlmacenMontar` / `AlmacenDesmontar`.
pub fn validar_montar(args: &HashMap<String, String>) -> Result<String, String> {
    let serie = args.get("serie").cloned().ok_or("falta 'serie'")?;
    if !identificador_seguro(&serie) {
        return Err("serie vacía o con caracteres no permitidos".into());
    }
    Ok(serie)
}

/// Valida los argumentos para `LogsLeer`.
pub fn validar_logs(args: &HashMap<String, String>) -> Result<(Option<String>, usize), String> {
    let filtro = args.get("filtro").cloned();
    if filtro.as_deref().is_some_and(|f| !identificador_seguro(f)) {
        return Err("filtro con caracteres no permitidos".into());
    }
    let lineas = args.get("lineas")
        .and_then(|s| s.parse::<usize>().ok())
        .unwrap_or(100)
        .min(5000);
    Ok((filtro, lineas))
}

/// Genera el script PowerShell para instalar el servicio Windows.
pub fn script_instalacion_servicio(ruta_ejecutable: &str) -> Result<String, String> {
    if !ruta_ejecutable_segura(ruta_ejecutable) {
        return Err("ruta del ejecutable no permitida".into());
    }
    Ok(format!(r#"
# Instala el servicio StarSeedAyudante
# Requiere ejecución como Administrador (UAC)

$servicioNombre = "{}"
$ejecutable = "{}"
$descripcion = "Servicio privilegado de StarSeed OS para órdenes de administración (almacenes, servicios, actualizaciones)"

# Verificar si ya existe
if (Get-Service -Name $servicioNombre -ErrorAction SilentlyContinue) {{
    Write-Host "El servicio $servicioNombre ya existe. Desinstalando primero..."
    Stop-Service -Name $servicioNombre -Force -ErrorAction SilentlyContinue
    sc.exe delete $servicioNombre
    Start-Sleep -Seconds 2
}}

# Crear el servicio
New-Service -Name $servicioNombre -BinaryPathName $ejecutable -DisplayName "StarSeed Ayudante" -Description $descripcion -StartupType Automatic -ErrorAction Stop

# Configurar recuperación: reiniciar en fallo
sc.exe failure $servicioNombre reset= 86400 actions= restart/60000/restart/60000/restart/60000

# Iniciar el servicio
Start-Service -Name $servicioNombre -ErrorAction Stop

Write-Host "Servicio $servicioNombre instalado e iniciado correctamente."
"#, SERVICIO_AYUDANTE, ruta_ejecutable))
}

/// Genera el script PowerShell para desinstalar el servicio Windows.
pub fn script_desinstalacion_servicio() -> String {
    format!(r#"
# Desinstala el servicio StarSeedAyudante
# Requiere ejecución como Administrador (UAC)

$servicioNombre = "{}"

if (Get-Service -Name $servicioNombre -ErrorAction SilentlyContinue) {{
    Stop-Service -Name $servicioNombre -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 1
    sc.exe delete $servicioNombre
    Write-Host "Servicio $servicioNombre desinstalado correctamente."
}} else {{
    Write-Host "El servicio $servicioNombre no existe."
}}
"#, SERVICIO_AYUDANTE)
}

/// Valida que la ruta del ejecutable sea segura (sin inyección).
fn ruta_ejecutable_segura(ruta: &str) -> bool {
    let b = ruta.as_bytes();
    b.len() > 3
        && b.len() <= 260
        && b[0].is_ascii_alphabetic()
        && &ruta[1..3] == r":\"
        && !ruta.contains("..")
        && ruta.to_lowercase().ends_with(".exe")
        && ruta.chars().all(|c| c.is_alphanumeric() || matches!(c, '\\' | '.' | '_' | '-' | ' ' | ':' | '(' | ')'))
}

// ─── Instalación/desinstalación nativa (llamadas desde los comandos Tauri) ───

async fn instalar_servicio_nativo(app: &AppHandle) -> Result<(), String> {
    let ruta_ejecutable = obtener_ruta_ayudante(app)?;
    let script = script_instalacion_servicio(&ruta_ejecutable)?;
    let output = std::process::Command::new("powershell")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &script])
        .output()
        .map_err(|e| format!("powershell: {e}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("instalación falló: {stderr}"));
    }
    Ok(())
}

async fn desinstalar_servicio_nativo() -> Result<(), String> {
    let script = script_desinstalacion_servicio();
    let output = std::process::Command::new("powershell")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &script])
        .output()
        .map_err(|e| format!("powershell: {e}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("desinstalación falló: {stderr}"));
    }
    Ok(())
}

fn obtener_ruta_ayudante(app: &AppHandle) -> Result<String, String> {
    app.path().resource_dir()
        .map_err(|e| format!("resource_dir: {e}"))?
        .join("ayudante.exe")
        .to_string_lossy()
        .to_string()
        .into()
}

// ─── Comunicación con el servicio vía Named Pipe ───

/// Envía una orden al servicio a través del named pipe y espera la respuesta.
async fn enviar_orden_al_servicio(params: ParametrosOrden) -> Result<ResultadoAyudante, String> {
    use std::os::windows::ffi::OsStrExt;
    use std::ffi::OsStr;
    use windows::Win32::Foundation::*;
    use windows::Win32::System::Pipes::*;
    use windows::Win32::FileSystem::*;

    // Convertir pipe name to wide string
    let pipe_name_wide: Vec<u16> = OsStr::new(PIPE_NAME).encode_wide().chain(Some(0)).collect();

    // Esperar a que el pipe esté disponible (con timeout)
    let timeout = Duration::from_millis(PIPE_TIMEOUT_MS);
    let inicio = std::time::Instant::now();

    let handle = loop {
        if inicio.elapsed() >= timeout {
            return Err("Timeout: el servicio no responde (pipe no disponible)".into());
        }
        unsafe {
            let h = CreateFileW(
                PCWSTR(pipe_name_wide.as_ptr()),
                GENERIC_READ.0 | GENERIC_WRITE.0,
                FILE_SHARE_READ | FILE_SHARE_WRITE,
                None,
                OPEN_EXISTING,
                FILE_FLAG_OVERLAPPED,
                None,
            );
            if h != INVALID_HANDLE_VALUE {
                break h;
            }
            let err = GetLastError();
            if err == ERROR_FILE_NOT_FOUND || err == ERROR_PIPE_BUSY {
                tokio::time::sleep(Duration::from_millis(100)).await;
                continue;
            }
            return Err(format!("CreateFileW falló: {}", err.0));
        }
    };

    // Configurar modo de pipe (message mode)
    unsafe {
        let mut mode = PIPE_READMODE_MESSAGE | PIPE_TYPE_MESSAGE;
        if SetNamedPipeHandleState(handle, &mut mode, None, None).is_err() {
            let _ = CloseHandle(handle);
            return Err("SetNamedPipeHandleState falló".into());
        }
    }

    // Serializar la orden a JSON
    let json = serde_json::to_string(&params).map_err(|e| format!("serialización: {e}"))?;
    let json_bytes = json.as_bytes();
    let json_len = json_bytes.len() as u32;

    // Enviar la orden (longitud + datos)
    unsafe {
        let mut written: u32 = 0;
        if WriteFile(handle, Some(&json_len.to_le_bytes()), Some(&mut written), None).is_err() {
            let _ = CloseHandle(handle);
            return Err("WriteFile (longitud) falló".into());
        }
        if WriteFile(handle, Some(json_bytes), Some(&mut written), None).is_err() {
            let _ = CloseHandle(handle);
            return Err("WriteFile (datos) falló".into());
        }
        if FlushFileBuffers(handle).is_err() {
            let _ = CloseHandle(handle);
            return Err("FlushFileBuffers falló".into());
        }
    }

    // Leer la respuesta (longitud + datos)
    let mut len_bytes = [0u8; 4];
    unsafe {
        let mut read: u32 = 0;
        if ReadFile(handle, Some(&mut len_bytes), Some(&mut read), None).is_err() || read != 4 {
            let _ = CloseHandle(handle);
            return Err("ReadFile (longitud respuesta) falló".into());
        }
        let resp_len = u32::from_le_bytes(len_bytes) as usize;
        if resp_len > 10_000_000 {
            let _ = CloseHandle(handle);
            return Err("Respuesta demasiado grande".into());
        }
        let mut resp_bytes = vec![0u8; resp_len];
        let mut total_read = 0;
        while total_read < resp_len {
            let mut read: u32 = 0;
            if ReadFile(handle, Some(&mut resp_bytes[total_read..]), Some(&mut read), None).is_err() || read == 0 {
                let _ = CloseHandle(handle);
                return Err("ReadFile (datos respuesta) falló".into());
            }
            total_read += read as usize;
        }
        let _ = CloseHandle(handle);
        let resp_str = String::from_utf8(resp_bytes).map_err(|e| format!("UTF-8: {e}"))?;
        let resultado: ResultadoAyudante = serde_json::from_str(&resp_str).map_err(|e| format!("deserialización: {e}"))?;
        Ok(resultado)
    }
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

/// Ejecuta una orden tipada del ayudante con privilegios (vía named pipe).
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

    // Exigir "acceso al equipo" con nivel administrador ANTES de enviar nada al pipe.
    let origen = acceso_equipo::exigir(&app, &webview, "ayudante_ejecutar")?;

    if !tomar_ejecucion() {
        return Err("ocupado".into());
    }

    let series = series_autorizadas(&app);
    let limites = LimitesAyudante {
        tiempo_max_ms: params.tiempo_max_ms.unwrap_or(60_000),
        salida_max_bytes: 500_000,
    };

    let decision = decidir_orden(&ParametrosOrden {
        orden: params.orden,
        args: params.args.clone(),
        tiempo_max_ms: params.tiempo_max_ms,
    }, AYUDANTE_INSTALADO.load(Ordering::SeqCst), &series, limites);

    if !decision.permite {
        soltar_ejecucion();
        anotar_registro(&app, "rechazada", &origen, &format!("[{:?}] {}", params.orden, decision.motivo.clone().unwrap_or_default()));
        return Err(decision.motivo.unwrap_or_else(|| "orden no permitida".into()));
    }

    if decision.requiere_confirmacion {
        anotar_registro(&app, "a-confirmar", &origen, &format!("[{:?}] {}", params.orden, serde_json::to_string(&params.args).unwrap_or_default()));
    }

    anotar_registro(&app, "ejecutada", &origen, &format!("[{:?}] {}", params.orden, serde_json::to_string(&params.args).unwrap_or_default()));

    let pipe_params = ParametrosOrden {
        orden: params.orden,
        args: params.args,
        tiempo_max_ms: params.tiempo_max_ms,
    };

    let resultado = match enviar_orden_al_servicio(pipe_params).await {
        Ok(r) => r,
        Err(e) => {
            let error_msg = format!("error de comunicación con el servicio: {e}");
            anotar_registro(&app, "error-pipe", &origen, &error_msg);
            ResultadoAyudante {
                exito: false,
                salida: None,
                error: Some(error_msg),
                codigo: None,
            }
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

use crate::acceso_equipo_logica as ael;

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

    #[test]
    fn identificador_seguro_tests() {
        assert!(identificador_seguro("StarSeedMando"));
        assert!(identificador_seguro("ABC-123_x.9"));
        assert!(!identificador_seguro(""));
        assert!(!identificador_seguro("StarSeed; Remove-Item"));
        assert!(!identificador_seguro("a b"));
        assert!(!identificador_seguro(&"a".repeat(65)));
    }

    #[test]
    fn orden_ayudante_serializa() {
        let o = OrdenAyudante::AlmacenesEstado;
        let json = serde_json::to_string(&o).unwrap();
        assert_eq!(json, "\"almacenes_estado\"");
    }

    #[test]
    fn decidir_orden_requiere_registrado() {
        let params = ParametrosOrden {
            orden: OrdenAyudante::AlmacenesEstado,
            args: HashMap::new(),
            tiempo_max_ms: None,
        };
        let d = decidir_orden(&params, false, &[], LimitesAyudante::default());
        assert!(!d.permite);
        assert!(d.motivo.as_ref().unwrap().contains("no está instalado"));
    }

    #[test]
    fn terminal_admin_siempre_rechazada() {
        let mut args = HashMap::new();
        args.insert("orden".into(), "Get-Disk".into());
        let params = ParametrosOrden {
            orden: OrdenAyudante::TerminalAdministrador,
            args,
            tiempo_max_ms: None,
        };
        let d = decidir_orden(&params, true, &[], LimitesAyudante::default());
        assert!(!d.permite);
        assert!(d.motivo.as_ref().unwrap().contains("shell libre"));
    }
}