//! (CTL1224A) La captura continua de macOS (ScreenCaptureKit) para el control remoto.
//!
//! Medido en una Mac M1 el 24-12: pedir una foto de la pantalla por cuadro (`xcap`) daba 1–2 cuadros/s; con un flujo de
//! ScreenCaptureKit el sistema entrega la pantalla YA reducida por la GPU y solo cuando cambia: 28 cuadros/s con un 3 % de CPU.
//!
//! · Sin enlazar el framework: se carga con `dlopen` y las clases se buscan por nombre. La app sigue abriendo en macOS 10.15;
//!   donde no exista (antes de 12.3) `capturar` dice `NoHay` y se usa `xcap` como siempre.
//! · Usa el MISMO permiso («Grabación de pantalla»); aquí no se pide ni se contesta ningún aviso.
//! · Guarda UN cuadro, el más nuevo, en memoria; `cerrar` para el flujo y lo borra. El flujo solo vive mientras hay control.
//! · Si la persona lo corta desde la barra de menús de macOS, no se vuelve a abrir ni se busca otra vía hasta que se pida una
//!   pantalla nueva.

use block2::RcBlock;
use dispatch2::DispatchQueue;
use objc2::rc::{Allocated, Retained};
use objc2::runtime::{AnyClass, AnyObject, Bool, NSObject};
use objc2::{define_class, msg_send, AnyThread, DefinedClass, Encode, Encoding};
use objc2_foundation::{NSArray, NSError};
use std::ffi::c_void;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::sync_channel;
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::Duration;

/// Cuadros por segundo como mucho.
const FPS_MAX: i32 = 30;
/// Lo que se espera a cada paso de abrir el flujo y al primer cuadro.
const ESPERA_PASO: Duration = Duration::from_secs(3);
/// `SCStreamErrorUserStopped`: la persona pulsó «Dejar de compartir» en macOS.
const ERROR_PARADO_POR_PERSONA: isize = -3817;
const BGRA: u32 = 0x4247_5241;
const SOLO_LECTURA: u64 = 1;

#[repr(C)]
#[derive(Clone, Copy)]
struct CMTime {
    valor: i64,
    escala: i32,
    marcas: u32,
    epoca: i64,
}
// SAFETY: es la estructura `CMTime` de CoreMedia, campo a campo.
unsafe impl Encode for CMTime {
    const ENCODING: Encoding = Encoding::Struct("?", &[i64::ENCODING, i32::ENCODING, u32::ENCODING, i64::ENCODING]);
}

#[link(name = "CoreMedia", kind = "framework")]
extern "C" {
    fn CMSampleBufferGetImageBuffer(b: *const c_void) -> *const c_void;
}
#[link(name = "CoreVideo", kind = "framework")]
extern "C" {
    fn CVPixelBufferLockBaseAddress(b: *const c_void, marcas: u64) -> i32;
    fn CVPixelBufferUnlockBaseAddress(b: *const c_void, marcas: u64) -> i32;
    fn CVPixelBufferGetBaseAddress(b: *const c_void) -> *const u8;
    fn CVPixelBufferGetBytesPerRow(b: *const c_void) -> usize;
    fn CVPixelBufferGetWidth(b: *const c_void) -> usize;
    fn CVPixelBufferGetHeight(b: *const c_void) -> usize;
    fn CVPixelBufferGetPixelFormatType(b: *const c_void) -> u32;
}
#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGMainDisplayID() -> u32;
    fn CGDisplayPixelsWide(d: u32) -> usize;
    fn CGDisplayPixelsHigh(d: u32) -> usize;
}
extern "C" {
    fn dlopen(ruta: *const std::ffi::c_char, modo: i32) -> *mut c_void;
}

/// El cuadro más nuevo que entregó el sistema: BGRA sin relleno al final de cada fila.
#[derive(Default)]
pub struct Fotograma {
    pub bgra: Vec<u8>,
    pub ancho: u32,
    pub alto: u32,
    /// Sube con cada cuadro; 0 = todavía ninguno.
    pub serie: u64,
    generacion: u64,
}

