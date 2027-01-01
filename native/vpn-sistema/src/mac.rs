// ═══════════════════════════════════════════════════════════════════════════
// mac — la VPN de todo el aparato en Mac sin app externa ni firma de pago de Apple (VPN1224B).
// ---------------------------------------------------------------------------
// Un servicio del sistema (LaunchDaemon) abre el túnel con `utun`. Se instala una vez, con la contraseña de administrador:
//   /Library/PrivilegedHelperTools/app.starseed.os.vpn          una copia de este programa; solo la cambia un administrador
//   /Library/Application Support/StarSeed VPN/starseed-os.conf  la VPN, con su clave; solo la lee el sistema
//   /Library/Application Support/StarSeed VPN/estado.json       lo que va contando el túnel, sin claves
//   /Library/Application Support/StarSeed VPN/ruta              la dirección a la que se puso camino propio, para poder quitarlo
//   /Library/Application Support/StarSeed VPN/orden/            de la persona: `encendida` y `automatica`
// launchd solo lo arranca mientras exista `orden/encendida`: apagada, no hay nada corriendo. Lo que hay en `orden/` lo escribe la
// persona, así que aquí solo se mira si existe y a qué arranque del equipo pertenece; nunca elige servidor ni rutas.
// ═══════════════════════════════════════════════════════════════════════════

use crate::logica::{rutas, Conf, EstadoMotor, Fase, MAX_CONF, TUNEL};
use crate::motor::{self, Red, MTU};
use crate::{Fallo, Res, REVISION};
use std::ffi::CString;
use std::io::{Read, Write};
use std::net::{IpAddr, UdpSocket};
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd, RawFd};
use std::os::unix::fs::{MetadataExt, OpenOptionsExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

const ETIQUETA: &str = "app.starseed.os.vpn";
const HERRAMIENTAS: &str = "/Library/PrivilegedHelperTools";
const CARPETA: &str = "/Library/Application Support/StarSeed VPN";
const CLAVE_DNS: &str = "State:/Network/Service/starseed-vpn/DNS";

fn programa() -> PathBuf {
    Path::new(HERRAMIENTAS).join(ETIQUETA)
}
fn plist() -> PathBuf {
    Path::new("/Library/LaunchDaemons").join(format!("{ETIQUETA}.plist"))
}
fn en(nombre: &str) -> PathBuf {
    Path::new(CARPETA).join(nombre)
}
fn archivo_conf() -> PathBuf {
    en(&format!("{TUNEL}.conf"))
}
fn orden(nombre: &str) -> PathBuf {
    en("orden").join(nombre)
}

fn correr(programa: &str, args: &[&str]) -> Result<String, String> {
    let s = Command::new(programa).args(args).stdin(Stdio::null()).output().map_err(|e| format!("{programa}: {e}"))?;
    if s.status.success() {
        return Ok(String::from_utf8_lossy(&s.stdout).into_owned());
    }
    Err(format!("{programa} {}: {}", args.first().unwrap_or(&""), String::from_utf8_lossy(&s.stderr).trim()))
}

/// Cambia cada vez que se enciende el equipo.
fn arranque() -> String {
    let mut b = [0u8; 64];
    let mut n = b.len();
    // SAFETY: se escriben como mucho `n` bytes en `b`.
    let r = unsafe { libc::sysctlbyname(c"kern.bootsessionuuid".as_ptr(), b.as_mut_ptr().cast(), &mut n, std::ptr::null_mut(), 0) };
    if r != 0 { return String::new() }
    b[..n].iter().take_while(|c| **c != 0).map(|c| *c as char).collect()
}

/// Escribe en un archivo nuevo y lo pone en su sitio: ni sigue un enlace que alguien dejara ahí ni queda a medias.
fn escribir(ruta: &Path, datos: &[u8], modo: u32) -> std::io::Result<()> {
    let tmp = ruta.with_extension(format!("tmp{}", std::process::id()));
    let _ = std::fs::remove_file(&tmp);
    let mut f = std::fs::OpenOptions::new().write(true).create_new(true).mode(modo).custom_flags(libc::O_NOFOLLOW).open(&tmp)?;
    f.write_all(datos)?;
    f.set_permissions(std::fs::Permissions::from_mode(modo))?;
    drop(f);
    std::fs::rename(&tmp, ruta)
}

fn leer_corto(ruta: &Path, tope: usize) -> Option<String> {
    let f = std::fs::OpenOptions::new().read(true).custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK).open(ruta).ok()?;
    if !f.metadata().ok()?.is_file() {
        return None;
    }
    let mut s = String::new();
    f.take(tope as u64 + 1).read_to_string(&mut s).ok()?;
    (s.len() <= tope).then_some(s)
}

