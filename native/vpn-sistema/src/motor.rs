// ═══════════════════════════════════════════════════════════════════════════
// motor — el túnel de WireGuard de Mac (VPN1224B). La criptografía es de boringtun; aquí va el ir y venir de paquetes.
// ---------------------------------------------------------------------------
//   · Primero saluda y solo cuando el servidor contesta pone las rutas y el DNS: un servidor caído no deja a nadie sin internet
//     al encender.
//   · Ya puesta, si el servidor deja de contestar no sale nada por fuera: las rutas siguen ahí hasta que la persona la apague.
//   · Al terminar, la interfaz desaparece con sus rutas y se quita el DNS.
// ═══════════════════════════════════════════════════════════════════════════

use crate::logica::{Conf, EstadoMotor, Fase};
use crate::tun::Tun;
use boringtun::noise::{errors::WireGuardError, Tunn, TunnResult};
use boringtun::x25519::{PublicKey, StaticSecret};
use std::net::{IpAddr, SocketAddr, ToSocketAddrs, UdpSocket};
use std::os::fd::{AsRawFd, RawFd};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub const MTU: u16 = 1420;
const LOTE: usize = 128;
const SIN_RESPUESTA: Duration = Duration::from_secs(20);
const SIN_CAMINO: Duration = Duration::from_secs(4);

/// Lo que cada sistema hace con su red.
pub trait Red {
    fn direcciones(&mut self, tun: &str, conf: &Conf) -> Result<(), String>;
    /// Rutas y DNS: el momento en que el aparato empieza a salir por la VPN.
    fn salir_por_ella(&mut self, tun: &str, conf: &Conf) -> Result<(), String>;
    /// Que los paquetes cifrados salgan por la red de verdad y no vuelvan a entrar en el túnel.
    fn por_fuera(&mut self, udp: &UdpSocket, destino: IpAddr);
    /// Descriptor que avisa de un cambio de red; -1 si no hay.
    fn aviso(&self) -> RawFd {
        -1
    }
    /// Tras un aviso: ¿ha cambiado la red de verdad?
    fn ha_cambiado(&mut self) -> bool {
        false
    }
    fn deshacer(&mut self);
}

fn ahora_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

pub(crate) fn abrir_udp(red: &mut dyn Red, destino: SocketAddr) -> Result<UdpSocket, String> {
    let udp = UdpSocket::bind(if destino.is_ipv4() { "0.0.0.0:0" } else { "[::]:0" }).map_err(|e| format!("No se pudo abrir la red: {e}"))?;
    udp.set_nonblocking(true).map_err(|e| e.to_string())?;
    let tam: libc::c_int = 4 << 20;
    for que in [libc::SO_RCVBUF, libc::SO_SNDBUF] {
        // SAFETY: opción de un entero. Si el sistema pone menos, se queda con menos.
        unsafe { libc::setsockopt(udp.as_raw_fd(), libc::SOL_SOCKET, que, (&tam as *const libc::c_int).cast(), 4) };
    }
    red.por_fuera(&udp, destino.ip());
    Ok(udp)
}

/// El equipo no tiene por dónde llegar al servidor. Un envío que no cabe o que llega tarde no cuenta: se pierde, como en cualquier red.
pub(crate) fn sin_camino(e: &std::io::Error) -> bool {
    matches!(e.raw_os_error(), Some(libc::ENETUNREACH | libc::EHOSTUNREACH | libc::ENETDOWN | libc::EHOSTDOWN | libc::EADDRNOTAVAIL))
}

/// Manda lo cifrado y apunta desde cuándo no hay camino.
fn mandar(udp: &UdpSocket, p: &[u8], destino: SocketAddr, perdido: &mut Option<Instant>) {
    match udp.send_to(p, destino) {
        Ok(_) => *perdido = None,
        Err(e) if sin_camino(&e) => {
            perdido.get_or_insert_with(Instant::now);
        }
        Err(_) => {}
    }
}

fn destino_de(paquete: &[u8]) -> Option<IpAddr> {
    Tunn::dst_address(paquete)
}

