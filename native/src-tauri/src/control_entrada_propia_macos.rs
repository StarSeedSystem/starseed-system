//! FF1221N1 · FFS1221-09 (mitad macOS) — MOTOR macOS de la puerta nativa de entrada propia: CGEvent y Accesibilidad (AX).
//!
//! Lo llama SOLO el núcleo (`control_entrada_propia.rs`) y SOLO después de `decidir`. Aquí, además, defensa en profundidad:
//! · `estado()`: pantalla bloqueada (`CGSessionCopyCurrentDictionary`, el ayudante de `prestamo_ventana`), contraseña con el
//!   foco (`IsSecureEventInputEnabled` o el elemento AX con el foco es `AXSecureTextField`; si AX no contesta, `None`) y
//!   permiso de Accesibilidad (`AXIsProcessTrusted`, solo MIRA: nunca abre el aviso del sistema).
//! · `eventos()`: CGEvent al HID (ratón con su clic doble, teclas por código virtual `codigo` con sus banderas, texto
//!   Unicode en trozos, rueda por líneas). En `fondo` un sobre con eventos de puntero se niega ENTERO (`SinSoporte`): el
//!   puntero de la persona no se mueve nunca en fondo. Antes de cada tecla de carácter o trozo de texto se vuelve a mirar
//!   el foco seguro; entre evento y evento, la pausa por entrada física y la parada (`sigue_permitido`).
//! · FF-SEG-33: si al teclear la app al frente es StarSeed (la persona acaba de confirmar en nuestra ventana), se reactiva
//!   la app de la última tabla `#N` y se espera a que esté al frente; si no lo consigue, no teclea (nunca en StarSeed).
//! · `elemento()`: `#N` de la tabla AX propia (máx. 150, capas primero, como `ElementTable` de Freefall). Antes de actuar se
//!   vuelve a leer el elemento: otro rol, nombre o marco = `stale_target`. press → `AXPress`, focus → `AXFocused`,
//!   type → `AXFocused` + `AXSelectedText` (nunca en un campo seguro), point → mueve el puntero solo en `conducir`. Ninguna
//!   de las acciones AX mueve el puntero.
//! · `tabla()`: la app al frente (nunca StarSeed misma), sin campos seguros ni nada debajo de ellos (Freefall
//!   `AXSearch.isSecure`), sin la barra de menús (siempre está) y nunca el valor de un campo seguro.
//! · `abrir()`: `/usr/bin/open` sin intérprete: enlaces http(s)/mailto, apps por nombre (`-a`) y carpetas que existen.
//! · Vigía de entrada física: cada 40 ms mira los contadores del HID (`CGEventSourceSecondsSinceLastEventType`) y la tecla
//!   Esc (`CGEventSourceKeyState`), descontando lo propio con las marcas de `control_entrada_macos_logica::Propias`.

use crate::control_entrada_macos_logica as em;
use crate::control_entrada_propia as nucleo;
use crate::control_entrada_propia_logica as l;
use crate::control_entrada_propia_macos_logica as m;
use objc2::msg_send;
use objc2::runtime::{AnyClass, AnyObject};
use std::ffi::{c_char, c_void};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::Duration;

type CfRef = *const c_void;

#[repr(C)]
#[derive(Clone, Copy, Default, Debug)]
struct Punto {
    x: f64,
    y: f64,
}

#[repr(C)]
#[derive(Clone, Copy, Default, Debug)]
struct Tamano {
    w: f64,
    h: f64,
}

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGEventCreate(fuente: CfRef) -> CfRef;
    fn CGEventGetLocation(e: CfRef) -> Punto;
    fn CGEventCreateMouseEvent(fuente: CfRef, tipo: u32, p: Punto, boton: u32) -> CfRef;
    fn CGEventCreateKeyboardEvent(fuente: CfRef, codigo: u16, abajo: bool) -> CfRef;
    fn CGEventKeyboardSetUnicodeString(e: CfRef, n: usize, s: *const u16);
    fn CGEventCreateScrollWheelEvent2(fuente: CfRef, unidades: u32, ruedas: u32, r1: i32, r2: i32, r3: i32) -> CfRef;
    fn CGEventSetFlags(e: CfRef, banderas: u64);
    fn CGEventSetIntegerValueField(e: CfRef, campo: u32, valor: i64);
    fn CGEventPost(tap: u32, e: CfRef);
    fn CGEventSourceSecondsSinceLastEventType(estado: i32, tipo: u32) -> f64;
    fn CGEventSourceKeyState(estado: i32, tecla: u16) -> bool;
    fn CGEventGetIntegerValueField(e: CfRef, campo: u32) -> i64;
    fn CGEventGetType(e: CfRef) -> u32;
    fn CGEventTapCreate(tap: u32, lugar: u32, opciones: u32, mascara: u64, llamada: LlamadaTap, dato: *mut c_void) -> CfRef;
    fn CGEventTapEnable(tap: CfRef, encender: bool);
    fn CGWindowListCopyWindowInfo(opciones: u32, relativa: u32) -> CfRef;
    fn CGRectMakeWithDictionaryRepresentation(d: CfRef, r: *mut Rectangulo) -> bool;
    static kCGWindowOwnerPID: CfRef;
    static kCGWindowBounds: CfRef;
    static kCGWindowLayer: CfRef;
    static kCGWindowAlpha: CfRef;
}

/// La llamada de un CGEventTap (`CGEventTapCallBack`).
type LlamadaTap = extern "C" fn(proxy: CfRef, tipo: u32, ev: CfRef, dato: *mut c_void) -> CfRef;

