//! VPN1223B · Motor de la VPN de StarSeed OS. Un .wasm = un túnel: cada perfil encendido es una instancia aparte.
//!
//! No abre sockets del sistema. Node le da los datagramas que llegan (`udp_entra`), recoge los que hay que mandar
//! (`udp_sale`) y le pide conexiones TCP, canales UDP y consultas DNS que viajan DENTRO del túnel. `avanzar` mueve los
//! relojes y dice en cuántos milisegundos hay que volver.

use boringtun::noise::{Tunn, TunnResult};
use boringtun::x25519::{PublicKey, StaticSecret};
use smoltcp::iface::{Config, Interface, SocketHandle, SocketSet};
use smoltcp::phy::{Device, DeviceCapabilities, Medium, RxToken, TxToken};
use smoltcp::socket::{dns, tcp, udp};
use smoltcp::time::{Duration, Instant};
use smoltcp::wire::{DnsQueryType, HardwareAddress, IpAddress, IpCidr, IpEndpoint, IpListenEndpoint, Ipv4Address, Ipv6Address};
use std::cell::RefCell;
use std::collections::{HashMap, VecDeque};

/// Paquetes que esperan a cifrarse. Al llenarse, la pila TCP frena sola.
const COLA: usize = 512;
const RECIBIR_TCP: usize = 1 << 20;
const ENVIAR_TCP: usize = 512 << 10;
const TRAMO: usize = 65_536;

struct Cable {
    entra: VecDeque<Vec<u8>>,
    sale: VecDeque<Vec<u8>>,
    mtu: usize,
}
struct Recibo(Vec<u8>);
struct Envio<'a>(&'a mut VecDeque<Vec<u8>>);
impl RxToken for Recibo {
    fn consume<R, F: FnOnce(&[u8]) -> R>(self, f: F) -> R {
        f(&self.0)
    }
}
impl TxToken for Envio<'_> {
    fn consume<R, F: FnOnce(&mut [u8]) -> R>(self, n: usize, f: F) -> R {
        let mut b = vec![0; n];
        let r = f(&mut b);
        self.0.push_back(b);
        r
    }
}
impl Device for Cable {
    type RxToken<'a> = Recibo;
    type TxToken<'a> = Envio<'a>;
    fn receive(&mut self, _: Instant) -> Option<(Recibo, Envio<'_>)> {
        if self.sale.len() >= COLA {
            return None;
        }
        self.entra.pop_front().map(|p| (Recibo(p), Envio(&mut self.sale)))
    }
    fn transmit(&mut self, _: Instant) -> Option<Envio<'_>> {
        (self.sale.len() < COLA).then_some(Envio(&mut self.sale))
    }
    fn capabilities(&self) -> DeviceCapabilities {
        let mut c = DeviceCapabilities::default();
        c.medium = Medium::Ip;
        c.max_transmission_unit = self.mtu;
        c
    }
}

struct Motor {
    tunel: Tunn,
    cable: Cable,
    red: Interface,
    sockets: SocketSet<'static>,
    dns: SocketHandle,
    consultas: HashMap<u32, dns::QueryHandle>,
    canales: HashMap<u32, SocketHandle>,
    a_internet: VecDeque<Vec<u8>>,
    cifrar: Vec<u8>,
    siguiente: u32,
    puerto: u16,
}

thread_local!(static MOTOR: RefCell<Option<Motor>> = const { RefCell::new(None) });

fn con<R>(si_no: R, f: impl FnOnce(&mut Motor) -> R) -> R {
    MOTOR.with(|m| match m.borrow_mut().as_mut() {
        Some(m) => f(m),
        None => si_no,
    })
}

/// # Safety
/// `p` viene de `reservar` y tiene al menos `n` bytes.
unsafe fn leer<'a>(p: *const u8, n: usize) -> &'a [u8] {
    if n == 0 { &[] } else { std::slice::from_raw_parts(p, n) }
}

/// 4 o 6 y 16 bytes: así viajan las direcciones entre Node y el motor.
fn direccion(b: &[u8]) -> Option<IpAddress> {
    match b.first()? {
        4 => Some(IpAddress::Ipv4(Ipv4Address::from(<[u8; 4]>::try_from(b.get(1..5)?).ok()?))),
        6 => Some(IpAddress::Ipv6(Ipv6Address::from(<[u8; 16]>::try_from(b.get(1..17)?).ok()?))),
        _ => None,
    }
}

