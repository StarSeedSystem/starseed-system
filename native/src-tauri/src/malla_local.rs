// ═══════════════════════════════════════════════════════════════════════════
// malla_local — canal de DATOS entre neuronas por la red local, sin internet (2026-11-07 · MSH1107A).
// ---------------------------------------------------------------------------
// Contrato: architecture/sincronizacion-neuronas.md §2.
//
// El faro (faro.rs + antenas.rs) solo dice «aquí hay una neurona». Esto es lo que faltaba:
// llevar bytes de una neurona a otra de la misma red. Pegamento fino con Tauri; la trama, la
// política de direcciones, el limitador y el buzón son puros y están probados en
// `malla_local_trama.rs`.
//
//   · Oyente TCP en 0.0.0.0:47071 (el puerto del faro + 1), solo en StarSeed OS y en un hilo
//     propio: sigue con la ventana cerrada mientras la app viva (bandeja / servicio de Android).
//     Corta las conexiones que no vengan de la red local, atiende como mucho 8 mensajes a la vez,
//     limita cada IP y lee cada mensaje con tiempo máximo de 3 s. La conexión queda abierta 20 s por
//     si llega otro (INT1222-N); mientras espera no ocupa ninguno de los 8 sitios.
//   · Lo recibido se guarda en un buzón (anillo de 64, 10 min) y se emite a la webview como
//     `malla-local://mensaje` { seq, ip, cuerpo, recibido_ms }. Al arrancar, la web pide lo que
//     llegó antes de escuchar con `malla_local_recibidos(desde)`.
//   · `malla_local_enviar { ip, puerto?, json }` reutiliza la conexión abierta o conecta (2 s),
//     escribe y espera el ACUSE (3 s): devuelve los ms de ida y vuelta. Sin acuse es un error, nunca un «enviado».
//   · `malla_local_estado` dice si escucha, por qué no, y las neuronas oídas por faro con su IP
//     (las de la cuenta con su id; las demás, solo la IP).
//
// SOLO TRANSPORTA. Quién manda y si es auténtico lo decide la capa TS con las firmas de la
// identidad de malla (src/lib/malla/sincronizacion-neuronas*.ts).
// ═══════════════════════════════════════════════════════════════════════════

use crate::malla_local_trama::{self as trama, Buzon, Limitador, Recibido, Reserva};
use serde::Serialize;
use std::net::{Ipv4Addr, Ipv6Addr, SocketAddr, SocketAddrV4, SocketAddrV6, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicU16, AtomicUsize, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

pub const EVENTO_MENSAJE: &str = "malla-local://mensaje";
const CONECTAR_MS: u64 = 2_000;
const LEER_ESCRIBIR_MS: u64 = 3_000;
/// Mensajes que se atienden a la vez.
const MAX_CONEXIONES: usize = 8;
/// Conexiones abiertas a la vez, casi todas en espera. Las que no caben se cierran tras su mensaje, como antes.
const MAX_ABIERTAS: usize = 32;
const BUZON_CAP: usize = 64;
const BUZON_EDAD_MS: u64 = 10 * 60_000;
// Límite por IP: `trama::LIMITE_MENSAJES` cada `trama::LIMITE_VENTANA_MS` (300 / 10 s desde MLT1107A).

// El canal escucha justo al lado del faro: si alguien cambia uno sin el otro, no compila.
const _: () = assert!(trama::PUERTO as u32 == crate::faro::PUERTO as u32 + 1);

struct Estado {
    escuchando: bool,
    motivo: String,
    buzon: Buzon,
    limitador: Limitador,
}

fn estado() -> &'static Mutex<Estado> {
    static E: OnceLock<Mutex<Estado>> = OnceLock::new();
    E.get_or_init(|| {
        Mutex::new(Estado {
            escuchando: false,
            motivo: "El canal local aún no ha arrancado.".into(),
            buzon: Buzon::nuevo(BUZON_CAP),
            limitador: Limitador::nuevo(trama::LIMITE_MENSAJES, trama::LIMITE_VENTANA_MS),
        })
    })
}