#[repr(C)]
#[derive(Clone, Copy, Default, Debug)]
struct Rectangulo {
    origen: Punto,
    tamano: Tamano,
}

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
    fn AXIsProcessTrusted() -> u8;
    fn AXUIElementCreateApplication(pid: i32) -> CfRef;
    fn AXUIElementCreateSystemWide() -> CfRef;
    fn AXUIElementCopyAttributeValue(el: CfRef, atributo: CfRef, valor: *mut CfRef) -> i32;
    fn AXUIElementSetAttributeValue(el: CfRef, atributo: CfRef, valor: CfRef) -> i32;
    fn AXUIElementPerformAction(el: CfRef, accion: CfRef) -> i32;
    fn AXUIElementGetPid(el: CfRef, pid: *mut i32) -> i32;
    fn AXUIElementSetMessagingTimeout(el: CfRef, segundos: f32) -> i32;
    fn AXValueGetValue(valor: CfRef, tipo: u32, salida: *mut c_void) -> u8;
}

#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    static kCFBooleanTrue: CfRef;
    fn CFStringCreateWithBytes(alloc: CfRef, bytes: *const u8, n: isize, codificacion: u32, bom: u8) -> CfRef;
    fn CFStringGetLength(s: CfRef) -> isize;
    fn CFStringGetCString(s: CfRef, buf: *mut c_char, n: isize, codificacion: u32) -> u8;
    fn CFGetTypeID(r: CfRef) -> usize;
    fn CFStringGetTypeID() -> usize;
    fn CFArrayGetTypeID() -> usize;
    fn CFBooleanGetTypeID() -> usize;
    fn CFBooleanGetValue(b: CfRef) -> u8;
    fn CFArrayGetCount(a: CfRef) -> isize;
    fn CFArrayGetValueAtIndex(a: CfRef, i: isize) -> CfRef;
    fn CFRetain(r: CfRef) -> CfRef;
    fn CFRelease(r: CfRef);
    fn CFDictionaryGetValue(d: CfRef, clave: CfRef) -> CfRef;
    fn CFNumberGetValue(n: CfRef, tipo: i32, salida: *mut c_void) -> u8;
    fn CFMachPortCreateRunLoopSource(alloc: CfRef, puerto: CfRef, orden: isize) -> CfRef;
    fn CFRunLoopGetCurrent() -> CfRef;
    fn CFRunLoopAddSource(rl: CfRef, fuente: CfRef, modo: CfRef);
    fn CFRunLoopRunInMode(modo: CfRef, segundos: f64, volver_tras_fuente: u8) -> i32;
    static kCFRunLoopDefaultMode: CfRef;
}

const UTF8: u32 = 0x0800_0100;
/// `kCGHIDEventTap`.
const TAP_HID: u32 = 0;
/// `kCGEventSourceStateHIDSystemState`.
const ESTADO_HID: i32 = 1;
/// `kCGMouseEventClickState`.
const CAMPO_CLIC: u32 = 1;
/// `kCGEventSourceUserData`: marca de los eventos propios («SSpp», `m::MARCA_PROPIA`).
const CAMPO_USUARIO: u32 = 42;
/// `kCGKeyboardEventKeycode`.
const CAMPO_TECLA: u32 = 9;
/// `kCGSessionEventTap`, `kCGHeadInsertEventTap`, `kCGEventTapOptionListenOnly`.
const TAP_SESION: u32 = 1;
const TAP_CABEZA: u32 = 0;
const OPCION_SOLO_ESCUCHA: u32 = 1;
/// `kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements`.
const VENTANAS_EN_PANTALLA: u32 = (1 << 0) | (1 << 4);
/// `kCFNumberSInt32Type`, `kCFNumberDoubleType`.
const CF_I32: i32 = 3;
const CF_F64: i32 = 13;
/// `kCGMainMenuWindowLevel` (24) y `kCGStatusWindowLevel` (25): la barra de menús.
const CAPAS_MENU: [i32; 2] = [24, 25];
/// Tope de tiempo de un recorrido AX entero (una app que contesta lento no cuelga la tabla).
const TOPE_RECORRIDO: Duration = Duration::from_secs(3);
/// `kCGScrollEventUnitLine`.
const UNIDAD_LINEA: u32 = 1;
/// `kAXValueCGPointType`, `kAXValueCGSizeType`.
const AX_PUNTO: u32 = 1;
const AX_TAMANO: u32 = 2;
/// `kAXErrorNoValue`.
const AX_SIN_VALOR: i32 = -25212;
/// Presupuesto del recorrido AX (nodos y profundidad).
const MAX_NODOS: usize = 4_000;
const MAX_PROFUNDIDAD: usize = 40;

// ─────────────────────────── CoreFoundation con dueño ───────────────────────────

/// Una referencia CF que se suelta sola. AX y CF son seguros entre hilos para lo que hacemos (leer y actuar).
struct Cf(CfRef);
unsafe impl Send for Cf {}

impl Cf {
    fn de(r: CfRef) -> Option<Cf> {
        (!r.is_null()).then_some(Cf(r))
    }
    fn copia(&self) -> Cf {
        unsafe { Cf(CFRetain(self.0)) }
    }
}

impl Drop for Cf {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe { CFRelease(self.0) };
        }
    }
}

fn cfstr(s: &str) -> Option<Cf> {
    unsafe { Cf::de(CFStringCreateWithBytes(std::ptr::null(), s.as_ptr(), s.len() as isize, UTF8, 0)) }
}

