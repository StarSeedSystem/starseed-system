// servidor_prueba — un servidor de WireGuard en memoria para probar el túnel de verdad en cada sistema. No sale a internet:
// contesta a los ping de cualquier dirección y, a cualquier consulta DNS de tipo A, con 10.99.0.80.
//
//   cargo run --example servidor_prueba -- <archivo.conf que escribe para el cliente> [AllowedIPs]   (lo usa prueba-real.mjs)

use boringtun::noise::{Tunn, TunnResult};
use boringtun::x25519::{PublicKey, StaticSecret};
use std::net::UdpSocket;
use std::time::Duration;

pub const RESPUESTA_DNS: [u8; 4] = [10, 99, 0, 80];

pub struct Servidor {
    udp: UdpSocket,
    tunel: Tunn,
    pub conf_cliente: String,
}

/// Claves de usar y tirar: solo existen mientras dura la prueba.
fn azar() -> StaticSecret {
    let mut b = [0u8; 32];
    for t in b.chunks_mut(8) {
        t.copy_from_slice(&std::hash::BuildHasher::hash_one(&std::collections::hash_map::RandomState::new(), 1).to_ne_bytes());
    }
    StaticSecret::from(b)
}

fn b64(b: &[u8]) -> String {
    const L: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    b.chunks(3)
        .flat_map(|t| {
            let n = (t[0] as u32) << 16 | (*t.get(1).unwrap_or(&0) as u32) << 8 | *t.get(2).unwrap_or(&0) as u32;
            (0..4).map(move |i| if i <= t.len() { L[(n >> (18 - 6 * i)) as usize & 63] as char } else { '=' })
        })
        .collect()
}

fn suma(b: &[u8]) -> u16 {
    let mut s: u32 = b.chunks(2).map(|c| u32::from(u16::from_be_bytes([c[0], *c.get(1).unwrap_or(&0)]))).sum();
    while s >> 16 != 0 {
        s = (s & 0xffff) + (s >> 16);
    }
    !(s as u16)
}

/// La contestación a un paquete IPv4: el eco de un ping o la dirección de una consulta DNS.
pub fn contestar(p: &[u8]) -> Option<Vec<u8>> {
    if p.len() < 28 || p[0] >> 4 != 4 {
        return None;
    }
    let ihl = (p[0] & 15) as usize * 4;
    let mut r = p.to_vec();
    let (origen, destino) = (p[12..16].to_vec(), p[16..20].to_vec());
    r[12..16].copy_from_slice(&destino);
    r[16..20].copy_from_slice(&origen);
    r[8] = 64;
    match p[9] {
        1 if p[ihl] == 8 => {
            r[ihl] = 0;
            r[ihl + 2..ihl + 4].fill(0);
            let s = suma(&r[ihl..]);
            r[ihl + 2..ihl + 4].copy_from_slice(&s.to_be_bytes());
        }
        17 if p[ihl + 2..ihl + 4] == [0, 53] && p.len() > ihl + 20 => {
            let dns = ihl + 8;
            // La pregunta acaba tras el nombre (termina en 0), el tipo y la clase.
            let fin = dns + 12 + p[dns + 12..].iter().position(|b| *b == 0)? + 5;
            let de_tipo_a = p.get(fin - 4..fin - 2)? == [0, 1];
            r.truncate(fin);
            r[dns + 2..dns + 12].copy_from_slice(&[0x81, 0x80, 0, 1, 0, u8::from(de_tipo_a), 0, 0, 0, 0]);
            if de_tipo_a {
                r.extend([0xc0, 0x0c, 0, 1, 0, 1, 0, 0, 0, 5, 0, 4]);
                r.extend(RESPUESTA_DNS);
            }
            r.copy_within(ihl..ihl + 2, ihl + 2);
            r[ihl..ihl + 2].copy_from_slice(&[0, 53]);
            let largo = ((r.len() - ihl) as u16).to_be_bytes();
            r[ihl + 4..ihl + 6].copy_from_slice(&largo);
            r[ihl + 6..ihl + 8].fill(0);
        }
        _ => return None,
    }
    let total = (r.len() as u16).to_be_bytes();
    r[2..4].copy_from_slice(&total);
    r[10..12].fill(0);
    let s = suma(&r[..ihl]);
    r[10..12].copy_from_slice(&s.to_be_bytes());
    Some(r)
}

impl Servidor {
    pub fn nuevo(permitidas: &str) -> std::io::Result<Self> {
        let udp = UdpSocket::bind("127.0.0.1:0")?;
        udp.set_read_timeout(Some(Duration::from_millis(100)))?;
        let (suya, del_cliente) = (azar(), azar());
        let conf_cliente = format!(
            "[Interface]\nPrivateKey = {}\nAddress = 10.99.0.2/32\nDNS = 10.99.0.1\n\n[Peer]\nPublicKey = {}\nEndpoint = {}\nAllowedIPs = {permitidas}\nPersistentKeepalive = 5\n",
            b64(&del_cliente.to_bytes()),
            b64(PublicKey::from(&suya).as_bytes()),
            udp.local_addr()?
        );
        let tunel = Tunn::new(suya, PublicKey::from(&del_cliente), None, None, 7, None);
        Ok(Servidor { udp, tunel, conf_cliente })
    }

    /// Una vuelta: atiende un datagrama o deja pasar 100 ms.
    pub fn vuelta(&mut self) {
        let (mut entra, mut sale) = (vec![0u8; 65_536], vec![0u8; 65_536]);
        let Ok((n, de)) = self.udp.recv_from(&mut entra) else {
            let _ = self.tunel.update_timers(&mut sale);
            return;
        };
        let mut datos = &entra[..n];
        loop {
            match self.tunel.decapsulate(Some(de.ip()), datos, &mut sale) {
                TunnResult::WriteToNetwork(p) => {
                    let _ = self.udp.send_to(p, de);
                    datos = &[];
                }
                TunnResult::WriteToTunnelV4(p, _) => {
                    let respuesta = contestar(p);
                    if let Some(TunnResult::WriteToNetwork(c)) = respuesta.map(|r| self.tunel.encapsulate(&r, &mut sale)) {
                        let _ = self.udp.send_to(c, de);
                    }
                    break;
                }
                _ => break,
            }
        }
    }
}

#[allow(dead_code)]
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let archivo = args.first().expect("falta el archivo del cliente");
    let mut s = Servidor::nuevo(args.get(1).map(String::as_str).unwrap_or("10.99.0.0/24")).expect("no se pudo abrir el puerto");
    std::fs::write(archivo, &s.conf_cliente).expect("no se pudo escribir el archivo del cliente");
    println!("listo");
    loop {
        s.vuelta();
    }
}
