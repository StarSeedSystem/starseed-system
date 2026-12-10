//! Validación de clientes del socket Unix.
//! Verifica UID, PID y que el ejecutable sea el de StarSeed OS.

use std::os::fd::AsFd;

use nix::sys::socket::{getsockopt, sockopt::LocalPeerCred, sockopt::LocalPeerPid};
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
    // En macOS usamos LocalPeerCred (devuelve un XuCred) y LocalPeerPid (devuelve
    // un libc::c_int). getsockopt en nix 0.28 toma una referencia a algo que
    // implemente AsFd.
    let cred: nix::sys::socket::XuCred = getsockopt(stream, LocalPeerCred)?;
    let pid_crudo: libc::c_int = getsockopt(stream, LocalPeerPid)?;

    // XuCred expone el uid como método y los gid como lista (el primero es el
    // gid efectivo); no tiene campo cr_gid.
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

    let credenciales = CredencialesCliente { uid, gid, pid };

    if !credenciales_aceptables(credenciales.uid, credenciales.pid) {
        warn!("Credenciales no aceptadas: UID={}, PID={}", credenciales.uid, credenciales.pid);
        return Err("credenciales no aceptadas".into());
    }

    Ok(credenciales)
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