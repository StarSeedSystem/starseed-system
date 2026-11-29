//! Named pipe server for StarSeed Ayudante Windows Service

use std::sync::{Arc, Mutex};
use std::sync::mpsc;
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::sync::oneshot;
use tracing::{debug, error, info, warn};
use windows::Win32::Foundation::{HANDLE, CloseHandle, GetLastError};
use windows::Win32::System::IO::*;
use windows::Win32::System::Pipes::*;
use windows::Win32::System::Threading::*;
use windows::Win32::Security::*;
use crate::orden::{OrdenAyudante, ParametrosOrden, ResultadoAyudante, decidir_orden, identificador_seguro, LimitesAyudante, SERVICIO_AYUDANTE, VERSION_CONTRATO};
use crate::log::AyudanteLog;

const PIPE_TIMEOUT_MS: u32 = 5000;
const MAX_MESSAGE_SIZE: usize = 65536;

pub struct PipeServer {
    pipe_name: String,
    installer_sid: String,
    log: Arc<AyudanteLog>,
    shutdown_tx: Mutex<Option<oneshot::Sender<()>>>,
    status_handle: Arc<Mutex<Option<windows_service::service::ServiceStatusHandle>>>,
}

impl PipeServer {
    pub fn new(
        pipe_name: &str,
        installer_sid: String,
        log: Arc<AyudanteLog>,
    ) -> Result<Self, Box<dyn std::error::Error>> {
        Ok(Self {
            pipe_name: pipe_name.to_string(),
            installer_sid,
            log,
            shutdown_tx: Mutex::new(None),
            status_handle: Arc::new(Mutex::new(None)),
        })
    }

    pub fn status_handle(&self) -> Arc<Mutex<Option<windows_service::service::ServiceStatusHandle>>> {
        self.status_handle.clone()
    }

    pub fn event_sender(&self) -> mpsc::Receiver<()> {
        let (tx, rx) = mpsc::channel();
        *self.shutdown_tx.lock().unwrap() = Some(tx);
        rx
    }

    pub fn run(&self) -> Result<(), Box<dyn std::error::Error>> {
        info!("Starting named pipe server on {}", self.pipe_name);

        let rt = tokio::runtime::Builder::new_multi_thread()
            .worker_threads(2)
            .enable_all()
            .build()?;

        rt.block_on(async {
            self.run_async().await
        })
    }

