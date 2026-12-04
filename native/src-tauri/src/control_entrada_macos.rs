//! (CTL1117M) Control entre mis neuronas · el Mac como aparato CONTROLADO: la ENTRADA (ratón y teclado con enigo) y lo
//! común de los comandos de capacidades, ajustes y estado. Solo macOS; la decisión pura vive en
//! `control_entrada_macos_logica.rs` y el contrato de los comandos en `control-fase23-costuras.md` (seams 1 y 2).
//!
//! · `control_entrada` comprueba en Rust, ANTES de inyectar nada: sobre firmado por un controlador que la persona aceptó en
//!   el diálogo nativo de ESTE Mac (`control_aceptados_escritorio`), el mismo controlador que abrió la sesión (y que la apertura
//!   verificó), sesión viva con indicador y nivel `controlar`, y el límite de 60 por segundo (`control_entrada_logica`).
//! · Después: pantalla no bloqueada, `alcance` (S2: `total` por defecto) y el permiso de «Accesibilidad» ya dado por la
//!   persona. Nada de aquí pide, concede ni contesta un permiso del sistema: `AXIsProcessTrusted` solo MIRA, y enigo se abre
//!   con `open_prompt_to_get_permissions = false`.
//! · Los eventos propios se marcan (`Propias`) para que la pausa local no los tome por una mano (`mano_real`).
//! · Nada se anota por orden ni por fotograma, y nunca contenido (ni texto escrito ni coordenadas).

use crate::control_entrada_logica as l;
use crate::control_entrada_macos_logica as m;
use crate::control_pausa_local_logica as pl;
use enigo::{Axis, Button, Coordinate, Direction, Enigo, Key, Keyboard, Mouse, Settings};
use objc2::msg_send;
use objc2::runtime::{AnyClass, AnyObject};
use serde_json::{json, Value};
use std::ffi::c_void;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::Duration;
use tauri::AppHandle;

/// Marca (`EVENT_SOURCE_USER_DATA`) que enigo pone en TODO evento que inyecta: «SSct».
const MARCA_EVENTO: i64 = 0x5353_6374;

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
    fn AXIsProcessTrusted() -> u8;
}

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGPreflightScreenCaptureAccess() -> u8;
    fn CGEventSourceSecondsSinceLastEventType(estado: i32, tipo: u32) -> f64;
    fn CGEventCreate(fuente: *const c_void) -> *mut c_void;
    fn CGEventGetLocation(e: *mut c_void) -> Punto;
    fn CGEventTapCreate(tap: i32, place: i32, options: i32, eventsOfInterest: u64, callback: *const c_void, userInfo: *mut c_void) -> *mut c_void;
    fn CGEventTapEnable(tap: *mut c_void, enable: u8);
    fn CFMachPortCreateRunLoopSource(allocator: *const c_void, port: *mut c_void, order: i32) -> *mut c_void;
    fn CFRunLoopAddSource(rl: *mut c_void, source: *mut c_void, mode: *const c_void);
    fn CFRunLoopGetCurrent() -> *mut c_void;
    fn CFRunLoopRunInMode(mode: *const c_void, seconds: f64, returnAfterSourceHandled: u8) -> i32;
    fn CGEventGetIntegerValueField(event: *mut c_void, field: i32) -> i64;
    fn CGEventGetType(event: *mut c_void) -> u32;
    fn CGEventGetFlags(event: *mut c_void) -> u64;
}

#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    fn CFRelease(r: *const c_void);
    fn CFRetain(r: *const c_void);
}

const K_CG_EVENT_TAP_LOCATION_HID: i32 = 0;
const K_CG_EVENT_TAP_PLACEMENT_HEAD: i32 = 0;
const K_CG_EVENT_TAP_OPTION_DEFAULT: i32 = 0;
const K_CG_EVENT_TAP_OPTION_LISTEN_ONLY: i32 = 1 << 0;
const K_CG_HEADLESS_EVENT_TAP: i32 = 1 << 1;
const K_CG_EVENT_MASK_FOR_ALL_EVENTS: u64 = 0xFFFFFFFFFFFFFFFF;
const K_CF_RUN_LOOP_DEFAULT_MODE: *const c_void = 0x7FFF_FFFF_FFFF_FFF0 as *const c_void;
const K_CG_EVENT_SOURCE_USER_DATA: i32 = 24;