fn existe(ruta: &Path) -> bool {
    std::fs::symlink_metadata(ruta).is_ok()
}

// ─────────────────────────────── Sin permisos ───────────────────────────────

pub fn estado() -> EstadoMotor {
    if !existe(&archivo_conf()) || !programa().is_file() {
        return EstadoMotor::default();
    }
    let mut e = EstadoMotor { fase: Fase::Apagada, ..Default::default() };
    if existe(&orden("encendida")) {
        let ruta = en("estado.json");
        let fresco = std::fs::metadata(&ruta).and_then(|m| m.modified()).is_ok_and(|t| t.elapsed().map_or(true, |d| d < Duration::from_secs(10)));
        let leido = leer_corto(&ruta, 4096).filter(|_| fresco).and_then(|t| serde_json::from_str(&t).ok());
        e = leido.unwrap_or(EstadoMotor { fase: Fase::Conectando, ..Default::default() });
    }
    e.automatica = existe(&orden("automatica"));
    e.vieja = leer_corto(&en("revision"), 16).and_then(|r| r.trim().parse().ok()) != Some(REVISION);
    e
}

fn poner_orden(nombre: &str) -> Res {
    if !existe(&archivo_conf()) {
        return Err(Fallo::Otro("No hay ninguna VPN puesta en este equipo.".into()));
    }
    escribir(&orden(nombre), arranque().as_bytes(), 0o600).map_err(|e| Fallo::Otro(format!("Este usuario no puede cambiar la VPN: {e}")))
}

fn quitar_orden(nombre: &str) -> Res {
    match std::fs::remove_file(orden(nombre)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(Fallo::Otro(format!("Este usuario no puede cambiar la VPN: {e}"))),
        _ => Ok(()),
    }
}

pub fn encender() -> Res {
    poner_orden("encendida")
}

/// Vuelve cuando el túnel ya se ha deshecho.
pub fn apagar() -> Res {
    quitar_orden("encendida")?;
    let t = Instant::now();
    while existe(&en("estado.json")) && t.elapsed() < Duration::from_secs(5) {
        std::thread::sleep(Duration::from_millis(100));
    }
    Ok(())
}

pub fn automatica(si: bool) -> Res {
    // Lleva el arranque de ahora: empieza a contar desde el próximo.
    if si { poner_orden("automatica") } else { quitar_orden("automatica") }
}

/// Repite este programa con la contraseña de administrador, que pide el propio macOS.
pub fn como_admin(args: &[&str]) -> Res {
    // SAFETY: solo lee quién es.
    let yo = unsafe { libc::getuid() }.to_string();
    let mio = std::env::current_exe().map_err(|e| Fallo::Otro(e.to_string()))?;
    let guion = r#"on run argv
set o to ""
repeat with a in argv
set o to o & quoted form of (a as text) & " "
end repeat
do shell script o with prompt "StarSeed OS quiere cambiar la VPN de todo el aparato." with administrator privileges
end run"#;
    let s = Command::new("/usr/bin/osascript").args(["-e", guion]).arg(&mio).args(args).arg(&yo).stdin(Stdio::null()).output();
    let s = s.map_err(|e| Fallo::Otro(e.to_string()))?;
    if s.status.success() {
        return Ok(());
    }
    Err(fallo_de_osascript(&String::from_utf8_lossy(&s.stderr)))
}