fn a_texto(r: CfRef) -> Option<String> {
    unsafe {
        if r.is_null() || CFGetTypeID(r) != CFStringGetTypeID() {
            return None;
        }
        let n = CFStringGetLength(r).max(0) as usize * 4 + 1;
        let mut buf = vec![0 as c_char; n];
        if CFStringGetCString(r, buf.as_mut_ptr(), n as isize, UTF8) == 0 {
            return None;
        }
        Some(std::ffi::CStr::from_ptr(buf.as_ptr()).to_string_lossy().into_owned())
    }
}

fn atributo(el: &Cf, nombre: &str) -> Result<Cf, i32> {
    let a = cfstr(nombre).ok_or(-1)?;
    let mut v: CfRef = std::ptr::null();
    let e = unsafe { AXUIElementCopyAttributeValue(el.0, a.0, &mut v) };
    if e != 0 {
        return Err(e);
    }
    Cf::de(v).ok_or(AX_SIN_VALOR)
}

fn texto_ax(el: &Cf, nombre: &str) -> String {
    atributo(el, nombre).ok().and_then(|v| a_texto(v.0)).unwrap_or_default()
}

fn booleano_ax(el: &Cf, nombre: &str) -> Option<bool> {
    let v = atributo(el, nombre).ok()?;
    unsafe { (CFGetTypeID(v.0) == CFBooleanGetTypeID()).then(|| CFBooleanGetValue(v.0) != 0) }
}

fn hijos(el: &Cf) -> Vec<Cf> {
    let Ok(v) = atributo(el, "AXChildren") else { return Vec::new() };
    unsafe {
        if CFGetTypeID(v.0) != CFArrayGetTypeID() {
            return Vec::new();
        }
        // Lo que da el arreglo no es nuestro: se retiene para que cada `Cf` suelte lo suyo.
        (0..CFArrayGetCount(v.0))
            .filter_map(|i| {
                let r = CFArrayGetValueAtIndex(v.0, i);
                (!r.is_null()).then(|| Cf(CFRetain(r)))
            })
            .collect()
    }
}

fn marco(el: &Cf) -> Option<[f64; 4]> {
    let p = atributo(el, "AXPosition").ok()?;
    let t = atributo(el, "AXSize").ok()?;
    let mut punto = Punto::default();
    let mut tam = Tamano::default();
    unsafe {
        if AXValueGetValue(p.0, AX_PUNTO, &mut punto as *mut Punto as *mut c_void) == 0 || AXValueGetValue(t.0, AX_TAMANO, &mut tam as *mut Tamano as *mut c_void) == 0 {
            return None;
        }
    }
    [punto.x, punto.y, tam.w, tam.h].iter().all(|v| v.is_finite()).then_some([punto.x, punto.y, tam.w, tam.h])
}

fn pid_de(el: &Cf) -> i32 {
    let mut pid = 0;
    unsafe { AXUIElementGetPid(el.0, &mut pid) };
    pid
}

/// Lo que se compara antes de actuar (`ElementReader.snapshot`): rol, nombre (título, etiqueta, marcador, id), marco.
fn foto_de(el: &Cf) -> Option<m::Foto> {
    let rol = texto_ax(el, "AXRole");
    if rol.is_empty() {
        return None;
    }
    let nombre = [texto_ax(el, "AXTitle"), texto_ax(el, "AXDescription"), texto_ax(el, "AXPlaceholderValue"), texto_ax(el, "AXIdentifier")].join("\u{1F}");
    Some(m::Foto { rol, nombre, marco: marco(el)?, habilitado: booleano_ax(el, "AXEnabled").unwrap_or(true), pid: pid_de(el) })
}

// ─────────────────────────── Lo que el sistema dice (solo se MIRA) ───────────────────────────

fn accesibilidad_ok() -> bool {
    unsafe { AXIsProcessTrusted() != 0 }
}

fn foco_ax() -> m::FocoAx {
    if !accesibilidad_ok() {
        return m::FocoAx::NoSeSabe;
    }
    let Some(sw) = (unsafe { Cf::de(AXUIElementCreateSystemWide()) }) else { return m::FocoAx::NoSeSabe };
    unsafe { AXUIElementSetMessagingTimeout(sw.0, 0.25) };
    match atributo(&sw, "AXFocusedUIElement") {
        Ok(f) => {
            if m::es_seguro(&texto_ax(&f, "AXRole"), &texto_ax(&f, "AXSubrole")) {
                m::FocoAx::Seguro
            } else {
                m::FocoAx::NoSeguro
            }
        }
        Err(AX_SIN_VALOR) => m::FocoAx::SinFoco,
        Err(_) => m::FocoAx::NoSeSabe,
    }
}

fn foco_contrasena() -> Option<bool> {
    m::foco_contrasena(crate::prestamo_ventana::sistema::entrada_segura(), foco_ax())
}

/// (pid, paquete) de la app al frente.
fn app_al_frente() -> Option<(i32, Option<String>)> {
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
        let pid: i32 = msg_send![app, processIdentifier];
        let id: *mut AnyObject = msg_send![app, bundleIdentifier];
        let paquete = (!id.is_null()).then(|| (*(id as *const objc2_foundation::NSString)).to_string());
        Some((pid, paquete))
    }
}

fn pid_propio() -> i32 {
    std::process::id() as i32
}