impl Motor {
    fn nuevo_id(&mut self) -> u32 {
        self.siguiente += 1;
        self.siguiente
    }
    fn nuevo_puerto(&mut self) -> u16 {
        self.puerto = if self.puerto >= 65_000 { 20_000 } else { self.puerto + 1 };
        self.puerto
    }
    /// Lo que devuelve WireGuard: a internet, a la pila, o nada. `true` = hay que volver a preguntarle.
    fn repartir(r: TunnResult, a_internet: &mut VecDeque<Vec<u8>>, entra: &mut VecDeque<Vec<u8>>) -> bool {
        match r {
            TunnResult::WriteToNetwork(b) => {
                a_internet.push_back(b.to_vec());
                true
            }
            TunnResult::WriteToTunnelV4(b, _) | TunnResult::WriteToTunnelV6(b, _) => {
                entra.push_back(b.to_vec());
                false
            }
            _ => false,
        }
    }
    fn cifrar_salientes(&mut self) {
        while let Some(p) = self.cable.sale.pop_front() {
            Self::repartir(self.tunel.encapsulate(&p, &mut self.cifrar), &mut self.a_internet, &mut self.cable.entra);
        }
    }
    fn saludar(&mut self) {
        Self::repartir(self.tunel.format_handshake_initiation(&mut self.cifrar, true), &mut self.a_internet, &mut self.cable.entra);
    }
}

#[no_mangle]
pub extern "C" fn reservar(n: usize) -> *mut u8 {
    let mut v = std::mem::ManuallyDrop::new(vec![0u8; n]);
    v.as_mut_ptr()
}

/// Clave propia (32), pública del otro lado (32), hay compartida (1), compartida (32), keepalive (2), MTU (2), cuántas
/// direcciones propias (1), cada una (17), cuántos DNS (1), cada uno (17). Devuelve 0 si algo no cuadra.
///
/// # Safety
/// `p` apunta a `n` bytes de `reservar`. Se borran al leerlos: llevan la clave.
#[no_mangle]
pub unsafe extern "C" fn crear(p: *mut u8, n: usize) -> u32 {
    let b = leer(p, n).to_vec();
    std::ptr::write_bytes(p, 0, n);
    let motor = (|| -> Option<Motor> {
        let clave = |i: usize| <[u8; 32]>::try_from(b.get(i..i + 32)?).ok();
        let numero = |i: usize| Some(u16::from_le_bytes([*b.get(i)?, *b.get(i + 1)?]));
        let compartida = if *b.get(64)? == 1 { Some(clave(65)?) } else { None };
        let (keepalive, mtu) = (numero(97)?, numero(99)? as usize);
        let mut i = 101;
        let mut lista = || -> Option<Vec<IpAddress>> {
            let cuantas = *b.get(i)? as usize;
            i += 1;
            let v = (0..cuantas).map(|k| direccion(b.get(i + 17 * k..)?)).collect::<Option<Vec<_>>>()?;
            i += 17 * cuantas;
            Some(v)
        };
        let (propias, servidores) = (lista()?, lista()?);
        if propias.is_empty() || !(576..=9000).contains(&mtu) {
            return None;
        }
        let azar = StaticSecret::random_from_rng(rand_core::OsRng).to_bytes();
        let indice = u32::from_le_bytes(azar[0..4].try_into().ok()?);
        let tunel = Tunn::new(StaticSecret::from(clave(0)?), PublicKey::from(clave(32)?), compartida, (keepalive > 0).then_some(keepalive), indice >> 8, None);
        let mut cable = Cable { entra: VecDeque::new(), sale: VecDeque::new(), mtu };
        let mut ajustes = Config::new(HardwareAddress::Ip);
        ajustes.random_seed = u64::from_le_bytes(azar[4..12].try_into().ok()?);
        let mut red = Interface::new(ajustes, &mut cable, Instant::now());
        red.update_ip_addrs(|v| {
            for d in &propias {
                let _ = v.push(IpCidr::new(*d, if matches!(d, IpAddress::Ipv4(_)) { 32 } else { 128 }));
            }
        });
        for d in &propias {
            match d {
                IpAddress::Ipv4(x) => drop(red.routes_mut().add_default_ipv4_route(*x)),
                IpAddress::Ipv6(x) => drop(red.routes_mut().add_default_ipv6_route(*x)),
            }
        }
        let mut sockets = SocketSet::new(Vec::new());
        let dns = sockets.add(dns::Socket::new(&servidores[..servidores.len().min(4)], Vec::new()));
        let mut m = Motor {
            tunel, cable, red, sockets, dns,
            consultas: HashMap::new(),
            canales: HashMap::new(),
            a_internet: VecDeque::new(),
            cifrar: vec![0; TRAMO + 256],
            siguiente: 0,
            puerto: 20_000 + u16::from_le_bytes([azar[12], azar[13]]) % 40_000,
        };
        m.saludar();
        Some(m)
    })();
    let bien = motor.is_some();
    MOTOR.with(|m| *m.borrow_mut() = motor);
    bien as u32
}

