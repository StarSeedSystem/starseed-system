// ═══════════════════════════════════════════════════════════════════════════
// vpn_aparato_logica — lo PURO de la VPN de todo el aparato (VPN1224B, 2026-12-24). Sin Tauri y sin sistema: se prueba en
// cualquier equipo. Contrato: architecture/vpn-y-malla-1223.md.
// ---------------------------------------------------------------------------
// Lo comparten la app (vpn_aparato.rs) y el motor de Mac y Windows (native/vpn-sistema, con `#[path]`).
//   · `Conf` lee un archivo de WireGuard y lo vuelve a escribir desde cero: solo pasan los campos conocidos y ya
//     comprobados. Un `PostUp`, que ejecutaría una orden como administrador, no puede llegar al otro lado.
//   · `EstadoVpnAparato` es lo que lee la web. Nunca lleva claves.
// ═══════════════════════════════════════════════════════════════════════════

#![allow(dead_code)]

use serde::{Deserialize, Serialize};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

/// Sube si cambia la forma de lo que la web lee.
pub const VERSION_VPN_APARATO: u32 = 1;
/// Nombre del túnel en cada sistema. Distinto de `starseed`, el del archivo que se añade a mano en otra app.
pub const TUNEL: &str = "starseed-os";
pub const MAX_CONF: usize = 64 * 1024;
const MAX_REDES: usize = 256;

// ─────────────────────────────── El archivo de WireGuard ───────────────────────────────

pub type Red = (IpAddr, u8);

/// Sin `Debug`: lleva la clave privada.
#[derive(Clone, PartialEq, Eq)]
pub struct Conf {
    pub privada: [u8; 32],
    pub direcciones: Vec<Red>,
    pub dns: Vec<IpAddr>,
    pub mtu: Option<u16>,
    /// Solo Android: apps que van por fuera.
    pub apps_fuera: Vec<String>,
    pub publica: [u8; 32],
    pub compartida: Option<[u8; 32]>,
    pub servidor: String,
    pub puerto: u16,
    pub permitidas: Vec<Red>,
    pub mantener: Option<u16>,
}

fn clave(texto: &str, que: &str) -> Result<[u8; 32], String> {
    let mal = || format!("{que} no es válida.");
    let b = texto.as_bytes();
    if b.len() != 44 || b[43] != b'=' {
        return Err(mal());
    }
    let (mut salida, mut acumulado, mut bits, mut n) = ([0u8; 32], 0u32, 0u32, 0usize);
    for &c in &b[..43] {
        let v = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return Err(mal()),
        };
        acumulado = (acumulado << 6) | u32::from(v);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            salida[n] = (acumulado >> bits) as u8;
            n += 1;
            acumulado &= (1 << bits) - 1;
        }
    }
    if n != 32 || acumulado != 0 {
        return Err(mal());
    }
    Ok(salida)
}

fn clave_a_texto(k: &[u8; 32]) -> String {
    const L: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut s = String::with_capacity(44);
    for t in k.chunks(3) {
        let n = (u32::from(t[0]) << 16) | (u32::from(*t.get(1).unwrap_or(&0)) << 8) | u32::from(*t.get(2).unwrap_or(&0));
        for i in 0..4 {
            s.push(if i <= t.len() { L[(n >> (18 - 6 * i)) as usize & 63] as char } else { '=' });
        }
    }
    s
}

fn red(texto: &str) -> Option<Red> {
    let (ip, bits) = texto.split_once('/').map_or((texto, None), |(a, b)| (a, Some(b)));
    let ip: IpAddr = ip.trim().parse().ok()?;
    let tope = if ip.is_ipv4() { 32 } else { 128 };
    let bits = match bits {
        Some(b) => b.trim().parse::<u8>().ok().filter(|b| *b <= tope)?,
        None => tope,
    };
    Some((ip, bits))
}

fn redes(valor: &str, que: &str) -> Result<Vec<Red>, String> {
    let v = valor
        .split(',')
        .map(str::trim)
        .filter(|x| !x.is_empty())
        .map(|x| red(x).ok_or_else(|| format!("{que}: «{}» no es una dirección ni una red.", acotar(x))))
        .collect::<Result<Vec<_>, _>>()?;
    if v.len() > MAX_REDES {
        return Err(format!("{que}: hay demasiadas redes."));
    }
    Ok(v)
}

