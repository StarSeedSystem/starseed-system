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
use enigo::{Axis, Button, Coordinate, Direction, Enigo, Key, Keyboard, Mouse, Settings};
use objc2::msg_send;
use objc2::runtime::{AnyClass, AnyObject};
use serde_json::{json, Value};
use std::ffi::c_void;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard, OnceLock};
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
    fn CGEventGetIntegerValueField(event: *mut c_void, field: i32) -> i64;
    fn CGEventGetType(event: *mut c_void) -> u32;
    fn CFMachPortCreateRunLoopSource(allocator: *const c_void, port: *mut c_void, order: i32) -> *mut c_void;
    fn CFRunLoopAddSource(rl: *mut c_void, source: *mut c_void, mode: *const c_void);
    fn CFRunLoopGetCurrent() -> *mut c_void;
    fn CFRunLoopRunInMode(mode: *const c_void, seconds: f64, returnAfterSourceHandled: u8) -> i32;
    fn kCFRunLoopDefaultMode() -> *const c_void;
    fn CGEventSourceCreate(stateID: i32) -> *mut c_void;
    fn CGEventSetIntegerValueField(event: *mut c_void, field: i32, value: i64);
    fn CGEventPost(tap: i32, event: *mut c_void);
}

#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    fn CFRelease(r: *const c_void);
}

#[repr(C)]
#[derive(Clone, Copy)]
struct Punto {
    x: f64,
    y: f64,
}

// ─────────────────────────── CGEventTap para detectar entrada física real ───────────────────────────

/// kCGEventTapOptionDefault = 0
const CG_EVENT_TAP_OPTION_DEFAULT: i32 = 0;
/// kCGHeadInsertEventTap = 0
const CG_HEAD_INSERT_EVENT_TAP: i32 = 0;
/// kCGSessionEventTap = 1 (sesión del usuario actual, requiere Accesibilidad)
const CG_SESSION_EVENT_TAP: i32 = 1;
/// kCGEventKeyDown = 10, kCGEventKeyUp = 11, kCGEventFlagsChanged = 12
const CG_EVENT_KEY_DOWN: u32 = 10;
const CG_EVENT_KEY_UP: u32 = 11;
const CG_EVENT_FLAGS_CHANGED: u32 = 12;
/// kCGEventLeftMouseDown = 1, kCGEventLeftMouseUp = 2, kCGEventRightMouseDown = 3, kCGEventRightMouseUp = 4
/// kCGEventMouseMoved = 5, kCGEventLeftMouseDragged = 6, kCGEventRightMouseDragged = 7
/// kCGEventScrollWheel = 22, kCGEventTabletPoint = 23, kCGEventTabletProximity = 24
const CG_EVENT_LEFT_MOUSE_DOWN: u32 = 1;
const CG_EVENT_LEFT_MOUSE_UP: u32 = 2;
const CG_EVENT_RIGHT_MOUSE_DOWN: u32 = 3;
const CG_EVENT_RIGHT_MOUSE_UP: u32 = 4;
const CG_EVENT_MOUSE_MOVED: u32 = 5;
const CG_EVENT_LEFT_MOUSE_DRAGGED: u32 = 6;
const CG_EVENT_RIGHT_MOUSE_DRAGGED: u32 = 7;
const CG_EVENT_SCROLL_WHEEL: u32 = 22;
const CG_EVENT_TABLET_POINT: u32 = 23;
const CG_EVENT_TABLET_PROXIMITY: u32 = 24;
/// kCGEventSourceUserData = 24 (campo para leer/escribir la marca del evento)
const CG_EVENT_SOURCE_USER_DATA: i32 = 24;

/// Máscara de eventos que nos interesan: teclado + ratón + rueda + tablet
const EVENT_MASK: u64 = (1 << CG_EVENT_KEY_DOWN)
    | (1 << CG_EVENT_KEY_UP)
    | (1 << CG_EVENT_FLAGS_CHANGED)
    | (1 << CG_EVENT_LEFT_MOUSE_DOWN)
    | (1 << CG_EVENT_LEFT_MOUSE_UP)
    | (1 << CG_EVENT_RIGHT_MOUSE_DOWN)
    | (1 << CG_EVENT_RIGHT_MOUSE_UP)
    | (1 << CG_EVENT_MOUSE_MOVED)
    | (1 << CG_EVENT_LEFT_MOUSE_DRAGGED)
    | (1 << CG_EVENT_RIGHT_MOUSE_DRAGGED)
    | (1 << CG_EVENT_SCROLL_WHEEL)
    | (1 << CG_EVENT_TABLET_POINT)
    | (1 << CG_EVENT_TABLET_PROXIMITY);