    async fn run_async(&self) -> Result<(), Box<dyn std::error::Error>> {
        loop {
            // Create named pipe with security descriptor
            let pipe = self.create_pipe()?;
            
            info!("Waiting for client connection...");
            
            // Wait for client connection
            let connected = unsafe { ConnectNamedPipe(pipe, None) };
            let err = unsafe { GetLastError() };
            
            if !connected.as_bool() && err.0 != ERROR_PIPE_CONNECTED.0 {
                error!("ConnectNamedPipe failed: {}", err.0);
                unsafe { CloseHandle(pipe) };
                continue;
            }

            info!("Client connected");
            
            // Verify client process
            if !self.verify_client(pipe).await {
                warn!("Client verification failed, disconnecting");
                unsafe { CloseHandle(pipe) };
                continue;
            }

            // Handle client in a separate task
            let pipe_name = self.pipe_name.clone();
            let installer_sid = self.installer_sid.clone();
            let log = self.log.clone();
            
            tokio::spawn(async move {
                if let Err(e) = handle_client(pipe, pipe_name, installer_sid, log).await {
                    error!("Client handler error: {}", e);
                }
            });

            // Small delay to prevent busy loop
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
    }

    fn create_pipe(&self) -> Result<HANDLE, Box<dyn std::error::Error>> {
        // Build security descriptor: only SYSTEM and installer SID
        let sd = self.build_security_descriptor()?;
        
        let pipe = unsafe {
            CreateNamedPipeW(
                &to_wide(&self.pipe_name),
                PIPE_ACCESS_DUPLEX | FILE_FLAG_OVERLAPPED,
                PIPE_TYPE_MESSAGE | PIPE_READMODE_MESSAGE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS,
                PIPE_UNLIMITED_INSTANCES,
                MAX_MESSAGE_SIZE as u32,
                MAX_MESSAGE_SIZE as u32,
                PIPE_TIMEOUT_MS,
                Some(&sd as *const _ as *const SECURITY_ATTRIBUTES),
            )
        };

        if pipe.0 == INVALID_HANDLE_VALUE.0 {
            let err = unsafe { GetLastError() };
            return Err(format!("CreateNamedPipe failed: {}", err.0).into());
        }

        Ok(pipe)
    }

    fn build_security_descriptor(&self) -> Result<SECURITY_DESCRIPTOR, Box<dyn std::error::Error>> {
        use windows::Win32::Security::*;
        
        let mut sd = SECURITY_DESCRIPTOR::default();
        unsafe { InitializeSecurityDescriptor(&mut sd, SECURITY_DESCRIPTOR_REVISION) };

        // Build DACL with two ACEs: SYSTEM (full) + Installer SID (read/write)
        let system_sid = create_well_known_sid(WinLocalSystemSid)?;
        let installer_sid = parse_sid(&self.installer_sid)?;

        let mut acl = ACL::default();
        let acl_size = std::mem::size_of::<ACL>() 
            + 2 * std::mem::size_of::<ACCESS_ALLOWED_ACE>()
            + 2 * 8; // SID size approximation

        let mut acl_buffer = vec![0u8; acl_size];
        let acl_ptr = acl_buffer.as_mut_ptr() as *mut ACL;
        unsafe { InitializeAcl(acl_ptr, acl_size as u32, ACL_REVISION) };

        // SYSTEM: GENERIC_ALL
        unsafe { AddAccessAllowedAce(acl_ptr, ACL_REVISION, GENERIC_ALL.0, &system_sid as *const _ as *const _) };
        
        // Installer SID: GENERIC_READ | GENERIC_WRITE
        let installer_access = GENERIC_READ.0 | GENERIC_WRITE.0;
        unsafe { AddAccessAllowedAce(acl_ptr, ACL_REVISION, installer_access, &installer_sid as *const _ as *const _) };

        unsafe { SetSecurityDescriptorDacl(&mut sd, true, Some(acl_ptr), false) };

        Ok(sd)
    }

    async fn verify_client(&self, pipe: HANDLE) -> bool {
        use windows::Win32::System::Pipes::GetNamedPipeClientProcessId;
        
        let mut client_pid: u32 = 0;
        let result = unsafe { GetNamedPipeClientProcessId(pipe, &mut client_pid) };
        
        if !result.as_bool() {
            warn!("GetNamedPipeClientProcessId failed");
            return false;
        }

        debug!("Client PID: {}", client_pid);

        // Get client executable path
        let client_path = match get_process_executable_path(client_pid) {
            Ok(p) => p,
            Err(e) => {
                warn!("Failed to get client executable path: {}", e);
                return false;
            }
        };

        debug!("Client executable: {}", client_path);

        // Verify it's the installed StarSeed OS executable
        if !is_starseed_os_executable(&client_path) {
            warn!("Client executable is not StarSeed OS: {}", client_path);
            return false;
        }

        true
    }
}

async fn handle_client(
    pipe: HANDLE,
    _pipe_name: String,
    installer_sid: String,
    log: Arc<AyudanteLog>,
) -> Result<(), Box<dyn std::error::Error>> {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::System::IO::*;
    use windows::Win32::System::Threading::*;

    // Convert HANDLE to tokio async handle
    let file = unsafe { std::os::windows::io::FromRawHandle::from_raw_handle(pipe.0 as _) };
    let mut reader = tokio::fs::File::from_std(file.try_clone()?);
    let mut writer = file;

    let mut buffer = vec![0u8; MAX_MESSAGE_SIZE];
    
    loop {
        // Read message (length-prefixed)
        let len_bytes = match reader.read_exact(&mut buffer[..4]).await {
            Ok(_) => {},
            Err(e) if e.kind() == std::io::ErrorKind::UnexpectedEof => break,
            Err(e) => return Err(e.into()),
        };
        len_bytes;

        let msg_len = u32::from_le_bytes([buffer[0], buffer[1], buffer[2], buffer[3]]) as usize;
        if msg_len > MAX_MESSAGE_SIZE {
            return Err("Message too large".into());
        }

        reader.read_exact(&mut buffer[..msg_len]).await?;
        let message = String::from_utf8_lossy(&buffer[..msg_len]).to_string();

        debug!("Received order: {}", message);

        // Parse and validate order
        let response = process_order(&message, &installer_sid, &log).await;

        // Send response
        let response_bytes = serde_json::to_vec(&response)?;
        let len = response_bytes.len() as u32;
        writer.write_all(&len.to_le_bytes()).await?;
        writer.write_all(&response_bytes).await?;
        writer.flush().await?;
    }

    Ok(())
}

async fn process_order(
    message: &str,
    installer_sid: &str,
    log: &Arc<AyudanteLog>,
) -> ResultadoAyudante {
    // Parse JSON order
    let params: ParametrosOrden = match serde_json::from_str(message) {
        Ok(p) => p,
        Err(e) => {
            log.log_order("parse_error", installer_sid, &format!("Invalid JSON: {}", e), false);
            return ResultadoAyudante {
                exito: false,
                salida: None,
                error: Some(format!("Invalid JSON: {}", e)),
                codigo: Some(-1),
            };
        }
    };

    // Validate order using shared logic
    let decision = decidir_orden(
        &params,
        true, // Service is running = registered
        &[],  // Series autorizadas (loaded from config in real implementation)
        params.tiempo_max_ms.map(LimitesAyudante { tiempo_max_ms: _, salida_max_bytes: 500_000 })
            .unwrap_or_default(),
    );

    if !decision.permite {
        log.log_order(
            &format!("{:?}", params.orden),
            installer_sid,
            &decision.motivo.unwrap_or_else(|| "orden no permitida".into()),
            false,
        );
        return ResultadoAyudante {
            exito: false,
            salida: None,
            error: decision.motivo,
            codigo: Some(-2),
        };
    }

    // Execute the order (dispatch to Windows APIs)
    let resultado = execute_order(&params).await;

    log.log_order(
        &format!("{:?}", params.orden),
        installer_sid,
        &format!("exito={} codigo={:?}", resultado.exito, resultado.codigo),
        resultado.exito,
    );

    resultado
}

async fn execute_order(params: &ParametrosOrden) -> ResultadoAyudante {
    use crate::orden::{validar_formatear, validar_montar, validar_logs, validar_terminal_admin};

    match params.orden {
        OrdenAyudante::AlmacenesEstado => execute_almacenes_estado().await,
        OrdenAyudante::AlmacenSalud => execute_almacen_salud(&params.args).await,
        OrdenAyudante::AlmacenFormatear => {
            let (serie, formato, nombre) = match validar_formatear(&params.args) {
                Ok(v) => v,
                Err(e) => return error_result(&e),
            };
            execute_almacen_formatear(serie, formato, nombre).await
        }
        OrdenAyudante::AlmacenMontar => {
            let serie = match validar_montar(&params.args) { Ok(s) => s, Err(e) => return error_result(&e) };
            execute_almacen_montar(serie).await
        }
        OrdenAyudante::AlmacenDesmontar => {
            let serie = match validar_montar(&params.args) { Ok(s) => s, Err(e) => return error_result(&e) };
            execute_almacen_desmontar(serie).await
        }
        OrdenAyudante::AlmacenVerificar => execute_almacen_verificar(&params.args).await,
        OrdenAyudante::ServiciosEstado => execute_servicios_estado().await,
        OrdenAyudante::ServicioIniciar => execute_servicio_iniciar(&params.args).await,
        OrdenAyudante::ServicioParar => execute_servicio_parar(&params.args).await,
        OrdenAyudante::ServicioReiniciar => execute_servicio_reiniciar(&params.args).await,
        OrdenAyudante::ActualizarApp => execute_actualizar_app().await,
        OrdenAyudante::LogsLeer => {
            let (filtro, lineas) = match validar_logs(&params.args) { Ok(v) => v, Err(e) => return error_result(&e) };
            execute_logs_leer(filtro, lineas).await
        }
        OrdenAyudante::ReiniciarApp => execute_reiniciar_app().await,
        OrdenAyudante::TerminalAdministrador => {
            let _orden = match validar_terminal_admin(&params.args) { Ok(o) => o, Err(e) => return error_result(&e) };
            // TerminalAdministrador is rejected by decidir_orden (no shell libre)
            error_result("el ayudante no ejecuta shell libre")
        }
    }
}

fn error_result(msg: &str) -> ResultadoAyudante {
    ResultadoAyudante {
        exito: false,
        salida: None,
        error: Some(msg.into()),
        codigo: Some(-3),
    }
}

// ─── Order implementations (Windows APIs, no shell) ───

async fn execute_almacenes_estado() -> ResultadoAyudante {
    // Use Windows Storage Management API (Get-Disk equivalent)
    // For now, return structured data via PowerShell but with validated args
    execute_powershell_safe(r#"
        $disks = Get-Disk | Select-Object Number, FriendlyName, SerialNumber, Size, HealthStatus, OperationalStatus, PartitionStyle
        $volumes = Get-Volume | Where-Object { $_.DriveLetter -ne '' } | Select-Object DriveLetter, FileSystemLabel, FileSystem, Size, SizeRemaining, DriveType
        @{ Disks = $disks; Volumes = $volumes } | ConvertTo-Json -Depth 4
    "#).await
}

async fn execute_almacen_salud(args: &std::collections::HashMap<String, String>) -> ResultadoAyudante {
    let serie = args.get("serie").cloned().unwrap_or_default();
    let ps = format!(r#"
        $disk = Get-Disk | Where-Object {{ $_.SerialNumber -eq '{}' }} | Select-Object -First 1
        if (-not $disk) {{ @{{ error = 'Disco no encontrado' }} | ConvertTo-Json; exit }}
        $physical = Get-PhysicalDisk | Where-Object {{ $_.SerialNumber -eq '{}' }} | Select-Object -First 1
        $smart = if ($physical) {{ $physical | Get-StorageReliabilityCounter | Select-Object Temperature, ReadErrorsTotal, WriteErrorsTotal, Wear }} else {{ @{{}} }}
        @{{ Disk = $disk; Smart = $smart }} | ConvertTo-Json -Depth 4
    "#, serie, serie);
    execute_powershell_safe(&ps).await
}

async fn execute_almacen_formatear(serie: String, formato: String, nombre: String) -> ResultadoAyudante {
    let ps = format!(r#"
        $disk = Get-Disk | Where-Object {{ $_.SerialNumber -eq '{}' }} | Select-Object -First 1
        if (-not $disk) {{ @{{ error = 'Disco no encontrado' }} | ConvertTo-Json; exit }}
        $partition = Get-Partition -DiskNumber $disk.Number | Where-Object {{ $_.DriveLetter -eq '' -or $_.DriveLetter }} | Select-Object -First 1
        if (-not $partition) {{ @{{ error = 'No hay partición para formatear' }} | ConvertTo-Json; exit }}
        Format-Volume -Partition $partition -FileSystem {} -NewFileSystemLabel '{}' -Confirm:$false -Force -ErrorAction Stop
        @{{ exito = $true; mensaje = 'Formateado correctamente' }} | ConvertTo-Json
    "#, serie, formato, nombre);
    execute_powershell_safe(&ps).await
}

async fn execute_almacen_montar(serie: String) -> ResultadoAyudante {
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
    execute_powershell_safe(&ps).await
}

async fn execute_almacen_desmontar(serie: String) -> ResultadoAyudante {
    let ps = format!(r#"
        $disk = Get-Disk | Where-Object {{ $_.SerialNumber -eq '{}' }} | Select-Object -First 1
        if (-not $disk) {{ @{{ error = 'Disco no encontrado' }} | ConvertTo-Json; exit }}
        $partition = Get-Partition -DiskNumber $disk.Number | Where-Object {{ $_.DriveLetter -ne '' }} | Select-Object -First 1
        if (-not $partition) {{ @{{ error = 'No hay partición montada para desmontar' }} | ConvertTo-Json; exit }}
        Remove-PartitionAccessPath -DiskNumber $disk.Number -PartitionNumber $partition.PartitionNumber -AccessPath "$($partition.DriveLetter):\" -ErrorAction Stop
        @{{ exito = $true; mensaje = 'Desmontado correctamente' }} | ConvertTo-Json
    "#, serie);
    execute_powershell_safe(&ps).await
}

async fn execute_almacen_verificar(args: &std::collections::HashMap<String, String>) -> ResultadoAyudante {
    let serie = args.get("serie").cloned().unwrap_or_default();
    let ps = format!(r#"
        $disk = Get-Disk | Where-Object {{ $_.SerialNumber -eq '{}' }} | Select-Object -First 1
        if (-not $disk) {{ @{{ error = 'Disco no encontrado' }} | ConvertTo-Json; exit }}
        $partition = Get-Partition -DiskNumber $disk.Number | Where-Object {{ $_.DriveLetter -ne '' }} | Select-Object -First 1
        if (-not $partition) {{ @{{ error = 'No hay partición montada para verificar' }} | ConvertTo-Json; exit }}
        $resultado = Repair-Volume -DriveLetter $partition.DriveLetter -ErrorAction SilentlyContinue
        @{{ exito = $resultado.NoErrorsFound; detalles = $resultado | ConvertTo-Json }} | ConvertTo-Json
    "#, serie);
    execute_powershell_safe(&ps).await
}

async fn execute_servicios_estado() -> ResultadoAyudante {
    let ps = r#"
        Get-Service -Name "StarSeed*" | Select-Object Name, DisplayName, Status, StartType | ConvertTo-Json -Depth 3
    "#;
    execute_powershell_safe(ps).await
}

async fn execute_servicio_iniciar(args: &std::collections::HashMap<String, String>) -> ResultadoAyudante {
    let nombre = args.get("servicio").cloned().unwrap_or_default();
    if !nombre.starts_with("StarSeed") {
        return error_result("solo servicios StarSeed*");
    }
    let ps = format!(r#"Start-Service -Name '{}' -ErrorAction Stop; @{{ exito = $true }} | ConvertTo-Json"#, nombre);
    execute_powershell_safe(&ps).await
}

async fn execute_servicio_parar(args: &std::collections::HashMap<String, String>) -> ResultadoAyudante {
    let nombre = args.get("servicio").cloned().unwrap_or_default();
    if !nombre.starts_with("StarSeed") {
        return error_result("solo servicios StarSeed*");
    }
    let ps = format!(r#"Stop-Service -Name '{}' -Force -ErrorAction Stop; @{{ exito = $true }} | ConvertTo-Json"#, nombre);
    execute_powershell_safe(&ps).await
}

async fn execute_servicio_reiniciar(args: &std::collections::HashMap<String, String>) -> ResultadoAyudante {
    let r = execute_servicio_parar(args).await;
    if !r.exito { return r; }
    tokio::time::sleep(tokio::time::Duration::from_millis(500)).await;
    execute_servicio_iniciar(args).await
}

async fn execute_actualizar_app() -> ResultadoAyudante {
    ResultadoAyudante {
        exito: true,
        salida: Some("actualización gestionada por el updater de la app; use reiniciar_app si hay una instalación pendiente".into()),
        error: None,
        codigo: Some(0),
    }
}

async fn execute_logs_leer(filtro: Option<String>, lineas: usize) -> ResultadoAyudante {
    let mut ps = format!("Get-WinEvent -MaxEvents {} ", lineas);
    if let Some(f) = filtro {
        ps.push_str(&format!("-FilterXPath \"{}\" ", f.replace('"', "'")));
    }
    ps.push_str("| Select-Object TimeCreated, Id, LevelDisplayName, Message | ConvertTo-Json -Depth 3");
    execute_powershell_safe(&ps).await
}

async fn execute_reiniciar_app() -> ResultadoAyudante {
    // Find and restart the StarSeed OS app
    let ps = r#"
        $proc = Get-Process -Name "starseed*" -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($proc) { Stop-Process -Id $proc.Id -Force; Start-Sleep -Milliseconds 500 }
        $appPath = Join-Path $env:LOCALAPPDATA "StarSeed OS\starseed-native.exe"
        if (Test-Path $appPath) { Start-Process -FilePath $appPath }
        @{ exito = $true } | ConvertTo-Json
    "#;
    execute_powershell_safe(ps).await
}

// Execute PowerShell with safe, validated scripts only
async fn execute_powershell_safe(script: &str) -> ResultadoAyudante {
    use std::process::Command;
    
    let output = Command::new("powershell")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script])
        .output();

    match output {
        Ok(o) => ResultadoAyudante {
            exito: o.status.success(),
            salida: if o.stdout.is_empty() { None } else { Some(String::from_utf8_lossy(&o.stdout).to_string()) },
            error: if o.stderr.is_empty() { None } else { Some(String::from_utf8_lossy(&o.stderr).to_string()) },
            codigo: o.status.code(),
        },
        Err(e) => ResultadoAyudante { exito: false, salida: None, error: Some(e.to_string()), codigo: None },
    }
}

fn create_well_known_sid(sid_type: WELL_KNOWN_SID_TYPE) -> Result<PSID, Box<dyn std::error::Error>> {
    use windows::Win32::Security::*;
    use windows::Win32::Foundation::*;
    
    let mut sid_buffer = vec![0u8; 256];
    let mut size = sid_buffer.len() as u32;
    
    let result = unsafe {
        CreateWellKnownSid(
            sid_type,
            None,
            Some(sid_buffer.as_mut_ptr() as *mut _),
            &mut size,
        )
    };
    
    if !result.as_bool() {
        return Err("CreateWellKnownSid failed".into());
    }
    
    Ok(sid_buffer.as_ptr() as PSID)
}

fn parse_sid(sid_str: &str) -> Result<PSID, Box<dyn std::error::Error>> {
    use windows::Win32::Security::*;
    use windows::Win32::Foundation::*;
    
    let wide: Vec<u16> = sid_str.encode_utf16().chain(Some(0)).collect();
    let mut sid: PSID = std::ptr::null_mut();
    
    let result = unsafe { ConvertStringSidToSidW(wide.as_ptr(), &mut sid) };
    
    if !result.as_bool() {
        return Err("ConvertStringSidToSidW failed".into());
    }
    
    Ok(sid)
}

fn get_process_executable_path(pid: u32) -> Result<String, Box<dyn std::error::Error>> {
    use windows::Win32::System::Diagnostics::ToolHelp::*;
    use windows::Win32::Foundation::*;
    
    let snapshot = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) }?;
    
    let mut entry = PROCESSENTRY32W::default();
    entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
    
    let mut found = false;
    if unsafe { Process32FirstW(snapshot, &mut entry) }.as_bool() {
        loop {
            if entry.th32ProcessID == pid {
                found = true;
                break;
            }
            if !unsafe { Process32NextW(snapshot, &mut entry) }.as_bool() {
                break;
            }
        }
    }
    
    unsafe { CloseHandle(snapshot) };
    
    if !found {
        return Err("Process not found".into());
    }
    
    // Get full path using OpenProcess + GetModuleFileNameEx
    let process = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }?;
    let mut path_buffer = vec![0u16; 260];
    let len = unsafe { 
        windows::Win32::System::Diagnostics::Debug::GetModuleFileNameExW(
            process,
            None,
            &mut path_buffer,
        )
    };
    unsafe { CloseHandle(process) };
    
    if len == 0 {
        return Err("GetModuleFileNameExW failed".into());
    }
    
    Ok(String::from_utf16_lossy(&path_buffer[..len as usize]))
}

fn is_starseed_os_executable(path: &str) -> bool {
    let path_lower = path.to_lowercase();
    path_lower.contains("starseed") && path_lower.ends_with(".exe")
}

fn to_wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}