/// FF-SEG-33: pone al frente la app `pid` y espera (hasta 600 ms) a que lo esté.
fn reactivar(pid: i32) -> bool {
    unsafe {
        let Some(clase) = AnyClass::get(c"NSRunningApplication") else { return false };
        let app: *mut AnyObject = msg_send![clase, runningApplicationWithProcessIdentifier: pid];
        if app.is_null() {
            return false;
        }
        // NSApplicationActivateIgnoringOtherApps = 1 << 1.
        let _: bool = msg_send![app, activateWithOptions: 2usize];
    }
    for _ in 0..12 {
        if app_al_frente().map(|(p, _)| p) == Some(pid) {
            return true;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    false
}

// ─────────────────────────── Estado del motor ───────────────────────────

struct Interno {
    propias: em::Propias,
    /// Teclas (código virtual) y botones (`CGMouseButton`) que dejamos pulsados.
    teclas: Vec<u16>,
    botones: Vec<u32>,
    almacen: m::AlmacenTablas<Cf>,
    /// La app de la última tabla (el objetivo de FF-SEG-33).
    objetivo: Option<i32>,
}

/// (FF1221NR) El cerrojo de «un sobre a la vez» de este motor (no es `interno()`: ese se toma y suelta en cada evento).
fn uno_a_la_vez() -> MutexGuard<'static, ()> {
    static U: Mutex<()> = Mutex::new(());
    U.lock().unwrap_or_else(|e| e.into_inner())
}

fn interno() -> MutexGuard<'static, Interno> {
    static I: OnceLock<Mutex<Interno>> = OnceLock::new();
    I.get_or_init(|| Mutex::new(Interno { propias: em::Propias::default(), teclas: Vec::new(), botones: Vec::new(), almacen: m::AlmacenTablas::new(m::CAPACIDAD_ALMACEN), objetivo: None }))
        .lock()
        .unwrap_or_else(|e| e.into_inner())
}

fn puntero() -> Punto {
    unsafe {
        let e = CGEventCreate(std::ptr::null());
        if e.is_null() {
            return Punto::default();
        }
        let p = CGEventGetLocation(e);
        CFRelease(e);
        p
    }
}

/// Publica un evento propio (marcado antes y después para que el vigía no lo tome por una mano).
fn publicar(clase: em::Clase, ev: CfRef) -> Result<(), l::Rechazo> {
    if ev.is_null() {
        return Err(l::Rechazo::FalloSistema);
    }
    let ev = Cf(ev);
    interno().propias.marcar(clase, nucleo::ahora_ms());
    unsafe {
        CGEventSetIntegerValueField(ev.0, CAMPO_USUARIO, m::MARCA_PROPIA);
        CGEventPost(TAP_HID, ev.0);
    }
    interno().propias.marcar(clase, nucleo::ahora_ms());
    Ok(())
}

fn evento_raton(e: &l::Evento) -> Result<(), l::Rechazo> {
    let tipo = m::tipo_raton(e.tipo, e.boton).ok_or(l::Rechazo::SobreInvalido)?;
    let p = match (e.x, e.y) {
        (Some(x), Some(y)) => Punto { x, y },
        _ => puntero(),
    };
    let boton = m::boton_cg(e.boton);
    let ev = unsafe { CGEventCreateMouseEvent(std::ptr::null(), tipo, p, boton) };
    if ev.is_null() {
        return Err(l::Rechazo::FalloSistema);
    }
    unsafe {
        CGEventSetFlags(ev, e.banderas.unwrap_or(0));
        if matches!(e.tipo, l::TipoEvento::MouseDown | l::TipoEvento::MouseUp) {
            CGEventSetIntegerValueField(ev, CAMPO_CLIC, i64::from(e.clic.unwrap_or(1).clamp(1, 3)));
        }
    }
    let clase = if e.tipo == l::TipoEvento::MouseMove || e.tipo == l::TipoEvento::MouseDrag { em::Clase::Raton } else { em::Clase::Boton };
    publicar(clase, ev)?;
    let mut w = interno();
    match e.tipo {
        l::TipoEvento::MouseDown => w.botones.push(boton),
        l::TipoEvento::MouseUp => w.botones.retain(|b| *b != boton),
        _ => {}
    }
    Ok(())
}

/// FF-SEG-33 (segundo cinturón): el teclado nunca va a StarSeed misma. El núcleo ya reactivó la app de la última tabla
/// (`reactivar_objetivo`) y volvió a mirar; si aun así StarSeed está al frente (o no se sabe), no se teclea.
fn asegurar_objetivo_teclado() -> Result<(), l::Rechazo> {
    match app_al_frente() {
        Some((frente, _)) if frente != pid_propio() => Ok(()),
        _ => Err(l::Rechazo::VentanaPropia),
    }
}

/// FF-SEG-33: con StarSeed al frente (la persona confirmó en nuestra ventana), la app de la última tabla vuelve al frente.
fn reactivar_objetivo() -> bool {
    let objetivo = interno().objetivo;
    matches!(objetivo, Some(pid) if pid != pid_propio() && reactivar(pid))
}

fn numero_f64(d: CfRef, clave: CfRef) -> Option<f64> {
    let v = unsafe { CFDictionaryGetValue(d, clave) };
    let mut f = 0f64;
    (!v.is_null() && unsafe { CFNumberGetValue(v, CF_F64, &mut f as *mut f64 as *mut c_void) } != 0).then_some(f)
}

fn numero_i32(d: CfRef, clave: CfRef) -> Option<i32> {
    let v = unsafe { CFDictionaryGetValue(d, clave) };
    let mut n = 0i32;
    (!v.is_null() && unsafe { CFNumberGetValue(v, CF_I32, &mut n as *mut i32 as *mut c_void) } != 0).then_some(n)
}