/// Tipos de evento sintético del sistema (Mission Control, Spaces, Exposé) que NO pausan.
/// Se detectan por venir de WindowServer o por patrones específicos.
const TIPOS_SINTETICOS: &[u32] = &[
    CG_EVENT_MOUSE_MOVED,     // El sistema mueve el puntero al cambiar Space
    CG_EVENT_FLAGS_CHANGED,   // Cambio de modificadoras por atajos globales del sistema
];

/// Estado del monitor de eventos locales (CGEventTap).
struct MonitorEventos {
    tap: *mut c_void,
    source: *mut c_void,
    hilo: Option<std::thread::JoinHandle<()>>,
    /// Último ms monótono de entrada física real por clase.
    ultima_fisica: [AtomicU64; 4],
    /// Ms monótono del primer evento de la ráfaga actual por clase.
    inicio_rafaga: [AtomicU64; 4],
    /// Si estamos en gracia tras reanudar (el clic de "Reanudar" no pausa).
    en_gracia: AtomicU64,
    /// App al frente (hash del bundle identifier) al detectar la pausa.
    app_frente_hash: AtomicU64,
}

impl Default for MonitorEventos {
    fn default() -> Self {
        MonitorEventos {
            tap: std::ptr::null_mut(),
            source: std::ptr::null_mut(),
            hilo: None,
            ultima_fisica: [
                AtomicU64::new(0),
                AtomicU64::new(0),
                AtomicU64::new(0),
                AtomicU64::new(0),
            ],
            inicio_rafaga: [
                AtomicU64::new(0),
                AtomicU64::new(0),
                AtomicU64::new(0),
                AtomicU64::new(0),
            ],
            en_gracia: AtomicU64::new(0),
            app_frente_hash: AtomicU64::new(0),
        }
    }
}

fn monitor() -> MutexGuard<'static, MonitorEventos> {
    static M: OnceLock<Mutex<MonitorEventos>> = OnceLock::new();
    M.get_or_init(|| Mutex::new(MonitorEventos::default()))
        .lock()
        .unwrap_or_else(|e| e.into_inner())
}