fn con_estado<T>(f: impl FnOnce(&mut Estado) -> T) -> T {
    let mut g = match estado().lock() {
        Ok(g) => g,
        Err(envenenado) => envenenado.into_inner(),
    };
    f(&mut g)
}

static PUERTO_ACTIVO: AtomicU16 = AtomicU16::new(0);
static CONEXIONES: AtomicUsize = AtomicUsize::new(0);
static ABIERTAS: AtomicUsize = AtomicUsize::new(0);
static ARRANCADO: AtomicBool = AtomicBool::new(false);

/// Puerto que anuncia el faro en `puerto_servicio` (0 = el canal no escucha ahora).
pub fn puerto_anunciado() -> u16 {
    PUERTO_ACTIVO.load(Ordering::Relaxed)
}

fn ahora_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

// ───────────────────────────── Tipos para la web ─────────────────────────────

#[derive(Serialize, Clone, Debug)]
pub struct MensajeLocal {
    pub seq: u64,
    pub ip: String,
    pub cuerpo: String,
    pub recibido_ms: u64,
}

impl From<Recibido> for MensajeLocal {
    fn from(r: Recibido) -> Self {
        MensajeLocal { seq: r.seq, ip: r.ip, cuerpo: r.cuerpo, recibido_ms: r.recibido_ms }
    }
}

#[derive(Serialize, Clone, Debug)]
pub struct VecinoLocal {
    pub ip: String,
    /// Reconocida como de esta cuenta por la clave de faro.
    pub propia: bool,
    /// Id de neurona si el faro lo dejó comprobar (solo las de la cuenta).
    pub neurona: Option<String>,
    pub tipo: String,
    /// Puerto del canal local al que escribirle.
    pub puerto: u16,
    /// Some(true): su faro anuncia el canal; Some(false): su app es anterior y no lo tiene;
    /// None: no se sabe (faros de otras cuentas o anónimos).
    pub canal: Option<bool>,
    pub visto_hace_s: u64,
}

#[derive(Serialize, Clone, Debug)]
pub struct EstadoMallaLocal {
    pub escuchando: bool,
    pub puerto: u16,
    pub motivo: String,
    pub ultimo_seq: u64,
    pub vecinos: Vec<VecinoLocal>,
    /// Lo que este oyente admite (MLT1107A): la web lo anuncia a las neuronas vinculadas para que
    /// nunca le manden más de lo que su limitador deja pasar. Una app anterior no lo dice.
    pub max_cuerpo: usize,
    pub limite_mensajes: u32,
    pub limite_ventana_ms: u64,
}

#[derive(Serialize, Clone, Debug)]
pub struct EnvioLocal {
    pub ip: String,
    pub puerto: u16,
    /// Ida y vuelta medida: conectar + mensaje + acuse.
    pub ms: u64,
}

// ─────────────────────────────── Oyente ───────────────────────────────

/// Arranca el oyente (una vez por proceso; solo StarSeed OS).
pub fn iniciar(app: &AppHandle) {
    if !crate::nativa::es_starseed_os(app) {
        con_estado(|e| e.motivo = "Este portal no lleva el canal local: vive en StarSeed OS.".into());
        return;
    }
    if ARRANCADO.swap(true, Ordering::SeqCst) {
        return;
    }
    let h = app.clone();
    let _ = std::thread::Builder::new().name("starseed-malla-local".into()).spawn(move || bucle(h));
    // WFA1109A: el mismo canal en IPv6 de enlace local (Wi-Fi Aware) en su propio puerto.
    let h6 = app.clone();
    let _ = std::thread::Builder::new().name("starseed-malla-local-p2p".into()).spawn(move || bucle_p2p(h6));
}