/// Un datagrama que llegó de internet.
/// # Safety
/// `p` apunta a `n` bytes de `reservar`.
#[no_mangle]
pub unsafe extern "C" fn udp_entra(p: *const u8, n: usize) {
    let b = leer(p, n);
    con((), |m| {
        if m.cable.entra.len() >= COLA * 4 {
            return; // la pila no da abasto: TCP lo repetirá
        }
        let mut mas = Motor::repartir(m.tunel.decapsulate(None, b, &mut m.cifrar), &mut m.a_internet, &mut m.cable.entra);
        while mas {
            mas = Motor::repartir(m.tunel.decapsulate(None, &[], &mut m.cifrar), &mut m.a_internet, &mut m.cable.entra);
        }
    })
}

/// El siguiente datagrama que hay que mandar por internet, o 0.
/// # Safety
/// `p` apunta a `max` bytes de `reservar`.
#[no_mangle]
pub unsafe extern "C" fn udp_sale(p: *mut u8, max: usize) -> usize {
    con(0, |m| match m.a_internet.pop_front() {
        Some(b) if b.len() <= max => {
            std::ptr::copy_nonoverlapping(b.as_ptr(), p, b.len());
            b.len()
        }
        _ => 0,
    })
}

/// Mueve la pila TCP. Devuelve en cuántos milisegundos hay que volver (como mucho 1000).
#[no_mangle]
pub extern "C" fn avanzar() -> u32 {
    con(1000, |m| {
        let ahora = Instant::now();
        // Varias vueltas: cifrar deja sitio en la cola para lo que la pila aún quiere mandar.
        for _ in 0..8 {
            m.red.poll(ahora, &mut m.cable, &mut m.sockets);
            let quedan = !m.cable.sale.is_empty();
            m.cifrar_salientes();
            if !quedan && m.cable.entra.is_empty() {
                break;
            }
        }
        if !m.cable.entra.is_empty() {
            return 0;
        }
        m.red.poll_delay(ahora, &m.sockets).map_or(1000, |d| d.total_millis().min(1000) as u32)
    })
}

/// Los relojes de WireGuard: renovar claves, keepalive, repetir el saludo. Se llama unas 4 veces por segundo.
#[no_mangle]
pub extern "C" fn reloj() {
    con((), |m| {
        if let TunnResult::Err(_) = {
            let r = m.tunel.update_timers(&mut m.cifrar);
            match r {
                TunnResult::WriteToNetwork(b) => {
                    m.a_internet.push_back(b.to_vec());
                    TunnResult::Done
                }
                otro => otro,
            }
        } {
            m.saludar(); // se cansó de insistir: se empieza de nuevo
        }
    })
}

/// Fuerza un saludo nuevo (al cambiar de red).
#[no_mangle]
pub extern "C" fn saludar() {
    con((), |m| m.saludar())
}

/// Segundos desde el último saludo aceptado, o -1.
#[no_mangle]
pub extern "C" fn ultimo_saludo() -> f64 {
    con(-1.0, |m| m.tunel.stats().0.map_or(-1.0, |d| d.as_secs_f64()))
}

