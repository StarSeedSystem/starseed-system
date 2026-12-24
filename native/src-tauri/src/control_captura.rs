//! (CTL1118L · CTL1119C) Captura de la pantalla principal con la cabecera de 12 bytes del seam, compartida por
//! macOS (`control_pantalla_escritorio`) y Linux/X11. En Linux intenta primero MIT-SHM (memoria compartida) y solo
//! si no está usa `xcap`; en macOS, la captura continua de ScreenCaptureKit (`control_captura_mac`) y, si no la hay, `xcap`.
//! La reducción se hace antes de codificar el JPEG.

use crate::control_calidad_logica as q;
use crate::control_entrada_logica as l;
use std::sync::atomic::{AtomicU8, Ordering};

/// Un cuadro listo para el seam: cabecera de 12 bytes + JPEG. `igual` evita reenviar lo que no cambió.
pub struct Cuadro {
    pub jpeg: Vec<u8>,
    pub ancho: u32,
    pub alto: u32,
    pub huella: Option<u64>,
    pub igual: bool,
}

static ULTIMA_VIA: AtomicU8 = AtomicU8::new(0);

/// Tamaño en píxeles de la pantalla principal (para `control_estado_aparato`).
pub fn tamano_principal() -> Option<(u32, u32)> {
    let ms = xcap::Monitor::all().ok()?;
    let p = ms.iter().find(|m| m.is_primary().unwrap_or(false)).or(ms.first())?;
    Some((p.width().ok()?, p.height().ok()?))
}

/// Vía realmente usada por la última captura: `xshm`, `sck` (ScreenCaptureKit) o `xcap`.
pub fn via_actual() -> &'static str {
    match ULTIMA_VIA.load(Ordering::Relaxed) {
        1 => "xshm",
        2 => "sck",
        _ => "xcap",
    }
}

/// Segunda vía fluida preparada (GStreamer + VP8 por WebRTC), si la AppImage la trae.
pub fn via_fluida() -> Option<&'static str> {
    #[cfg(target_os = "linux")]
    {
        q::via_fluida(capacidades_linux())
    }
    #[cfg(not(target_os = "linux"))]
    {
        None
    }
}

/// Suelta lo que la captura tenga abierto (en macOS, el flujo y su último cuadro). La siguiente captura lo vuelve a abrir.
pub fn cerrar() {
    #[cfg(target_os = "macos")]
    crate::control_captura_mac::cerrar();
}

/// Se llama al abrir una pantalla nueva: si la vía rápida falló antes, se vuelve a probar.
pub fn reiniciar_via() {
    #[cfg(target_os = "macos")]
    crate::control_captura_mac::reiniciar();
    #[cfg(target_os = "linux")]
    {
        xshm::reiniciar();
        ULTIMA_VIA.store(0, Ordering::Relaxed);
    }
}

pub fn capturar_jpeg(lado: u32, calidad: u8, numero: u32) -> Option<(Vec<u8>, u32, u32)> {
    let c = capturar_cuadro(lado, calidad, numero, None)?;
    Some((c.jpeg, c.ancho, c.alto))
}

/// Captura, detecta si es igual a la anterior por la huella de bloques y, solo si cambió, reduce y codifica.
pub fn capturar_cuadro(lado: u32, calidad: u8, numero: u32, huella_previa: Option<u64>) -> Option<Cuadro> {
    #[cfg(target_os = "linux")]
    {
        // DIR1129A: para capturar solo hace falta saber de X11/MIT-SHM (una conexión al servidor X, sin lanzar procesos).
        let (x11, xshm) = capacidades_x11();
        if q::via_linux(q::Capacidades { x11, xshm, ..Default::default() }) == q::Via::Xshm {
            if let Some(c) = xshm::capturar(lado, calidad, numero, huella_previa) {
                ULTIMA_VIA.store(1, Ordering::Relaxed);
                return Some(c);
            }
        }
        ULTIMA_VIA.store(0, Ordering::Relaxed);
    }
    #[cfg(target_os = "macos")]
    {
        use crate::control_captura_mac::{capturar, Captura};
        match capturar(lado, |f| cuadro_de_bgra(&f.bgra, f.ancho, f.alto, lado, calidad, numero, huella_previa)) {
            Captura::Cuadro(c) => {
                ULTIMA_VIA.store(2, Ordering::Relaxed);
                return c;
            }
            Captura::Cortada => return None,
            Captura::NoHay => ULTIMA_VIA.store(0, Ordering::Relaxed),
        }
    }
    capturar_xcap(lado, calidad, numero, huella_previa)
}