/// (WFA1109A) Oyente en IPv6 `[::]:47073` para los vecinos por Wi-Fi Aware: SOLO atiende direcciones de enlace
/// local (fe80::/10) con ámbito; cualquier otra se corta en `atender`. Mismo protocolo, mismo buzón, mismo limitador.
fn bucle_p2p(app: AppHandle) {
    loop {
        if let Ok(oyente) = TcpListener::bind(SocketAddrV6::new(Ipv6Addr::UNSPECIFIED, trama::PUERTO_P2P, 0, 0)) {
            let mut fallos = 0u32;
            for entrante in oyente.incoming() {
                match entrante {
                    Ok(s) => {
                        fallos = 0;
                        atender(&app, s);
                    }
                    Err(_) => {
                        fallos += 1;
                        if fallos >= 50 {
                            break;
                        }
                        std::thread::sleep(Duration::from_millis(200));
                    }
                }
            }
        }
        // Sin IPv6 en este aparato (o el puerto ocupado) no es un fallo: se vuelve a mirar más tarde.
        std::thread::sleep(Duration::from_secs(60));
    }
}

/// (WFA1109A) Nombre de la interfaz de un índice de ámbito IPv6 (`aware_data0`), o None.
#[cfg(unix)]
pub fn nombre_interfaz(indice: u32) -> Option<String> {
    extern "C" {
        fn if_indextoname(indice: u32, nombre: *mut std::ffi::c_char) -> *mut std::ffi::c_char;
    }
    let mut buf = [0 as std::ffi::c_char; 64];
    // SAFETY: el buffer tiene espacio de sobra para IF_NAMESIZE; la función escribe una cadena terminada en NUL.
    let p = unsafe { if_indextoname(indice, buf.as_mut_ptr()) };
    if p.is_null() {
        return None;
    }
    let c = unsafe { std::ffi::CStr::from_ptr(buf.as_ptr()) };
    c.to_str().ok().map(|t| t.to_string())
}

#[cfg(not(unix))]
pub fn nombre_interfaz(_indice: u32) -> Option<String> {
    None
}

/// (WFA1109A) Índice de una interfaz por su nombre o por su número.
#[cfg(unix)]
pub fn indice_interfaz(ambito: &str) -> Option<u32> {
    if let Ok(n) = ambito.parse::<u32>() {
        return (n != 0).then_some(n);
    }
    extern "C" {
        fn if_nametoindex(nombre: *const std::ffi::c_char) -> u32;
    }
    let c = std::ffi::CString::new(ambito).ok()?;
    // SAFETY: cadena C válida y terminada en NUL.
    let i = unsafe { if_nametoindex(c.as_ptr()) };
    (i != 0).then_some(i)
}

#[cfg(not(unix))]
pub fn indice_interfaz(ambito: &str) -> Option<u32> {
    ambito.parse::<u32>().ok().filter(|n| *n != 0)
}

/// (WFA1109A) Entrega un mensaje llegado por otro transporte local (AWDL) al mismo buzón y eventos que el canal
/// TCP: limitador por etiqueta, buzón, aviso del sistema, timbre de llamada y evento a la web. false si el
/// limitador lo cortó.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn entregar_externo(app: &AppHandle, etiqueta: &str, cuerpo: String) -> bool {
    let ahora = ahora_ms();
    if !con_estado(|e| e.limitador.permitir(etiqueta, ahora)) {
        return false;
    }
    let recibido = con_estado(|e| e.buzon.poner(etiqueta, cuerpo, ahora));
    crate::avisos_mensajes::al_recibir_local(app, etiqueta, &recibido.cuerpo);
    crate::llamada_entrante::al_recibir_local(app, &recibido.cuerpo);
    let _ = app.emit(EVENTO_MENSAJE, MensajeLocal::from(recibido));
    true
}

