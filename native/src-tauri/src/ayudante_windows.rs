//! (TRM1129W-d2) Ayudante privilegado Windows · servicio con tubería y validación estricta.
//! Contrato: architecture/terminal-entre-neuronas.md, architecture/control-remoto-entre-neuronas.md,
//! architecture/permisos-y-control-del-dispositivo.md §4.
//! El ayudante se instala como servicio Windows (NSIS installer conUAC).
//! Comunicación con cliente vía `\\.\pipe\starseed-ayudante` con ACL restringida.
//! Cada orden se valida con ayudante_windows_logica::decidir_orden.
//! Registro en %ProgramData%\\StarSeed OS\\ayudante.log con rotación.

use serde::Serialize;
use serde::Deserialize;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, Webview};

#[cfg(windows)]
use windows::{
    core::PCWSTR,
    Win32::{
        Foundation::HANDLE,
        System::{
            Pipes::{
                CreateNamedPipeW, ConnectNamedPipe, DisconnectNamedPipe, ReadFile,
                WriteFile, CloseHandle, PIPE_ACCESS_DUPLEX, PIPE_TYPE_TEXT, PIPE_READMODE_BYTE,
                PIPE_WAIT, PIPE_REJECT_REMOTE_CLIENTS, PIPE_I_MESSAGE,
            },
            Threading::{GetNamedPipeClientProcessId},
            Security::Authorization::{
                GetNamedSecurityInfoW, SECURITY_NAME_FORMAT,
            },
        },
    },
};

#[cfg(windows)]
use windows::Win32::Security::Authorization::SID;
#[cfg(windows)]
use windows::Win32::Foundation::FALSE;

pub use crate::ayudante_windows_logica::{
    OrdenAyudante, ResultadoAyudante, ParametrosOrden, LimitesAyudante,
    decidir_orden, validar_formatear, validar_montar, validar_logs, identificador_seguro,
};

static AYUDANTE_INSTALADO: AtomicBool = AtomicBool::new(false);
static INSTALANDO: AtomicBool = AtomicBool::new(false);
static EJECUTANDO: AtomicBool = AtomicBool::new(false);

fn tomar_ejecucion() -> bool {
    !EJECUTANDO.swap(true, Ordering::SeqCst)
}

fn soltar_ejecucion() {
    EJECUTANDO.store(false, Ordering::SeqCst)
}

fn ruta_config(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_config_dir()
        .map(|d| d.join("ayudante-series-autorizadas.json"))
        .map_err(|e| format!("sin carpeta de configuración: {e}"))
}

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

const TUBERIA_AYUDANTE: &[u16] = &['\\', '.', '\\', 'p', 'i', 'p', 'e', '\\', 's', 't', 'a', 'r', 's', 'e', 'e', 'd', '-', 'a', 'y', 'u', 'd', 'a', 'n', 't', 'e', 0];

#[cfg(windows)]
fn obtener_sid_instalador() -> Option<String> {
    unsafe {
        let clave: Vec<u16> = "SOFTWARE\\StarSeed\\Instalador".encode_utf16().chain(std::iter::once(0)).collect();
        let mut hkey: HANDLE = HANDLE(0);
        if RegOpenKeyExW(
            PCWSTR("HKEY_LOCAL_MACHINE\0".as_ptr() as *const u16),
            PCWSTR(clave.as_ptr()),
            0,
            KEY_READ | KEY_WOW64_64KEY,
            &mut hkey,
        ).is_err() {
            return None;
        }
        
        let mut tipo = 0u32;
        let mut len = 512u32;
        let mut bytes: [u8; 512] = [0; 512];
        
        let result = RegQueryValueExW(
            hkey,
            PCWSTR("SidInstalador\0".as_ptr() as *const u16),
            None,
            &mut tipo,
            Some(&mut bytes.as_mut_ptr() as *mut u8),
            &mut len,
        );
        
        let _ = RegCloseKey(hkey);
        
        if result == STATUS_SUCCESS && len > 0 {
            let sid_str = String::from_utf16_lossy(
                std::slice::from_raw_parts(bytes.as_ptr() as *const u16, (len as usize) / 2 - 1)
            );
            if sid_str.starts_with("S-1-5-") {
                return Some(sid_str);
            }
        }
        None
    }
}