/// Callback del CGEventTap: se ejecuta en el hilo del run loop del tap.
/// Retorna el evento sin modificar (passthrough) o NULL para consumirlo (nunca consumimos).
extern "C" fn tap_callback(
    _proxy: *mut c_void,
    tipo: i32,
    evento: *mut c_void,
    _refcon: *mut c_void,
) -> *mut c_void {
    if evento.is_null() {
        return std::ptr::null_mut();
    }
    let tipo_u32 = tipo as u32;
    let ahora = crate::control_neuronas::mono_ms();

    // Leer la marca del evento (kCGEventSourceUserData)
    let marca = unsafe { CGEventGetIntegerValueField(evento, CG_EVENT_SOURCE_USER_DATA) };

    // Determinar la clase del evento
    let clase = match tipo_u32 {
        CG_EVENT_MOUSE_MOVED | CG_EVENT_LEFT_MOUSE_DRAGGED | CG_EVENT_RIGHT_MOUSE_DRAGGED => {
            crate::control_entrada_macos_logica::Clase::Raton
        }
        CG_EVENT_LEFT_MOUSE_DOWN
        | CG_EVENT_LEFT_MOUSE_UP
        | CG_EVENT_RIGHT_MOUSE_DOWN
        | CG_EVENT_RIGHT_MOUSE_UP => crate::control_entrada_macos_logica::Clase::Boton,
        CG_EVENT_SCROLL_WHEEL | CG_EVENT_TABLET_POINT | CG_EVENT_TABLET_PROXIMITY => {
            crate::control_entrada_macos_logica::Clase::Rueda
        }
        CG_EVENT_KEY_DOWN | CG_EVENT_KEY_UP | CG_EVENT_FLAGS_CHANGED => {
            crate::control_entrada_macos_logica::Clase::Tecla
        }
        _ => return evento, // no debería pasar con nuestra máscara
    };
    let idx = clase as usize;

    // 1. ¿Es un evento nuestro (inyectado por enigo con nuestra marca)?
    if marca == crate::control_pausa_local_logica::MARCA_PROPIA {
        return evento; // evento propio → no cuenta, lo dejamos pasar
    }

    // 2. ¿Es un evento sintético del sistema (Mission Control, Spaces, Exposé)?
    let es_sintetico = TIPOS_SINTETICOS.contains(&tipo_u32);
    // También detectar eventos que vienen de WindowServer (source = 0 o source especial)
    // Nota: CGEventGetIntegerValueField con kCGEventSourceUnified no está expuesto aquí,
    // pero los eventos sintéticos del sistema suelen tener userData = 0 y patrones característicos.

    // 3. ¿Estamos en gracia tras reanudar?
    let en_gracia_ms = monitor().en_gracia.load(Ordering::Relaxed);
    let despues_de_reanudacion = en_gracia_ms == 0 || ahora.saturating_sub(en_gracia_ms) > crate::control_neuronas_logica::GRACIA_LOCAL_MS;

    // 4. Actualizar ráfaga física
    let mut m = monitor();
    let inicio = m.inicio_rafaga[idx].load(Ordering::Relaxed);
    let inicio_nuevo = if inicio == 0 || ahora.saturating_sub(inicio) > crate::control_entrada_macos_logica::RAFAGA_MS {
        ahora
    } else {
        inicio
    };
    m.inicio_rafaga[idx].store(inicio_nuevo, Ordering::Relaxed);
    let ms_desde_inicio = ahora.saturating_sub(inicio_nuevo);

    // 5. Decidir con la lógica pura
    let evt = crate::control_pausa_local_logica::EventoSistema {
        marca,
        clase,
        tipo: tipo_u32,
        es_sintetico_sistema: es_sintetico,
        despues_de_reanudacion,
        ms_desde_inicio_rafaga: ms_desde_inicio,
    };
    let decision = crate::control_pausa_local_logica::decidir_pausa(evt);

    match decision {
        crate::control_pausa_local_logica::DecisionPausa::FisicaSostenida => {
            // Entrada física sostenida → actualizar última física y notificar pausa
            m.ultima_fisica[idx].store(ahora, Ordering::Relaxed);
            // Obtener app al frente para el log
            let app_hash = if let Some(app_str) = crate::control_entrada_macos::app_al_frente() {
                hash_bundle(&app_str)
            } else {
                0
            };
            m.app_frente_hash.store(app_hash, Ordering::Relaxed);
            // La pausa se maneja en el hilo de vigilia (vigilar_entrada_local) leyendo ultima_fisica
        }
        crate::control_pausa_local_logica::DecisionPausa::FisicoReciente => {
            // Evento físico reciente pero no sostenido aún
            m.ultima_fisica[idx].store(ahora, Ordering::Relaxed);
        }
        _ => {
            // Propio o Sintetico: no actualizar última física
        }
    }

    evento // passthrough: nunca consumimos el evento
}

/// Hash simple del bundle identifier para el log (no criptográfico, solo para identificar).
fn hash_bundle(s: &str) -> u64 {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    s.hash(&mut h);
    h.finish()
}

/// Inicia el CGEventTap en un hilo dedicado.
fn iniciar_monitor_eventos() {
    let mut m = monitor();
    if !m.tap.is_null() {
        return; // ya iniciado
    }

    let hilo = std::thread::Builder::new()
        .name("starseed-monitor-eventos".into())
        .spawn(|| unsafe {
            let tap = CGEventTapCreate(
                CG_SESSION_EVENT_TAP,
                CG_HEAD_INSERT_EVENT_TAP,
                CG_EVENT_TAP_OPTION_DEFAULT,
                EVENT_MASK,
                tap_callback as *const c_void,
                std::ptr::null_mut(),
            );
            if tap.is_null() {
                eprintln!("[control-entrada] No se pudo crear CGEventTap (¿falta Accesibilidad?)");
                return;
            }

            let source = CFMachPortCreateRunLoopSource(std::ptr::null_mut(), tap, 0);
            if source.is_null() {
                eprintln!("[control-entrada] No se pudo crear run loop source para CGEventTap");
                CFRelease(tap);
                return;
            }

            let rl = CFRunLoopGetCurrent();
            CFRunLoopAddSource(rl, source, kCFRunLoopDefaultMode());
            CGEventTapEnable(tap, 1);

            // Guardar en el monitor
            {
                let mut m = monitor();
                m.tap = tap;
                m.source = source;
            }

            // Run loop
            loop {
                CFRunLoopRunInMode(kCFRunLoopDefaultMode(), 1.0, 1);
            }
        })
        .expect("falló al crear hilo del monitor de eventos");

    m.hilo = Some(hilo);
}