fn ultimo() -> MutexGuard<'static, Fotograma> {
    static U: OnceLock<Mutex<Fotograma>> = OnceLock::new();
    U.get_or_init(|| Mutex::new(Fotograma::default())).lock().unwrap_or_else(|e| e.into_inner())
}

/// Cada flujo lleva su generación: lo que entregue uno ya cerrado no se mezcla con el nuevo.
static GENERACION: AtomicU64 = AtomicU64::new(0);
static SERIE: AtomicU64 = AtomicU64::new(0);
/// El flujo de esta generación murió (pantalla desconectada, reposo…): se abre otro.
static MURIO: AtomicU64 = AtomicU64::new(0);
static PARADO_POR_PERSONA: AtomicBool = AtomicBool::new(false);
/// Aquí ScreenCaptureKit no sirve (sistema antiguo o no arrancó): `xcap` hasta la próxima pantalla.
static ROTO: AtomicBool = AtomicBool::new(false);

#[derive(Debug)]
struct Datos {
    generacion: u64,
}

define_class!(
    // SAFETY: NSObject no pide nada a sus subclases y esta no implementa Drop.
    #[unsafe(super(NSObject))]
    #[name = "StarSeedCapturaPantalla"]
    #[ivars = Datos]
    #[derive(Debug)]
    struct Receptor;

    impl Receptor {
        #[unsafe(method(stream:didOutputSampleBuffer:ofType:))]
        fn cuadro(&self, _flujo: &AnyObject, muestra: *const c_void, tipo: isize) {
            if tipo == 0 && !muestra.is_null() {
                // SAFETY: `muestra` es el CMSampleBuffer que el sistema presta durante esta llamada.
                unsafe { guardar(muestra, self.ivars().generacion) };
            }
        }

        #[unsafe(method(stream:didStopWithError:))]
        fn parado(&self, _flujo: &AnyObject, error: Option<&NSError>) {
            if error.is_some_and(|e| e.code() == ERROR_PARADO_POR_PERSONA) {
                PARADO_POR_PERSONA.store(true, Ordering::SeqCst);
            }
            MURIO.fetch_max(self.ivars().generacion, Ordering::SeqCst);
        }
    }
);

impl Receptor {
    fn nuevo(generacion: u64) -> Retained<Self> {
        let este = Self::alloc().set_ivars(Datos { generacion });
        // SAFETY: `init` de NSObject.
        unsafe { msg_send![super(este), init] }
    }
}

/// Copia los píxeles a `ultimo()`. Con la pantalla quieta el sistema avisa sin imagen: no hay nada que copiar.
unsafe fn guardar(muestra: *const c_void, generacion: u64) {
    let imagen = CMSampleBufferGetImageBuffer(muestra);
    if imagen.is_null() || CVPixelBufferGetPixelFormatType(imagen) != BGRA || CVPixelBufferLockBaseAddress(imagen, SOLO_LECTURA) != 0 {
        return;
    }
    let (w, h, paso) = (CVPixelBufferGetWidth(imagen), CVPixelBufferGetHeight(imagen), CVPixelBufferGetBytesPerRow(imagen));
    let base = CVPixelBufferGetBaseAddress(imagen);
    if !base.is_null() && w > 0 && h > 0 && paso >= w * 4 {
        let mut u = ultimo();
        // Con el cerrojo puesto: `cerrar` sube la generación y borra el cuadro bajo este mismo cerrojo.
        if GENERACION.load(Ordering::SeqCst) == generacion {
            u.bgra.clear();
            u.bgra.reserve(w * h * 4);
            for y in 0..h {
                u.bgra.extend_from_slice(std::slice::from_raw_parts(base.add(y * paso), w * 4));
            }
            u.ancho = w as u32;
            u.alto = h as u32;
            u.serie = SERIE.fetch_add(1, Ordering::SeqCst) + 1;
            u.generacion = generacion;
        }
    }
    CVPixelBufferUnlockBaseAddress(imagen, SOLO_LECTURA);
}

struct Flujo {
    flujo: Retained<AnyObject>,
    _receptor: Retained<Receptor>,
    generacion: u64,
    lado: u32,
    pantalla: (u32, usize, usize),
}
// SAFETY: SCStream y el receptor se usan desde cualquier hilo (sus avisos llegan por una cola propia); aquí, bajo un cerrojo.
unsafe impl Send for Flujo {}