fn bucle(app: AppHandle) {
    loop {
        match TcpListener::bind(SocketAddrV4::new(Ipv4Addr::UNSPECIFIED, trama::PUERTO)) {
            Ok(oyente) => {
                PUERTO_ACTIVO.store(trama::PUERTO, Ordering::Relaxed);
                con_estado(|e| {
                    e.escuchando = true;
                    e.motivo = format!("Escuchando a otras neuronas de esta red (TCP {}), también sin internet.", trama::PUERTO);
                });
                let mut fallos = 0u32;
                for entrante in oyente.incoming() {
                    match entrante {
                        Ok(s) => {
                            fallos = 0;
                            atender(&app, s);
                        }
                        Err(_) => {
                            fallos += 1;
                            if fallos >= 50 {
                                break; // la red cambió o el sistema se quedó sin descriptores: reabrir
                            }
                            std::thread::sleep(Duration::from_millis(200));
                        }
                    }
                }
                PUERTO_ACTIVO.store(0, Ordering::Relaxed);
                con_estado(|e| {
                    e.escuchando = false;
                    e.motivo = "El canal local se cerró; se reabre en 30 s.".into();
                });
            }
            Err(err) => {
                con_estado(|e| {
                    e.escuchando = false;
                    e.motivo = format!(
                        "No se pudo abrir el puerto TCP {} (¿otra app StarSeed abierta en este aparato?): {err}",
                        trama::PUERTO
                    );
                });
            }
        }
        std::thread::sleep(Duration::from_secs(30));
    }
}

/// Plaza ocupada en un tope: se devuelve sola al soltarse.
struct Plaza(&'static AtomicUsize);

impl Plaza {
    fn tomar(cuenta: &'static AtomicUsize, tope: usize) -> Option<Plaza> {
        let plaza = Plaza(cuenta); // si no cabe, al soltarla se descuenta
        (cuenta.fetch_add(1, Ordering::SeqCst) < tope).then_some(plaza)
    }
}

impl Drop for Plaza {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::SeqCst);
    }
}

fn atender(app: &AppHandle, s: TcpStream) {
    let ip_texto = match s.peer_addr() {
        Ok(SocketAddr::V4(a)) => {
            // Solo la red local: una conexión desde internet (un puerto reenviado en el router) se corta.
            if trama::ip_local(&a.ip().to_string()).is_none() {
                return;
            }
            a.ip().to_string()
        }
        // (WFA1109A) Wi-Fi Aware: IPv6 de enlace local con su ámbito, nunca una global.
        Ok(SocketAddr::V6(a)) => {
            let ambito = nombre_interfaz(a.scope_id()).unwrap_or_else(|| a.scope_id().to_string());
            let t = format!("{}%{}", a.ip(), ambito);
            if trama::ip_p2p(&t).is_none() {
                return;
            }
            t
        }
        _ => return,
    };
    let Some(plaza) = Plaza::tomar(&CONEXIONES, MAX_CONEXIONES) else { return };
    let h = app.clone();
    // Si el hilo no llega a arrancar, el cierre (con la plaza dentro) se suelta y la devuelve.
    let _ = std::thread::Builder::new().name("starseed-malla-local-conexion".into()).spawn(move || {
        conversar(s, &ip_texto, plaza, Duration::from_millis(trama::INACTIVA_MS), |recibido| {
            // (NOT1108A) Un mensaje de neurona que la web no apunte a tiempo (sin WebView o con su JS parado)
            // lo avisa la app por el sistema (avisos_mensajes.rs).
            crate::avisos_mensajes::al_recibir_local(&h, &ip_texto, &recibido.cuerpo);
            // (LLA1108F) El «timbre» de una llamada entrante hace sonar la llamada nativa aunque la web no esté.
            crate::llamada_entrante::al_recibir_local(&h, &recibido.cuerpo);
            let _ = h.emit(EVENTO_MENSAJE, MensajeLocal::from(recibido));
        });
    });
}