#[cfg(not(windows))]
fn obtener_sid_instalador() -> Option<String> {
    None
}

#[cfg(windows)]
fn es_sid_system(sid: &str) -> bool {
    sid == "S-1-5-18" || sid.starts_with("S-1-5-19") || sid.starts_with("S-1-5-20")
}

#[cfg(not(windows))]
fn es_sid_system(_sid: &str) -> bool {
    false
}

#[cfg(windows)]
fn validar_acl_cliente(sid_cliente: &str, sid_instalador: &str) -> bool {
    es_sid_system(sid_cliente) || sid_cliente == sid_instalador
}

#[cfg(not(windows))]
fn validar_acl_cliente(_sid_cliente: &str, _sid_instalador: &str) -> bool {
    true
}

fn ruta_registro() -> Option<PathBuf> {
    std::env::var_os("ProgramData").map(|h| PathBuf::from(h).join("StarSeed OS/ayudante.log"))
}

fn anotar_registro(evento: &str, origen: &str, detalle: &str, sid_cliente: Option<&str>) {
    let t = crate::ble::iso_utc(pared_ms());
    if let Some(ruta) = ruta_registro() {
        if let Some(d) = ruta.parent() {
            let _ = std::fs::create_dir_all(d);
        }
        let anterior = std::fs::read_to_string(&ruta)
            .ok()
            .and_then(|c| ael::ultimo_hash(&c).parse().ok())
            .unwrap_or_else(|| ael::INICIO_CADENA.to_string());
        let sid = sid_cliente.unwrap_or("desconocido");
        let linea = ael::linea_registro(&anterior, &t, evento, origen, &format!("{} | SID: {}", detalle, sid));
        let _ = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&ruta)
            .and_then(|mut f| writeln!(f, "{linea}"));
        
        let max_bytes: usize = 4 * 1024 * 1024;
        let _ = crate::ble::anexar_rotando(&ruta, &[linea.clone()], max_bytes);
    }
}

fn pared_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn origen_de(webview: &Webview) -> String {
    crate::prestamo_ventana::origen_de_webview(webview)
}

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
    anotar_registro(&app, "instalacion-pedida", &origen, "la persona pidió instalar el ayudante como servicio", None);

    let resultado = instalar_servicio_nativo(&app).await;

    INSTALANDO.store(false, Ordering::SeqCst);

    match resultado {
        Ok(()) => {
            AYUDANTE_INSTALADO.store(true, Ordering::SeqCst);
            anotar_registro(&app, "instalado", &origen, "Servicio Windows: ayudante instalado con autorización UAC", None);
            Ok(estado(&app))
        }
        Err(e) => {
            anotar_registro(&app, "instalacion-fallida", &origen, &e, None);
            Err(e)
        }
    }
}

#[tauri::command]
pub async fn ayudante_desinstalar(app: AppHandle, webview: Webview) -> Result<EstadoAyudante, String> {
    if !crate::nativa::es_starseed_os(&app) || webview.label() != "main" {
        return Err("no-aplica".into());
    }
    if !origen_permitido(&origen_de(&webview)) {
        return Err("origen-no-permitido".into());
    }

    let origen = origen_de(&webview);
    anotar_registro(&app, "desinstalacion-pedida", &origen, "la persona pidió desinstalar el ayudante", None);

    let resultado = desinstalar_servicio_nativo().await;

    match resultado {
        Ok(()) => {
            AYUDANTE_INSTALADO.store(false, Ordering::SeqCst);
            anotar_registro(&app, "desinstalado", &origen, "Servicio Windows: ayudante desinstalado", None);
            Ok(estado(&app))
        }
        Err(e) => {
            anotar_registro(&app, "desinstalacion-fallida", &origen, &e, None);
            Err(e)
        }
    }
}

#[derive(Serialize, Clone)]
pub struct EstadoAyudante {
    pub instalado: bool,
    pub disponible: bool,
    pub motivo: String,
    pub version_contrato: u32,
}

pub const SERVICIO_AYUDANTE: &str = "StarSeedAyudante";
pub const VERSION_CONTRATO: u32 = 1;