impl Drop for Flujo {
    fn drop(&mut self) {
        // SAFETY: selector de SCStream; el bloque de fin es opcional.
        unsafe {
            let sin_aviso: Option<&block2::Block<dyn Fn(*mut NSError)>> = None;
            let _: () = msg_send![&*self.flujo, stopCaptureWithCompletionHandler: sin_aviso];
        }
    }
}

fn abierto() -> MutexGuard<'static, Option<Flujo>> {
    static A: OnceLock<Mutex<Option<Flujo>>> = OnceLock::new();
    A.get_or_init(|| Mutex::new(None)).lock().unwrap_or_else(|e| e.into_inner())
}

/// Las clases de ScreenCaptureKit, si este macOS las tiene.
fn disponible() -> bool {
    static D: OnceLock<bool> = OnceLock::new();
    *D.get_or_init(|| {
        // SAFETY: cadena terminada en cero; RTLD_LAZY.
        let asa = unsafe { dlopen(c"/System/Library/Frameworks/ScreenCaptureKit.framework/ScreenCaptureKit".as_ptr(), 1) };
        !asa.is_null() && [c"SCStream", c"SCStreamConfiguration", c"SCContentFilter", c"SCShareableContent"].iter().all(|n| AnyClass::get(n).is_some())
    })
}

fn pantalla_principal() -> (u32, usize, usize) {
    // SAFETY: funciones de solo lectura de CoreGraphics.
    unsafe {
        let d = CGMainDisplayID();
        (d, CGDisplayPixelsWide(d), CGDisplayPixelsHigh(d))
    }
}

struct Contenido(Retained<AnyObject>);
// SAFETY: SCShareableContent es inmutable.
unsafe impl Send for Contenido {}

/// La `SCDisplay` de la pantalla principal.
unsafe fn buscar_pantalla(id: u32) -> Option<Retained<AnyObject>> {
    let (tx, rx) = sync_channel::<Option<Contenido>>(1);
    let bloque = RcBlock::new(move |contenido: *mut AnyObject, _error: *mut NSError| {
        // SAFETY: el sistema presta el objeto durante la llamada; se retiene para usarlo después.
        let _ = tx.try_send(unsafe { Retained::retain(contenido) }.map(Contenido));
    });
    let _: () = msg_send![AnyClass::get(c"SCShareableContent")?, getShareableContentExcludingDesktopWindows: Bool::NO, onScreenWindowsOnly: Bool::YES, completionHandler: &*bloque];
    let contenido = rx.recv_timeout(ESPERA_PASO).ok()??.0;
    let pantallas: Retained<NSArray<AnyObject>> = msg_send![&*contenido, displays];
    let cuantas: usize = msg_send![&*pantallas, count];
    (0..cuantas).find_map(|i| {
        let p: Retained<AnyObject> = msg_send![&*pantallas, objectAtIndex: i];
        let suya: u32 = msg_send![&*p, displayID];
        (suya == id).then_some(p)
    })
}