/// Atiende los mensajes de una conexión, uno tras otro, hasta que la otra neurona la cierra o calla `inactiva`.
fn conversar(mut s: TcpStream, ip: &str, plaza: Plaza, inactiva: Duration, avisar: impl Fn(Recibido)) {
    let lectura = Some(Duration::from_millis(LEER_ESCRIBIR_MS));
    let _ = s.set_nodelay(true);
    let _ = s.set_write_timeout(lectura);
    let mut plaza = plaza;
    let mut abierta: Option<Plaza> = None;
    loop {
        let _ = s.set_read_timeout(lectura);
        let ahora = ahora_ms();
        if !con_estado(|e| e.limitador.permitir(ip, ahora)) {
            return;
        }
        let Ok(cuerpo) = trama::leer_mensaje(&mut s) else { return };
        let recibido = con_estado(|e| e.buzon.poner(ip, cuerpo, ahora));
        abierta = abierta.or_else(|| Plaza::tomar(&ABIERTAS, MAX_ABIERTAS));
        let sigue = trama::acusar(&mut s, abierta.is_some()).is_ok() && abierta.is_some();
        avisar(recibido);
        drop(plaza); // esperar no ocupa el sitio de quien sí tiene algo que decir
        let _ = s.set_read_timeout(Some(inactiva));
        if !sigue || !matches!(s.peek(&mut [0u8; 1]), Ok(1)) {
            return;
        }
        plaza = match Plaza::tomar(&CONEXIONES, MAX_CONEXIONES) {
            Some(p) => p,
            None => return,
        };
    }
}

// ─────────────────────────────── Envío ───────────────────────────────

#[cfg(target_os = "macos")]
fn enviar_awdl(direccion: &str, json: &str) -> Result<u64, String> {
    crate::awdl_macos::enviar(direccion, json)
}

#[cfg(not(target_os = "macos"))]
fn enviar_awdl(_direccion: &str, _json: &str) -> Result<u64, String> {
    Err("AWDL solo existe entre Mac (macOS 10.15+): Android usa Wi-Fi Aware o Wi-Fi Direct.".into())
}

/// Envía un JSON a otra neurona de la red local y espera su acuse. Devuelve los ms de ida y vuelta.
pub fn enviar(ip: &str, puerto: u16, json: &str) -> Result<u64, String> {
    // (WFA1109A) Wi-Fi P2P: un vecino Apple por AWDL (`awdl:<huella>`) o por Wi-Fi Aware (IPv6 de enlace local).
    if trama::direccion_awdl(ip).is_some() {
        trama::validar_cuerpo(json).map_err(|e| format!("No se envía: {e}."))?;
        return enviar_awdl(&ip.trim().to_ascii_lowercase(), json);
    }
    let destino = if let Some(d) = trama::ip_p2p(ip) {
        let scope = indice_interfaz(&d.ambito).ok_or_else(|| format!("La interfaz «{}» no existe en este aparato.", d.ambito))?;
        // El canal IPv6 de enlace local tiene su propio puerto (el IPv4 ya ocupa el 47071).
        let _ = puerto;
        SocketAddr::V6(SocketAddrV6::new(d.ip, trama::PUERTO_P2P, 0, scope))
    } else {
        let ip4 = trama::ip_local(ip).ok_or_else(|| {
            format!("«{ip}» no es una dirección de esta red local: el canal local solo habla con neuronas de la misma red.")
        })?;
        if !trama::puerto_valido(puerto) {
            return Err(format!("El puerto {puerto} no vale para el canal local."));
        }
        SocketAddr::V4(SocketAddrV4::new(ip4, puerto))
    };
    trama::validar_cuerpo(json).map_err(|e| format!("No se envía: {e}."))?;
    enviar_tcp(destino, json)
}