/// Evento capturado por el event tap para decisión de pausa.
#[derive(Debug, Clone, Copy)]
struct EventoCapturado {
    clase: m::Clase,
    tipo: u32,
    hace_ms: u64,
    user_data: i64,
    source_id: u64,
    app_frontal: Option<String>,
    timestamp_mono: u64,
}

static EVENTOS_CAPTURADOS: OnceLock<Mutex<Vec<EventoCapturado>>> = OnceLock::new();
static EVENT_TAP_ACTIVO: OnceLock<Mutex<bool>> = OnceLock::new();

/// Callback del event tap: recibe eventos del sistema y los almacena para análisis.
/// Se ejecuta en el hilo del runloop (main thread).
extern "C" fn event_tap_callback(
    _proxy: *mut c_void,
    _tipo: i32,
    event: *mut c_void,
    _user_info: *mut c_void,
) -> *mut c_void {
    if event.is_null() {
        return std::ptr::null_mut();
    }
    unsafe {
        let tipo = CGEventGetType(event);
        let user_data = CGEventGetIntegerValueField(event, K_CG_EVENT_SOURCE_USER_DATA);
        let flags = CGEventGetFlags(event);

        let clase = match tipo {
            1 | 2 | 3 | 4 | 25 | 26 => m::Clase::Boton,      // clics
            5 | 6 | 7 | 27 => m::Clase::Raton,                 // movimiento
            22 => m::Clase::Rueda,                             // scroll
            10 | 11 | 12 | 14 => m::Clase::Tecla,              // teclas
            _ => return event, // no nos interesa
        };

        let ahora = ahora();
        let app_frontal = app_al_frente();

        let ev = EventoCapturado {
            clase,
            tipo,
            hace_ms: 0, // se calcula al leer
            user_data,
            source_id: 0,
            app_frontal,
            timestamp_mono: ahora,
        };

        if let Ok(mut eventos) = EVENTOS_CAPTURADOS.get_or_init(|| Mutex::new(Vec::new())).lock() {
            eventos.push(ev);
            // Mantener solo los últimos 200 eventos (ventana ~5s a 40Hz)
            if eventos.len() > 200 {
                let drenar = eventos.len() - 200;
                eventos.drain(0..drenar);
            }
        }
    }
    event // pasamos el evento sin modificarlo (listen-only)
}

/// Inicia el event tap para capturar entrada local. Debe llamarse desde el hilo principal.
pub fn iniciar_event_tap() -> bool {
    let mut activo = EVENT_TAP_ACTIVO.get_or_init(|| Mutex::new(false)).lock().unwrap_or_else(|e| e.into_inner());
    if *activo {
        return true;
    }
    unsafe {
        let tap = CGEventTapCreate(
            K_CG_EVENT_TAP_LOCATION_HID,
            K_CG_EVENT_TAP_PLACEMENT_HEAD,
            K_CG_EVENT_TAP_OPTION_LISTEN_ONLY,
            K_CG_EVENT_MASK_FOR_ALL_EVENTS,
            event_tap_callback as *const c_void,
            std::ptr::null_mut(),
        );
        if tap.is_null() {
            return false;
        }
        let rl_source = CFMachPortCreateRunLoopSource(std::ptr::null(), tap, 0);
        if rl_source.is_null() {
            CFRelease(tap as *const c_void);
            return false;
        }
        let rl = CFRunLoopGetCurrent();
        CFRunLoopAddSource(rl, rl_source, K_CF_RUN_LOOP_DEFAULT_MODE);
        CGEventTapEnable(tap, 1);
        CFRelease(rl_source as *const c_void);
        *activo = true;
        true
    }
}

/// Detiene el event tap.
pub fn detener_event_tap() {
    let mut activo = EVENT_TAP_ACTIVO.get_or_init(|| Mutex::new(false)).lock().unwrap_or_else(|e| e.into_inner());
    if !*activo {
        return;
    }
    // El tap se limpia solo al terminar el proceso; aquí solo marcamos inactivo.
    *activo = false;
    if let Ok(mut eventos) = EVENTOS_CAPTURADOS.get_or_init(|| Mutex::new(Vec::new())).lock() {
        eventos.clear();
    }
}

