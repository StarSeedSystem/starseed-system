//! Validación de clientes del socket Unix.
//! Verifica UID, PID y que el ejecutable sea StarSeed OS.

use std::os::fd::AsFd;
use std::mem;
use std::os::unix::io::AsRawFd;
use tracing::{warn, debug};
use std::os::unix::io::AsFd as UnixAsFd;

#[cfg(target_os = "macos")]
use libc::{c_int, socklen_t, xucred};

#[cfg(target_os = "macos")]
fn io_error_last() -> i32 {
    *libc::__errno_location()
}

/// Credenciales del cliente conectado.
#[derive(Debug, Clone)]
pub struct CredencialesCliente {
    pub uid: u32,
    pub gid: u32,
    pub pid: u32,
}

/// Obtiene las credenciales del peer conectado al socket (macOS).
#[cfg(target_os = "macos")]
pub fn validar_cliente<S: AsFd>(stream: &S) -> Result<CredencialesCliente, Box<dyn std::error::Error>> {
    // En macOS usamos LOCAL_PEERCRED (devuelve un xucred de libc) y LOCAL_PEERPID (devuelve c_int).
    let (uid, gid, pid) = unsafe {
        let mut cred: xucred = mem::zeroed();
        cred.cr_version = 1;
        let mut cred_len: socklen_t = mem::size_of::<xucred>() as socklen_t;

        let res = libc::getsockopt(
            stream.as_raw_fd(),
            libc::SOL_SOCKET,
            libc::LOCAL_PEERCRED,
            &mut cred as *mut xucred as *mut libc::c_void,
            &mut cred_len as *mut socklen_t as *mut libc::socklen_t,
        );

        if res < 0 {
            return Err(format!("getsockopt LOCAL_PEERCRED falló: error {}", io_error_last()).into());
        }

        let uid = cred.cr_uid as u32;
        let ngroups = cred.cr_ngroups as usize;
        let gid = if ngroups > 0 {
            cred.cr_groups[0] as u32
        } else {
            return Err("El peer no informó ningún gid efectivo".into());
        };

        let mut pid_raw: c_int = 0;
        let mut pid_len: socklen_t = mem::size_of::<c_int>() as socklen_t;

        let res_pid = libc::getsockopt(
            stream.as_raw_fd(),
            libc::SOL_SOCKET,
            libc::LOCAL_PEERPID,
            &mut pid_raw as *mut c_int as *mut libc::c_void,
            &mut pid_len as *mut socklen_t as *mut libc::socklen_t,
        );

        if res_pid < 0 {
            return Err(format!("getsockopt LOCAL_PEERPID falló: error {}", io_error_last()).into());
        }

        let pid = convertir_pid(pid_raw)
            .ok_or("PID del cliente fuera de rango")?;

        debug!("Credenciales del cliente: UID={}, GID={}, PID={}", uid, gid, pid);

        (uid, gid, pid)
    };

    if pid == 0 {
        warn!("PID inválido del cliente: {}", pid);
        return Err("PID inválido".into());
    }

    Ok(CredencialesCliente { uid, gid, pid })
}

