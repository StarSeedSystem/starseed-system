//! StarSeed OS Windows Privileged Helper Service
//!
//! This binary runs as a Windows Service (StarSeedAyudante) and exposes a named pipe
//! \\.\pipe\starseed-ayudante for typed order execution.
//!
//! Security:
//! - Pipe ACL: only SYSTEM + installing user's SID (stored in registry by installer)
//! - PIPE_REJECT_REMOTE_CLIENTS
//! - Client process verification via GetNamedPipeClientProcessId
//! - Closed list of typed orders (no shell, no free-form commands)

#![cfg(windows)]
#![cfg_attr(not(feature = "mock"), windows_service::service_dispatcher)]

use std::sync::Arc;
use tracing::{error, info, warn};
use windows_service::service::{ServiceControl, ServiceControlAccept, ServiceExitCode, ServiceState, ServiceStatus, ServiceType};
use windows_service::service_dispatcher;
use windows_service::define_windows_service;

mod orden;
mod pipe;
mod log;

use crate::orden::{OrdenAyudante, ParametrosOrden, ResultadoAyudante, decidir_orden, identificador_seguro, LimitesAyudante};
use crate::pipe::PipeServer;
use crate::log::AyudanteLog;

const SERVICE_NAME: &str = "StarSeedAyudante";
const PIPE_NAME: &str = r"\\.\pipe\starseed-ayudante";
const REGISTRY_KEY: &str = r"SOFTWARE\StarSeed OS\Ayudante";
const REGISTRY_VALUE_SID: &str = "InstallerSid";

static mut LOG_INSTANCE: Option<Arc<AyudanteLog>> = None;

fn get_log() -> Arc<AyudanteLog> {
    unsafe { LOG_INSTANCE.as_ref().expect("Log not initialized").clone() }
}

fn set_log(log: Arc<AyudanteLog>) {
    unsafe { LOG_INSTANCE = Some(log); }
}

define_windows_service!(ffi_service_main, service_main);

fn service_main(arguments: Vec<std::ffi::OsString>) {
    if let Err(e) = run_service(arguments) {
        error!("Service error: {}", e);
    }
}

fn run_service(_arguments: Vec<std::ffi::OsString>) -> Result<(), Box<dyn std::error::Error>> {
    // Initialize logging to %ProgramData%\StarSeed OS\ayudante.log
    let log = Arc::new(AyudanteLog::new()?);
    set_log(log.clone());

    info!("StarSeed Ayudante service starting");

    // Read installer SID from registry
    let installer_sid = read_installer_sid()?;
    info!("Authorized installer SID: {}", installer_sid);

    // Create and start the named pipe server
    let pipe_server = PipeServer::new(PIPE_NAME, installer_sid, log.clone())?;
    
    // Run the service
    let status_handle = pipe_server.status_handle();
    let event_sender = pipe_server.event_sender();
    
    std::thread::spawn(move || {
        if let Err(e) = pipe_server.run() {
            error!("Pipe server error: {}", e);
        }
    });

    // Wait for service stop signal
    let _ = event_sender.recv();

    info!("StarSeed Ayudante service stopping");
    Ok(())
}

fn read_installer_sid() -> Result<String, Box<dyn std::error::Error>> {
    use windows::Win32::System::Registry::*;
    use std::ptr;

    let mut key = std::ptr::null_mut();
    let result = unsafe {
        RegOpenKeyExW(
            HKEY_LOCAL_MACHINE,
            &to_wide(REGISTRY_KEY),
            0,
            KEY_READ,
            &mut key,
        )
    };

    if result != ERROR_SUCCESS {
        return Err("Registry key not found".into());
    }

    let mut buffer = vec![0u16; 256];
    let mut size = (buffer.len() * 2) as u32;
    let mut r#type = REG_SZ;

    let result = unsafe {
        RegQueryValueExW(
            key,
            &to_wide(REGISTRY_VALUE_SID),
            None,
            Some(&mut r#type),
            buffer.as_mut_ptr() as *mut u8,
            Some(&mut size),
        )
    };

    unsafe { RegCloseKey(key) };

    if result != ERROR_SUCCESS || r#type != REG_SZ {
        return Err("Registry value not found or wrong type".into());
    }

    let sid = String::from_utf16_lossy(&buffer[..(size as usize / 2)])
        .trim_end_matches('\0')
        .to_string();
    
    if sid.is_empty() {
        return Err("Empty SID".into());
    }

    Ok(sid)
}

fn to_wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}

#[cfg(not(windows))]
fn main() {
    // Empty main for non-Windows targets so cargo check passes
    println!("This binary only runs on Windows");
}