#[repr(C)]
#[derive(Clone, Copy)]
struct Punto {
    x: f64,
    y: f64,
}

// ─────────────────────────── Lo que el sistema dice (solo se MIRA) ───────────────────────────

/// ¿La persona dio «Accesibilidad» a StarSeed en este Mac? No abre ningún diálogo.
pub fn accesibilidad_ok() -> bool {
    unsafe { AXIsProcessTrusted() != 0 }
}

/// ¿La persona dio «Grabación de pantalla»? No abre ningún diálogo (`CGPreflightScreenCaptureAccess`, no `Request`).
pub fn grabacion_ok() -> bool {
    unsafe { CGPreflightScreenCaptureAccess() != 0 }
}

pub fn bloqueada() -> bool {
    crate::prestamo_ventana::sistema::pantalla_bloqueada()
}

fn entrada_segura() -> bool {
    crate::prestamo_ventana::sistema::entrada_segura()
}

/// El paquete de la app que está al frente (`NSWorkspace.frontmostApplication.bundleIdentifier`).
fn app_al_frente() -> Option<String> {
    unsafe {
        let clase = AnyClass::get(c"NSWorkspace")?;
        let ws: *mut AnyObject = msg_send![clase, sharedWorkspace];
        if ws.is_null() {
            return None;
        }
        let app: *mut AnyObject = msg_send![ws, frontmostApplication];
        if app.is_null() {
            return None;
        }
        let id: *mut AnyObject = msg_send![app, bundleIdentifier];
        if id.is_null() {
            return None;
        }
        let ns = &*(id as *const objc2_foundation::NSString);
        Some(ns.to_string())
    }
}

/// El alcance de ESTE Mac (`control-ajustes.json`, junto a `indicador` y `ver_toques`). Falta → `total`.
pub fn alcance(app: &AppHandle) -> m::Alcance {
    crate::control_ajustes::alcance_de_app(app)
}

// ─────────────────────────── Estado de la inyección ───────────────────────────

struct Mundo {
    enigo: Option<Enigo>,
    manos: std::collections::HashMap<String, m::Mano>,
    propias: m::Propias,
    /// Dónde dejamos el puntero (puntos), para saber si una mano lo apartó.
    dejado: Option<(f64, f64)>,
    descontadas: u64,
    pausas_de_mano: u64,
}

fn mundo() -> MutexGuard<'static, Mundo> {
    static M: OnceLock<Mutex<Mundo>> = OnceLock::new();
    M.get_or_init(|| Mutex::new(Mundo { enigo: None, manos: std::collections::HashMap::new(), propias: m::Propias::default(), dejado: None, descontadas: 0, pausas_de_mano: 0 }))
        .lock()
        .unwrap_or_else(|e| e.into_inner())
}

static INICIO_ANOTADO: AtomicU64 = AtomicU64::new(0);

fn abrir_enigo() -> Result<Enigo, &'static str> {
    // `open_prompt_to_get_permissions: false`: si faltara el permiso, enigo falla; NUNCA abre el aviso del sistema.
    let ajustes = Settings { open_prompt_to_get_permissions: false, event_source_user_data: Some(MARCA_EVENTO), release_keys_when_dropped: true, ..Settings::default() };
    Enigo::new(&ajustes).map_err(|_| "sin-servicio")
}

fn ahora() -> u64 {
    crate::control_neuronas::mono_k()
}

/// Lo que se hace con el mundo ya abierto: marca antes y después de cada evento propio.
fn inyectar(w: &mut Mundo, clase: m::Clase, f: impl FnOnce(&mut Enigo) -> Result<(), enigo::InputError>) -> Result<(), &'static str> {
    w.propias.marcar(clase, ahora());
    let r = f(w.enigo.as_mut().ok_or("sin-servicio")?);
    w.propias.marcar(clase, ahora());
    r.map_err(|_| "sin-servicio")
}