/// (FF1221NR) ¿Es de StarSeed la ventana visible más alta bajo el punto? `CGWindowListCopyWindowInfo` da las ventanas en
/// pantalla de delante hacia atrás con su dueño, su capa y su marco. La barra de menús es del sistema pero enseña los
/// menús de la app al frente: sobre ella cuenta si StarSeed está al frente.
fn ventana_propia_en(punto: Option<(f64, f64)>) -> Option<bool> {
    let (x, y) = punto.unwrap_or_else(|| {
        let p = puntero();
        (p.x, p.y)
    });
    let lista = unsafe { Cf::de(CGWindowListCopyWindowInfo(VENTANAS_EN_PANTALLA, 0))? };
    unsafe {
        if CFGetTypeID(lista.0) != CFArrayGetTypeID() {
            return None;
        }
        for i in 0..CFArrayGetCount(lista.0) {
            let d = CFArrayGetValueAtIndex(lista.0, i);
            if d.is_null() {
                continue;
            }
            if numero_f64(d, kCGWindowAlpha).is_some_and(|a| a <= 0.0) {
                continue;
            }
            let b = CFDictionaryGetValue(d, kCGWindowBounds);
            let mut r = Rectangulo::default();
            if b.is_null() || !CGRectMakeWithDictionaryRepresentation(b, &mut r) {
                continue;
            }
            if !(x >= r.origen.x && y >= r.origen.y && x < r.origen.x + r.tamano.w && y < r.origen.y + r.tamano.h) {
                continue;
            }
            let pid = numero_i32(d, kCGWindowOwnerPID)?;
            if pid == pid_propio() {
                return Some(true);
            }
            if numero_i32(d, kCGWindowLayer).is_some_and(|c| CAPAS_MENU.contains(&c)) {
                return app_al_frente().map(|(p, _)| p == pid_propio());
            }
            return Some(false);
        }
    }
    Some(false) // ninguna ventana: el escritorio
}

fn evento_tecla(e: &l::Evento) -> Result<(), l::Rechazo> {
    let abajo = e.tipo == l::TipoEvento::KeyDown;
    if abajo && m::tecla_escribe(e) && foco_contrasena() != Some(false) {
        return Err(l::Rechazo::SecureField);
    }
    let codigo = m::codigo_tecla(e).ok_or(l::Rechazo::SinSoporte)?;
    let ev = unsafe { CGEventCreateKeyboardEvent(std::ptr::null(), codigo, abajo) };
    if ev.is_null() {
        return Err(l::Rechazo::FalloSistema);
    }
    unsafe { CGEventSetFlags(ev, e.banderas.unwrap_or(0)) };
    publicar(em::Clase::Tecla, ev)?;
    let mut w = interno();
    if abajo {
        w.teclas.push(codigo);
    } else {
        w.teclas.retain(|c| *c != codigo);
    }
    Ok(())
}

fn evento_texto(e: &l::Evento) -> Result<(), l::Rechazo> {
    let texto = e.texto.as_deref().ok_or(l::Rechazo::SobreInvalido)?;
    for trozo in m::trozos_utf16(texto) {
        // Antes de CADA trozo: el foco pudo pasar a una contraseña a mitad de texto.
        if foco_contrasena() != Some(false) {
            return Err(l::Rechazo::SecureField);
        }
        for abajo in [true, false] {
            let ev = unsafe { CGEventCreateKeyboardEvent(std::ptr::null(), 0, abajo) };
            if ev.is_null() {
                return Err(l::Rechazo::FalloSistema);
            }
            unsafe {
                CGEventSetFlags(ev, 0);
                CGEventKeyboardSetUnicodeString(ev, trozo.len(), trozo.as_ptr());
            }
            publicar(em::Clase::Tecla, ev)?;
        }
    }
    Ok(())
}

fn evento_rueda(e: &l::Evento) -> Result<(), l::Rechazo> {
    let (v, h) = m::lineas_rueda(e.dx, e.dy);
    if v == 0 && h == 0 {
        return Ok(());
    }
    let ev = unsafe { CGEventCreateScrollWheelEvent2(std::ptr::null(), UNIDAD_LINEA, 2, v, h, 0) };
    if ev.is_null() {
        return Err(l::Rechazo::FalloSistema);
    }
    unsafe { CGEventSetFlags(ev, e.banderas.unwrap_or(0)) };
    publicar(em::Clase::Rueda, ev)
}

fn mover_puntero(x: f64, y: f64) -> Result<(), l::Rechazo> {
    let ev = unsafe { CGEventCreateMouseEvent(std::ptr::null(), m::tipo_cg::MOVER, Punto { x, y }, 0) };
    publicar(em::Clase::Raton, ev)
}

// ─────────────────────────── Tabla AX ───────────────────────────