fn capturar_xcap(lado: u32, calidad: u8, numero: u32, huella_previa: Option<u64>) -> Option<Cuadro> {
    let ms = xcap::Monitor::all().ok()?;
    let mon = ms.iter().find(|m| m.is_primary().unwrap_or(false)).or(ms.first())?;
    let img = mon.capture_image().ok()?;
    let (ancho, alto) = img.dimensions();
    let mut bgra = img.into_raw();
    for p in bgra.chunks_exact_mut(4) {
        p.swap(0, 2);
    }
    cuadro_de_bgra(&bgra, ancho, alto, lado, calidad, numero, huella_previa)
}

/// De los píxeles de la pantalla (BGRA/BGRX, sin relleno por fila) al cuadro: si nada cambió, `igual`; si no, reduce y codifica.
fn cuadro_de_bgra(raw: &[u8], ancho: u32, alto: u32, lado: u32, calidad: u8, numero: u32, huella_previa: Option<u64>) -> Option<Cuadro> {
    let huella = Some(q::huella_completa(raw));
    let (w, h) = l::escalar(ancho, alto, lado);
    if huella == huella_previa {
        return Some(Cuadro { jpeg: Vec::new(), ancho: w, alto: h, huella, igual: true });
    }
    let jpeg = if (w, h) == (ancho, alto) {
        codificar(raw, w, h, calidad, numero)?
    } else {
        codificar(&q::reducir_bgra(raw, ancho, alto, w, h)?, w, h, calidad, numero)?
    };
    Some(Cuadro { jpeg, ancho: w, alto: h, huella, igual: false })
}

/// Cabecera de 12 bytes + JPEG 4:2:0 (el mismo muestreo de color que lleva luego el vídeo: pesa menos y no se pierde nada más).
fn codificar(bgra: &[u8], w: u32, h: u32, calidad: u8, numero: u32) -> Option<Vec<u8>> {
    let (w, h) = (u16::try_from(w).ok()?, u16::try_from(h).ok()?);
    let mut salida = Vec::with_capacity(256 * 1024);
    salida.extend_from_slice(&l::cabecera_cuadro(numero, w, h, 0));
    let mut cod = jpeg_encoder::Encoder::new(&mut salida, calidad);
    cod.set_sampling_factor(jpeg_encoder::SamplingFactor::R_4_2_0);
    cod.encode(bgra, w, h, jpeg_encoder::ColorType::Bgra).ok()?;
    Some(salida)
}