/// osascript acaba su error con el código entre paréntesis; −128 es «Cancelar».
fn fallo_de_osascript(t: &str) -> Fallo {
    let codigo = t.trim_end().strip_suffix(')').and_then(|x| x.rsplit_once('(')).and_then(|(_, n)| n.parse::<i32>().ok());
    match codigo {
        Some(-128) => Fallo::Rechazado,
        Some(c) => Fallo::de_codigo(c),
        None => Fallo::de_codigo(-1),
    }
}

// ─────────────────────────────── Como administrador ───────────────────────────────

fn soy_admin() -> Res {
    // SAFETY: solo lee quién es.
    if unsafe { libc::geteuid() } == 0 { Ok(()) } else { Err(Fallo::Permiso) }
}

fn duenyo(ruta: &Path, uid: u32, gid: u32) -> std::io::Result<()> {
    std::os::unix::fs::lchown(ruta, Some(uid), Some(gid))
}

fn carpeta(ruta: &Path, uid: u32, modo: u32) -> std::io::Result<()> {
    if !std::fs::symlink_metadata(ruta).is_ok_and(|m| m.is_dir()) {
        let _ = std::fs::remove_file(ruta);
        std::fs::create_dir(ruta)?;
    }
    duenyo(ruta, uid, 0)?;
    std::fs::set_permissions(ruta, std::fs::Permissions::from_mode(modo))
}

fn texto_plist() -> String {
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>{ETIQUETA}</string>
  <key>ProgramArguments</key><array><string>{}</string><string>servicio</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>PathState</key><dict><key>{}</key><true/></dict></dict>
  <key>ThrottleInterval</key><integer>2</integer>
  <key>ExitTimeOut</key><integer>5</integer>
  <key>ProcessType</key><string>Interactive</string>
</dict>
</plist>
"#,
        programa().display(),
        orden("encendida").display()
    )
}

fn parar_servicio() {
    let _ = std::fs::remove_file(orden("encendida"));
    let _ = correr("/bin/launchctl", &["bootout", &format!("system/{ETIQUETA}")]);
    quitar_dns();
    quitar_ruta();
    let _ = std::fs::remove_file(en("estado.json"));
}

/// `origen` es el archivo que acaba de preparar la app, o «-» para dejar el que ya había. `uid`, quien podrá encenderla.
pub fn raiz_instalar(origen: &str, uid: &str) -> Res {
    soy_admin()?;
    let uid: u32 = uid.parse().map_err(|_| Fallo::Otro("Falta el usuario.".into()))?;
    let conf = if origen == "-" { archivo_conf() } else { PathBuf::from(origen) };
    if origen != "-" && std::fs::symlink_metadata(&conf).map(|m| m.uid()).ok() != Some(uid) {
        return Err(Fallo::Archivo("El archivo no es de quien lo pide.".into()));
    }
    let texto = leer_corto(&conf, MAX_CONF).ok_or_else(|| Fallo::Archivo("No se pudo leer el archivo de la VPN.".into()))?;
    let conf = Conf::leer(&texto).map_err(Fallo::Archivo)?;
    // Solo los bytes: la marca de «descargado de internet» no se copia.
    let yo = std::env::current_exe().and_then(std::fs::read).map_err(|e| Fallo::Copia(e.to_string()))?;

    parar_servicio();
    (|| {
        if !Path::new(HERRAMIENTAS).is_dir() {
            carpeta(Path::new(HERRAMIENTAS), 0, 0o1755)?;
        }
        carpeta(Path::new(CARPETA), 0, 0o755)?;
        carpeta(&en("orden"), uid, 0o700)?;
        escribir(&programa(), &yo, 0o755)?;
        escribir(&archivo_conf(), conf.a_texto(false).as_bytes(), 0o600)?;
        escribir(&en("revision"), REVISION.to_string().as_bytes(), 0o644)?;
        escribir(&plist(), texto_plist().as_bytes(), 0o644)
    })()
    .map_err(|e: std::io::Error| Fallo::Copia(format!("No se pudo guardar la VPN: {e}")))?;

    let _ = correr("/bin/launchctl", &["enable", &format!("system/{ETIQUETA}")]);
    correr("/bin/launchctl", &["bootstrap", "system", &plist().to_string_lossy()]).map(|_| ()).map_err(Fallo::Servicio)
}