/// Recorre la app `pid` y devuelve los candidatos con su referencia AX y su foto.
fn recorrer(pid: i32) -> Vec<(m::Candidato, Cf, m::Foto)> {
    let mut fuera = Vec::new();
    let Some(app) = (unsafe { Cf::de(AXUIElementCreateApplication(pid)) }) else { return fuera };
    unsafe { AXUIElementSetMessagingTimeout(app.0, 0.5) };
    let mut pila: Vec<(Cf, Option<&'static str>, usize)> = hijos(&app).into_iter().rev().map(|h| (h, None, 0)).collect();
    let mut vistos = 0usize;
    let limite = std::time::Instant::now() + TOPE_RECORRIDO;
    while let Some((el, capa_padre, prof)) = pila.pop() {
        vistos += 1;
        if vistos > MAX_NODOS || std::time::Instant::now() > limite {
            break;
        }
        let rol = texto_ax(&el, "AXRole");
        let subrol = texto_ax(&el, "AXSubrole");
        // Ni la contraseña ni nada debajo de ella; la barra de menús siempre está (no es objetivo de la tabla).
        if m::es_seguro(&rol, &subrol) || rol == "AXMenuBar" {
            continue;
        }
        let capa = m::capa(&rol, &subrol).or(capa_padre);
        if m::se_lista(&rol) {
            if let Some(foto) = foto_de(&el) {
                let [x, y, w, h] = foto.marco;
                let mut nombre = m::nombre_de(&texto_ax(&el, "AXTitle"), &texto_ax(&el, "AXDescription"), &texto_ax(&el, "AXPlaceholderValue"), &texto_ax(&el, "AXHelp"));
                let valor = if m::es_rol_texto(&rol) || rol == "AXStaticText" { Some(texto_ax(&el, "AXValue")).filter(|v| !v.is_empty()) } else { None };
                if nombre.is_empty() && rol == "AXStaticText" {
                    nombre = valor.clone().unwrap_or_default();
                }
                let vale = w > 0.0 && h > 0.0 && !(rol == "AXStaticText" && nombre.trim().is_empty());
                if vale {
                    let fila = l::FilaElemento { n: 0, rol: rol.clone(), nombre, x, y, w, h, habilitado: foto.habilitado, capa: capa.map(Into::into), seguro: false, valor: if rol == "AXStaticText" { None } else { valor } };
                    fuera.push((m::Candidato { fila, accionable: m::es_accionable(&rol) }, el.copia(), foto));
                }
            }
        }
        if prof < MAX_PROFUNDIDAD {
            for h in hijos(&el).into_iter().rev() {
                pila.push((h, capa, prof + 1));
            }
        }
    }
    fuera
}

fn leer_tabla() -> Result<l::TablaNativa, l::Rechazo> {
    if !accesibilidad_ok() {
        return Err(l::Rechazo::SinPermisoSistema);
    }
    let (pid, paquete) = app_al_frente().ok_or(l::Rechazo::FalloSistema)?;
    // StarSeed misma no se lista aquí (su tabla es la del DOM).
    let crudos = if pid == pid_propio() { Vec::new() } else { recorrer(pid) };
    let candidatos: Vec<m::Candidato> = crudos.iter().map(|(c, _, _)| c.clone()).collect();
    let (numeradas, recortada) = m::numerar(&candidatos, l::MAX_FILAS);
    let mut crudos: Vec<Option<(m::Candidato, Cf, m::Foto)>> = crudos.into_iter().map(Some).collect();
    let mut guardar = Vec::with_capacity(numeradas.len());
    let mut filas = Vec::with_capacity(numeradas.len());
    for (j, fila) in numeradas {
        if let Some((_, el, foto)) = crudos[j].take() {
            guardar.push((fila.n, foto, el));
        }
        filas.push(fila);
    }
    let mut w = interno();
    let (tabla, _caidas) = w.almacen.agregar(guardar); // las caídas sueltan su referencia al salir de aquí
    if pid != pid_propio() {
        w.objetivo = Some(pid);
    }
    Ok(l::TablaNativa { tabla, app: paquete, filas, recortada, coordenadas: None })
}

fn accion_elemento(el: &l::Elemento, modo: l::Modo) -> Result<l::Observado, l::Rechazo> {
    let (foto, refe) = {
        let w = interno();
        let (_, foto, refe) = w.almacen.buscar(el.tabla.as_deref(), el.n).ok_or(l::Rechazo::ElementoObsoleto)?;
        (foto.clone(), refe.copia())
    };
    let ahora = foto_de(&refe);
    if m::cambio(&foto, ahora.as_ref()).is_some() {
        return Err(l::Rechazo::ElementoObsoleto);
    }
    let rol = texto_ax(&refe, "AXRole");
    let subrol = texto_ax(&refe, "AXSubrole");
    let [x, y, w, h] = foto.marco;
    let (cx, cy) = (x + w / 2.0, y + h / 2.0);
    let ok = |via: &str| Ok(vec![("via".to_string(), via.to_string()), ("rol".to_string(), rol.clone())]);
    match el.accion {
        l::AccionElemento::Press => {
            if !foto.habilitado {
                return Err(l::Rechazo::FalloSistema);
            }
            let a = cfstr("AXPress").ok_or(l::Rechazo::FalloSistema)?;
            if unsafe { AXUIElementPerformAction(refe.0, a.0) } != 0 {
                return Err(l::Rechazo::FalloSistema);
            }
            ok("ax-press")
        }
        l::AccionElemento::Focus => {
            let a = cfstr("AXFocused").ok_or(l::Rechazo::FalloSistema)?;
            if unsafe { AXUIElementSetAttributeValue(refe.0, a.0, kCFBooleanTrue) } != 0 {
                return Err(l::Rechazo::FalloSistema);
            }
            ok("ax-focus")
        }
        l::AccionElemento::Type => {
            let texto = el.texto.as_deref().filter(|t| !t.is_empty() && t.chars().count() <= l::MAX_TEXTO).ok_or(l::Rechazo::SobreInvalido)?;
            // El elemento destino, no solo el foco: nunca se escribe en una contraseña.
            if m::es_seguro(&rol, &subrol) {
                return Err(l::Rechazo::SecureField);
            }
            if !m::es_rol_texto(&rol) {
                return Err(l::Rechazo::SinSoporte);
            }
            let foco = cfstr("AXFocused").ok_or(l::Rechazo::FalloSistema)?;
            if unsafe { AXUIElementSetAttributeValue(refe.0, foco.0, kCFBooleanTrue) } != 0 {
                return Err(l::Rechazo::FalloSistema);
            }
            if foco_contrasena() != Some(false) {
                return Err(l::Rechazo::SecureField);
            }
            let sel = cfstr("AXSelectedText").ok_or(l::Rechazo::FalloSistema)?;
            let valor = cfstr(texto).ok_or(l::Rechazo::FalloSistema)?;
            if unsafe { AXUIElementSetAttributeValue(refe.0, sel.0, valor.0) } != 0 {
                return Err(l::Rechazo::FalloSistema);
            }
            ok("ax-insert")
        }
        l::AccionElemento::Point => {
            if modo == l::Modo::Conducir {
                mover_puntero(cx, cy)?;
                ok("hid-move")
            } else {
                // En fondo se señala sin mover el puntero de la persona: se devuelve el centro para la tinta.
                Ok(vec![("via".into(), "overlay".into()), ("centro".into(), format!("{cx:.0},{cy:.0}"))])
            }
        }
    }
}

// ─────────────────────────── Abrir ───────────────────────────

fn abrir_con_sistema(que: &str) -> Result<l::Observado, l::Rechazo> {
    let (args, tipo): (Vec<String>, &str) = match m::destino_abrir(que)? {
        m::Destino::Enlace(u) => (vec![u], "enlace"),
        m::Destino::App(a) => (vec!["-a".into(), a], "app"),
        m::Destino::Carpeta(c) => {
            let ruta = match c.strip_prefix("~/") {
                Some(resto) => std::path::PathBuf::from(std::env::var_os("HOME").ok_or(l::Rechazo::FalloSistema)?).join(resto),
                None => std::path::PathBuf::from(&c),
            };
            // Solo carpetas: abrir un archivo podría ejecutarlo (.command, .app…).
            if !ruta.is_dir() {
                return Err(l::Rechazo::SinSoporte);
            }
            // (FF1221NR) Un paquete (app, instalador, flujo…) es una carpeta que `open` EJECUTA: nunca.
            if m::es_paquete_ejecutable(&c) || ruta.join("Contents").join("Info.plist").exists() {
                return Err(l::Rechazo::SinSoporte);
            }
            (vec![ruta.to_string_lossy().into_owned()], "carpeta")
        }
    };
    match std::process::Command::new("/usr/bin/open").args(&args).status() {
        Ok(s) if s.success() => Ok(vec![("via".into(), "open".into()), ("abierto".into(), tipo.into())]),
        _ => Err(l::Rechazo::FalloSistema),
    }
}

// ─────────────────────────── El motor ───────────────────────────

pub struct MotorMac;

pub fn motor() -> Box<dyn l::MotorEntradaPropia> {
    Box::new(MotorMac)
}

impl l::MotorEntradaPropia for MotorMac {
    fn nombre(&self) -> &'static str {
        "macos-cgevent"
    }

    fn estado(&self) -> l::EstadoSistema {
        l::EstadoSistema {
            pantalla_bloqueada: Some(crate::prestamo_ventana::sistema::pantalla_bloqueada()),
            foco_contrasena: foco_contrasena(),
            permiso_sistema: Some(accesibilidad_ok()),
            cmd_es_super: false,
        }
    }

    fn eventos(&self, eventos: &[l::Evento], modo: l::Modo) -> Result<l::Observado, l::Rechazo> {
        m::fondo_admite(eventos, modo)?;
        // Solo lo que ESCRIBE necesita el objetivo: un atajo global (⌘Espacio) vale con StarSeed al frente.
        // (FF1221NR) Un sobre a la vez en este motor: dos tramos de dos sobres no se intercalan.
        let _uno = uno_a_la_vez();
        if eventos.iter().any(|e| matches!(e.tipo, l::TipoEvento::Unicode | l::TipoEvento::KeyDown)) {
            asegurar_objetivo_teclado()?;
        }
        let mut hechos = 0usize;
        for e in eventos {
            nucleo::sigue_permitido()?;
            match e.tipo {
                l::TipoEvento::Sleep => std::thread::sleep(Duration::from_millis(e.ms.unwrap_or(0).min(l::MAX_SLEEP_MS))),
                l::TipoEvento::MouseMove | l::TipoEvento::MouseDown | l::TipoEvento::MouseUp | l::TipoEvento::MouseDrag => evento_raton(e)?,
                l::TipoEvento::KeyDown | l::TipoEvento::KeyUp => evento_tecla(e)?,
                l::TipoEvento::Unicode => evento_texto(e)?,
                l::TipoEvento::Scroll => evento_rueda(e)?,
            }
            hechos += 1;
        }
        Ok(vec![("via".into(), "hid-events".into()), ("eventos".into(), hechos.to_string())])
    }

    fn elemento(&self, el: &l::Elemento, modo: l::Modo) -> Result<l::Observado, l::Rechazo> {
        if !accesibilidad_ok() {
            return Err(l::Rechazo::SinPermisoSistema);
        }
        let _uno = uno_a_la_vez();
        accion_elemento(el, modo)
    }

    fn tecla_escribe(&self, e: &l::Evento) -> bool {
        m::tecla_escribe(e)
    }

    fn foco_contrasena_ahora(&self) -> Option<bool> {
        foco_contrasena()
    }

    fn propia_al_frente(&self) -> Option<bool> {
        app_al_frente().map(|(p, _)| p == pid_propio())
    }

    fn ventana_propia_en(&self, punto: Option<(f64, f64)>) -> Option<bool> {
        ventana_propia_en(punto)
    }

    fn reactivar_objetivo(&self) -> bool {
        reactivar_objetivo()
    }

    fn abrir(&self, que: &str) -> Result<l::Observado, l::Rechazo> {
        abrir_con_sistema(que)
    }

    fn soltar_todo(&self) {
        let (teclas, botones) = {
            let mut w = interno();
            (std::mem::take(&mut w.teclas), std::mem::take(&mut w.botones))
        };
        for c in teclas.into_iter().rev() {
            let ev = unsafe { CGEventCreateKeyboardEvent(std::ptr::null(), c, false) };
            if !ev.is_null() {
                unsafe { CGEventSetFlags(ev, 0) };
                let _ = publicar(em::Clase::Tecla, ev);
            }
        }
        let p = puntero();
        for b in botones {
            let tipo = match b {
                0 => m::tipo_cg::IZQ_ARRIBA,
                1 => m::tipo_cg::DER_ARRIBA,
                _ => m::tipo_cg::OTRO_ARRIBA,
            };
            let ev = unsafe { CGEventCreateMouseEvent(std::ptr::null(), tipo, p, b) };
            let _ = publicar(em::Clase::Boton, ev);
        }
    }

    fn tabla(&self) -> Result<l::TablaNativa, l::Rechazo> {
        leer_tabla()
    }
}