/// Corre hasta que `parar` diga basta. `avisar` recibe el estado cuando cambia y cada dos segundos.
pub fn correr(conf: &Conf, red: &mut dyn Red, parar: &dyn Fn() -> bool, avisar: &mut dyn FnMut(&EstadoMotor)) -> Result<(), String> {
    let mut estado = EstadoMotor { fase: Fase::Conectando, ..Default::default() };
    avisar(&estado);

    // Al arrancar el equipo la red tarda: el nombre se busca hasta que haya respuesta.
    let destino = loop {
        if parar() {
            return Ok(());
        }
        match (conf.servidor.as_str(), conf.puerto).to_socket_addrs().ok().and_then(|mut a| a.next()) {
            Some(d) => break d,
            None => {
                estado.error = Some("No se encuentra el servidor. Tu internet sigue como siempre.".into());
                avisar(&estado);
                std::thread::sleep(Duration::from_secs(2));
            }
        }
    };

    let tun = Tun::abrir().map_err(|e| format!("No se pudo crear la interfaz de la VPN: {e}"))?;
    let r = red.direcciones(&tun.nombre, conf).and_then(|_| bucle(conf, red, parar, avisar, &tun, destino, &mut estado));
    red.deshacer();
    r
}

fn bucle(
    conf: &Conf,
    red: &mut dyn Red,
    parar: &dyn Fn() -> bool,
    avisar: &mut dyn FnMut(&EstadoMotor),
    tun: &Tun,
    destino: SocketAddr,
    estado: &mut EstadoMotor,
) -> Result<(), String> {
    let mut udp = abrir_udp(red, destino)?;
    let mut tunel = Tunn::new(StaticSecret::from(conf.privada), PublicKey::from(conf.publica), conf.compartida, conf.mantener, ahora_ms() as u32 >> 8, None);
    let (mut entra, mut sale) = (vec![0u8; 65_536], vec![0u8; 65_536 + 256]);

    let empezo = Instant::now();
    let mut ultimo_tic = empezo;
    let mut hora_tic = SystemTime::now();
    let mut ultimo_aviso = empezo;
    let mut ultimo_saludo = empezo;
    let mut red_cambio: Option<Instant> = None;
    // Desde cuándo se manda algo sin que el servidor conteste.
    let mut callado: Option<Instant> = None;
    // Desde cuándo el propio equipo no encuentra por dónde llegar al servidor.
    let mut perdido: Option<Instant> = None;
    let mut puesta = false;

    if let TunnResult::WriteToNetwork(p) = tunel.format_handshake_initiation(&mut sale, false) {
        mandar(&udp, p, destino, &mut perdido);
    }

    loop {
        let mut fds = [tun.fd(), udp.as_raw_fd(), red.aviso()].map(|fd| libc::pollfd { fd, events: libc::POLLIN, revents: 0 });
        // SAFETY: tres entradas válidas; las de descriptor -1 se ignoran.
        unsafe { libc::poll(fds.as_mut_ptr(), fds.len() as _, 250) };

        if fds[1].revents != 0 {
            for _ in 0..LOTE {
                let Ok((n, de)) = udp.recv_from(&mut entra) else { break };
                let mut datos = &entra[..n];
                loop {
                    let r = tunel.decapsulate(Some(de.ip()), datos, &mut sale);
                    if !matches!(r, TunnResult::Err(_)) {
                        callado = None;
                    }
                    match r {
                        // Contestación del saludo o lo que esperaba en la cola: se repite hasta vaciarla.
                        TunnResult::WriteToNetwork(p) => {
                            mandar(&udp, p, destino, &mut perdido);
                            datos = &[];
                        }
                        TunnResult::WriteToTunnelV4(p, ip) => {
                            if conf.permite(ip.into()) {
                                tun.escribir(p);
                            }
                            break;
                        }
                        TunnResult::WriteToTunnelV6(p, ip) => {
                            if conf.permite(ip.into()) {
                                tun.escribir(p);
                            }
                            break;
                        }
                        TunnResult::Done | TunnResult::Err(_) => break,
                    }
                }
            }
        }

        if fds[0].revents != 0 {
            for _ in 0..LOTE {
                let Some(p) = tun.leer(&mut entra) else { break };
                if !destino_de(p).is_some_and(|ip| conf.permite(ip)) {
                    continue;
                }
                if let TunnResult::WriteToNetwork(c) = tunel.encapsulate(p, &mut sale) {
                    mandar(&udp, c, destino, &mut perdido);
                }
                callado.get_or_insert_with(Instant::now);
            }
        }

        if fds[2].revents != 0 {
            red_cambio = Some(Instant::now());
            // SAFETY: se vacía el aviso; lo que dice no importa, solo que lo hubo.
            while unsafe { libc::read(fds[2].fd, entra.as_mut_ptr().cast(), entra.len()) } > 0 {}
        }

        if ultimo_tic.elapsed() < Duration::from_millis(200) {
            continue;
        }
        let paso = ultimo_tic.elapsed();
        ultimo_tic = Instant::now();
        if parar() {
            return Ok(());
        }

        // El reloj de la pared corrió más que el del proceso: el equipo estuvo dormido y el servidor ya olvidó la sesión.
        let dormido = hora_tic.elapsed().is_ok_and(|t| t > paso + Duration::from_secs(10));
        hora_tic = SystemTime::now();
        let cambio = red_cambio.is_some_and(|t| t.elapsed() > Duration::from_secs(1));
        if cambio {
            red_cambio = None;
        }
        if (cambio && red.ha_cambiado()) || dormido {
            udp = abrir_udp(red, destino)?;
            perdido = None;
            if let TunnResult::WriteToNetwork(p) = tunel.format_handshake_initiation(&mut sale, true) {
                mandar(&udp, p, destino, &mut perdido);
            }
        }

        match tunel.update_timers(&mut sale) {
            TunnResult::WriteToNetwork(p) => {
                mandar(&udp, p, destino, &mut perdido);
            }
            // Se cansó de llamar: se vuelve a empezar, con calma.
            TunnResult::Err(WireGuardError::ConnectionExpired) if ultimo_saludo.elapsed() > Duration::from_secs(5) => {
                ultimo_saludo = Instant::now();
                if let TunnResult::WriteToNetwork(p) = tunel.format_handshake_initiation(&mut sale, false) {
                    mandar(&udp, p, destino, &mut perdido);
                }
            }
            _ => {}
        }

        let (saludo, enviados, recibidos, ..) = tunel.stats();
        if !puesta && saludo.is_some() {
            red.salir_por_ella(&tun.nombre, conf)?;
            puesta = true;
            callado = None;
        }
        let antes = (estado.fase, estado.error.is_some());
        let mudo = callado.is_some_and(|t| t.elapsed() > SIN_RESPUESTA);
        let aislado = perdido.is_some_and(|t| t.elapsed() > SIN_CAMINO);
        (estado.fase, estado.error) = match (puesta, mudo) {
            (true, _) if aislado => (Fase::Conectando, Some("Este equipo no encuentra por dónde llegar al servidor. Hasta que lo encuentre o la apagues, no sale nada por fuera de la VPN.".into())),
            (false, _) if aislado => (Fase::Conectando, Some("Este equipo no encuentra por dónde llegar al servidor. Tu internet sigue como siempre.".into())),
            (true, false) => (Fase::Encendida, None),
            (true, true) => (Fase::Conectando, Some("El servidor ha dejado de contestar. Hasta que vuelva o la apagues, no sale nada por fuera de la VPN.".into())),
            (false, _) if empezo.elapsed() > SIN_RESPUESTA => (Fase::Conectando, Some("El servidor no contesta. Tu internet sigue como siempre.".into())),
            (false, _) => (Fase::Conectando, None),
        };
        if let Some(hace) = saludo {
            estado.saludo_ms = Some(ahora_ms().saturating_sub(hace.as_millis() as u64));
        }
        (estado.enviados, estado.recibidos) = (Some(enviados as u64), Some(recibidos as u64));
        if antes != (estado.fase, estado.error.is_some()) || ultimo_aviso.elapsed() > Duration::from_secs(2) {
            ultimo_aviso = Instant::now();
            avisar(estado);
        }
    }
}