fn aplicar(w: &mut Mundo, a: &m::Accion, ancho: f64, alto: f64) -> Result<(), &'static str> {
    use m::Accion::*;
    match a {
        Mover(x, y) => {
            let (px, py) = ((x * (ancho - 1.0)).round(), (y * (alto - 1.0)).round());
            inyectar(w, m::Clase::Raton, |e| e.move_mouse(px as i32, py as i32, Coordinate::Abs))?;
            w.dejado = Some((px, py));
        }
        Pulsar => inyectar(w, m::Clase::Boton, |e| e.button(Button::Left, Direction::Press))?,
        Soltar => inyectar(w, m::Clase::Boton, |e| e.button(Button::Left, Direction::Release))?,
        ClicIzq => inyectar(w, m::Clase::Boton, |e| e.button(Button::Left, Direction::Click))?,
        ClicDer => inyectar(w, m::Clase::Boton, |e| e.button(Button::Right, Direction::Click))?,
        Rueda { v, h } => {
            if *v != 0 {
                inyectar(w, m::Clase::Rueda, |e| e.scroll(*v, Axis::Vertical))?;
            }
            if *h != 0 {
                inyectar(w, m::Clase::Rueda, |e| e.scroll(*h, Axis::Horizontal))?;
            }
        }
    }
    Ok(())
}

fn tecla(w: &mut Mundo, t: m::TeclaMac) -> Result<(), &'static str> {
    use m::TeclaMac::*;
    match t {
        Recientes => inyectar(w, m::Clase::Tecla, |e| e.key(Key::MissionControl, Direction::Click)),
        VolumenSubir => inyectar(w, m::Clase::Tecla, |e| e.key(Key::VolumeUp, Direction::Click)),
        VolumenBajar => inyectar(w, m::Clase::Tecla, |e| e.key(Key::VolumeDown, Direction::Click)),
        Silencio => inyectar(w, m::Clase::Tecla, |e| e.key(Key::VolumeMute, Direction::Click)),
        // ⌃⌘Q: bloquear la pantalla. Se sueltan siempre las dos modificadoras aunque la «q» falle.
        Bloquear => {
            inyectar(w, m::Clase::Tecla, |e| e.key(Key::Control, Direction::Press))?;
            let r = inyectar(w, m::Clase::Tecla, |e| e.key(Key::Meta, Direction::Press)).and_then(|_| inyectar(w, m::Clase::Tecla, |e| e.key(Key::Unicode('q'), Direction::Click)));
            let _ = inyectar(w, m::Clase::Tecla, |e| e.key(Key::Meta, Direction::Release));
            let _ = inyectar(w, m::Clase::Tecla, |e| e.key(Key::Control, Direction::Release));
            r
        }
    }
}

fn texto(w: &mut Mundo, t: &str) -> Result<(), &'static str> {
    for p in m::partir_texto(t) {
        match p {
            m::ParteTexto::Texto(s) => inyectar(w, m::Clase::Tecla, |e| e.text(&s))?,
            m::ParteTexto::Intro => inyectar(w, m::Clase::Tecla, |e| e.key(Key::Return, Direction::Click))?,
            m::ParteTexto::Tabulador => inyectar(w, m::Clase::Tecla, |e| e.key(Key::Tab, Direction::Click))?,
            m::ParteTexto::Borrar => inyectar(w, m::Clase::Tecla, |e| e.key(Key::Backspace, Direction::Click))?,
            m::ParteTexto::Escape => inyectar(w, m::Clase::Tecla, |e| e.key(Key::Escape, Direction::Click))?,
        }
    }
    Ok(())
}

/// Suelta lo que hubiera pulsado una sesión concreta sin afectar al resto. Nunca falla hacia fuera.
pub fn soltar_sesion(sesion: &str) {
    let mut w = mundo();
    let Some(mut mano) = w.manos.remove(sesion) else { return };
    let acciones = mano.soltar_todo();
    if w.enigo.is_some() {
        for a in &acciones {
            let _ = aplicar(&mut w, a, 1.0, 1.0);
        }
    }
    if w.manos.is_empty() {
        w.dejado = None;
    }
}

/// Suelta lo que hubiera pulsado (pausa, parada, cambio de modo). Nunca falla hacia fuera.
pub fn soltar_todo() {
    let mut w = mundo();
    let mut acciones = Vec::new();
    for mano in w.manos.values_mut() {
        acciones.extend(mano.soltar_todo());
    }
    w.manos.clear();
    if w.enigo.is_some() {
        for a in &acciones {
            let _ = aplicar(&mut w, a, 1.0, 1.0);
        }
    }
    w.dejado = None;
}

// ─────────────────────────── control_entrada ───────────────────────────