/// Obtiene las credenciales del peer conectado al socket (Linux).
#[cfg(target_os = "linux")]
pub fn validar_cliente<S: AsFd>(stream: &S) -> Result<CredencialesCliente, Box<dyn std::error::Error>> {
    // En Linux usamos LOCAL_PEERCRED (devuelve un ucred de libc) y LOCAL_PEERPID.
    unsafe {
        let mut cred: ucred = mem::zeroed();
        cred.len = mem::size_of::<ucred>() as c_int;
        
        let res = libc::getsockopt(
            stream.as_raw_fd(),
            libc::SOL_SOCKET,
            libc::LOCAL_PEERCRED,
            &mut cred as *mut ucred as *mut libc::c_void,
            &mut cred.len as *mut c_int as *mut libc::socklen_t,
        );

        if res < 0 {
            return Err(format!("getsockopt LOCAL_PEERCRED falló: error {}", io_error_last()).into());
        }

        let uid = cred.uid as u32;
        let gid = cred.gid as u32;

        let mut pid_raw: c_int = 0;
        let mut pid_len: socklen_t = mem::size_of::<c_int>() as socklen_t;

        let res_pid = libc::getsockopt(
            stream.as_raw_fd(),
            libc::SOL_SOCKET,
            libc::LOCAL_PEERPID,
            &mut pid_raw as *mut c_int as *mut libc::c_void,
            &mut pid_len as *mut socklen_t as *mut libc::socklen_t,
        );

        if res_pid < 0 {
            return Err(format!("getsockopt LOCAL_PEERPID falló: error {}", io_error_last()).into());
        }

        let pid = convertir_pid(pid_raw)
            .ok_or("PID del cliente fuera de rango")?;

        debug!("Credenciales del cliente: UID={}, GID={}, PID={}", uid, gid, pid);

        if pid == 0 {
            warn!("PID inválido del cliente: {}", pid);
            return Err("PID inválido".into());
        }

        return Ok(CredencialesCliente { uid, gid, pid });
    }
}

/// Verifica que el cliente es el proceso de StarSeed OS.
/// En macOS, verifica el nombre del proceso via `ps`.
pub fn validar_cliente_es_starseed(pid: u32) -> Result<bool, Box<dyn std::error::Error>> {
    use std::process::Command;

    let output = Command::new("ps")
        .args(["-p", &pid.to_string(), "-o", "comm="])
        .output()?;

    let comm = String::from_utf8_lossy(&output.stdout).trim().to_string();
    debug!("Comando del cliente PID {}: {}", pid, comm);

    // Verificar que es el binario de StarSeed OS
    // El nombre puede variar: "starseed-os", "StarSeed OS", "starseed", etc.
    let es_starseed = comm.to_lowercase().contains("starseed")
        || comm.to_lowercase().contains("starseed-os")
        || comm.contains("StarSeed");

    if !es_starseed {
        warn!("Cliente PID {} no es StarSeed OS: {}", pid, comm);
    }

    Ok(es_starseed)
}

/// Función pura: decide si un UID/PID es aceptable para el ayudante.
/// El ayudante corre como root (UID 0), acepta cualquier UID > 0 y PID > 0.
pub fn credenciales_aceptables(uid: u32, pid: u32) -> bool {
    uid > 0 && pid > 0
}

/// Convierte el PID crudo (`libc::c_int`, con signo) a `u32` sin truncar.
/// Devuelve `None` si el valor es negativo o no cabe en `u32`.
pub fn convertir_pid(pid_crudo: libc::c_int) -> Option<u32> {
    u32::try_from(pid_crudo).ok()
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn credenciales_cliente_es_struct() {
        let c = CredencialesCliente { uid: 501, gid: 20, pid: 12345 };
        assert_eq!(c.uid, 501);
        assert_eq!(c.gid, 20);
        assert_eq!(c.pid, 12345);
    }

    #[test]
    fn credenciales_aceptables_usuario_normal() {
        assert!(credenciales_aceptables(501, 12345));
    }

    #[test]
    fn credenciales_aceptables_rechaza_uid_cero() {
        assert!(!credenciales_aceptables(0, 12345));
    }

    #[test]
    fn credenciales_aceptables_rechaza_pid_cero() {
        assert!(!credenciales_aceptables(501, 0));
    }

    #[test]
    fn credenciales_aceptables_rechaza_ambos_cero() {
        assert!(!credenciales_aceptables(0, 0));
    }

    #[test]
    fn convertir_pid_acepta_positivo() {
        assert_eq!(convertir_pid(12345), Some(12345));
    }

    #[test]
    fn convertir_pid_rechaza_negativo() {
        assert_eq!(convertir_pid(-1), None);
    }

    #[test]
    fn convertir_pid_rechaza_cero_como_no_aceptable() {
        // El PID 0 no es un proceso válido, pero la conversión en sí es válida.
        assert_eq!(convertir_pid(0), Some(0));
        assert!(!credenciales_aceptables(501, convertir_pid(0).unwrap()));
    }
}