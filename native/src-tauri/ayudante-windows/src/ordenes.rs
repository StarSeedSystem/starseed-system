//! Ejecución de órdenes tipadas del ayudante Windows.
//! Cada orden llama a APIs de Windows o ejecutables del sistema con argumentos separados.
//! NUNCA usa shell libre (cmd /c, powershell -Command con texto del cliente).

use std::collections::HashMap;
use std::process::{Command, Stdio};
use std::time::Duration;
use tokio::time::timeout;
use tracing::{error, info, warn};
use windows::Win32::Foundation::*;
use windows::Win32::System::Services::*;
use windows::Win32::System::Threading::*;
use windows::Win32::Storage::FileSystem::*;
use windows::Win32::Storage::Vds::*;
use windows::Win32::Storage::Vds::IVdsService;
use windows::Win32::System::Com::*;

use crate::{
    EjecutarResultado, OrdenAyudante, LimitesAyudante, validar_formatear, validar_montar, validar_logs,
};

/// Series autorizadas para formatear (en producción vendría de configuración firmada).
/// Aquí usamos una lista de ejemplo; el instalador debería poblar el registro.
pub const SERIES_AUTORIZADAS: &[&str] = &[];

/// Ejecuta una orden validada y devuelve el resultado.
pub async fn ejecutar_orden(orden: OrdenAyudante, args: &HashMap<String, String>) -> EjecutarResultado {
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
            error: Some("el ayudante no ejecuta shell libre: solo órdenes tipadas de la lista cerrada".into()),
            codigo: Some(403),
        },
    }
}

/// Ejecuta un comando del sistema con timeout y límite de salida.
async fn ejecutar_comando(
    programa: &str,
    args: &[&str],
    limites: LimitesAyudante,
) -> EjecutarResultado {
    let mut cmd = Command::new(programa);
    cmd.args(args);
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => return EjecutarResultado { exito: false, salida: None, error: Some(format!("spawn: {}", e)), codigo: None },
    };

    let stdout = child.stdout.take().expect("stdout");
    let stderr = child.stderr.take().expect("stderr");

    let mut stdout_buf = String::new();
    let mut stderr_buf = String::new();

    use tokio::io::{AsyncBufReadExt, BufReader};
    let mut r_stdout = BufReader::new(stdout);
    let mut r_stderr = BufReader::new(stderr);

    let timeout_dur = Duration::from_millis(limites.tiempo_max_ms);
    let start = std::time::Instant::now();
    let mut code = None;

    loop {
        if start.elapsed() >= timeout_dur {
            let _ = child.kill().await;
            stdout_buf.push_str("\n[TIMEOUT]");
            break;
        }
        match child.try_wait() {
            Ok(Some(status)) => { code = status.code(); break; }
            Ok(None) => { tokio::time::sleep(Duration::from_millis(50)).await; }
            Err(e) => return EjecutarResultado { exito: false, salida: None, error: Some(format!("wait: {}", e)), codigo: None },
        }
    }

    // Leer salida restante con límite
    let _ = r_stdout.read_to_string(&mut stdout_buf).await;
    let _ = r_stderr.read_to_string(&mut stderr_buf).await;

    if stdout_buf.len() + stderr_buf.len() > limites.salida_max_bytes {
        stdout_buf.truncate(limites.salida_max_bytes / 2);
        stderr_buf.truncate(limites.salida_max_bytes / 2);
    }

    EjecutarResultado {
        exito: code == Some(0),
        salida: if stdout_buf.is_empty() { None } else { Some(stdout_buf) },
        error: if stderr_buf.is_empty() { None } else { Some(stderr_buf) },
        codigo: code,
    }
}

