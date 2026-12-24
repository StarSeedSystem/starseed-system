// tun — la interfaz del túnel: `utun` en Mac (la crea cualquier proceso administrador, sin firma de Apple) y TUN en Linux.

use std::io;
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd, RawFd};

pub struct Tun {
    fd: OwnedFd,
    pub nombre: String,
}

/// Mac antepone a cada paquete 4 bytes con su familia; Linux, nada (`IFF_NO_PI`).
#[cfg(target_os = "macos")]
const CABECERA: usize = 4;
#[cfg(not(target_os = "macos"))]
const CABECERA: usize = 0;

fn comprobar(r: libc::c_int) -> io::Result<libc::c_int> {
    if r < 0 { Err(io::Error::last_os_error()) } else { Ok(r) }
}

pub fn no_bloquear(fd: RawFd) -> io::Result<()> {
    // SAFETY: `fd` está abierto; solo se cambian sus marcas.
    unsafe {
        let m = comprobar(libc::fcntl(fd, libc::F_GETFL))?;
        comprobar(libc::fcntl(fd, libc::F_SETFL, m | libc::O_NONBLOCK))?;
        comprobar(libc::fcntl(fd, libc::F_SETFD, libc::FD_CLOEXEC))?;
    }
    Ok(())
}

impl Tun {
    #[cfg(target_os = "macos")]
    pub fn abrir() -> io::Result<Self> {
        // SAFETY: estructuras a cero con su tamaño real; el descriptor pasa a `OwnedFd` en cuanto existe.
        unsafe {
            let fd = comprobar(libc::socket(libc::PF_SYSTEM, libc::SOCK_DGRAM, libc::SYSPROTO_CONTROL))?;
            let fd = OwnedFd::from_raw_fd(fd);
            let mut info: libc::ctl_info = std::mem::zeroed();
            for (d, o) in info.ctl_name.iter_mut().zip(b"com.apple.net.utun_control") {
                *d = *o as libc::c_char;
            }
            comprobar(libc::ioctl(fd.as_raw_fd(), libc::CTLIOCGINFO, &mut info))?;
            let mut dir: libc::sockaddr_ctl = std::mem::zeroed();
            dir.sc_len = std::mem::size_of::<libc::sockaddr_ctl>() as u8;
            dir.sc_family = libc::AF_SYSTEM as u8;
            dir.ss_sysaddr = libc::AF_SYS_CONTROL as u16;
            dir.sc_id = info.ctl_id;
            // 0: el primer `utun` libre.
            dir.sc_unit = 0;
            comprobar(libc::connect(fd.as_raw_fd(), &dir as *const _ as *const libc::sockaddr, std::mem::size_of_val(&dir) as libc::socklen_t))?;
            let mut nombre = [0u8; libc::IFNAMSIZ];
            let mut largo = nombre.len() as libc::socklen_t;
            comprobar(libc::getsockopt(fd.as_raw_fd(), libc::SYSPROTO_CONTROL, libc::UTUN_OPT_IFNAME, nombre.as_mut_ptr().cast(), &mut largo))?;
            no_bloquear(fd.as_raw_fd())?;
            let nombre = nombre.iter().take_while(|b| **b != 0).map(|b| *b as char).collect();
            Ok(Tun { fd, nombre })
        }
    }

    #[cfg(target_os = "linux")]
    pub fn abrir() -> io::Result<Self> {
        // SAFETY: igual que en Mac.
        unsafe {
            let fd = comprobar(libc::open(c"/dev/net/tun".as_ptr(), libc::O_RDWR))?;
            let fd = OwnedFd::from_raw_fd(fd);
            let mut r: libc::ifreq = std::mem::zeroed();
            for (d, o) in r.ifr_name.iter_mut().zip(b"starseed%d") {
                *d = *o as libc::c_char;
            }
            r.ifr_ifru.ifru_flags = (libc::IFF_TUN | libc::IFF_NO_PI) as libc::c_short;
            comprobar(libc::ioctl(fd.as_raw_fd(), libc::TUNSETIFF as _, &mut r))?;
            no_bloquear(fd.as_raw_fd())?;
            let nombre = r.ifr_name.iter().take_while(|b| **b != 0).map(|b| *b as u8 as char).collect();
            Ok(Tun { fd, nombre })
        }
    }

    pub fn fd(&self) -> RawFd {
        self.fd.as_raw_fd()
    }

    /// Un paquete IP, o None si ya no hay más.
    pub fn leer<'a>(&self, b: &'a mut [u8]) -> Option<&'a [u8]> {
        // SAFETY: se escribe como mucho `b.len()` bytes en `b`.
        let n = unsafe { libc::read(self.fd(), b.as_mut_ptr().cast(), b.len()) };
        (n > CABECERA as isize).then(|| &b[CABECERA..n as usize])
    }

    pub fn escribir(&self, paquete: &[u8]) {
        if paquete.is_empty() {
            return;
        }
        let familia = if paquete[0] >> 4 == 6 { libc::AF_INET6 } else { libc::AF_INET } as u32;
        let cabecera = familia.to_be_bytes();
        let v = [
            libc::iovec { iov_base: cabecera.as_ptr() as *mut _, iov_len: CABECERA },
            libc::iovec { iov_base: paquete.as_ptr() as *mut _, iov_len: paquete.len() },
        ];
        // SAFETY: los dos trozos siguen vivos durante la llamada. Un paquete que no cabe se pierde, como en cualquier red.
        unsafe { libc::writev(self.fd(), v.as_ptr(), v.len() as libc::c_int) };
    }
}