fn nuevo_tcp() -> tcp::Socket<'static> {
    let mut s = tcp::Socket::new(tcp::SocketBuffer::new(vec![0; RECIBIR_TCP]), tcp::SocketBuffer::new(vec![0; ENVIAR_TCP]));
    s.set_nagle_enabled(false);
    s.set_keep_alive(Some(Duration::from_secs(25)));
    s.set_timeout(Some(Duration::from_secs(60)));
    s.set_congestion_control(tcp::CongestionControl::Cubic);
    s
}

/// # Safety
/// `ip` apunta a 17 bytes de `reservar`.
#[no_mangle]
pub unsafe extern "C" fn tcp_abrir(ip: *const u8, puerto: u16) -> u32 {
    let b = leer(ip, 17);
    con(0, |m| {
        let Some(destino) = direccion(b) else { return 0 };
        let mut s = nuevo_tcp();
        let propio = m.nuevo_puerto();
        if s.connect(m.red.context(), IpEndpoint::new(destino, puerto), propio).is_err() {
            return 0;
        }
        let id = m.nuevo_id();
        let h = m.sockets.add(s);
        m.canales.insert(id, h);
        id
    })
}

/// Espera UNA conexión del otro lado en ese puerto.
#[no_mangle]
pub extern "C" fn tcp_escuchar(puerto: u16) -> u32 {
    con(0, |m| {
        let mut s = nuevo_tcp();
        if s.listen(puerto).is_err() {
            return 0;
        }
        let id = m.nuevo_id();
        let h = m.sockets.add(s);
        m.canales.insert(id, h);
        id
    })
}

/// 0 conectando · 1 abierta · 2 el otro lado terminó de mandar · 3 cerrada.
#[no_mangle]
pub extern "C" fn tcp_estado(id: u32) -> u32 {
    con(3, |m| {
        let Some(h) = m.canales.get(&id) else { return 3 };
        let s = m.sockets.get::<tcp::Socket>(*h);
        match s.state() {
            tcp::State::Listen | tcp::State::SynSent | tcp::State::SynReceived => 0,
            tcp::State::Closed | tcp::State::TimeWait => 3,
            _ if s.may_recv() || s.can_recv() => 1,
            _ => 2,
        }
    })
}

/// # Safety
/// `p` apunta a `n` bytes de `reservar`.
#[no_mangle]
pub unsafe extern "C" fn tcp_escribir(id: u32, p: *const u8, n: usize) -> usize {
    let b = leer(p, n);
    con(0, |m| m.canales.get(&id).map_or(0, |h| m.sockets.get_mut::<tcp::Socket>(*h).send_slice(b).unwrap_or(0)))
}

/// # Safety
/// `p` apunta a `max` bytes de `reservar`.
#[no_mangle]
pub unsafe extern "C" fn tcp_leer(id: u32, p: *mut u8, max: usize) -> usize {
    con(0, |m| m.canales.get(&id).map_or(0, |h| m.sockets.get_mut::<tcp::Socket>(*h).recv_slice(std::slice::from_raw_parts_mut(p, max)).unwrap_or(0)))
}

/// Termina de mandar lo pendiente y cierra su mitad.
#[no_mangle]
pub extern "C" fn tcp_acabar(id: u32) {
    con((), |m| if let Some(h) = m.canales.get(&id) { m.sockets.get_mut::<tcp::Socket>(*h).close() })
}

/// Suelta la conexión. Si seguía viva, avisa al otro lado.
#[no_mangle]
pub extern "C" fn tcp_soltar(id: u32) {
    con((), |m| {
        if let Some(h) = m.canales.remove(&id) {
            let s = m.sockets.get_mut::<tcp::Socket>(h);
            if s.is_open() {
                s.abort();
                m.red.poll(Instant::now(), &mut m.cable, &mut m.sockets);
                m.cifrar_salientes();
            }
            m.sockets.remove(h);
        }
    })
}