fn rechazo(m: l::Motivo) -> Value {
    json!({ "ok": false, "motivo": m.codigo() })
}

fn vistos() -> MutexGuard<'static, l::Vistos> {
    static V: OnceLock<Mutex<l::Vistos>> = OnceLock::new();
    V.get_or_init(|| Mutex::new(l::Vistos::default())).lock().unwrap_or_else(|e| e.into_inner())
}

pub fn contadores() -> MutexGuard<'static, Option<l::Contadores>> {
    static C: OnceLock<Mutex<Option<l::Contadores>>> = OnceLock::new();
    C.get_or_init(|| Mutex::new(None)).lock().unwrap_or_else(|e| e.into_inner())
}

fn anotar_resultado(app: &AppHandle, sesion: &str, r: Result<(), l::Motivo>) {
    let mut c = contadores();
    if c.as_ref().is_none_or(|c| !sesion.starts_with(&c.sesion)) {
        crate::ble::nota(None, "control-entrada", &m::linea_inicio_entrada(sesion, alcance(app)));
        *c = Some(l::Contadores::nueva(sesion));
    }
    if let Some(c) = c.as_mut() {
        c.anotar(r);
    }
}

/// Seam 1 en macOS. Todo lo que puede decir que no lo dice ANTES de tocar el sistema.
pub fn entrada(app: &AppHandle, sesion: &str, sobre: &Value) -> Value {
    use crate::control_neuronas::{puerta_sesion, ModoPuerta};
    let Ok(nivel) = puerta_sesion(app, sesion, ModoPuerta::Lectura) else { return rechazo(l::Motivo::Sesion) };
    let aceptados = crate::control_aceptados_escritorio::leer(app);
    let ahora_ms = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0);
    let v = l::verificar_sobre(sobre, &aceptados, sesion, &nivel, ahora_ms, &mut vistos());
    // La orden la firma el MISMO controlador que abrió la sesión, y esa apertura se verificó aquí (no solo la página).
    let v = v.and_then(|o| {
        if crate::control_neuronas::de_de_sesion(sesion).as_deref() == Some(o.de.as_str()) && crate::control_aceptados_escritorio::sesion_verificada(&o.de) {
            Ok(o)
        } else {
            Err((l::Motivo::NoAutorizado, "otro-controlador"))
        }
    });
    let orden = match v {
        Ok(o) => o,
        Err((mo, _)) => {
            anotar_resultado(app, sesion, Err(mo));
            return rechazo(mo);
        }
    };
    if let Err(mo) = puerta_sesion(app, sesion, ModoPuerta::Orden) {
        let mo = if mo == "pausa-local" { l::Motivo::PausaLocal } else { l::Motivo::Sesion };
        anotar_resultado(app, sesion, Err(mo));
        return rechazo(mo);
    }
    match ejecutar(app, sesion, &orden) {
        Ok(()) => {
            anotar_resultado(app, sesion, Ok(()));
            json!({ "ok": true })
        }
        Err((mo, falta)) => {
            anotar_resultado(app, sesion, Err(mo));
            let mut o = json!({ "ok": false, "motivo": mo.codigo() });
            if let Some(f) = falta {
                o["falta"] = json!([f]);
            }
            o
        }
    }
}