pub fn raiz_quitar() -> Res {
    soy_admin()?;
    parar_servicio();
    for r in [plist(), programa()] {
        let _ = std::fs::remove_file(r);
    }
    match std::fs::remove_dir_all(CARPETA) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(Fallo::Copia(format!("No se pudo quitar todo: {e}"))),
        _ => Ok(()),
    }
}

pub fn raiz_automatica(si: bool) -> Res {
    automatica(si)
}

// ─────────────────────────────── El servicio ───────────────────────────────

static TERMINAR: AtomicBool = AtomicBool::new(false);

extern "C" fn terminar(_: libc::c_int) {
    TERMINAR.store(true, Ordering::SeqCst);
}

/// ¿Toca abrir el túnel? `encendida` vale para este arranque del equipo; `automatica`, una vez en cada uno.
fn toca(encendida: Option<&str>, automatica: Option<&str>, ya_empezo: Option<&str>, arranque: &str) -> bool {
    if encendida.is_some_and(|a| a.trim() == arranque) {
        return true;
    }
    let ya = |x: Option<&str>| x.is_some_and(|a| a.trim() == arranque);
    automatica.is_some() && !ya(automatica) && !ya(ya_empezo)
}

pub fn servicio(_: &str) -> Res {
    soy_admin()?;
    // SAFETY: el manejador solo cambia una marca atómica.
    unsafe {
        libc::signal(libc::SIGTERM, terminar as *const () as libc::sighandler_t);
        libc::signal(libc::SIGINT, terminar as *const () as libc::sighandler_t);
    }
    let a = arranque();
    let lee = |r: PathBuf| leer_corto(&r, 64);
    let (encendida, automatica, ya) = (lee(orden("encendida")), lee(orden("automatica")), lee(en("arranque")));
    let _ = escribir(&en("arranque"), a.as_bytes(), 0o644);
    if !toca(encendida.as_deref(), automatica.as_deref(), ya.as_deref(), &a) {
        // Quedó encendida al apagar el equipo y no se pidió que volviera sola.
        let _ = std::fs::remove_file(orden("encendida"));
        return Ok(());
    }
    if encendida.as_deref().map(str::trim) != Some(&a) {
        escribir(&orden("encendida"), a.as_bytes(), 0o644).map_err(|e| Fallo::Copia(e.to_string()))?;
    }
    let texto = leer_corto(&archivo_conf(), MAX_CONF).ok_or_else(|| Fallo::Archivo("Falta el archivo de la VPN.".into()))?;
    let conf = Conf::leer(&texto).map_err(Fallo::Archivo)?;

    quitar_dns();
    quitar_ruta();
    let anotar = |e: &EstadoMotor| {
        let _ = escribir(&en("estado.json"), serde_json::to_string(e).unwrap_or_default().as_bytes(), 0o644);
    };
    let parar = || TERMINAR.load(Ordering::SeqCst) || !existe(&orden("encendida"));
    let r = motor::correr(&conf, &mut RedMac::default(), &parar, &mut |e| anotar(e));
    if let Err(m) = r {
        // launchd lo vuelve a intentar; mientras, la app enseña por qué.
        anotar(&EstadoMotor { fase: Fase::Error, error: Some(m.clone()), ..Default::default() });
        let t = Instant::now();
        while !parar() && t.elapsed() < Duration::from_secs(5) {
            std::thread::sleep(Duration::from_millis(200));
        }
        if parar() {
            let _ = std::fs::remove_file(en("estado.json"));
        }
        return Err(Fallo::Servicio(m));
    }
    let _ = std::fs::remove_file(en("estado.json"));
    Ok(())
}