/// Texto ajeno que se enseña: sin caracteres de control y corto.
pub fn acotar(texto: &str) -> String {
    texto.chars().filter(|c| !c.is_control()).take(80).collect()
}

fn nombre_de_equipo(h: &str) -> bool {
    !h.is_empty() && h.len() <= 253 && !h.starts_with('-') && h.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
}

fn servidor(valor: &str) -> Option<(String, u16)> {
    let (host, puerto) = valor.trim().rsplit_once(':')?;
    let puerto = puerto.parse::<u16>().ok().filter(|p| *p > 0)?;
    if let Some(v6) = host.strip_prefix('[').and_then(|h| h.strip_suffix(']')) {
        return v6.parse::<Ipv6Addr>().ok().map(|ip| (ip.to_string(), puerto));
    }
    nombre_de_equipo(host).then(|| (host.to_ascii_lowercase(), puerto))
}

fn paquete_android(p: &str) -> bool {
    p.len() <= 200 && p.contains('.') && p.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_')
}

impl Conf {
    /// Lee un archivo con un solo servidor. Los campos que ejecutan órdenes o cambian rutas a mano se rechazan.
    pub fn leer(texto: &str) -> Result<Self, String> {
        if texto.len() > MAX_CONF {
            return Err("El archivo es demasiado grande.".into());
        }
        let mut seccion = ' ';
        let (mut privada, mut publica, mut compartida, mut punto) = (None, None, None, None);
        let (mut direcciones, mut dns, mut permitidas, mut apps_fuera) = (vec![], vec![], vec![], vec![]);
        let (mut mtu, mut mantener) = (None, None);
        for cruda in texto.lines() {
            let linea = cruda.split('#').next().unwrap_or("").trim();
            if linea.is_empty() {
                continue;
            }
            match linea.to_ascii_lowercase().as_str() {
                "[interface]" => {
                    seccion = 'i';
                    continue;
                }
                "[peer]" if seccion == 'p' => return Err("El archivo tiene varios servidores. Usa uno que tenga solo uno.".into()),
                "[peer]" => {
                    seccion = 'p';
                    continue;
                }
                _ => {}
            }
            let (k, v) = linea.split_once('=').ok_or("El archivo de WireGuard tiene una línea que no se entiende.")?;
            let (k, v) = (k.trim(), v.trim());
            match (seccion, k.to_ascii_lowercase().as_str()) {
                ('i', "privatekey") => privada = Some(clave(v, "La clave privada")?),
                ('i', "address") => direcciones.extend(redes(v, "Address")?),
                ('i', "dns") => {
                    for x in v.split(',').map(str::trim).filter(|x| !x.is_empty()) {
                        dns.push(x.parse().map_err(|_| format!("DNS: «{}» no es una dirección.", acotar(x)))?);
                    }
                }
                ('i', "mtu") => mtu = Some(v.parse::<u16>().ok().filter(|m| (576..=9000).contains(m)).ok_or("El MTU no es válido.")?),
                ('i', "excludedapplications") => {
                    for x in v.split(',').map(str::trim).filter(|x| !x.is_empty()) {
                        if !paquete_android(x) {
                            return Err(format!("«{}» no es una app de Android.", acotar(x)));
                        }
                        apps_fuera.push(x.to_string());
                    }
                }
                // El puerto propio lo elige el sistema: fijarlo solo sirve a un servidor.
                ('i', "listenport") => {}
                ('p', "publickey") => publica = Some(clave(v, "La clave del servidor")?),
                ('p', "presharedkey") => compartida = Some(clave(v, "La clave compartida")?),
                ('p', "endpoint") => punto = Some(servidor(v).ok_or("La dirección del servidor no es válida.")?),
                ('p', "allowedips") => permitidas.extend(redes(v, "AllowedIPs")?),
                ('p', "persistentkeepalive") => mantener = v.parse::<u16>().ok().filter(|m| *m > 0),
                _ => return Err(format!("El archivo trae «{}», que StarSeed OS no acepta en una VPN de todo el aparato.", acotar(k))),
            }
        }
        let (servidor, puerto) = punto.ok_or("Al archivo le falta la dirección del servidor.")?;
        if direcciones.is_empty() || permitidas.is_empty() {
            return Err("Al archivo le faltan direcciones.".into());
        }
        Ok(Conf {
            privada: privada.ok_or("Al archivo le falta la clave privada.")?,
            publica: publica.ok_or("Al archivo le falta la clave del servidor.")?,
            compartida,
            direcciones,
            dns,
            mtu,
            apps_fuera,
            servidor,
            puerto,
            permitidas,
            mantener,
        })
    }