#[cfg(target_os = "linux")]
fn comando_ok(programa: &str, args: &[&str]) -> bool {
    let mut cmd = std::process::Command::new(programa);
    crate::entorno_hijos::aplicar_a_comando(&mut cmd);
    crate::entorno_hijos::registro_gst_propio(&mut cmd); // DIR1129A: registro aparte del de la app
    cmd.args(args)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

/// (DIR1129A) Lo que la CAPTURA necesita saber: ¿hay servidor X? ¿tiene MIT-SHM? Una conexión, sin lanzar procesos; se mira una vez.
#[cfg(target_os = "linux")]
fn capacidades_x11() -> (bool, bool) {
    use std::sync::OnceLock;
    static X: OnceLock<(bool, bool)> = OnceLock::new();
    *X.get_or_init(|| {
        use x11rb::connection::RequestConnection;
        use x11rb::protocol::shm::{self, ConnectionExt as _};
        use x11rb::rust_connection::RustConnection;

        let Ok((conn, _)) = RustConnection::connect(None) else {
            return (false, false);
        };
        let extension = conn.extension_information(shm::X11_EXTENSION_NAME).ok().flatten().is_some();
        let version = conn.shm_query_version().ok().and_then(|k| k.reply().ok());
        (true, extension && version.is_some_and(|v| v.major_version >= 1))
    })
}

/// (GStreamer, VP8 por WebRTC) según la sonda; None mientras no haya terminado.
#[cfg(target_os = "linux")]
static SONDA_GST: std::sync::OnceLock<(bool, bool)> = std::sync::OnceLock::new();

/// (DIR1129A) GStreamer se sondea APARTE y en segundo plano, una vez. Son seis `gst-inspect-1.0`; si el registro de plugins
/// hay que reconstruirlo tardan 10 s o más (medido en la Maggabox), y antes eso iba dentro de la PRIMERA captura: la pantalla
/// del control tardaba 18 s en arrancar y la orden caducaba en quien controla. Ahora ni la captura ni `pantalla-iniciar` esperan.
#[cfg(target_os = "linux")]
pub fn sondear_gstreamer_en_fondo() {
    static LANZADA: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    if LANZADA.swap(true, Ordering::SeqCst) {
        return;
    }
    let _ = std::thread::Builder::new().name("control-gst".into()).spawn(|| {
        let t0 = std::time::Instant::now();
        let gstreamer = comando_ok("gst-inspect-1.0", &["--version"]);
        let vp8_webrtc = gstreamer && ["ximagesrc", "vp8enc", "rtpvp8pay", "webrtcbin", "nicesrc", "appsink", "opusenc", "videoconvert"].iter().all(|e| comando_ok("gst-inspect-1.0", &[e]));
        let _ = SONDA_GST.set((gstreamer, vp8_webrtc));
        let si = |b: bool| if b { "si" } else { "no" };
        crate::ble::nota(None, "control-pantalla", &format!("marca paso=sonda-gstreamer ms={} gstreamer={} vp8_webrtc={}", t0.elapsed().as_millis(), si(gstreamer), si(vp8_webrtc)));
    });
}

/// Lo que este Linux puede. NO espera: X11/MIT-SHM se miran al momento; GStreamer sale de la sonda en segundo plano
/// (mientras no termina cuenta como «no», y la segunda vía fluida simplemente aún no se anuncia).
#[cfg(target_os = "linux")]
pub fn capacidades_linux() -> q::Capacidades {
    let (x11, xshm) = capacidades_x11();
    sondear_gstreamer_en_fondo();
    let (gstreamer, vp8_webrtc) = SONDA_GST.get().copied().unwrap_or((false, false));
    q::Capacidades { x11, xshm, gstreamer, vp8_webrtc }
}

/// (CTL1128L · DIR1129A) Al abrir una sesión de control se deja listo lo que NO es capturar: saber de X11/MIT-SHM y lanzar la
/// sonda de GStreamer. Aquí no se mira la pantalla.
#[cfg(target_os = "linux")]
pub fn preparar_linux() {
    let _ = capacidades_x11();
    sondear_gstreamer_en_fondo();
}

#[cfg(target_os = "linux")]
mod xshm {
    use super::*;
    use std::sync::{Mutex, OnceLock};
    use x11rb::connection::{Connection, RequestConnection};
    use x11rb::protocol::shm::{self, ConnectionExt as _, Seg};
    use x11rb::protocol::xproto::{ImageFormat, ImageOrder, VisualClass, Window};
    use x11rb::rust_connection::RustConnection;

    static SHM: OnceLock<Mutex<Option<Shm>>> = OnceLock::new();
    static ROTO: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

    pub fn reiniciar() {
        ROTO.store(false, Ordering::Relaxed);
        if let Some(m) = SHM.get() {
            if let Ok(mut g) = m.lock() {
                *g = None;
            }
        }
    }

    struct Shm {
        conn: RustConnection,
        root: Window,
        ancho: u16,
        alto: u16,
        shmid: libc::c_int,
        addr: *mut u8,
        seg: Seg,
    }

    unsafe impl Send for Shm {}

    impl Shm {
        fn crear() -> Option<Self> {
            let (conn, n) = RustConnection::connect(None).ok()?;
            conn.extension_information(shm::X11_EXTENSION_NAME).ok().flatten()?;
            let version = conn.shm_query_version().ok()?.reply().ok()?;
            if version.major_version < 1 {
                return None;
            }
            let setup = conn.setup();
            let pantalla = &setup.roots[n];
            if setup.image_byte_order != ImageOrder::LSB_FIRST {
                return None;
            }
            let visual = pantalla
                .allowed_depths
                .iter()
                .find(|d| d.depth == pantalla.root_depth)?
                .visuals
                .iter()
                .find(|v| v.visual_id == pantalla.root_visual)?;
            if visual.class != VisualClass::TRUE_COLOR
                || visual.red_mask != 0x00ff_0000
                || visual.green_mask != 0x0000_ff00
                || visual.blue_mask != 0x0000_00ff
            {
                return None;
            }
            let formato = setup.pixmap_formats.iter().find(|f| f.depth == pantalla.root_depth)?;
            if formato.bits_per_pixel != 32 || formato.scanline_pad != 32 {
                return None;
            }
            let (root, ancho, alto) = (pantalla.root, pantalla.width_in_pixels, pantalla.height_in_pixels);
            if ancho == 0 || alto == 0 {
                return None;
            }
            let tamano = ancho as usize * alto as usize * 4;
            let shmid = unsafe { libc::shmget(libc::IPC_PRIVATE, tamano, libc::IPC_CREAT | 0o600) };
            if shmid < 0 {
                return None;
            }
            let addr = unsafe { libc::shmat(shmid, std::ptr::null(), 0) };
            if addr as isize == -1 {
                unsafe {
                    libc::shmctl(shmid, libc::IPC_RMID, std::ptr::null_mut());
                }
                return None;
            }
            let limpiar = |addr: *mut libc::c_void, shmid: libc::c_int| unsafe {
                libc::shmdt(addr);
                libc::shmctl(shmid, libc::IPC_RMID, std::ptr::null_mut());
            };
            let seg = match conn.generate_id() {
                Ok(s) => s,
                Err(_) => {
                    limpiar(addr, shmid);
                    return None;
                }
            };
            let attach = match conn.shm_attach(seg, shmid as u32, false) {
                Ok(a) => a,
                Err(_) => {
                    limpiar(addr, shmid);
                    return None;
                }
            };
            if attach.check().is_err() {
                limpiar(addr, shmid);
                return None;
            }
            Some(Self { conn, root, ancho, alto, shmid, addr: addr as *mut u8, seg })
        }

        fn capturar(&mut self, lado: u32, calidad: u8, numero: u32, huella_previa: Option<u64>) -> Option<Cuadro> {
            let cookie = self
                .conn
                .shm_get_image(self.root, 0, 0, self.ancho, self.alto, !0, u8::from(ImageFormat::Z_PIXMAP), self.seg, 0)
                .ok()?;
            let reply = cookie.reply().ok()?;
            let necesarios = self.ancho as usize * self.alto as usize * 4;
            if reply.size as usize != necesarios {
                return None;
            }
            let raw = unsafe { std::slice::from_raw_parts(self.addr, necesarios) };
            super::cuadro_de_bgra(raw, u32::from(self.ancho), u32::from(self.alto), lado, calidad, numero, huella_previa)
        }
    }

    impl Drop for Shm {
        fn drop(&mut self) {
            let _ = self.conn.shm_detach(self.seg);
            let _ = self.conn.flush();
            unsafe {
                libc::shmdt(self.addr as *const libc::c_void);
                libc::shmctl(self.shmid, libc::IPC_RMID, std::ptr::null_mut());
            }
        }
    }

    pub fn capturar(lado: u32, calidad: u8, numero: u32, huella_previa: Option<u64>) -> Option<Cuadro> {
        if ROTO.load(Ordering::Relaxed) {
            return None;
        }
        let mutex = SHM.get_or_init(|| Mutex::new(None));
        let mut guard = mutex.lock().unwrap_or_else(|e| e.into_inner());
        if guard.is_none() {
            match Shm::crear() {
                Some(s) => *guard = Some(s),
                None => {
                    ROTO.store(true, Ordering::Relaxed);
                    return None;
                }
            }
        }
        let resultado = guard.as_mut().and_then(|s| s.capturar(lado, calidad, numero, huella_previa));
        if resultado.is_none() {
            *guard = None;
            ROTO.store(true, Ordering::Relaxed);
        }
        resultado
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn ctl1224a_el_cuadro_lleva_la_cabecera_y_un_jpeg_con_los_colores_en_su_sitio() {
        // Pantalla azul puro en BGRA; el JPEG tiene que salir azul (y no rojo) con el tamaño reducido.
        let raw: Vec<u8> = [255u8, 0, 0, 255].repeat(640 * 400);
        let c = cuadro_de_bgra(&raw, 640, 400, 320, 60, 7, None).expect("cuadro");
        assert_eq!((c.ancho, c.alto, c.igual), (320, 200, false));
        assert_eq!(&c.jpeg[..4], &7u32.to_le_bytes());
        let img = image::load_from_memory(&c.jpeg[l::CABECERA_CUADRO..]).expect("JPEG válido").to_rgb8();
        assert_eq!(img.dimensions(), (320, 200));
        let p = img.get_pixel(160, 100);
        assert!(p[2] > 240 && p[0] < 16 && p[1] < 16, "{p:?}");
        // La misma pantalla otra vez: no se codifica nada.
        let igual = cuadro_de_bgra(&raw, 640, 400, 320, 60, 8, c.huella).expect("cuadro");
        assert!(igual.igual && igual.jpeg.is_empty());
    }

    /// `Xvfb :99 -screen 0 1920x1080x24 & DISPLAY=:99 cargo test --release --lib ctl1224a_ritmo -- --ignored --nocapture`
    #[test]
    #[ignore = "necesita un servidor X (Xvfb) en DISPLAY; mide, mejor con --release"]
    fn ctl1224a_ritmo_de_la_captura_real() {
        for lado in [1280, 960] {
            let t0 = std::time::Instant::now();
            let mut bytes = 0;
            for n in 1..=30 {
                bytes = capturar_cuadro(lado, 60, n, None).expect("captura").jpeg.len();
            }
            let con_cambios = t0.elapsed() / 30;
            let huella = capturar_cuadro(lado, 60, 1, None).expect("captura").huella;
            let t0 = std::time::Instant::now();
            let iguales = (0..30).filter(|n| capturar_cuadro(lado, 60, *n, huella).is_some_and(|c| c.igual)).count();
            println!("lado={lado} via={} cuadro={con_cambios:?} bytes={bytes} quieta={:?} iguales={iguales}/30", via_actual(), t0.elapsed() / 30);
        }
    }
}