// ─────────────────────────────── La red de macOS ───────────────────────────────

fn scutil(guion: &str) -> Result<(), String> {
    let mut h = Command::new("/usr/sbin/scutil").stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().map_err(|e| e.to_string())?;
    h.stdin.take().ok_or("scutil")?.write_all(guion.as_bytes()).map_err(|e| e.to_string())?;
    let s = h.wait_with_output().map_err(|e| e.to_string())?;
    let t = String::from_utf8_lossy(&s.stdout);
    if s.status.success() && !t.contains("Permission denied") { Ok(()) } else { Err(format!("No se pudo cambiar el DNS: {}", t.trim())) }
}

/// `""` en SupplementalMatchDomains: ese DNS contesta por todos los nombres, sin tocar el que tenía cada red.
fn guion_dns(conf: &Conf) -> String {
    let dns = conf.dns.iter().map(|d| d.to_string()).collect::<Vec<_>>().join(" ");
    format!("d.init\nd.add ServerAddresses * {dns}\nd.add SupplementalMatchDomains * \"\"\nset {CLAVE_DNS}\nquit\n")
}

fn quitar_dns() {
    let _ = scutil(&format!("remove {CLAVE_DNS}\nquit\n"));
}

/// Por dónde se llega a un sitio: la interfaz y, si no está en la red de al lado, la puerta de enlace.
#[derive(Clone, Debug, PartialEq)]
struct Camino {
    interfaz: String,
    puerta: Option<String>,
}

/// «192.168.0.1» o «fe80::1%en0»; lo demás que enseñan las rutas (`link#22`) no es una puerta.
fn puerta(t: &str) -> Option<String> {
    t.split('%').next()?.parse::<IpAddr>().ok().map(|_| t.to_string())
}

fn es_tunel(interfaz: &str) -> bool {
    ["utun", "ipsec", "ppp"].iter().any(|t| interfaz.starts_with(t))
}

/// De `netstat -rn`: por dónde se sale a internet sin contar los túneles.
fn salida_fisica(netstat: &str) -> Option<Camino> {
    netstat.lines().filter(|l| l.starts_with("default")).find_map(|l| {
        let campos: Vec<&str> = l.split_whitespace().collect();
        let i = *campos.get(3)?;
        (!es_tunel(i) && !i.starts_with("lo")).then(|| Camino { interfaz: i.into(), puerta: puerta(campos[1]) })
    })
}

/// De `route -n get <ip>`: por dónde se llega ahora a ese sitio.
fn camino(route: &str) -> Option<Camino> {
    let dato = |que: &str| route.lines().find_map(|l| l.trim().strip_prefix(que)).map(str::trim);
    Some(Camino { interfaz: dato("interface:")?.into(), puerta: dato("gateway:").and_then(puerta) })
}

fn familia(ip: &IpAddr) -> &'static str {
    if ip.is_ipv4() { "-inet" } else { "-inet6" }
}

fn borrar_ruta(ip: IpAddr) {
    let _ = correr("/sbin/route", &["-q", "-n", "delete", familia(&ip), "-host", &ip.to_string()]);
    let _ = std::fs::remove_file(en("ruta"));
}

/// El camino propio al servidor que dejó un servicio que murió sin despedirse. El que pusiera otro programa no se toca.
fn quitar_ruta() {
    if let Some(ip) = leer_corto(&en("ruta"), 64).and_then(|t| t.trim().parse().ok()) {
        borrar_ruta(ip);
    }
}

#[derive(Default)]
struct RedMac {
    /// Aviso del sistema de que algo cambió en la red.
    avisos: Option<OwnedFd>,
    tun: String,
    servidor: Option<IpAddr>,
    /// La interfaz por la que se llega al servidor.
    por: Option<String>,
    /// La salida a internet cuando se eligió `por`.
    salida: Option<Camino>,
    /// El camino propio al servidor, si hizo falta.
    ruta: Option<IpAddr>,
    dns: bool,
}