    pub fn punto(&self) -> String {
        if self.servidor.contains(':') { format!("[{}]:{}", self.servidor, self.puerto) } else { format!("{}:{}", self.servidor, self.puerto) }
    }

    /// El archivo escrito desde cero. `ExcludedApplications` solo lo entiende Android.
    pub fn a_texto(&self, android: bool) -> String {
        let une = |v: &[Red]| v.iter().map(|(ip, b)| format!("{ip}/{b}")).collect::<Vec<_>>().join(", ");
        let mut s = format!("[Interface]\nPrivateKey = {}\nAddress = {}\n", clave_a_texto(&self.privada), une(&self.direcciones));
        if !self.dns.is_empty() {
            s += &format!("DNS = {}\n", self.dns.iter().map(|d| d.to_string()).collect::<Vec<_>>().join(", "));
        }
        if let Some(m) = self.mtu {
            s += &format!("MTU = {m}\n");
        }
        if android && !self.apps_fuera.is_empty() {
            s += &format!("ExcludedApplications = {}\n", self.apps_fuera.join(", "));
        }
        s += &format!("\n[Peer]\nPublicKey = {}\n", clave_a_texto(&self.publica));
        if let Some(k) = &self.compartida {
            s += &format!("PresharedKey = {}\n", clave_a_texto(k));
        }
        s += &format!("Endpoint = {}\nAllowedIPs = {}\n", self.punto(), une(&self.permitidas));
        if let Some(m) = self.mantener {
            s += &format!("PersistentKeepalive = {m}\n");
        }
        s
    }

    /// ¿Sale por ella todo el internet del aparato, o solo unas redes?
    pub fn todo_internet(&self) -> bool {
        // Las redes no se repiten: si juntas cubren más de medio IPv4, es «todo menos lo local».
        self.permitidas.iter().filter(|(ip, _)| ip.is_ipv4()).map(|(_, b)| 1u64 << (32 - b)).sum::<u64>() > 1 << 31
    }

    pub fn permite(&self, ip: IpAddr) -> bool {
        self.permitidas.iter().any(|r| contiene(*r, ip))
    }
}

pub fn contiene((base, bits): Red, ip: IpAddr) -> bool {
    match (base, ip) {
        (IpAddr::V4(a), IpAddr::V4(b)) => bits == 0 || (u32::from(a) ^ u32::from(b)) >> (32 - bits) == 0,
        (IpAddr::V6(a), IpAddr::V6(b)) => bits == 0 || (u128::from(a) ^ u128::from(b)) >> (128 - bits) == 0,
        _ => false,
    }
}

/// Las rutas que pone el motor: la entera va en dos mitades, que ganan a la del sistema sin borrarla.
pub fn rutas(permitidas: &[Red]) -> Vec<Red> {
    let mut v: Vec<Red> = Vec::new();
    for &(ip, bits) in permitidas {
        let nuevas: Vec<Red> = match (ip, bits) {
            (IpAddr::V4(_), 0) => vec![(Ipv4Addr::UNSPECIFIED.into(), 1), (Ipv4Addr::new(128, 0, 0, 0).into(), 1)],
            (IpAddr::V6(_), 0) => vec![(Ipv6Addr::UNSPECIFIED.into(), 1), (Ipv6Addr::new(0x8000, 0, 0, 0, 0, 0, 0, 0).into(), 1)],
            (IpAddr::V4(a), b) => vec![(Ipv4Addr::from(u32::from(a) & (u32::MAX << (32 - b))).into(), b)],
            (IpAddr::V6(a), b) => vec![(Ipv6Addr::from(u128::from(a) & (u128::MAX << (128 - b))).into(), b)],
        };
        for r in nuevas {
            if !v.contains(&r) {
                v.push(r);
            }
        }
    }
    v
}