fn ejecutar(app: &AppHandle, sesion: &str, o: &l::OrdenEntrada) -> Result<(), (l::Motivo, Option<&'static str>)> {
    // Un Mac bloqueado no recibe nada, en ningún alcance.
    if bloqueada() {
        return Err((l::Motivo::ReglaG, None));
    }
    // CTL1117M (dirección): con un diálogo de consentimiento de esta app abierto, nada entra, tampoco con alcance `total`:
    // ningún clic ni tecla remotos contestan el «Sí» del interruptor ni el de aceptar a otro controlador.
    if crate::acceso_equipo::dialogo_abierto() {
        return Err((l::Motivo::ReglaG, None));
    }
    if !accesibilidad_ok() {
        return Err((l::Motivo::SinServicio, Some(m::FALTA_ACCESIBILIDAD)));
    }
    let es_texto = o.nombre == "texto";
    if let Err(_porque) = m::permite(alcance(app), app_al_frente().as_deref(), entrada_segura(), es_texto) {
        return Err((l::Motivo::ReglaG, None));
    }
    let mut w = mundo();
    if w.enigo.is_none() {
        w.enigo = Some(abrir_enigo().map_err(|_| (l::Motivo::SinServicio, Some(m::FALTA_ACCESIBILIDAD)))?);
    }
    let (ancho, alto) = w.enigo.as_ref().and_then(|e| e.main_display().ok()).map(|(a, b)| (f64::from(a), f64::from(b))).unwrap_or((0.0, 0.0));
    if ancho < 2.0 || alto < 2.0 {
        return Err((l::Motivo::SinServicio, None));
    }
    let r = match o.nombre.as_str() {
        "gesto" => {
            let g = m::leer_gesto(&o.args).ok_or((l::Motivo::SinServicio, None))?;
            if w.manos.len() > 16 && !w.manos.contains_key(sesion) {
                w.manos.retain(|_, m| m.hay_dedo());
            }
            let acciones = w.manos.entry(sesion.to_string()).or_default().avanzar(&g, ancho, alto);
            let mut r = Ok(());
            for a in &acciones {
                r = aplicar(&mut w, a, ancho, alto);
                if r.is_err() {
                    break;
                }
            }
            r
        }
        "tecla" => {
            let t = o.args.get("cual").and_then(|c| c.as_str()).and_then(m::tecla_de).ok_or((l::Motivo::SinServicio, None))?;
            tecla(&mut w, t)
        }
        "texto" => texto(&mut w, o.args.get("texto").and_then(|t| t.as_str()).unwrap_or("")),
        // Volumen y brillo por nivel no se prometen en un Mac (ver `capacidades_mac`): se dice la verdad.
        _ => return Err((l::Motivo::SinServicio, None)),
    };
    r.map_err(|_| (l::Motivo::SinServicio, None))
}

// ─────────────────────────── Pausa local: descontar lo propio ───────────────────────────

/// Los últimos eventos del sistema por clase, hace cuántos ms.
fn hace_ms_por_clase() -> [Option<u64>; 4] {
    let mut salida = [None; 4];
    for c in m::CLASES {
        let mut mejor: Option<f64> = None;
        for t in m::tipos_de(c) {
            // kCGEventSourceStateHIDSystemState = 1.
            let s = unsafe { CGEventSourceSecondsSinceLastEventType(1, *t) };
            if s.is_finite() && s >= 0.0 {
                mejor = Some(mejor.map_or(s, |x: f64| x.min(s)));
            }
        }
        salida[c as usize] = mejor.map(|s| (s * 1000.0) as u64);
    }
    salida
}

fn puntero_actual() -> Option<(f64, f64)> {
    unsafe {
        let e = CGEventCreate(std::ptr::null());
        if e.is_null() {
            return None;
        }
        let p = CGEventGetLocation(e);
        CFRelease(e as *const c_void);
        Some((p.x, p.y))
    }
}

/// Convierte los eventos capturados por el event tap al formato de la lógica pura.
fn eventos_capturados_a_puros(ahora_ms: u64) -> Vec<pl::EventoSistema> {
    let mut eventos = Vec::new();
    if let Ok(capturados) = EVENTOS_CAPTURADOS.get_or_init(|| Mutex::new(Vec::new())).lock() {
        for ev in capturados.iter() {
            let hace_ms = ahora_ms.saturating_sub(ev.timestamp_mono);
            if hace_ms <= pl::RECIENTE_MS {
                eventos.push(pl::EventoSistema {
                    clase: ev.clase,
                    tipo: ev.tipo,
                    hace_ms,
                    user_data: ev.user_data,
                    source_id: ev.source_id,
                    app_frontal: ev.app_frontal.clone(),
                });
            }
        }
    }
    eventos
}