impl RedMac {
    fn salida_de(ip: &IpAddr) -> Option<Camino> {
        salida_fisica(&correr("/usr/sbin/netstat", &["-rn", "-f", &familia(ip)[1..]]).ok()?)
    }

    fn camino_a(ip: &IpAddr) -> Option<Camino> {
        camino(&correr("/sbin/route", &["-n", "get", familia(ip), &ip.to_string()]).ok()?)
    }

    fn quitar_ruta(&mut self) {
        if let Some(ip) = self.ruta.take() {
            borrar_ruta(ip);
        }
    }

    /// Las rutas de la VPN se llevan todo, también lo que va al servidor: sin un camino propio, lo cifrado no sale.
    fn poner_ruta(&mut self, ip: IpAddr, por: &Camino) {
        let (como, adonde) = match &por.puerta {
            Some(p) => ("-gateway", p),
            None if es_tunel(&por.interfaz) => ("-interface", &por.interfaz),
            // En la red de al lado se llega directo: su ruta es más concreta que las de la VPN.
            None => return,
        };
        if correr("/sbin/route", &["-q", "-n", "add", familia(&ip), "-host", &ip.to_string(), como, adonde]).is_ok() {
            self.ruta = Some(ip);
            let _ = escribir(&en("ruta"), ip.to_string().as_bytes(), 0o600);
        }
    }
}

impl Red for RedMac {
    fn direcciones(&mut self, tun: &str, conf: &Conf) -> Result<(), String> {
        self.tun = tun.into();
        for (ip, b) in &conf.direcciones {
            match ip {
                IpAddr::V4(a) => correr("/sbin/ifconfig", &[tun, "inet", &format!("{a}/{b}"), &a.to_string(), "alias"]),
                IpAddr::V6(a) => correr("/sbin/ifconfig", &[tun, "inet6", &format!("{a}/{b}"), "alias"]),
            }?;
        }
        correr("/sbin/ifconfig", &[tun, "mtu", &conf.mtu.unwrap_or(MTU).to_string(), "up"])?;
        // SAFETY: descriptor propio que pasa a `OwnedFd`; sin él, solo se pierde el aviso de cambio de red.
        unsafe {
            let fd = libc::socket(libc::PF_ROUTE, libc::SOCK_RAW, 0);
            if fd >= 0 {
                let _ = crate::tun::no_bloquear(fd);
                self.avisos = Some(OwnedFd::from_raw_fd(fd));
            }
        }
        Ok(())
    }

    fn salir_por_ella(&mut self, tun: &str, conf: &Conf) -> Result<(), String> {
        for (ip, b) in rutas(&conf.permitidas) {
            correr("/sbin/route", &["-q", "-n", "add", familia(&ip), &format!("{ip}/{b}"), "-interface", tun])?;
        }
        if !conf.dns.is_empty() {
            self.dns = true;
            scutil(&guion_dns(conf))?;
        }
        Ok(())
    }

    fn por_fuera(&mut self, udp: &UdpSocket, destino: IpAddr) {
        self.quitar_ruta();
        self.servidor = Some(destino);
        self.salida = Self::salida_de(&destino);
        // El servidor puede estar en la red local y no por donde se sale a internet; si lo que contesta es el túnel, vale esa salida.
        let por = Self::camino_a(&destino).filter(|c| c.interfaz != self.tun).or_else(|| self.salida.clone());
        if let Some(c) = por {
            if !c.interfaz.starts_with("lo") {
                self.poner_ruta(destino, &c);
            }
            self.por = Some(c.interfaz);
        }
        // Atado además a esa interfaz: si el camino se pierde, lo cifrado se queda sin salir en vez de dar vueltas por el túnel.
        let Some(i) = self.por.as_deref().filter(|i| !i.starts_with("lo")).and_then(|i| CString::new(i).ok()) else { return };
        // SAFETY: nombre terminado en cero y opción de un entero sobre un socket abierto.
        unsafe {
            let n = libc::if_nametoindex(i.as_ptr());
            let (nivel, que) = if destino.is_ipv6() { (libc::IPPROTO_IPV6, libc::IPV6_BOUND_IF) } else { (libc::IPPROTO_IP, libc::IP_BOUND_IF) };
            if n > 0 {
                libc::setsockopt(udp.as_raw_fd(), nivel, que, (&n as *const libc::c_uint).cast(), 4);
            }
        }
    }