// ─────────────────────────────── Lo que lee la web ───────────────────────────────

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
#[serde(rename_all = "kebab-case")]
pub enum Fase {
    /// No hay ninguna VPN puesta en este aparato.
    #[default]
    SinPoner,
    Apagada,
    /// Encendida, pero el servidor todavía no ha contestado.
    Conectando,
    Encendida,
    Error,
}

/// Lo que dice el motor de cada sistema.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(default)]
pub struct EstadoMotor {
    pub fase: Fase,
    pub automatica: bool,
    pub recibidos: Option<u64>,
    pub enviados: Option<u64>,
    /// Hora del último saludo con el servidor (epoch ms).
    pub saludo_ms: Option<u64>,
    pub error: Option<String>,
    /// La parte instalada con permiso de administrador es de otra versión de la app.
    pub vieja: bool,
}

#[derive(Serialize, Clone, Debug, PartialEq, Default)]
pub struct EstadoVpnAparato {
    pub version: u32,
    /// `android` | `linux` | `windows` | `macos` | `ios`
    pub plataforma: String,
    pub disponible: bool,
    /// Por qué no, escrito para la persona.
    pub motivo: Option<String>,
    /// Quién abre el túnel: `android` | `networkmanager` | `wireguard-windows` | `starseed-mac`
    pub metodo: String,
    /// `concedido` | `no-concedido`; ausente si el sistema no lo dice. Solo Android.
    pub permiso: Option<String>,
    /// El nombre que le puso la web al servidor.
    pub nombre: Option<String>,
    #[serde(flatten)]
    pub motor: EstadoMotor,
}

/// Lo que la app recuerda en su propia carpeta. Sin claves.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(default)]
pub struct Recuerdo {
    pub nombre: String,
    /// Linux: la conexión de NetworkManager.
    pub uuid: Option<String>,
}

pub fn limpiar_nombre(nombre: &str) -> String {
    let n = acotar(nombre);
    let n = n.trim();
    if n.is_empty() { "VPN del aparato".into() } else { n.to_string() }
}

pub fn texto_confirmar(nombre: &str, c: &Conf) -> String {
    let que = if c.todo_internet() { "Todo el internet de este aparato saldrá por ese servidor" } else { "Solo algunas redes saldrán por ese servidor" };
    format!(
        "«{}»\nServidor: {}\n\n{que} mientras esté encendida. Quien lleva el servidor puede ver a qué sitios te conectas.\n\nQueda apagada hasta que la enciendas.",
        limpiar_nombre(nombre),
        c.punto()
    )
}

// ─────────────────────────────── Linux: lo que contesta nmcli ───────────────────────────────

/// Cómo se llama en el menú de red del sistema: que se vea de quién es, sin decir «StarSeed · StarSeed A1».
pub fn nombre_en_nm(nombre: &str) -> String {
    if nombre.starts_with("StarSeed") { nombre.to_string() } else { format!("StarSeed · {nombre}") }
}

/// `nmcli connection import` contesta: Connection 'x' (uuid) successfully added.
pub fn uuid_de_importar(salida: &str) -> Option<String> {
    salida.split(['(', ')']).map(str::trim).find(|x| es_uuid(x)).map(str::to_string)
}

pub fn es_uuid(t: &str) -> bool {
    t.len() == 36 && t.char_indices().all(|(i, c)| if [8, 13, 18, 23].contains(&i) { c == '-' } else { c.is_ascii_hexdigit() })
}

/// De `nmcli -t -f UUID,AUTOCONNECT,STATE connection show`: (se enciende sola, estado). None si esa conexión ya no está.
pub fn conexion_nm(salida: &str, uuid: &str) -> Option<(bool, String)> {
    salida.lines().find_map(|l| {
        let mut p = l.splitn(3, ':');
        (p.next()? == uuid).then(|| (p.next() == Some("yes"), p.next().unwrap_or("").to_string()))
    })
}

// ─────────────────────────────── Android: archivos con Kotlin ───────────────────────────────