// ─────────────────────────── Vigía de entrada física ───────────────────────────

static VIGIA_EN_MARCHA: AtomicBool = AtomicBool::new(false);

fn hace_ms_por_clase() -> [Option<u64>; 4] {
    let mut salida = [None; 4];
    for c in em::CLASES {
        let mut mejor: Option<f64> = None;
        for t in em::tipos_de(c) {
            let s = unsafe { CGEventSourceSecondsSinceLastEventType(ESTADO_HID, *t) };
            if s.is_finite() && s >= 0.0 {
                mejor = Some(mejor.map_or(s, |x: f64| x.min(s)));
            }
        }
        salida[c as usize] = mejor.map(|s| (s * 1000.0) as u64);
    }
    salida
}

/// (FF1221NR) La llamada del tap de escucha: lo de la persona (sin la marca propia) pausa; su Esc cuenta para Esc×2.
extern "C" fn al_ver_evento(_proxy: CfRef, tipo: u32, ev: CfRef, dato: *mut c_void) -> CfRef {
    if m::tap_apagado(tipo) {
        // El sistema apagó el tap (tardó o la persona escribe una contraseña): lo enciende el bucle de `vigia_por_tap`.
        let _ = dato;
        return ev;
    }
    if ev.is_null() {
        return ev;
    }
    let (marca, tecla) = unsafe { (CGEventGetIntegerValueField(ev, CAMPO_USUARIO), CGEventGetIntegerValueField(ev, CAMPO_TECLA)) };
    let tipo_real = unsafe { CGEventGetType(ev) };
    if let Some(es_esc) = m::tap_cuenta(tipo_real, marca, tecla) {
        let ahora = nucleo::ahora_ms();
        if es_esc {
            nucleo::nota_esc_fisico(ahora);
        } else {
            nucleo::nota_entrada_local(ahora);
        }
    }
    ev
}