unsafe fn abrir(lado: u32) -> Option<Flujo> {
    let pantalla = pantalla_principal();
    let (w, h) = crate::control_entrada_logica::escalar(u32::try_from(pantalla.1).ok()?, u32::try_from(pantalla.2).ok()?, lado);
    if w == 0 || h == 0 {
        return None;
    }
    let display = buscar_pantalla(pantalla.0)?;
    let ninguna: Retained<NSArray<AnyObject>> = NSArray::new();
    let filtro: Allocated<AnyObject> = msg_send![AnyClass::get(c"SCContentFilter")?, alloc];
    let filtro: Retained<AnyObject> = msg_send![filtro, initWithDisplay: &*display, excludingWindows: &*ninguna];
    let ajustes: Retained<AnyObject> = msg_send![AnyClass::get(c"SCStreamConfiguration")?, new];
    let _: () = msg_send![&*ajustes, setWidth: w as usize];
    let _: () = msg_send![&*ajustes, setHeight: h as usize];
    let _: () = msg_send![&*ajustes, setPixelFormat: BGRA];
    let _: () = msg_send![&*ajustes, setMinimumFrameInterval: CMTime { valor: 1, escala: FPS_MAX, marcas: 1, epoca: 0 }];
    let _: () = msg_send![&*ajustes, setQueueDepth: 3isize];
    let _: () = msg_send![&*ajustes, setShowsCursor: Bool::NO]; // como `xcap`: quien controla ya ve su puntero

    let generacion = {
        let mut u = ultimo();
        *u = Fotograma::default();
        GENERACION.fetch_add(1, Ordering::SeqCst) + 1
    };
    let receptor = Receptor::nuevo(generacion);
    let flujo: Allocated<AnyObject> = msg_send![AnyClass::get(c"SCStream")?, alloc];
    let flujo: Retained<AnyObject> = msg_send![flujo, initWithFilter: &*filtro, configuration: &*ajustes, delegate: &*receptor];
    let cola = DispatchQueue::new("app.starseed.captura", None);
    let puesta: Result<(), Retained<NSError>> = msg_send![&*flujo, addStreamOutput: &*receptor, type: 0isize, sampleHandlerQueue: &*cola, error: _];
    puesta.ok()?;
    let (tx, rx) = sync_channel::<bool>(1);
    let bloque = RcBlock::new(move |error: *mut NSError| {
        let _ = tx.try_send(error.is_null());
    });
    let _: () = msg_send![&*flujo, startCaptureWithCompletionHandler: &*bloque];
    // Desde aquí, soltar `Flujo` para la captura.
    let f = Flujo { flujo, _receptor: receptor, generacion, lado, pantalla };
    rx.recv_timeout(ESPERA_PASO).ok()?.then_some(f)
}

/// Lo que se pudo hacer con la captura continua.
pub enum Captura<T> {
    /// Aquí no hay ScreenCaptureKit (o no arrancó): usa `xcap`.
    NoHay,
    /// La persona cortó la captura desde macOS: no se busca otra vía.
    Cortada,
    Cuadro(T),
}

/// Llama a `usar` con el cuadro más nuevo; abre el flujo la primera vez (o si cambió la pantalla o se pide más tamaño).
pub fn capturar<T>(lado: u32, usar: impl FnOnce(&Fotograma) -> T) -> Captura<T> {
    if PARADO_POR_PERSONA.load(Ordering::SeqCst) {
        return Captura::Cortada;
    }
    if ROTO.load(Ordering::SeqCst) || !disponible() {
        return Captura::NoHay;
    }
    let mut a = abierto();
    let sirve = a.as_ref().is_some_and(|f| f.lado >= lado && f.pantalla == pantalla_principal() && MURIO.load(Ordering::SeqCst) < f.generacion);
    if !sirve {
        *a = None;
        // SAFETY: selectores y firmas de ScreenCaptureKit (macOS 12.3+), comprobados en una Mac M1 con macOS 26.
        *a = objc2::rc::autoreleasepool(|_| unsafe { abrir(lado) });
    }
    let Some(generacion) = a.as_ref().map(|f| f.generacion) else {
        ROTO.store(true, Ordering::SeqCst);
        return Captura::NoHay;
    };
    let t0 = std::time::Instant::now();
    loop {
        {
            let u = ultimo();
            if u.serie > 0 && u.generacion == generacion {
                return Captura::Cuadro(usar(&u));
            }
        }
        if PARADO_POR_PERSONA.load(Ordering::SeqCst) {
            return Captura::Cortada;
        }
        if t0.elapsed() > ESPERA_PASO {
            *a = None;
            ROTO.store(true, Ordering::SeqCst);
            return Captura::NoHay;
        }
        std::thread::sleep(Duration::from_millis(5));
    }
}

/// Para el flujo y borra el cuadro de la memoria.
pub fn cerrar() {
    let mut a = abierto();
    *a = None;
    let mut u = ultimo();
    GENERACION.fetch_add(1, Ordering::SeqCst);
    *u = Fotograma::default();
}

/// Al pedir una pantalla nueva: se vuelve a probar lo que falló o lo que la persona cortó en la anterior.
pub fn reiniciar() {
    ROTO.store(false, Ordering::SeqCst);
    PARADO_POR_PERSONA.store(false, Ordering::SeqCst);
}