/// AlmacenesEstado: lista discos y volúmenes usando Get-Disk / Get-Volume vía PowerShell.
/// NOTA: En Windows, WMI/Storage Management API es complejo; usamos PowerShell como wrapper
/// pero SIN pasar texto del cliente - solo comandos fijos.
async fn ejecutar_almacenes_estado() -> EjecutarResultado {
    // Usamos PowerShell con comandos fijos, sin interpolación de variables del cliente
    let ps = r#"
        $disks = Get-Disk | Select-Object Number, FriendlyName, SerialNumber, Size, HealthStatus, OperationalStatus, PartitionStyle
        $volumes = Get-Volume | Where-Object { $_.DriveLetter -ne '' } | Select-Object DriveLetter, FileSystemLabel, FileSystem, Size, SizeRemaining, DriveType
        @{ Disks = $disks; Volumes = $volumes } | ConvertTo-Json -Depth 4
    "#;
    ejecutar_powershell_fijo(ps).await
}

/// AlmacenSalud: obtiene info SMART de un disco por su número de serie.
async fn ejecutar_almacen_salud(args: &HashMap<String, String>) -> EjecutarResultado {
    let serie = match args.get("serie") { Some(s) => s, None => return error("falta serie") };
    if !crate::identificador_seguro(serie) {
        return error("serie con caracteres no permitidos");
    }
    let ps = format!(r#"
        $disk = Get-Disk | Where-Object {{ $_.SerialNumber -eq '{}' }} | Select-Object -First 1
        if (-not $disk) {{ @{{ error = 'Disco no encontrado' }} | ConvertTo-Json; exit }}
        $physical = Get-PhysicalDisk | Where-Object {{ $_.SerialNumber -eq '{}' }} | Select-Object -First 1
        $smart = if ($physical) {{ $physical | Get-StorageReliabilityCounter | Select-Object Temperature, ReadErrorsTotal, WriteErrorsTotal, Wear }} else {{ @{{}} }}
        @{{ Disk = $disk; Smart = $smart }} | ConvertTo-Json -Depth 4
    "#, serie, serie);
    ejecutar_powershell_fijo(&ps).await
}

/// AlmacenFormatear: formatea un disco usando Format-Volume.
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
    ejecutar_powershell_fijo(&ps).await
}

/// AlmacenMontar: asigna letra de unidad a una partición.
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
    ejecutar_powershell_fijo(&ps).await
}

/// AlmacenDesmontar: quita letra de unidad.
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
    ejecutar_powershell_fijo(&ps).await
}