#[cfg(all(test, target_os = "linux"))]
mod pruebas {
    use super::*;
    use crate::red_linux::RedLinux;
    use crate::servidor_prueba::Servidor;
    use std::process::Command;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Arc, Mutex};


    fn ping(ip: &str) -> bool {
        Command::new("ping").args(["-c", "3", "-i", "0.2", "-W", "2", "-s", "1300", ip]).output().unwrap().status.success()
    }

    fn hasta(que: &str, s: u64, f: impl Fn() -> bool) {
        let t = Instant::now();
        while !f() {
            assert!(t.elapsed() < Duration::from_secs(s), "no llegó a tiempo: {que}");
            std::thread::sleep(Duration::from_millis(100));
        }
    }

    #[test]
    fn solo_lo_que_deja_sin_camino_cuenta_como_perdido() {
        let e = std::io::Error::from_raw_os_error;
        assert!([libc::ENETUNREACH, libc::EHOSTUNREACH, libc::ENETDOWN].into_iter().all(|n| sin_camino(&e(n))));
        assert!(![libc::ENOBUFS, libc::EAGAIN, libc::EMSGSIZE].into_iter().any(|n| sin_camino(&e(n))));
    }

    /// Un túnel de verdad: interfaz, saludo, rutas, ping, caída del servidor, vuelta y limpieza. Pide administrador:
    /// `cargo test -- --ignored`
    #[test]
    #[ignore = "crea una interfaz de red: hace falta administrador"]
    fn el_tunel_va_y_vuelve() {
        let mut servidor = Servidor::nuevo("10.99.0.0/24").unwrap();
        let conf = Conf::leer(&servidor.conf_cliente).ok().unwrap();
        let (atiende, fin, para) = (Arc::new(AtomicBool::new(false)), Arc::new(AtomicBool::new(false)), Arc::new(AtomicBool::new(false)));
        let visto: Arc<Mutex<EstadoMotor>> = Default::default();
        let s = std::thread::spawn({
            let (atiende, fin) = (atiende.clone(), fin.clone());
            move || {
                while !fin.load(Ordering::SeqCst) {
                    if atiende.load(Ordering::SeqCst) { servidor.vuelta() } else { std::thread::sleep(Duration::from_millis(50)) }
                }
            }
        });
        let m = std::thread::spawn({
            let (para, visto) = (para.clone(), visto.clone());
            move || correr(&conf, &mut RedLinux, &|| para.load(Ordering::SeqCst), &mut |e| *visto.lock().unwrap() = e.clone())
        });
        let fase = || visto.lock().unwrap().fase;
        let ruta = || String::from_utf8(Command::new("ip").args(["route", "show", "10.99.0.0/24"]).output().unwrap().stdout).unwrap();

        std::thread::sleep(Duration::from_secs(1));
        assert_eq!((fase(), ruta().as_str()), (Fase::Conectando, ""), "sin contestación no se toca la red");
        atiende.store(true, Ordering::SeqCst);
        hasta("encendida", 15, || fase() == Fase::Encendida);
        assert!(ruta().contains("starseed") && ping("10.99.0.1") && ping("10.99.0.77"));
        hasta("cuenta lo que pasa", 5, || visto.lock().unwrap().recibidos.unwrap_or(0) > 3000);
        assert!(visto.lock().unwrap().saludo_ms.is_some());

        atiende.store(false, Ordering::SeqCst);
        ping("10.99.0.1");
        hasta("dice que no contesta", 30, || fase() == Fase::Conectando && visto.lock().unwrap().error.is_some());
        assert!(ruta().contains("starseed"), "si el servidor cae, nada sale por fuera");
        atiende.store(true, Ordering::SeqCst);
        hasta("vuelve sola", 30, || ping("10.99.0.1") && fase() == Fase::Encendida);

        para.store(true, Ordering::SeqCst);
        m.join().unwrap().unwrap();
        fin.store(true, Ordering::SeqCst);
        s.join().unwrap();
        assert_eq!(ruta(), "", "al apagarla no queda nada");
    }
}