/// Conexiones con otras neuronas que siguen abiertas para el siguiente mensaje.
fn con_reserva<T>(f: impl FnOnce(&mut Reserva<TcpStream>) -> T) -> T {
    static R: OnceLock<Mutex<Reserva<TcpStream>>> = OnceLock::new();
    let mut g = match R.get_or_init(Default::default).lock() {
        Ok(g) => g,
        Err(envenenado) => envenenado.into_inner(),
    };
    f(&mut g)
}

fn enviar_tcp(destino: SocketAddr, json: &str) -> Result<u64, String> {
    let inicio = Instant::now();
    let hablar = |mut s: TcpStream| -> Result<u64, trama::ErrorTrama> {
        let r = trama::enviar_y_esperar(&mut s, json);
        match &r {
            Ok(true) => con_reserva(|x| x.dejar(destino, s, ahora_ms())),
            Err(trama::ErrorTrama::TiempoAgotado) => con_reserva(|x| x.olvidar(&destino)),
            _ => {}
        }
        r.map(|_| inicio.elapsed().as_millis() as u64)
    };
    if let Some(s) = con_reserva(|x| x.tomar(&destino, ahora_ms())) {
        match hablar(s) {
            Err(e) if e.conexion_rota() => {} // la cerró mientras no se usaba: con una nueva
            r => return r.map_err(|e| format!("{destino}: {e}")),
        }
    }
    let s = TcpStream::connect_timeout(&destino, Duration::from_millis(CONECTAR_MS)).map_err(|e| {
        format!("No se pudo conectar con {destino}: {e} (¿tiene la app nativa abierta o en segundo plano?)")
    })?;
    let _ = s.set_nodelay(true);
    let _ = s.set_read_timeout(Some(Duration::from_millis(LEER_ESCRIBIR_MS)));
    let _ = s.set_write_timeout(Some(Duration::from_millis(LEER_ESCRIBIR_MS)));
    hablar(s).map_err(|e| format!("{destino}: {e}"))
}

fn vecinos_locales() -> Vec<VecinoLocal> {
    let Some(g) = crate::antenas::Guardian::actual() else { return Vec::new() };
    let mut v: Vec<VecinoLocal> = g
        .estado()
        .vecinos
        .into_iter()
        .map(|x| VecinoLocal {
            puerto: if trama::puerto_valido(x.puerto_servicio) { x.puerto_servicio } else { trama::PUERTO },
            canal: Some(x.puerto_servicio != 0),
            ip: x.ip,
            propia: x.propia,
            neurona: x.neurona,
            tipo: x.tipo,
            visto_hace_s: x.visto_hace_s,
        })
        .collect();
    // (WFA1109A) Los Mac vistos por AWDL: dirección virtual `awdl:<huella>`, con canal (hablan este mismo protocolo).
    #[cfg(target_os = "macos")]
    for (ip, visto_hace_s) in crate::awdl_macos::vecinos() {
        v.push(VecinoLocal { ip, propia: false, neurona: None, tipo: "desconocido".into(), puerto: trama::PUERTO, canal: Some(true), visto_hace_s });
    }
    for (ip, visto_hace_s) in g.otras_cercanas() {
        if v.iter().any(|x| x.ip == ip) {
            continue;
        }
        v.push(VecinoLocal {
            ip,
            propia: false,
            neurona: None,
            tipo: "desconocido".into(),
            puerto: trama::PUERTO,
            canal: None,
            visto_hace_s,
        });
    }
    v
}

// ─────────────────────────────── Comandos ───────────────────────────────