/// Un canal UDP dentro del túnel (lo usa otro túnel que sale por este).
#[no_mangle]
pub extern "C" fn udp_abrir() -> u32 {
    con(0, |m| {
        let buf = || udp::PacketBuffer::new(vec![udp::PacketMetadata::EMPTY; 256], vec![0; 512 << 10]);
        let mut s = udp::Socket::new(buf(), buf());
        let propio = m.nuevo_puerto();
        if s.bind(IpListenEndpoint { addr: None, port: propio }).is_err() {
            return 0;
        }
        let id = m.nuevo_id();
        let h = m.sockets.add(s);
        m.canales.insert(id, h);
        id
    })
}

/// # Safety
/// `ip` apunta a 17 bytes y `p` a `n` bytes de `reservar`.
#[no_mangle]
pub unsafe extern "C" fn udp_enviar(id: u32, ip: *const u8, puerto: u16, p: *const u8, n: usize) -> u32 {
    let (d, b) = (leer(ip, 17), leer(p, n));
    con(0, |m| {
        let (Some(h), Some(destino)) = (m.canales.get(&id), direccion(d)) else { return 0 };
        m.sockets.get_mut::<udp::Socket>(*h).send_slice(b, IpEndpoint::new(destino, puerto)).is_ok() as u32
    })
}

/// # Safety
/// `p` apunta a `max` bytes de `reservar`.
#[no_mangle]
pub unsafe extern "C" fn udp_leer(id: u32, p: *mut u8, max: usize) -> usize {
    con(0, |m| m.canales.get(&id).map_or(0, |h| m.sockets.get_mut::<udp::Socket>(*h).recv_slice(std::slice::from_raw_parts_mut(p, max)).map_or(0, |(n, _)| n)))
}

#[no_mangle]
pub extern "C" fn udp_soltar(id: u32) {
    con((), |m| if let Some(h) = m.canales.remove(&id) { m.sockets.remove(h); })
}

/// Pregunta por un nombre a los DNS del perfil, por dentro del túnel. `tipo`: 4 o 6.
/// # Safety
/// `p` apunta a `n` bytes de `reservar`.
#[no_mangle]
pub unsafe extern "C" fn dns_preguntar(p: *const u8, n: usize, tipo: u32) -> u32 {
    let nombre = std::str::from_utf8(leer(p, n)).unwrap_or("");
    con(0, |m| {
        let s = m.sockets.get_mut::<dns::Socket>(m.dns);
        match s.start_query(m.red.context(), nombre, if tipo == 6 { DnsQueryType::Aaaa } else { DnsQueryType::A }) {
            Ok(q) => {
                let id = m.nuevo_id();
                m.consultas.insert(id, q);
                id
            }
            Err(_) => 0,
        }
    })
}

/// -1 aún no · 0 no hay · n direcciones (17 bytes cada una) escritas en `p`.
/// # Safety
/// `p` apunta a 8 × 17 bytes de `reservar`.
#[no_mangle]
pub unsafe extern "C" fn dns_respuesta(id: u32, p: *mut u8) -> i32 {
    con(0, |m| {
        let Some(q) = m.consultas.get(&id) else { return 0 };
        match m.sockets.get_mut::<dns::Socket>(m.dns).get_query_result(*q) {
            Err(dns::GetQueryResultError::Pending) => -1,
            Err(_) => {
                m.consultas.remove(&id);
                0
            }
            Ok(v) => {
                m.consultas.remove(&id);
                let sale = std::slice::from_raw_parts_mut(p, 8 * 17);
                for (k, d) in v.iter().take(8).enumerate() {
                    match d {
                        IpAddress::Ipv4(x) => {
                            sale[k * 17] = 4;
                            sale[k * 17 + 1..k * 17 + 5].copy_from_slice(&x.octets());
                        }
                        IpAddress::Ipv6(x) => {
                            sale[k * 17] = 6;
                            sale[k * 17 + 1..k * 17 + 17].copy_from_slice(&x.octets());
                        }
                    }
                }
                v.len().min(8) as i32
            }
        }
    })
}

/// Deja de esperar una respuesta.
#[no_mangle]
pub extern "C" fn dns_olvidar(id: u32) {
    con((), |m| if let Some(q) = m.consultas.remove(&id) { m.sockets.get_mut::<dns::Socket>(m.dns).cancel_query(q) })
}