pub const CARPETA_ANDROID: &str = "vpn";
pub const ESTADO: &str = "estado.json";
pub const PREFIJO_PETICION: &str = "peticion-";
pub const ORDENES_ANDROID: [&str; 5] = ["estado", "guardar", "encender", "apagar", "quitar"];

#[derive(Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(default)]
pub struct EstadoKotlin {
    pub version: u32,
    pub respuesta_a: u64,
    pub disponible: bool,
    pub permiso: Option<String>,
    #[serde(flatten)]
    pub motor: EstadoMotor,
}

pub fn peticion_android(id: u64, orden: &str, conf: Option<&str>) -> Result<String, String> {
    if !ORDENES_ANDROID.contains(&orden) {
        return Err(format!("Orden de VPN desconocida: «{orden}»."));
    }
    let mut j = serde_json::json!({ "id": id, "orden": orden });
    if let Some(c) = conf {
        j["conf"] = c.into();
    }
    Ok(j.to_string())
}

#[cfg(test)]
mod pruebas {
    use super::*;

    const K1: &str = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";
    const K2: &str = "//////////////////////////////////////////8=";

    fn conf(interfaz: &str, servidor: &str) -> String {
        format!("[Interface]\nPrivateKey = {K1}\nAddress = 10.66.0.2/32\n{interfaz}\n[Peer]\nPublicKey = {K2}\nEndpoint = vpn.example.org:51820\nAllowedIPs = 0.0.0.0/0, ::/0\n{servidor}\n")
    }

    #[test]
    fn lee_y_vuelve_a_escribir_lo_mismo() {
        let c = Conf::leer(&conf("DNS = 10.66.0.1, 9.9.9.9\nMTU = 1380\nExcludedApplications = app.starseed.os", &format!("PresharedKey = {K1}\nPersistentKeepalive = 25"))).ok().unwrap();
        assert_eq!(c.privada[31], 31);
        assert_eq!(c.publica, [255; 32]);
        assert_eq!((c.servidor.as_str(), c.puerto, c.mtu, c.mantener), ("vpn.example.org", 51820, Some(1380), Some(25)));
        let t = c.a_texto(true);
        assert!(t.contains(K1) && t.contains(K2) && t.contains("ExcludedApplications = app.starseed.os"));
        assert!(Conf::leer(&t).ok().unwrap() == c);
        assert!(!c.a_texto(false).contains("Excluded"), "WireGuard fuera de Android no conoce ese campo");
    }

    #[test]
    fn nada_que_ejecute_ordenes_pasa() {
        for mala in ["PostUp = rm -rf /", "PreDown = x", "Table = off", "SaveConfig = true", "FwMark = 1"] {
            let e = Conf::leer(&conf(mala, "")).err().unwrap();
            assert!(e.contains("no acepta"), "{mala}: {e}");
        }
        // Un salto de línea escondido en un valor no llega al archivo nuevo: cada línea se lee por separado.
        assert!(Conf::leer(&conf("DNS = 1.1.1.1\rPostUp = x", "")).is_err());
        assert!(Conf::leer(&conf("", "Endpoint = a b:1")).is_err());
        assert!(Conf::leer(&conf("", "Endpoint = -oProxy:1")).is_err());
    }

    #[test]
    fn rechaza_lo_incompleto_sin_ensenar_la_clave() {
        let corta = conf("", "").replace(K1, "AAECAwQF");
        let e = Conf::leer(&corta).err().unwrap();
        assert!(e.contains("clave privada") && !e.contains("AAECAwQF"));
        assert!(Conf::leer("[Interface]\nAddress = 10.0.0.2").is_err());
        assert!(Conf::leer(&format!("{}[Peer]\nPublicKey = {K2}\n", conf("", ""))).err().unwrap().contains("varios servidores"));
        assert!(Conf::leer(&conf("DNS = example.org", "")).is_err());
        assert!(Conf::leer(&"x".repeat(MAX_CONF + 1)).is_err());
    }

