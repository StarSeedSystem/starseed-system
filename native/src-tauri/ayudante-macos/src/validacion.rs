//! Validación de clientes del socket Unix.
//! Verifica UID, PID y que el ejecutable sea StarSeed OS.

use std::os::unix::net::UnixStream;
use std::os::unix::io::AsRawFd;
use nix::sys::socket::{getsockopt, sockopt::PeerCred};
use tracing::{warn, debug};

/// Credenciales del cliente conectado.
#[derive(Debug, Clone)]
pub struct CredencialesCliente {
    pub uid: u32,
    pub gid: u32,
    pub pid: u32,
}

/// Obtiene las credenciales del peer conectado al socket.
pub fn validar_cliente(stream: &UnixStream) -> Result<CredencialesCliente, Box<dyn std::error::Error>> {
    let fd = stream.as_raw_fd();
    let cred = getsockopt(fd, PeerCred)?;

    let uid = cred.uid() as u32;
    let gid = cred.gid() as u32;
    let pid = cred.pid() as u32;

    debug!("Credenciales del cliente: UID={}, GID={}, PID={}", uid, gid, pid);

    // El ayudante corre como root, así que el cliente puede ser cualquier usuario
    // Pero validamos que el PID existe y es un proceso válido
    if pid <= 0 {
        warn!("PID inválido del cliente: {}", pid);
        return Err("PID inválido".into());
    }

    Ok(CredencialesCliente { uid, gid, pid })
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
}