/// ¿Hubo una MANO en el teclado o el ratón? Devuelve el instante (ms monótonos) del evento que no es nuestro.
/// Usa el event tap para detectar eventos propios (marcados con SSct), eventos sintéticos del sistema
/// (Mission Control, Spaces) y solo pausa por entrada física real sostenida (umbral en lógica pura).
pub fn mano_real() -> Option<u64> {
    let ahora_ms = ahora();
    let mut w = mundo();

    // Asegurar que el event tap esté activo.
    if !*EVENT_TAP_ACTIVO.get_or_init(|| Mutex::new(false)).lock().unwrap_or_else(|e| e.into_inner()) {
        let _ = iniciar_event_tap();
    }

    // Obtener eventos recientes del event tap y decidir con la lógica pura.
    let eventos_puros = eventos_capturados_a_puros(ahora_ms);
    let mut decision_final: Option<pl::DecisionPausa> = None;

    for ev in &eventos_puros {
        let decision = pl::decidir_pausa(ev, &eventos_puros, ahora_ms);
        if matches!(decision, pl::DecisionPausa::Pausar { .. }) {
            decision_final = Some(decision);
            break;
        }
    }

    // Fallback: si el event tap no capturó nada, usar el método antiguo (timestamp + puntero).
    let real = if let Some(pl::DecisionPausa::Pausar { instante_ms, .. }) = decision_final {
        Some(instante_ms)
    } else {
        let hace = hace_ms_por_clase();
        let propias = w.propias.clone();
        let mut real = m::evento_de_mano(&propias, ahora_ms, hace);
        if real.is_none() {
            if let Some(p) = puntero_actual() {
                if m::puntero_movido_por_mano(w.dejado, p, propias.ultima_ms(), ahora_ms) {
                    real = Some(ahora_ms);
                }
            }
        }
        real
    };

    if let Some(instante) = real {
        w.pausas_de_mano += 1;
        // Registrar la pausa con tipo, origen y app frontal.
        if let Some(pl::DecisionPausa::Pausar { clase, app_frontal, .. }) = decision_final {
            let app = app_frontal.unwrap_or_else(|| "desconocida".into());
            crate::ble::nota(None, "control-pausa", &format!("pausa tipo={} origen=mano-real instante={} app={}", pl::clase_codigo_pub(clase), instante, app));
        } else {
            crate::ble::nota(None, "control-pausa", &format!("pausa tipo=fallback origen=mano-real instante={}", instante));
        }
    } else if hace_ms_por_clase().iter().flatten().any(|h| *h <= m::RECIENTE_MS) {
        w.descontadas += 1;
    }
    real
}

/// Al pausar o terminar: se suelta lo pulsado y se olvida dónde estaba el puntero.
pub fn al_pausar() {
    soltar_todo();
}

/// Al cerrarse la sesión (cualquier motivo): suelta todo, una línea de resumen, y se olvida lo visto.
pub fn al_cerrar(app: &AppHandle) {
    soltar_todo();
    let (descontadas, de_mano) = {
        let mut w = mundo();
        let r = (w.descontadas, w.pausas_de_mano);
        w.descontadas = 0;
        w.pausas_de_mano = 0;
        w.propias = m::Propias::default();
        w.enigo = None; // suelta teclas que quedaran (release_keys_when_dropped)
        r
    };
    if let Some(c) = contadores().take() {
        let linea = m::linea_fin_entrada(&c, descontadas, de_mano);
        crate::ble::nota(None, "control-entrada", &linea);
        crate::control_neuronas::anotar_k(app, "entrada-resumen", &linea);
    }
    vistos().olvidar();
    INICIO_ANOTADO.store(0, Ordering::SeqCst);
}

// ─────────────────────────── Capacidades, ajustes y estado ───────────────────────────

pub fn capacidades(app: &AppHandle) -> Value {
    m::capacidades_mac(grabacion_ok(), accesibilidad_ok(), alcance(app))
}

/// Abre el panel de Privacidad donde la PERSONA da el permiso. No concede nada.
pub fn abrir_ajuste(cual: &str) -> Value {
    let Some(url) = m::url_ajuste(cual) else { return json!({ "ok": false, "motivo": "ajuste-desconocido" }) };
    match std::process::Command::new("/usr/bin/open").arg(url).status() {
        Ok(s) if s.success() => json!({ "ok": true }),
        _ => json!({ "ok": false, "motivo": "sin-servicio" }),
    }
}

/// `control_estado_aparato` en macOS: solo lo que se sabe de verdad (pantalla y bloqueo); volumen, brillo y batería no se inventan.
pub fn estado_aparato() -> Value {
    let (ancho, alto) = crate::control_captura::tamano_principal().unwrap_or((0, 0));
    json!({ "ok": true, "pantalla": { "ancho": ancho, "alto": alto, "giro": 0, "encendida": true, "bloqueada": bloqueada() }, "plataforma": "macos" })
}