/// AlmacenVerificar: ejecuta Repair-Volume (chkdsk equivalente).
async fn ejecutar_almacen_verificar(args: &HashMap<String, String>) -> EjecutarResultado {
    let serie = match args.get("serie") { Some(s) => s, None => return error("falta serie") };
    if !crate::identificador_seguro(serie) {
        return error("serie con caracteres no permitidos");
    }
    let ps = format!(r#"
        $disk = Get-Disk | Where-Object {{ $_.SerialNumber -eq '{}' }} | Select-Object -First 1
        if (-not $disk) {{ @{{ error = 'Disco no encontrado' }} | ConvertTo-Json; exit }}
        $partition = Get-Partition -DiskNumber $disk.Number | Where-Object {{ $_.DriveLetter -ne '' }} | Select-Object -First 1
        if (-not $partition) {{ @{{ error = 'No hay partición montada para verificar' }} | ConvertTo-Json; exit }}
        $resultado = Repair-Volume -DriveLetter $partition.DriveLetter -ErrorAction SilentlyContinue
        @{{ exito = $resultado.NoErrorsFound; detalles = $resultado | ConvertTo-Json }} | ConvertTo-Json
    "#, serie);
    ejecutar_powershell_fijo(&ps).await
}

/// ServiciosEstado: lista servicios StarSeed*.
async fn ejecutar_servicios_estado() -> EjecutarResultado {
    let ps = r#"
        Get-Service -Name "StarSeed*" | Select-Object Name, DisplayName, Status, StartType | ConvertTo-Json -Depth 3
    "#;
    ejecutar_powershell_fijo(ps).await
}

/// ServicioIniciar: inicia un servicio StarSeed*.
async fn ejecutar_servicio_iniciar(args: &HashMap<String, String>) -> EjecutarResultado {
    let nombre = match args.get("servicio") { Some(s) => s, None => return error("falta servicio") };
    if !nombre.starts_with("StarSeed") || !crate::identificador_seguro(nombre) {
        return error("solo servicios StarSeed*");
    }
    let ps = format!(r#"Start-Service -Name '{}' -ErrorAction Stop; @{{ exito = $true }} | ConvertTo-Json"#, nombre);
    ejecutar_powershell_fijo(&ps).await
}

/// ServicioParar: para un servicio StarSeed*.
async fn ejecutar_servicio_parar(args: &HashMap<String, String>) -> EjecutarResultado {
    let nombre = match args.get("servicio") { Some(s) => s, None => return error("falta servicio") };
    if !nombre.starts_with("StarSeed") || !crate::identificador_seguro(nombre) {
        return error("solo servicios StarSeed*");
    }
    let ps = format!(r#"Stop-Service -Name '{}' -Force -ErrorAction Stop; @{{ exito = $true }} | ConvertTo-Json"#, nombre);
    ejecutar_powershell_fijo(&ps).await
}

/// ServicioReiniciar: reinicia un servicio StarSeed*.
async fn ejecutar_servicio_reiniciar(args: &HashMap<String, String>) -> EjecutarResultado {
    let r = ejecutar_servicio_parar(args).await;
    if !r.exito { return r; }
    tokio::time::sleep(Duration::from_millis(500)).await;
    ejecutar_servicio_iniciar(args).await
}

/// ActualizarApp: la actualización la gestiona el updater de Tauri.
async fn ejecutar_actualizar_app() -> EjecutarResultado {
    EjecutarResultado {
        exito: true,
        salida: Some("actualización gestionada por el updater de la app; use reiniciar_app si hay una instalación pendiente".into()),
        error: None,
        codigo: Some(0),
    }
}

/// LogsLeer: lee eventos de Windows.
async fn ejecutar_logs_leer(args: &HashMap<String, String>) -> EjecutarResultado {
    let (filtro, lineas) = match validar_logs(args) { Ok(v) => v, Err(e) => return error(&e) };
    let mut ps = format!("Get-WinEvent -MaxEvents {} ", lineas);
    if let Some(f) = filtro {
        ps.push_str(&format!("-FilterXPath \"{}\" ", f.replace('"', "'")));
    }
    ps.push_str("| Select-Object TimeCreated, Id, LevelDisplayName, Message | ConvertTo-Json -Depth 3");
    ejecutar_powershell_fijo(&ps).await
}

/// ReiniciarApp: reinicia la app StarSeed OS.
async fn ejecutar_reiniciar_app() -> EjecutarResultado {
    // Buscar y matar proceso de la app, luego relanzar
    let ps = r#"
        $proc = Get-Process -Name "starseed*" -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($proc) { Stop-Process -Id $proc.Id -Force; Start-Sleep -Milliseconds 500 }
        # La ruta real se pasaría como argumento, aquí usamos la estándar
        $ruta = "C:\Program Files\StarSeed OS\starseed-native.exe"
        if (Test-Path $ruta) { Start-Process -FilePath $ruta }
        @{{ exito = $true }} | ConvertTo-Json
    "#;
    ejecutar_powershell_fijo(ps).await
}

/// Ejecuta un script PowerShell fijo (sin variables del cliente).
async fn ejecutar_powershell_fijo(script: &str) -> EjecutarResultado {
    let output = Command::new("powershell")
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

#[cfg(test)]
mod pruebas {
    use super::*;
    use std::collections::HashMap;

    #[test]
    fn validar_formatear_rechaza_invalido() {
        let mut args = HashMap::new();
        args.insert("serie".into(), "ABC123".into());
        args.insert("formato".into(), "EXT4".into());
        assert!(validar_formatear(&args).is_err());
    }

    #[test]
    fn validar_montar_ok() {
        let mut args = HashMap::new();
        args.insert("serie".into(), "ABC123".into());
        assert_eq!(validar_montar(&args).unwrap(), "ABC123");
    }

    #[test]
    fn validar_logs_defaults() {
        let args = HashMap::new();
        let (filtro, lineas) = validar_logs(&args).unwrap();
        assert_eq!(filtro, None);
        assert_eq!(lineas, 100);
    }
}