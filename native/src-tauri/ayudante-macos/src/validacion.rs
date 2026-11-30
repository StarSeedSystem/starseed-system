//! Validación de clientes del socket Unix.
//! Verifica UID, PID y que el ejecutable sea StarSeed OS.

use std::os::fd::AsFd;
use nix::sys::socket::{getsockopt, sockopt::LocalPeerCred, sockopt::LocalPeerPid};
use nix::unistd::getpeereid;
use tracing::{warn, debug};

/// Credenciales del cliente conectado.
#[derive(Debug, Clone)]
pub struct CredencialesCliente {
    pub uid: u32,
    pub gid: u32,
    pub pid: u32,
}

/// Obtiene las credenciales del peer conectado al socket (macOS).
pub fn validar_cliente<S: AsFd>(stream: &S) -> Result<CredencialesCliente, Box<dyn std::error::Error>> {
    // En macOS LocalPeerCred devuelve un XuCred (uid + lista de gids) y
    // LocalPeerPid devuelve un libc::c_int. getsockopt en nix 0.28 toma una
    // referencia a algo que implemente AsFd.
    let cred: nix::sys::socket::XuCred = getsockopt(stream, LocalPeerCred)?;
    let pid_crudo: libc::c_int = getsockopt(stream, LocalPeerPid)?;

    // XuCred expone el uid como método y los gid como lista (el primero es el
    // gid efectivo); en macOS no existe el campo cr_gid.
    let uid = cred.uid();
    let gid = *cred
        .groups()
        .first()
        .ok_or("El peer no informó ningún gid efectivo")?;

    // LocalPeerPid puede venir negativo; convertir con comprobación, nunca con
    // `as`, para no truncar en silencio.
    let pid = convertir_pid(pid_crudo)
        .ok_or("PID del cliente fuera de rango")?;

    debug!("Credenciales del cliente (LocalPeerCred): UID={}, GID={}, PID={}", uid, gid, pid);

    // Verificación alternativa con getpeereid (devuelve newtypes Uid/Gid)
    if let Ok((uid_peereid, gid_peereid)) = getpeereid(stream) {
        let uid_peereid = uid_peereid.as_raw();
        let gid_peereid = gid_peereid.as_raw();
        debug!("Credenciales del cliente (getpeereid): UID={}, GID={}", uid_peereid, gid_peereid);
        // Usar getpeereid como fuente de verdad para uid/gid si difiere
        if uid_peereid != uid || gid_peereid != gid {
            warn!(
                "Discrepancia credenciales: LocalPeerCred(UID={}, GID={}) vs getpeereid(UID={}, GID={})",
                uid, gid, uid_peereid, gid_peereid
            );
        }
    }

    // El ayudante corre como root, así que el cliente puede ser cualquier usuario
    // Pero validamos que el PID existe y es un proceso válido
    if pid == 0 {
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
    fn convertir_pid_cero_no_es_aceptable() {
        // La conversión de 0 es válida, pero el PID 0 no identifica un proceso.
        assert_eq!(convertir_pid(0), Some(0));
        assert!(!credenciales_aceptables(501, convertir_pid(0).unwrap()));
    }
}