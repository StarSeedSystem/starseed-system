//! Validación de clientes del socket Unix.
//! Verifica UID, PID y que el ejecutable sea el de StarSeed OS.

use std::os::fd::AsFd;

use nix::sys::socket::{getsockopt, sockopt::LocalPeerPid};
use nix::unistd::getpeereid;
use tracing::{debug, warn};

/// Error de validación: viaja entre hilos (cada conexión va en su tarea de tokio).
pub type ErrorValidacion = Box<dyn std::error::Error + Send + Sync>;

/// El ejecutable de la app: solo de él se aceptan órdenes (no de `starseed-node`, que corre cualquier guion).
pub const EJECUTABLE_DE_LA_APP: &str = "/Applications/StarSeed OS.app/Contents/MacOS/starseed-native";

/// Credenciales del cliente conectado.
#[derive(Debug, Clone)]
pub struct CredencialesCliente {
    pub uid: u32,
    pub gid: u32,
    pub pid: u32,
}

/// Obtiene las credenciales del peer conectado al socket (macOS): se las da el núcleo, no el cliente.
pub fn validar_cliente<S: AsFd>(stream: &S) -> Result<CredencialesCliente, ErrorValidacion> {
    let (uid, gid) = getpeereid(stream)?;
    let pid: libc::pid_t = getsockopt(stream, LocalPeerPid)?;
    let cred = CredencialesCliente {
        uid: uid.as_raw(),
        gid: gid.as_raw(),
        pid: u32::try_from(pid).unwrap_or(0),
    };
    debug!("Credenciales del cliente: UID={}, GID={}, PID={}", cred.uid, cred.gid, cred.pid);
    if !credenciales_aceptables(cred.uid, cred.pid) {
        warn!("Credenciales no aceptadas: UID={}, PID={}", cred.uid, cred.pid);
        return Err("credenciales no aceptadas".into());
    }
    Ok(cred)
}

/// Verifica que el cliente es el ejecutable de StarSeed OS, por la RUTA que da el núcleo (`proc_pidpath`).
/// Antes miraba si el nombre del proceso contenía «starseed»: cualquier programa podía llamarse así.
pub fn validar_cliente_es_starseed(pid: u32) -> Result<bool, ErrorValidacion> {
    let ruta = ruta_del_proceso(pid)?;
    let vale = ejecutable_aceptable(&ruta);
    if !vale {
        warn!("Cliente PID {} no es StarSeed OS: {}", pid, ruta);
    }
    Ok(vale)
}

/// La ruta del ejecutable de un proceso, según el núcleo.
fn ruta_del_proceso(pid: u32) -> Result<String, ErrorValidacion> {
    let pid = libc::pid_t::try_from(pid)?;
    let mut buf = vec![0u8; 4096]; // PROC_PIDPATHINFO_MAXSIZE
    // SAFETY: el búfer vive toda la llamada y se pasa su tamaño real.
    let n = unsafe { libc::proc_pidpath(pid, buf.as_mut_ptr().cast(), buf.len() as u32) };
    if n <= 0 {
        return Err(std::io::Error::last_os_error().into());
    }
    buf.truncate(n as usize);
    Ok(String::from_utf8(buf)?)
}

/// Función pura: ¿esta ruta es, exactamente, la del ejecutable de la app?
pub fn ejecutable_aceptable(ruta: &str) -> bool {
    ruta == EJECUTABLE_DE_LA_APP
}

/// Función pura: decide si un UID/PID es aceptable para el ayudante.
/// El ayudante corre como root (UID 0), acepta cualquier UID > 0 y PID > 0.
pub fn credenciales_aceptables(uid: u32, pid: u32) -> bool {
    uid > 0 && pid > 0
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
    fn solo_el_ejecutable_de_la_app() {
        assert!(ejecutable_aceptable("/Applications/StarSeed OS.app/Contents/MacOS/starseed-native"));
        for no in [
            "/tmp/starseed",
            "/Users/x/starseed-os",
            "/Applications/StarSeed OS.app/Contents/MacOS/starseed-node",
            "/Applications/StarSeed OS.app/Contents/MacOS/../MacOS/starseed-native",
            "/Applications/StarSeed OS.app.malo/Contents/MacOS/starseed",
            "",
        ] {
            assert!(!ejecutable_aceptable(no), "{no}");
        }
    }

    #[test]
    fn el_propio_proceso_tiene_ruta() {
        assert!(ruta_del_proceso(std::process::id()).is_ok_and(|r| r.starts_with('/')));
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
}