/// Detiene el CGEventTap.
fn detener_monitor_eventos() {
    let mut m = monitor();
    if !m.tap.is_null() {
        unsafe {
            CGEventTapEnable(m.tap, 0);
            CFRelease(m.tap);
            if !m.source.is_null() {
                CFRelease(m.source);
            }
        }
        m.tap = std::ptr::null_mut();
        m.source = std::ptr::null_mut();
    }
    if let Some(h) = m.hilo.take() {
        let _ = h.join();
    }
}

/// Marca el inicio de la gracia tras reanudar (para que el clic de "Reanudar" no pause).
pub fn marcar_gracia_reanudacion() {
    monitor().en_gracia.store(crate::control_neuronas::mono_ms(), Ordering::Relaxed);
}

/// Devuelve el último ms de entrada física real por clase (0 = ninguna).
pub fn ultima_fisica_por_clase() -> [u64; 4] {
    let m = monitor();
    [
        m.ultima_fisica[0].load(Ordering::Relaxed),
        m.ultima_fisica[1].load(Ordering::Relaxed),
        m.ultima_fisica[2].load(Ordering::Relaxed),
        m.ultima_fisica[3].load(Ordering::Relaxed),
    ]
}

/// Devuelve el hash de la app al frente al detectar la última pausa.
pub fn app_frente_hash_pausa() -> u64 {
    monitor().app_frente_hash.load(Ordering::Relaxed)
}

/// Resetea el estado del monitor (al pausar/terminar sesión).
pub fn resetear_monitor() {
    let mut m = monitor();
    for a in &m.ultima_fisica {
        a.store(0, Ordering::Relaxed);
    }
    for a in &m.inicio_rafaga {
        a.store(0, Ordering::Relaxed);
    }
    m.en_gracia.store(0, Ordering::Relaxed);
    m.app_frente_hash.store(0, Ordering::Relaxed);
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

/// ¿Hubo una MANO en el teclado o el ratón? Devuelve el instante (ms monótonos) del evento que no es nuestro.
/// Usa el CGEventTap que filtra por marca propia (kCGEventSourceUserData) e ignora eventos sintéticos del sistema.
/// Solo pausa ante entrada física sostenida (umbral en control_pausa_local_logica).
pub fn mano_real() -> Option<u64> {
    // Asegurar que el monitor esté iniciado
    iniciar_monitor_eventos();

    let ahora_ms = ahora();
    let fisica = ultima_fisica_por_clase();

    // Buscar la entrada física más reciente entre todas las clases
    let mut mas_reciente: Option<u64> = None;
    for &t in &fisica {
        if t != 0 {
            let hace = ahora_ms.saturating_sub(t);
            if hace <= m::RECIENTE_MS {
                mas_reciente = Some(mas_reciente.map_or(t, |m| m.max(t)));
            }
        }
    }

    if let Some(real_ms) = mas_reciente {
        // Registrar la pausa con tipo de evento, origen y app al frente
        let app_hash = app_frente_hash_pausa();
        let app_str = if app_hash != 0 { format!("app={:x}", app_hash) } else { "app=desconocida".to_string() };
        crate::ble::nota(None, "control-entrada", &format!("pausa-local origen=evento-fisico {} ms_hace={}", app_str, ahora_ms.saturating_sub(real_ms)));
    }

    mas_reciente
}

/// Al pausar: resetea el monitor y suelta lo pulsado.
pub fn al_pausar() {
    resetear_monitor();
    soltar_todo();
}

/// Al cerrarse la sesión (cualquier motivo): suelta todo, detiene el monitor, una línea de resumen, y se olvida lo visto.
pub fn al_cerrar(app: &AppHandle) {
    soltar_todo();
    detener_monitor_eventos();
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