    fn aviso(&self) -> RawFd {
        self.avisos.as_ref().map_or(-1, |f| f.as_raw_fd())
    }

    fn ha_cambiado(&mut self) -> bool {
        let Some(ip) = self.servidor else { return false };
        let salida = Self::salida_de(&ip);
        let por = Self::camino_a(&ip).map(|c| c.interfaz);
        if por.as_ref().is_none_or(|i| *i == self.tun) {
            // Se perdió el camino. Sin red no se cambia nada: se espera a la siguiente.
            return salida.is_some();
        }
        // Con camino propio, el sistema lo enseña aunque ya no sirva: lo que dice la verdad es la salida a internet.
        por != self.por || (self.ruta.is_some() && salida.is_some() && salida != self.salida)
    }

    fn deshacer(&mut self) {
        // Las demás rutas se van con la interfaz.
        self.quitar_ruta();
        if self.dns {
            quitar_dns();
        }
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use std::net::SocketAddr;

    #[test]
    fn solo_arranca_cuando_toca() {
        assert!(toca(Some("A"), None, None, "A"));
        assert!(!toca(Some("viejo"), None, None, "A"), "encendida antes de reiniciar no vuelve sola");
        assert!(toca(None, Some("viejo"), Some("viejo"), "A"), "automática: una vez en cada arranque");
        assert!(!toca(None, Some("viejo"), Some("A"), "A"), "si la persona la apagó, no se vuelve a encender hasta reiniciar");
        assert!(!toca(None, Some("A"), None, "A"), "recién puesta la opción, cuenta desde el próximo arranque");
        assert!(!toca(None, None, None, "A"));
        assert_eq!(arranque().len(), 36);
    }

    #[test]
    fn entiende_las_rutas_y_a_osascript() {
        let t = "Internet:\nDestination Gateway Flags Netif Expire\ndefault link#22 UCSg utun4\ndefault 192.168.0.1 UGScg en0\n10.99/24 utun5 USc utun5\n";
        let c = |i: &str, p: Option<&str>| Some(Camino { interfaz: i.into(), puerta: p.map(str::to_string) });
        assert_eq!(salida_fisica(t), c("en0", Some("192.168.0.1")));
        assert_eq!(salida_fisica("default link#22 UCSg utun4"), None);
        assert_eq!(salida_fisica("default fe80::1%utun0 UGcIg utun0\ndefault fe80::aa:1%en0 UGcg en0\n"), c("en0", Some("fe80::aa:1%en0")));
        assert_eq!(camino("   route to: 1.1.1.1\ndestination: default\n       mask: default\n    gateway: 192.168.0.1\n  interface: en7\n"), c("en7", Some("192.168.0.1")));
        assert_eq!(camino("   route to: 192.168.0.9\ndestination: 192.168.0.9\n  interface: en0\n"), c("en0", None), "en la red de al lado no hay puerta");
        assert_eq!(camino("  gateway: link#22\n  interface: utun4\n"), c("utun4", None));
        assert_eq!(fallo_de_osascript("186:304: execution error: User canceled. (-128)\n"), Fallo::Rechazado);
        assert_eq!(fallo_de_osascript("0:1: execution error: The command exited with a non-zero status. (12)\n").codigo(), 12);
    }

    /// Pregunta un nombre a un servidor de internet por ese canal: que conteste prueba que se sale y se vuelve.
    fn contesta(udp: &UdpSocket, servidor: SocketAddr) -> std::io::Result<()> {
        let mut pregunta = vec![7, 7, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0];
        for parte in ["one", "one", "one", "one"] {
            pregunta.push(parte.len() as u8);
            pregunta.extend(parte.as_bytes());
        }
        pregunta.extend([0, 0, 1, 0, 1]);
        let mut b = [0u8; 512];
        for _ in 0..5 {
            udp.send_to(&pregunta, servidor)?;
            let t = Instant::now();
            while t.elapsed() < Duration::from_secs(2) {
                match udp.recv_from(&mut b) {
                    Ok((n, de)) if n > 12 && de == servidor && b[..2] == [7, 7] => return Ok(()),
                    _ => std::thread::sleep(Duration::from_millis(20)),
                }
            }
        }
        Err(std::io::ErrorKind::TimedOut.into())
    }

    fn sale_por(ip: &str) -> Option<String> {
        RedMac::camino_a(&ip.parse().unwrap()).map(|c| c.interfaz)
    }

    /// El servidor de `prueba-real.mjs` está en esta misma máquina y a él se llega siempre. Con uno de fuera, lo cifrado tiene
    /// que seguir saliendo por la red de verdad cuando todo lo demás ya va por el túnel.
    #[test]
    #[ignore = "cambia las rutas del equipo: hace falta administrador"]
    fn con_todo_por_la_vpn_se_llega_al_servidor_de_fuera() {
        let servidor: SocketAddr = "1.1.1.1:53".parse().unwrap();
        let clave = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
        let conf = format!("[Interface]\nPrivateKey = {clave}\nAddress = 10.99.0.2/32\n\n[Peer]\nPublicKey = {clave}\nEndpoint = {servidor}\nAllowedIPs = 0.0.0.0/0\n");
        let conf = Conf::leer(&conf).unwrap();
        let fisica = sale_por("8.8.8.8");
        let tun = crate::tun::Tun::abrir().unwrap();
        let mut red = RedMac::default();
        red.direcciones(&tun.nombre, &conf).unwrap();

        let udp = motor::abrir_udp(&mut red, servidor).unwrap();
        contesta(&udp, servidor).expect("antes de encenderla");
        red.salir_por_ella(&tun.nombre, &conf).unwrap();
        assert_eq!(sale_por("8.8.8.8").as_deref(), Some(tun.nombre.as_str()), "todo va por el túnel");
        contesta(&udp, servidor).expect("con todo por la VPN");
        assert!(!red.ha_cambiado(), "sus propias rutas no cuentan como un cambio de red");

        // Se pierde el camino, como al irse y volver el Wi-Fi: el sistema lo dice al mandar y se pone otro.
        correr("/sbin/route", &["-n", "delete", "-inet", "-host", "1.1.1.1"]).unwrap();
        let e = udp.send_to(&[0], servidor).expect_err("sin camino no se manda nada por el túnel");
        assert!(motor::sin_camino(&e), "{e:?}");
        assert!(red.ha_cambiado());
        let udp = motor::abrir_udp(&mut red, servidor).unwrap();
        contesta(&udp, servidor).expect("con el camino puesto otra vez");
        assert!(!red.ha_cambiado());

        red.deshacer();
        drop(tun);
        assert_eq!(sale_por("8.8.8.8"), fisica);
        let t = correr("/sbin/route", &["-n", "get", "-inet", "1.1.1.1"]).unwrap();
        assert!(t.contains("destination: default"), "no queda ningún camino propio: {t}");
    }

    #[test]
    fn launchd_solo_lo_mantiene_mientras_este_encendida() {
        let p = texto_plist();
        assert!(p.contains("/Library/Application Support/StarSeed VPN/orden/encendida</key><true/>"));
        assert!(p.contains("<string>/Library/PrivilegedHelperTools/app.starseed.os.vpn</string><string>servicio</string>"));
    }
}