    #[test]
    fn servidor_ipv6_y_redes() {
        let c = Conf::leer(&conf("", "").replace("vpn.example.org:51820", "[2001:db8::1]:443")).ok().unwrap();
        assert_eq!(c.punto(), "[2001:db8::1]:443");
        assert!(c.permite("8.8.8.8".parse().unwrap()) && c.permite("2606::1".parse().unwrap()));
        assert!(contiene(red("10.0.0.0/8").unwrap(), "10.255.1.1".parse().unwrap()));
        assert!(!contiene(red("10.0.0.0/8").unwrap(), "11.0.0.1".parse().unwrap()));
        assert!(red("10.0.0.0/33").is_none() && red("::/129").is_none() && red("hola").is_none());
    }

    #[test]
    fn la_ruta_entera_va_en_dos_mitades_y_sin_repetir() {
        let t = |v: &[Red]| rutas(v).iter().map(|(i, b)| format!("{i}/{b}")).collect::<Vec<_>>();
        let r = |x: &str| red(x).unwrap();
        assert_eq!(t(&[r("0.0.0.0/0"), r("::/0")]), ["0.0.0.0/1", "128.0.0.0/1", "::/1", "8000::/1"]);
        assert_eq!(t(&[r("10.1.2.3/8"), r("10.0.0.0/8"), r("2000::/3")]), ["10.0.0.0/8", "2000::/3"]);
    }

    #[test]
    fn distingue_todo_el_internet_de_unas_redes() {
        let con = |x: &str| Conf::leer(&conf("", "").replace("0.0.0.0/0, ::/0", x)).ok().unwrap().todo_internet();
        assert!(con("0.0.0.0/0"));
        assert!(con("0.0.0.0/5, 8.0.0.0/7, 11.0.0.0/8, 12.0.0.0/6, 16.0.0.0/4, 32.0.0.0/3, 64.0.0.0/2, 128.0.0.0/2, 192.0.0.0/9"));
        assert!(!con("10.66.0.0/24"));
    }

    #[test]
    fn el_aviso_dice_el_servidor_y_nunca_la_clave() {
        let c = Conf::leer(&conf("", "")).ok().unwrap();
        let t = texto_confirmar("Mi A1\n\u{7}", &c);
        assert!(t.contains("vpn.example.org:51820") && t.contains("Todo el internet") && t.contains("«Mi A1»") && !t.contains(K1));
        assert_eq!(limpiar_nombre("  \n"), "VPN del aparato");
    }

    #[test]
    fn el_estado_viaja_plano_y_sin_claves() {
        let e = EstadoVpnAparato { version: 1, plataforma: "macos".into(), motor: EstadoMotor { fase: Fase::SinPoner, ..Default::default() }, ..Default::default() };
        let j = serde_json::to_value(&e).unwrap();
        assert_eq!(j["fase"], "sin-poner");
        assert_eq!(j["automatica"], false);
        let k: EstadoKotlin = serde_json::from_str(r#"{"version":1,"respuesta_a":7,"disponible":true,"permiso":"concedido","fase":"encendida","recibidos":12,"otro":1}"#).unwrap();
        assert_eq!((k.respuesta_a, k.motor.fase, k.motor.recibidos), (7, Fase::Encendida, Some(12)));
    }

    #[test]
    fn entiende_a_nmcli() {
        assert_eq!(nombre_en_nm("StarSeed A1 · México"), "StarSeed A1 · México");
        assert_eq!(nombre_en_nm("Mi proveedor"), "StarSeed · Mi proveedor");
        let u = "0c1f6c1e-8a55-4f3e-9d3a-3a0c5d1e2f3b";
        assert_eq!(uuid_de_importar(&format!("Connection 'starseed-os' ({u}) successfully added.")).as_deref(), Some(u));
        assert_eq!(uuid_de_importar("Error: failed"), None);
        let lista = format!("11111111-8a55-4f3e-9d3a-3a0c5d1e2f3b:yes:activated\n{u}:no:\n");
        assert_eq!(conexion_nm(&lista, u), Some((false, String::new())));
        assert_eq!(conexion_nm(&lista, "x"), None);
    }

    #[test]
    fn las_ordenes_de_android_son_las_conocidas() {
        assert!(peticion_android(1, "encender", None).unwrap().contains("\"encender\""));
        assert!(peticion_android(1, "borrar-todo", None).is_err());
    }
}