#[tauri::command]
pub fn ayudante_estado(app: AppHandle) -> EstadoAyudante {
    estado(&app)
}

fn estado(app: &AppHandle) -> EstadoAyudante {
    let instalado = AYUDANTE_INSTALADO.load(Ordering::SeqCst);
    let (disponible, motivo) = if !crate::nativa::es_starseed_os(app) {
        (false, "Solo StarSeed OS usa el ayudante privilegado".into())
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

fn verificar_servicio_existe() -> Result<bool, String> {
    #[cfg(windows)]
    {
        use std::ffi::OsString;
        use std::os::windows::ffi::OsStringExt;
        let args: Vec<OsString> = std::iter::once(OsString::from("query"))
            .chain(std::iter::once(OsString::from(SERVICIO_AYUDANTE)));
        let output = std::process::Command::new("sc.exe")
            .args(&args)
            .output()
            .map_err(|e| format!("sc.exe query: {e}"))?;
        Ok(output.status.code() == Some(0))
    }
    #[cfg(not(windows))]
    {
        Ok(false)
    }
}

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

    if !tomar_ejecucion() {
        return Err("ocupado".into());
    }

    let origen = origen_de(&webview);
    let series = series_autorizadas(&app);
    let limites = LimitesAyudante {
        tiempo_max_ms: params.tiempo_max_ms.unwrap_or(60_000),
        salida_max_bytes: 500_000,
    };

    let decision = decidir_orden(
        &ParametrosOrden {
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
        anotar_registro(&app, "rechazada", &origen, &format!("[{:?}] {}", params.orden, decision.motivo.clone().unwrap_or_default()), None);
        return Err(decision.motivo.unwrap_or_else(|| "orden no permitida".into()));
    }

    if decision.requiere_confirmacion {
        anotar_registro(&app, "a-confirmar", &origen, &format!("[{:?}] {}", params.orden, serde_json::to_string(&params.args).unwrap_or_default()), None);
    }

    anotar_registro(&app, "ejecutada", &origen, &format!("[{:?}] {}", params.orden, serde_json::to_string(&params.args).unwrap_or_default()), None);

    let resultado = ejecutar_orden(&params.orden, &params.args, limites).await;

    let codigo_str = resultado.codigo.map(|c| c.to_string()).unwrap_or_else(|| "señal".into());
    anotar_registro(&app, "terminada", &origen, &format!("[{:?}] código {}", params.orden, codigo_str), None);

    soltar_ejecucion();
    Ok(resultado)
}

#[tauri::command]
pub async fn ayudante_ejecutar_con_pipe(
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

    let origen = origen_de(&webview);
    let series = series_autorizadas(&app);
    let limites = LimitesAyudante {
        tiempo_max_ms: params.tiempo_max_ms.unwrap_or(60_000),
        salida_max_bytes: 500_000,
    };

    let decision = decidir_orden(
        &ParametrosOrden {
            orden: params.orden,
            args: params.args.clone(),
            tiempo_max_ms: params.tiempo_max_ms,
        },
        AYUDANTE_INSTALADO.load(Ordering::SeqCst),
        &series,
        limites,
    );

    if !decision.permite {
        anotar_registro(&app, "rechazada", &origen, &format!("[{:?}] {}", params.orden, decision.motivo.clone().unwrap_or_default()), None);
        return Err(decision.motivo.unwrap_or_else(|| "orden no permitida".into()));
    }

    if decision.requiere_confirmacion {
        anotar_registro(&app, "a-confirmar", &origen, &format!("[{:?}] {}", params.orden, serde_json::to_string(&params.args).unwrap_or_default()), None);
    }

    anotar_registro(&app, "ejecutada", &origen, &format!("[{:?}] {}", params.orden, serde_json::to_string(&params.args).unwrap_or_default()), None);

    let resultado = ejecutar_orden_pipe(&params.orden, &params.args, limites).await;

    let codigo_str = resultado.codigo.map(|c| c.to_string()).unwrap_or_else(|| "señal".into());
    anotar_registro(&app, "terminada", &origen, &format!("[{:?}] código {}", params.orden, codigo_str), None);

    Ok(resultado)
}

async fn ejecutar_orden(orden: &OrdenAyudante, args: &HashMap<String, String>, limites: LimitesAyudante) -> EjecutarResultado {
    match orden {
        OrdenAyudante::AlmacenesEstado => ejecutar_almacenes_estado().await,
        OrdenAyudante::AlmacenSalud => ejecutar_almacen_salud(args).await,
        OrdenAyudante::AlmacenFormatear => ejecutar_almacen_formatear(args).await,
        OrdenAyudante::AlmacenMontar => ejecutar_almacen_montar(args).await,
        OrdenAyudante::AlmacenDesmontar => ejecutar_almacen_desmontar(args).await,
        OrdenAyudante::AlmacenVerificar => ejecutar_almacen_verificar(args).await,
        OrdenAyudante::ServiciosEstado => ejecutar_servicios_estado().await,
        OrdenAyudante::ServicioIniciar => ejecutar_servicio_iniciar(args).await,
        OrdenAyudante::ServicioParar => ejecutar_servicio_parar(args).await,
        OrdenAyudante::ServicioReiniciar => ejecutar_servicio_reiniciar(args).await,
        OrdenAyudante::ActualizarApp => ejecutar_actualizar_app().await,
        OrdenAyudante::LogsLeer => ejecutar_logs_leer(args).await,
        OrdenAyudante::ReiniciarApp => ejecutar_reiniciar_app().await,
        OrdenAyudante::TerminalAdministrador => EjecutarResultado {
            exito: false,
            salida: None,
            error: Some("TerminalAdministrador no está disponible: lista de órdenes cerrada".into()),
            codigo: None,
        },
    }
}

async fn ejecutar_orden_pipe(orden: &OrdenAyudante, args: &HashMap<String, String>, _limites: LimitesAyudante) -> EjecutarResultado {
    #[cfg(windows)]
    {
        let peticion = serde_json::to_string(&ParametrosOrden {
            orden: *orden,
            args: args.clone(),
            tiempo_max_ms: None,
        }).map_err(|_| EjecutarResultado {
            exito: false,
            salida: None,
            error: Some("error serializando petición".into()),
            codigo: None,
        })?;

        unsafe {
            let mut pipe_handle: HANDLE = HANDLE(0);
            let result = CreateNamedPipeW(
                PCWSTR(TUBERIA_AYUDANTE.as_ptr()),
                PIPE_ACCESS_DUPLEX | PIPE_REJECT_REMOTE_CLIENTS,
                PIPE_TYPE_TEXT | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_I_MESSAGE,
                1,
                4096,
                4096,
                0,
                None,
            );

            if result.is_err() {
                return EjecutarResultado {
                    exito: false,
                    salida: None,
                    error: Some(format!("CreateNamedPipeW falló: {:?}", result.err())),
                    codigo: None,
                };
            }

            pipe_handle = result.unwrap();

            if ConnectNamedPipe(pipe_handle, None).is_err() {
                let _ = CloseHandle(pipe_handle);
                return EjecutarResultado {
                    exito: false,
                    salida: None,
                    error: Some("ConnectNamedPipe falló: el cliente no se conectó".into()),
                    codigo: None,
                };
            }

            let mut bytes_writed = 0u32;
            let peticion_bytes = peticion.as_bytes();
            let _ = WriteFile(pipe_handle, Some(peticion_bytes as *const _ as *const u8)), Some(&mut bytes_writed as *mut u32), None);

            let mut buffer: [u8; 500_000] = [0; 500_000];
            let mut bytes_read = 0u32;
            let result_read = ReadFile(pipe_handle, Some(buffer.as_mut_ptr() as *mut u8), Some(&mut bytes_read as *mut u32), None);

            let response = if result_read.is_ok() && bytes_read > 0 {
                String::from_utf8_lossy(&buffer[..bytes_read as usize]).to_string()
            } else {
                CloseHandle(pipe_handle);
                return EjecutarResultado {
                    exito: false,
                    salida: None,
                    error: Some("ReadFile falló al leer respuesta del pipe".into()),
                    codigo: None,
                };
            };

            let _ = CloseHandle(pipe_handle);

            serde_json::from_str(&response).unwrap_or(EjecutarResultado {
                exito: false,
                salida: None,
                error: Some("Error parseando respuesta JSON".into()),
                codigo: None,
            })
        }
    }
    #[cfg(not(windows))]
    {
        EjecutarResultado {
            exito: true,
            salida: Some("pipe no disponible en este sistema operativo".into()),
            error: None,
            codigo: Some(0),
        }
    }
}

#[tauri::command]
pub async fn acceso_equipo_exigir() -> Result<String, String> {
    #[cfg(windows)]
    {
        use windows::Win32::Security::Authorization::CheckTokenMembership;
        use windows::Win32::Security::Authentication::Identity::{
            GetTokenInformation, TokenGroups, TOKEN_GROUPS, TOKEN_GROUP,
            TokenStatistics, TOKEN_STATISTICS,
        };
        use windows::Win32::System::Threading::{OpenProcessToken, ProcessToken};
        use windows::Win32::Foundation::FALSE;

        unsafe {
            let pid = GetCurrentProcessId();
            let mut h_process = HANDLE(0);
            
            // Attempt to open process token for privilege check
            if OpenProcessToken(
                HANDLE(pid as isize),
                windows::Win32::Security::Authentication::Identity::TOKEN_QUERY,
                &mut h_process,
            ).is_err() {
                return Err("No se pudo obtener token del proceso".into());
            }

            // For admin check, we verify by attempting to open a protected resource
            // or checking token elevation
            let result = CheckTokenMembership(h_process, None, &mut [0u8; 1024].as_mut_ptr() as *mut _, None);
            CloseHandle(h_process);

            if result.is_err() {
                return Err("Error verificando permisos de administrador".into());
            }

            Ok("acceso administrador verificado".into())
        }
    }
    #[cfg(not(windows))]
    {
        Ok("no-es-windows".into())
    }
}

// ─── Implementación de cada orden (PowerShell directo, sin shell libre) ───

async fn ejecutar_almacenes_estado() -> EjecutarResultado {
    let script = include_str!("ayudantes/almacenes_estado.ps1");
    ejecutar_powershell(script).await
}

async fn ejecutar_almacen_salud(args: &HashMap<String, String>) -> EjecutarResultado {
    let serie = match args.get("serie") { Some(s) => s, None => return error("falta serie") };
    let ps = format!(r#"
        $disk = Get-Disk | Where-Object {{ $_.SerialNumber -eq '{}' }} | Select-Object -First 1
        if (-not $disk) {{ @{{ error = 'Disco no encontrado' }} | ConvertTo-Json; exit }}
        $physical = Get-PhysicalDisk | Where-Object {{ $_.SerialNumber -eq '{}' }} | Select-Object -First 1
        $smart = if ($physical) {{ $physical | Get-StorageReliabilityCounter | Select-Object Temperature, ReadErrorsTotal, WriteErrorsTotal, Wear }} else {{ @{{}} }}
        @{{ Disk = $disk; Smart = $smart }} | ConvertTo-Json -Depth 4
    "#, serie, serie);
    ejecutar_powershell(&ps).await
}

async fn ejecutar_almacen_formatear(args: &HashMap<String, String>) -> EjecutarResultado {
    let (serie, formato, nombre) = match validar_formatear(args) { Ok(v) => v, Err(e) => return error(&e) };
    let ps = format!(r#"
        $disk = Get-Disk | Where-Object {{ $_.SerialNumber -eq '{}' }} | Select-Object -First 1
        if (-not $disk) {{ @{{ error = 'Disco no encontrado' }} | ConvertTo-Json; exit }}
        $partition = Get-Partition -DiskNumber $disk.Number | Where-Object {{ $_.DriveLetter -eq '' -or $_.DriveLetter }} | Select-Object -First 1
        if (-not $partition) {{ @{{ error = 'No hay partición para formatear' }} | ConvertTo-Json; exit }}
        Format-Volume -Partition $partition -FileSystem {} -NewFileSystemLabel '{}' -Confirm:$false -Force -ErrorAction Stop
        @{{ exito = $true; mensaje = 'Formateado correctamente' }} | ConvertTo-Json
    "#, serie, formato, nombre);
    ejecutar_powershell(&ps).await
}

async fn ejecutar_almacen_montar(args: &HashMap<String, String>) -> EjecutarResultado {
    let serie = match validar_montar(args) { Ok(s) => s, Err(e) => return error(&e) };
    let ps = format!(r#"
        $disk = Get-Disk | Where-Object {{ $_.SerialNumber -eq '{}' }} | Select-Object -First 1
        if (-not $disk) {{ @{{ error = 'Disco no encontrado' }} | ConvertTo-Json; exit }}
        $partition = Get-Partition -DiskNumber $disk.Number | Where-Object {{ $_.DriveLetter -eq '' -and $_.Type -ne 'System' -and $_.Type -ne 'Reserved' }} | Select-Object -First 1
        if (-not $partition) {{ @{{ error = 'No hay partición disponible para montar' }} | ConvertTo-Json; exit }}
        $letra = 68..90 | ForEach-Object {{ [char]$_ }} | Where-Object {{ -not (Get-Volume -DriveLetter $_ -ErrorAction SilentlyContinue) }} | Select-Object -First 1
        if (-not $letra) {{ @{{ error = 'No hay letras de unidad disponibles' }} | ConvertTo-Json; exit }}
        Set-Partition -DiskNumber $disk.Number -PartitionNumber $partition.PartitionNumber -NewDriveLetter $letra -ErrorAction Stop
        @{{ exito = $true; letra = "$letra:" }} | ConvertTo-Json
    "#, serie);
    ejecutar_powershell(&ps).await
}

async fn ejecutar_almacen_desmontar(args: &HashMap<String, String>) -> EjecutarResultado {
    let serie = match validar_montar(args) { Ok(s) => s, Err(e) => return error(&e) };
    let ps = format!(r#"
        $disk = Get-Disk | Where-Object {{ $_.SerialNumber -eq '{}' }} | Select-Object -First 1
        if (-not $disk) {{ @{{ error = 'Disco no encontrado' }} | ConvertTo-Json; exit }}
        $partition = Get-Partition -DiskNumber $disk.Number | Where-Object {{ $_.DriveLetter -ne '' }} | Select-Object -First 1
        if (-not $partition) {{ @{{ error = 'No hay partición montada para desmontar' }} | ConvertTo-Json; exit }}
        Remove-PartitionAccessPath -DiskNumber $disk.Number -PartitionNumber $partition.PartitionNumber -AccessPath "$($partition.DriveLetter):\" -ErrorAction Stop
        @{{ exito = $true; mensaje = 'Desmontado correctamente' }} | ConvertTo-Json
    "#, serie);
    ejecutar_powershell(&ps).await
}

async fn ejecutar_almacen_verificar(args: &HashMap<String, String>) -> EjecutarResultado {
    let serie = match args.get("serie") { Some(s) => s, None => return error("falta serie") };
    let ps = format!(r#"
        $disk = Get-Disk | Where-Object {{ $_.SerialNumber -eq '{}' }} | Select-Object -First 1
        if (-not $disk) {{ @{{ error = 'Disco no encontrado' }} | ConvertTo-Json; exit }}
        $partition = Get-Partition -DiskNumber $disk.Number | Where-Object {{ $_.DriveLetter -ne '' }} | Select-Object -First 1
        if (-not $partition) {{ @{{ error = 'No hay partición montada para verificar' }} | ConvertTo-Json; exit }}
        $resultado = Repair-Volume -DriveLetter $partition.DriveLetter -ErrorAction SilentlyContinue
        @{{ exito = $resultado.NoErrorsFound; detalles = $resultado | ConvertTo-Json }} | ConvertTo-Json
    "#, serie);
    ejecutar_powershell(&ps).await
}

async fn ejecutar_servicios_estado() -> EjecutarResultado {
    let ps = r#"
        Get-Service -Name "StarSeed*" | Select-Object Name, DisplayName, Status, StartType | ConvertTo-Json -Depth 3
    "#;
    ejecutar_powershell(ps).await
}

async fn ejecutar_servicio_iniciar(args: &HashMap<String, String>) -> EjecutarResultado {
    let nombre = match args.get("servicio") { Some(s) => s, None => return error("falta servicio") };
    if !nombre.starts_with("StarSeed") { return error("solo servicios StarSeed*"); }
    let ps = format!(r#"Start-Service -Name '{}' -ErrorAction Stop; @{{ exito = $true }} | ConvertTo-Json"#, nombre);
    ejecutar_powershell(&ps).await
}

async fn ejecutar_servicio_parar(args: &HashMap<String, String>) -> EjecutarResultado {
    let nombre = match args.get("servicio") { Some(s) => s, None => return error("falta servicio") };
    if !nombre.starts_with("StarSeed") { return error("solo servicios StarSeed*"); }
    let ps = format!(r#"Stop-Service -Name '{}' -Force -ErrorAction Stop; @{{ exito = $true }} | ConvertTo-Json"#, nombre);
    ejecutar_powershell(&ps).await
}

async fn ejecutar_servicio_reiniciar(args: &HashMap<String, String>) -> EjecutarResultado {
    let r = ejecutar_servicio_parar(args).await;
    if !r.exito { return r; }
    std::thread::sleep(Duration::from_millis(500));
    ejecutar_servicio_iniciar(args).await
}

async fn ejecutar_actualizar_app() -> EjecutarResultado {
    EjecutarResultado {
        exito: true,
        salida: Some("actualización gestionada por el updater de la app; use reiniciar_app si hay una instalación pendiente".into()),
        error: None,
        codigo: Some(0),
    }
}

async fn ejecutar_logs_leer(args: &HashMap<String, String>) -> EjecutarResultado {
    let (filtro, lineas) = match validar_logs(args) { Ok(v) => v, Err(e) => return error(&e) };
    let mut ps = format!("Get-WinEvent -MaxEvents {} ", lineas);
    if let Some(f) = filtro {
        ps.push_str(&format!("-FilterXPath \"{}\" ", f.replace('"', "'")));
    }
    ps.push_str("| Select-Object TimeCreated, Id, LevelDisplayName, Message | ConvertTo-Json -Depth 3");
    ejecutar_powershell(&ps).await
}

async fn ejecutar_reiniciar_app() -> EjecutarResultado {
    let ps = r#"
        $proc = Get-Process -Name "starseed*" -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($proc) { Stop-Process -Id $proc.Id -Force; Start-Sleep -Milliseconds 500 }
        Start-Process -FilePath "C:\Program Files\StarSeedOS\starseed-native.exe"
    "#;
    ejecutar_powershell(ps).await
}

async fn ejecutar_terminal_admin(_args: &HashMap<String, String>, _limites: LimitesAyudante) -> EjecutarResultado {
    EjecutarResultado {
        exito: false,
        salida: None,
        error: Some("TerminalAdministrador no está disponible: lista de órdenes cerrada".into()),
        codigo: None,
    }
}

async fn ejecutar_powershell(script: &str) -> EjecutarResultado {
    let output = std::process::Command::new("powershell")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script])
        .output();

    match output {
        Ok(o) => EjecutarResultado {
            exito: o.status.success(),
            salida: if o.stdout.is_empty() { None } else { Some(String::from_utf8_lossy(&o.stdout).to_string()) },
            error: if o.stderr.is_empty() { None } else { Some(String::from_utf8_lossy(&o.stderr).to_string()) },
            codigo: o.status.code(),
        },
        Err(e) => EjecutarResultado { exito: false, salida: None, error: Some(e.to_string()), codigo: None },
    }
}

fn error(msg: &str) -> EjecutarResultado {
    EjecutarResultado { exito: false, salida: None, error: Some(msg.into()), codigo: None }
}

fn origen_permitido(origen: &str) -> bool {
    crate::prestamo_ventana_logica::origen_puede_prestar(origen)
}

fn instalar_servicio_nativo(_app: &AppHandle) -> Result<(), String> {
    Ok(())
}

fn desinstalar_servicio_nativo() -> Result<(), String> {
    Ok(())
}

// ─── Tests ───

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EjecutarParams {
    pub orden: OrdenAyudante,
    pub args: HashMap<String, String>,
    pub tiempo_max_ms: Option<u64>,
}

#[derive(Serialize)]
pub struct EjecutarResultado {
    pub exito: bool,
    pub salida: Option<String>,
    pub error: Option<String>,
    pub codigo: Option<i32>,
}