#[tauri::command]
pub async fn malla_local_enviar(ip: String, puerto: Option<u16>, json: String) -> Result<EnvioLocal, String> {
    let puerto = puerto.unwrap_or(trama::PUERTO);
    tauri::async_runtime::spawn_blocking(move || enviar(&ip, puerto, &json).map(|ms| EnvioLocal { ip, puerto, ms }))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn malla_local_estado() -> EstadoMallaLocal {
    let (escuchando, motivo, ultimo_seq) = con_estado(|e| (e.escuchando, e.motivo.clone(), e.buzon.ultimo()));
    EstadoMallaLocal {
        escuchando,
        puerto: if escuchando { trama::PUERTO } else { 0 },
        motivo,
        ultimo_seq,
        vecinos: vecinos_locales(),
        max_cuerpo: trama::MAX_CUERPO,
        limite_mensajes: trama::LIMITE_MENSAJES,
        limite_ventana_ms: trama::LIMITE_VENTANA_MS,
    }
}

/// Lo recibido después de `desde` (la web lo pide al arrancar: nada se pierde por llegar antes).
#[tauri::command]
pub fn malla_local_recibidos(desde: u64) -> Vec<MensajeLocal> {
    let ahora = ahora_ms();
    con_estado(|e| e.buzon.desde(desde, ahora, BUZON_EDAD_MS)).into_iter().map(MensajeLocal::from).collect()
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use std::sync::mpsc;

    /// Oyente de una sola dirección que cuenta las conexiones y devuelve lo recibido.
    fn oyente(inactiva: Duration) -> (SocketAddr, mpsc::Receiver<(usize, String)>) {
        let o = TcpListener::bind("127.0.0.1:0").unwrap();
        let dir = o.local_addr().unwrap();
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || {
            for (i, s) in o.incoming().enumerate() {
                let tx = tx.clone();
                let plaza = Plaza::tomar(&CONEXIONES, MAX_CONEXIONES).unwrap();
                std::thread::spawn(move || {
                    conversar(s.unwrap(), &format!("prueba-{}", dir.port()), plaza, inactiva, move |r| {
                        let _ = tx.send((i, r.cuerpo));
                    })
                });
            }
        });
        (dir, rx)
    }

    #[test]
    fn varios_mensajes_van_por_la_misma_conexion_y_en_orden() {
        let (dir, rx) = oyente(Duration::from_secs(5));
        for i in 0..20 {
            enviar_tcp(dir, &format!("{{\"i\":{i}}}")).unwrap();
        }
        let todo: Vec<_> = rx.iter().take(20).collect();
        assert!(todo.iter().all(|(c, _)| *c == 0), "una sola conexión");
        assert_eq!(todo.iter().map(|(_, t)| t.clone()).collect::<Vec<_>>(), (0..20).map(|i| format!("{{\"i\":{i}}}")).collect::<Vec<_>>());
    }

    #[test]
    fn si_la_otra_la_cerro_se_abre_otra_sin_perder_ni_repetir() {
        let (dir, rx) = oyente(Duration::from_millis(60));
        enviar_tcp(dir, "{\"i\":0}").unwrap();
        std::thread::sleep(Duration::from_millis(250));
        enviar_tcp(dir, "{\"i\":1}").unwrap();
        assert_eq!(rx.recv_timeout(Duration::from_secs(2)).unwrap(), (0, "{\"i\":0}".into()));
        assert_eq!(rx.recv_timeout(Duration::from_secs(2)).unwrap(), (1, "{\"i\":1}".into()));
        assert!(rx.recv_timeout(Duration::from_millis(200)).is_err());
    }

    #[test]
    fn con_una_app_anterior_va_una_conexion_por_mensaje() {
        let o = TcpListener::bind("127.0.0.1:0").unwrap();
        let dir = o.local_addr().unwrap();
        let antigua = std::thread::spawn(move || {
            (0..3)
                .map(|_| {
                    let (mut s, _) = o.accept().unwrap();
                    let c = trama::leer_mensaje(&mut s).unwrap();
                    trama::acusar(&mut s, false).unwrap();
                    c
                })
                .collect::<Vec<_>>()
        });
        for i in 0..3 {
            enviar_tcp(dir, &format!("{{\"i\":{i}}}")).unwrap();
        }
        assert_eq!(antigua.join().unwrap(), ["{\"i\":0}", "{\"i\":1}", "{\"i\":2}"]);
    }
}