/// (FF1221NR) Vigía por CGEventTap de SOLO ESCUCHA: ve cada evento de la persona también MIENTRAS se inyecta (lo propio
/// lleva la marca `m::MARCA_PROPIA` en `kCGEventSourceUserData`). Devuelve `false` si el sistema no da el tap (falta el
/// permiso de Monitorización de entrada): entonces se usa el vigía por contadores.
fn vigia_por_tap() -> bool {
    // Sin dato: si el sistema lo apaga, el bucle de abajo lo vuelve a encender cada 200 ms.
    let tap = unsafe { CGEventTapCreate(TAP_SESION, TAP_CABEZA, OPCION_SOLO_ESCUCHA, m::mascara_vigia(), al_ver_evento, std::ptr::null_mut()) };
    let Some(tap) = Cf::de(tap) else { return false };
    let Some(fuente) = (unsafe { Cf::de(CFMachPortCreateRunLoopSource(std::ptr::null(), tap.0, 0)) }) else { return false };
    unsafe {
        CFRunLoopAddSource(CFRunLoopGetCurrent(), fuente.0, kCFRunLoopDefaultMode);
        CGEventTapEnable(tap.0, true);
    }
    nucleo::vigia_presente();
    while nucleo::en_marcha() {
        unsafe { CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.2, 0) };
        // Por si el sistema lo apagó: encendido de nuevo.
        unsafe { CGEventTapEnable(tap.0, true) };
    }
    unsafe { CGEventTapEnable(tap.0, false) };
    true
}

/// El vigía por contadores del HID (si no hay tap): no distingue lo propio de lo de la persona durante la inyección.
fn vigia_por_contadores() {
    nucleo::vigia_presente();
    let mut esc_antes = false;
    while nucleo::en_marcha() {
        let ahora = nucleo::ahora_ms();
        let propias = interno().propias.clone();
        if let Some(t) = em::evento_de_mano(&propias, ahora, hace_ms_por_clase()) {
            nucleo::nota_entrada_local(t);
        }
        let esc = unsafe { CGEventSourceKeyState(ESTADO_HID, m::TECLA_ESC) };
        if esc && !esc_antes && !propias.es_propio(em::Clase::Tecla, ahora) {
            nucleo::nota_esc_fisico(ahora);
        }
        esc_antes = esc;
        std::thread::sleep(Duration::from_millis(40));
    }
}

/// Arranca (una sola vez) el vigía mientras la puerta esté encendida y sin parar; se apaga solo después.
pub fn vigia_arrancar() {
    if VIGIA_EN_MARCHA.swap(true, Ordering::SeqCst) {
        return;
    }
    let r = std::thread::Builder::new().name("vigia-puerta-propia".into()).spawn(|| {
        if !vigia_por_tap() {
            vigia_por_contadores();
        }
        nucleo::vigia_ausente();
        VIGIA_EN_MARCHA.store(false, Ordering::SeqCst);
    });
    if r.is_err() {
        VIGIA_EN_MARCHA.store(false, Ordering::SeqCst);
    }
}
