//! FF1221 · FFS1221-08 — Captura PROPIA del control directo: esta neurona se mira a sí misma para que Astraura actúe
//! sobre ella (Freefall `Capturer` + `FrameRing` + `FrameGuard`). La parte pura está en `control_captura_propia_logica.rs`.
//!
//! · Solo corre con la puerta propia encendida y sin parar EN esta neurona (`puerta-propia.json`, local, la misma que la
//!   entrada propia: `control_entrada_propia::puerta_abierta`). El hilo lo vuelve a mirar cada segundo: si se apaga, para y
//!   borra el anillo. Ninguna orden remota llega aquí: los cuatro comandos exigen la página principal (`pagina_ok`).
//! · Hilo continuo (xcap) con puerta de cambio (miniatura gris + latido), anillo de los últimos N cuadros con número y hora,
//!   aviso de cuadro perdido (fallos seguidos) y «retenido» cuando no llegan cuadros: entonces nada actúa (`cuadro_vigente`).
//! · Privacidad antes de codificar: apps excluidas en negro, modo «solo esta app» con comprobación por cuadro, y campos de
//!   contraseña en negro cuando el sistema sabe dónde están (macOS AX `AXSecureTextField`, Windows UIA `IsPassword`, Linux
//!   AT-SPI `PASSWORD_TEXT`). Si no lo sabe, el cuadro lo dice: `contrasenas_tapadas: false`.
//! · Ningún cuadro se escribe a disco ni se anota en el registro (solo tamaños, tiempos y motivos).
//! · Android/iOS: «sin-soporte» (la proyección de Android es para sesiones remotas y pregunta en cada sesión; ver informe).

use crate::control_captura_propia_logica as l;
use serde_json::{json, Value};

/// Arranca (o reinicia) la captura propia con `opciones` (ver `l::opciones`).
#[tauri::command(async, rename_all = "snake_case")]
pub fn control_captura_propia_iniciar(app: tauri::AppHandle, webview: tauri::Webview, opciones: Option<Value>) -> Result<Value, String> {
    crate::control_neuronas::pagina_ok(&app, &webview)?;
    Ok(sistema::iniciar(&app, opciones.as_ref()))
}

/// Para la captura y borra el anillo.
#[tauri::command(async, rename_all = "snake_case")]
pub fn control_captura_propia_parar(app: tauri::AppHandle, webview: tauri::Webview) -> Result<Value, String> {
    crate::control_neuronas::pagina_ok(&app, &webview)?;
    Ok(sistema::parar("pedida"))
}

/// El último cuadro (JPEG en base64 + meta) si es más nuevo que `desde_id`, y siempre el estado (retenido, perdida…).
#[tauri::command(async, rename_all = "snake_case")]
pub fn control_captura_propia_cuadro(app: tauri::AppHandle, webview: tauri::Webview, desde_id: Option<u64>) -> Result<Value, String> {
    crate::control_neuronas::pagina_ok(&app, &webview)?;
    Ok(sistema::cuadro(&app, desde_id))
}

/// Las pantallas del sistema (id, nombre, geometría, escala, principal) para elegir cuál se mira.
#[tauri::command(async, rename_all = "snake_case")]
pub fn control_captura_propia_pantallas(app: tauri::AppHandle, webview: tauri::Webview) -> Result<Value, String> {
    crate::control_neuronas::pagina_ok(&app, &webview)?;
    Ok(sistema::pantallas())
}

/// ¿Puede correr la captura propia? La MISMA puerta que la entrada propia: `puerta-propia.json` de este aparato,
/// concedida y sin parar (también una parada por Esc×2 que aún no llegó al disco), leída por el núcleo
/// (`control_entrada_propia::puerta_abierta`). Apagada de fábrica; ninguna orden remota la enciende.
pub fn captura_permitida(app: &tauri::AppHandle) -> bool {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = app;
        false
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        crate::control_entrada_propia::puerta_abierta(app)
    }
}

/// ¿Se puede actuar sobre el cuadro `id`? `Err(codigo)` si no hay captura, si salió del anillo, si la pantalla cambió
/// después, si es viejo o si los cuadros están retenidos. Para la puerta de entrada propia (frente «núcleo»): una orden
/// que cite un cuadro debe pasar por aquí antes de `decidir`.
// FF1221NI: el sobre de la puerta propia todavía no cita el cuadro (lo vigila TS con `CapturaPropia.vigente` y
// `guardiaEjecutor`); esta segunda comprobación nativa queda lista para cuando el contrato lleve el id del cuadro.
#[allow(dead_code)]
pub fn cuadro_vigente(id: u64) -> Result<(), &'static str> {
    sistema::vigente(id)
}

// ─────────────────────────── Escritorio (macOS, Windows, Linux) ───────────────────────────

#[cfg(not(any(target_os = "android", target_os = "ios")))]
mod sistema {
    use super::*;
    use base64::Engine as _;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Arc, Mutex, MutexGuard, OnceLock};
    use std::time::{Duration, Instant};

    #[derive(Default, Clone, Copy)]
    struct Medidas {
        capturas: u64,
        guardados: u64,
        errores: u64,
        captura_ms: u64,
        codificar_ms: u64,
    }

    struct Compartido {
        anillo: l::Anillo,
        opciones: l::Opciones,
        pantalla: l::Pantalla,
        inicio: Instant,
        ultimo_ok_ms: Option<u64>,
        perdida: Option<String>,
        /// Por qué se paró (puerta apagada, pedida, pantalla perdida…). `None` mientras corre.
        parada: Option<&'static str>,
        vivo_ms: u64,
        medidas: Medidas,
    }

    impl Compartido {
        fn ahora_ms(&self) -> u64 {
            self.inicio.elapsed().as_millis() as u64
        }
        fn retenido(&self) -> bool {
            self.parada.is_some() || l::retenido(self.ultimo_ok_ms, self.ahora_ms(), self.opciones.retenido_ms, self.perdida.is_some())
        }
    }

    struct Activa {
        parar: Arc<AtomicBool>,
        comp: Arc<Mutex<Compartido>>,
        hilo: Option<std::thread::JoinHandle<()>>,
    }

    fn activa() -> MutexGuard<'static, Option<Activa>> {
        static A: OnceLock<Mutex<Option<Activa>>> = OnceLock::new();
        A.get_or_init(|| Mutex::new(None)).lock().unwrap_or_else(|e| e.into_inner())
    }

    fn bloquear(c: &Mutex<Compartido>) -> MutexGuard<'_, Compartido> {
        c.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn nota(texto: &str) {
        crate::ble::nota(None, "control-captura-propia", texto);
    }

    // ── Pantallas ──

    pub(super) fn listar_pantallas() -> Result<Vec<l::Pantalla>, String> {
        let ms = xcap::Monitor::all().map_err(|e| format!("pantallas: {e}"))?;
        Ok(ms
            .iter()
            .filter_map(|m| {
                Some(l::Pantalla {
                    id: m.id().ok()?,
                    nombre: m.friendly_name().or_else(|_| m.name()).unwrap_or_default(),
                    x: m.x().ok()?,
                    y: m.y().ok()?,
                    ancho: m.width().ok()?,
                    alto: m.height().ok()?,
                    escala: m.scale_factor().unwrap_or(1.0),
                    principal: m.is_primary().unwrap_or(false),
                })
            })
            .collect())
    }

    pub fn pantallas() -> Value {
        match listar_pantallas() {
            Ok(ps) => json!({ "ok": true, "pantallas": ps }),
            Err(_) => json!({ "ok": false, "motivo": "sin_pantallas" }),
        }
    }

    // ── Ventanas (para la privacidad y los localizadores) ──

    /// Una ventana del sistema con lo que necesitan los localizadores (id nativo y pid).
    #[derive(Debug, Clone)]
    pub(super) struct VentanaSistema {
        pub ventana: l::Ventana,
        /// Id nativo y pid: los usan los localizadores de macOS (AX por pid) y Windows (UIA por ventana).
        #[cfg_attr(target_os = "linux", allow(dead_code))]
        pub id: u32,
        #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
        pub pid: u32,
    }

    /// En Linux con Wayland, xcap solo ve las ventanas de XWayland: la lista no es fiable (falla cerrado).
    fn wayland() -> bool {
        cfg!(target_os = "linux")
            && (std::env::var("XDG_SESSION_TYPE").map(|s| s.eq_ignore_ascii_case("wayland")).unwrap_or(false)
                || std::env::var_os("WAYLAND_DISPLAY").is_some_and(|v| !v.is_empty()))
    }

    /// Las ventanas de arriba abajo, o `None` si el sistema no las da (entonces la privacidad falla cerrada).
    pub(super) fn listar_ventanas() -> Option<Vec<VentanaSistema>> {
        if wayland() {
            return None;
        }
        let vs = xcap::Window::all().ok()?;
        Some(
            vs.iter()
                .filter_map(|v| {
                    let rect = l::Rect::new(v.x().ok()?, v.y().ok()?, v.width().ok()?, v.height().ok()?);
                    Some(VentanaSistema {
                        ventana: l::Ventana { app: v.app_name().unwrap_or_default(), rect, minimizada: v.is_minimized().unwrap_or(false) },
                        id: v.id().unwrap_or(0),
                        pid: v.pid().unwrap_or(0),
                    })
                })
                .collect(),
        )
    }

    // ── Arranque y parada ──

    pub fn iniciar(app: &tauri::AppHandle, opciones: Option<&Value>) -> Value {
        if !captura_permitida(app) {
            return json!({ "ok": false, "motivo": "puerta_apagada" });
        }
        let o = match l::opciones(opciones) {
            Ok(o) => o,
            Err(m) => return json!({ "ok": false, "motivo": "opciones", "campo": m }),
        };
        let ps = match listar_pantallas() {
            Ok(ps) => ps,
            Err(_) => return json!({ "ok": false, "motivo": "sin_pantallas" }),
        };
        let pantalla = match l::elegir_pantalla(&ps, o.pantalla) {
            Ok(p) => p.clone(),
            Err(m) => return json!({ "ok": false, "motivo": m }),
        };
        parar("reinicio");
        let comp = Arc::new(Mutex::new(Compartido {
            anillo: l::Anillo::new(o.anillo),
            opciones: o.clone(),
            pantalla: pantalla.clone(),
            inicio: Instant::now(),
            ultimo_ok_ms: None,
            perdida: None,
            parada: None,
            vivo_ms: 0,
            medidas: Medidas::default(),
        }));
        let parar_hilo = Arc::new(AtomicBool::new(false));
        let (c2, p2) = (comp.clone(), parar_hilo.clone());
        let a2 = app.clone();
        let puerta: Puerta = Arc::new(move || captura_permitida(&a2));
        let hilo = std::thread::Builder::new().name("control-captura-propia".into()).spawn(move || bucle(c2, p2, puerta));
        let Ok(hilo) = hilo else {
            return json!({ "ok": false, "motivo": "sin_hilo" });
        };
        *activa() = Some(Activa { parar: parar_hilo, comp, hilo: Some(hilo) });
        nota(&format!(
            "marca paso=iniciar pantalla={} {}x{} lado={} fps={} calidad={} anillo={} excluidas={} solo_app={}",
            pantalla.id,
            pantalla.ancho,
            pantalla.alto,
            o.lado,
            o.fps,
            o.calidad,
            o.anillo,
            o.apps_excluidas.len(),
            o.solo_app.is_some()
        ));
        json!({ "ok": true, "pantalla": pantalla, "opciones": o })
    }

    pub fn parar(motivo: &'static str) -> Value {
        let a = activa().take();
        if let Some(mut a) = a {
            a.parar.store(true, Ordering::SeqCst);
            if let Some(h) = a.hilo.take() {
                h.thread().unpark();
                let _ = h.join();
            }
            let mut c = bloquear(&a.comp);
            c.anillo.vaciar();
            c.parada.get_or_insert(motivo);
            nota(&format!("marca paso=parar motivo={motivo} guardados={} errores={}", c.medidas.guardados, c.medidas.errores));
        }
        json!({ "ok": true })
    }

    fn estado(c: &Compartido) -> Value {
        let ahora = c.ahora_ms();
        let ultimo = c.anillo.ultimo();
        json!({
            "activa": c.parada.is_none(),
            "parada": c.parada,
            "retenida": c.retenido(),
            "perdida": c.perdida,
            "ultimo_id": ultimo.map(|u| u.meta.id),
            // Hace cuánto la pantalla se vio igual al último cuadro (TS lo pasa a su reloj).
            "edad_ms": ultimo.map(|u| ahora.saturating_sub(u.meta.verificado_ms)),
            "vivo_hace_ms": ahora.saturating_sub(c.vivo_ms),
            "ids": c.anillo.ids(),
            "opciones": c.opciones,
            "pantalla": c.pantalla,
            "medidas": {
                "capturas": c.medidas.capturas,
                "guardados": c.medidas.guardados,
                "errores": c.medidas.errores,
                "captura_ms": c.medidas.captura_ms,
                "codificar_ms": c.medidas.codificar_ms,
            },
        })
    }

    pub fn cuadro(app: &tauri::AppHandle, desde: Option<u64>) -> Value {
        // La puerta se mira también aquí: apagada, se para al momento (sin esperar al hilo).
        if !captura_permitida(app) {
            if activa().is_some() {
                parar("puerta_apagada");
            }
            return json!({ "ok": false, "motivo": "puerta_apagada" });
        }
        let comp = match activa().as_ref() {
            Some(a) => a.comp.clone(),
            None => return json!({ "ok": false, "motivo": "parada" }),
        };
        let c = bloquear(&comp);
        let est = estado(&c);
        if c.parada.is_some() {
            return json!({ "ok": false, "motivo": c.parada, "estado": est });
        }
        match c.anillo.desde(desde) {
            Some(g) => {
                let jpeg = base64::engine::general_purpose::STANDARD.encode(&g.jpeg);
                json!({ "ok": true, "estado": est, "cuadro": { "meta": g.meta, "edad_ms": c.ahora_ms().saturating_sub(g.meta.verificado_ms), "jpeg": jpeg } })
            }
            None => json!({ "ok": true, "estado": est, "cuadro": Value::Null }),
        }
    }

    pub fn vigente(id: u64) -> Result<(), &'static str> {
        let comp = activa().as_ref().map(|a| a.comp.clone()).ok_or("no_frames")?;
        let c = bloquear(&comp);
        c.anillo.vigente(id, c.ahora_ms(), c.opciones.vigencia_ms, c.retenido()).map_err(|e| e.codigo())
    }

    // ── El hilo ──

    /// La puerta que el hilo vuelve a mirar cada segundo (en la app, `captura_permitida`; en las pruebas, un interruptor).
    type Puerta = Arc<dyn Fn() -> bool + Send + Sync>;

    fn bucle(comp: Arc<Mutex<Compartido>>, parar: Arc<AtomicBool>, puerta_abierta: Puerta) {
        let (o, mut pantalla) = {
            let c = bloquear(&comp);
            (c.opciones.clone(), c.pantalla.clone())
        };
        let periodo = Duration::from_millis(o.periodo_ms());
        let mut puerta = l::PuertaCambio::new(o.umbral_cambio, o.latido_ms);
        let mut fallos = l::Fallos::default();
        let mut permiso_mirado = Instant::now();
        let mut localizador = contrasenas::Localizador::default();
        while !parar.load(Ordering::SeqCst) {
            let vuelta = Instant::now();
            if permiso_mirado.elapsed() >= Duration::from_secs(1) {
                permiso_mirado = Instant::now();
                if !puerta_abierta() {
                    let mut c = bloquear(&comp);
                    c.anillo.vaciar();
                    c.parada = Some("puerta_apagada");
                    nota("marca paso=puerta-apagada");
                    break;
                }
            }
            let t = bloquear(&comp).ahora_ms();
            let t0 = Instant::now();
            let resultado = capturar(&mut pantalla);
            let captura_ms = t0.elapsed().as_millis() as u64;
            match resultado {
                Err(e) => {
                    let perdida = fallos.fallo();
                    let mut c = bloquear(&comp);
                    c.medidas.errores += 1;
                    c.vivo_ms = t;
                    if perdida && c.perdida.is_none() {
                        nota(&format!("marca paso=perdida motivo={e}"));
                        c.perdida = Some(e);
                    }
                }
                Ok(img) => {
                    fallos.bien();
                    let (w, h) = img.dimensions();
                    let mini = l::miniatura(img.as_raw(), w, h);
                    let v = mini.map(|m| puerta.comprobar(m, t));
                    {
                        let mut c = bloquear(&comp);
                        c.medidas.capturas += 1;
                        c.medidas.captura_ms = captura_ms;
                        c.vivo_ms = t;
                        c.perdida = None;
                        c.pantalla = pantalla.clone();
                    }
                    match v {
                        Some(v) if v.guardar => {
                            let t1 = Instant::now();
                            let hecho = preparar(img, &pantalla, &o, &mut localizador);
                            let mut c = bloquear(&comp);
                            c.medidas.codificar_ms = t1.elapsed().as_millis() as u64;
                            match hecho {
                                Some((jpeg, mut meta)) => {
                                    meta.t_ms = t;
                                    meta.verificado_ms = t;
                                    meta.cambiado = v.cambiado;
                                    meta.latido = v.latido;
                                    meta.diferencia = (v.puntuacion * 100.0).round() / 100.0;
                                    c.anillo.meter(meta, jpeg);
                                    c.ultimo_ok_ms = Some(t);
                                    c.medidas.guardados += 1;
                                }
                                None => {
                                    // No se pudo codificar: no hay cuadro nuevo y el anterior ya no se confirma.
                                    c.medidas.errores += 1;
                                    puerta.reiniciar();
                                }
                            }
                        }
                        Some(_) => {
                            let mut c = bloquear(&comp);
                            c.anillo.verificar_ultimo(t);
                            c.ultimo_ok_ms = Some(t);
                        }
                        None => {
                            bloquear(&comp).medidas.errores += 1;
                        }
                    }
                }
            }
            let gastado = vuelta.elapsed();
            if gastado < periodo {
                std::thread::park_timeout(periodo - gastado);
            }
        }
    }

    /// Captura la pantalla elegida (por id; si cambió de geometría, se actualiza).
    fn capturar(p: &mut l::Pantalla) -> Result<image::RgbaImage, String> {
        let ms = xcap::Monitor::all().map_err(|e| format!("pantallas: {e}"))?;
        let m = ms.iter().find(|m| m.id().ok() == Some(p.id)).ok_or_else(|| "pantalla_desaparecida".to_string())?;
        if let (Ok(x), Ok(y), Ok(w), Ok(h)) = (m.x(), m.y(), m.width(), m.height()) {
            (p.x, p.y, p.ancho, p.alto) = (x, y, w, h);
        }
        p.escala = m.scale_factor().unwrap_or(p.escala);
        let img = m.capture_image().map_err(|e| format!("captura: {e}"))?;
        if img.width() == 0 || img.height() == 0 {
            return Err("captura_vacia".into());
        }
        Ok(img)
    }

    /// Privacidad → contraseñas → reducir → JPEG. Todo lo que se tapa se tapa sobre la imagen completa, ANTES de codificar.
    fn preparar(img: image::RgbaImage, p: &l::Pantalla, o: &l::Opciones, loc: &mut contrasenas::Localizador) -> Option<(Vec<u8>, l::Meta)> {
        let (w, h) = img.dimensions();
        let ventanas = listar_ventanas();
        let solo: Option<Vec<l::Ventana>> = ventanas.as_ref().map(|vs| vs.iter().map(|v| v.ventana.clone()).collect());
        let mut rgba = img.into_raw();
        let plan = l::planificar_privacidad(solo.as_deref(), p, w, h, o);
        let plan = l::aplicar_privacidad(&mut rgba, w, h, plan);
        let (motivo_negro, privacidad) = match &plan {
            l::PlanPrivacidad::Negro { motivo } => (Some(*motivo), plan.nombre()),
            _ => (None, plan.nombre()),
        };
        // En negro no hay nada que tapar: se sabe que no se ve ninguna contraseña.
        let c = if motivo_negro.is_some() { l::Contrasenas::Localizadas(Vec::new()) } else { loc.localizar(p, ventanas.as_deref()) };
        let (tapadas, campos, motivo_contrasenas) = l::tapar_contrasenas(&mut rgba, w, h, p, &c);
        let img = image::RgbaImage::from_raw(w, h, rgba)?;
        let (cw, ch) = l::tamano_cuadro(w, h, o.lado);
        let img = if (cw, ch) == (w, h) { img } else { image::imageops::resize(&img, cw, ch, image::imageops::FilterType::Triangle) };
        let rgb = image::DynamicImage::ImageRgba8(img).to_rgb8();
        let mut jpeg = Vec::with_capacity(64 * 1024);
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut jpeg, o.calidad).encode_image(&rgb).ok()?;
        let meta = l::Meta {
            id: 0,
            t_ms: 0,
            verificado_ms: 0,
            ancho: cw,
            alto: ch,
            pantalla: p.id,
            origen_x: p.x,
            origen_y: p.y,
            ancho_pt: p.ancho,
            alto_pt: p.alto,
            escala: p.escala,
            cambiado: true,
            latido: false,
            diferencia: 0.0,
            privacidad,
            motivo_negro,
            contrasenas_tapadas: tapadas,
            campos_tapados: campos,
            motivo_contrasenas,
            foco_contrasena: l::foco_si_hace_falta(tapadas, crate::control_entrada_propia::foco_contrasena_ahora),
        };
        Some((jpeg, meta))
    }

    /// Prueba REAL con un servidor X (Xvfb :99 en el contenedor): `DISPLAY=:99 cargo test --lib -- --ignored control_captura_propia`.
    /// Arranca el hilo con la puerta encendida en un archivo temporal, comprueba cuadros, ids, JPEG y la parada al apagarla.
    #[cfg(all(test, target_os = "linux"))]
    mod pruebas_x11 {
        use super::*;

        /// xcap abre su propia conexión X por llamada: dos pruebas a la vez se pisan. Una detrás de otra.
        static UNA: Mutex<()> = Mutex::new(());

        fn compartido(o: l::Opciones, p: l::Pantalla) -> Arc<Mutex<Compartido>> {
            Arc::new(Mutex::new(Compartido {
                anillo: l::Anillo::new(o.anillo),
                opciones: o,
                pantalla: p,
                inicio: Instant::now(),
                ultimo_ok_ms: None,
                perdida: None,
                parada: None,
                vivo_ms: 0,
                medidas: Medidas::default(),
            }))
        }

        #[test]
        #[ignore = "necesita un servidor X (DISPLAY)"]
        fn captura_real_en_x11_con_anillo_latido_y_parada_por_puerta() {
            let _una = UNA.lock().unwrap_or_else(|e| e.into_inner());
            let abierta = Arc::new(AtomicBool::new(true));
            let a2 = abierta.clone();
            let puerta: Puerta = Arc::new(move || a2.load(Ordering::SeqCst));
            let ps = listar_pantallas().expect("pantallas");
            assert!(!ps.is_empty());
            let p = l::elegir_pantalla(&ps, None).unwrap().clone();
            let o = l::opciones(Some(&json!({ "fps": 8, "latidoMs": 300, "anillo": 3, "lado": 640 }))).unwrap();
            let comp = compartido(o.clone(), p.clone());
            let parar = Arc::new(AtomicBool::new(false));
            let (c2, p2) = (comp.clone(), parar.clone());
            let hilo = std::thread::spawn(move || bucle(c2, p2, puerta));
            // En `debug` capturar y codificar tardan ~0,3 s cada uno (en `release`, decenas de ms): se espera de sobra.
            std::thread::sleep(Duration::from_millis(3000));
            {
                let c = bloquear(&comp);
                assert!(c.parada.is_none() && c.perdida.is_none(), "{:?} {:?}", c.parada, c.perdida);
                    eprintln!("medidas capturas={} guardados={} captura_ms={} codificar_ms={}", c.medidas.capturas, c.medidas.guardados, c.medidas.captura_ms, c.medidas.codificar_ms);
            assert!(c.medidas.capturas >= 3, "capturas {}", c.medidas.capturas);
                assert!(c.anillo.len() >= 2 && c.anillo.len() <= 3, "anillo de 3 con los latidos: {}", c.anillo.len());
                let ids = c.anillo.ids();
                assert!(ids.windows(2).all(|w| w[1] == w[0] + 1), "ids seguidos {ids:?}");
                let u = c.anillo.ultimo().unwrap();
                assert!(u.meta.ancho <= 640 && u.meta.alto <= 640);
                assert_eq!(&u.jpeg[..2], &[0xFF, 0xD8], "JPEG sin cabecera");
                let img = image::load_from_memory(&u.jpeg).unwrap();
                assert_eq!((img.width(), img.height()), (u.meta.ancho, u.meta.alto));
                assert_eq!(u.meta.privacidad, "completa");
                assert!(c.anillo.vigente(u.meta.id, c.ahora_ms(), o.vigencia_ms, c.retenido()).is_ok());
                eprintln!("cuadro {} {}x{} contrasenas_tapadas={} motivo={:?} captura_ms={}", u.meta.id, u.meta.ancho, u.meta.alto, u.meta.contrasenas_tapadas, u.meta.motivo_contrasenas, c.medidas.captura_ms);
            }
            // La persona apaga la puerta: el hilo para solo y no queda ninguna imagen.
            abierta.store(false, Ordering::SeqCst);
            std::thread::sleep(Duration::from_millis(1300));
            assert!(hilo.is_finished(), "el hilo para al apagarse la puerta");
            let c = bloquear(&comp);
            assert_eq!(c.parada, Some("puerta_apagada"));
            assert!(c.anillo.is_empty());
            assert!(c.retenido());
            drop(c);
            parar.store(true, Ordering::SeqCst);
        }

        #[test]
        #[ignore = "necesita un servidor X (DISPLAY)"]
        fn solo_esta_app_sin_la_app_da_cuadro_negro() {
            let _una = UNA.lock().unwrap_or_else(|e| e.into_inner());
            let ps = listar_pantallas().expect("pantallas");
            let p = l::elegir_pantalla(&ps, None).unwrap().clone();
            let mut pp = p.clone();
            let img = capturar(&mut pp).expect("captura");
            let o = l::opciones(Some(&json!({ "soloApp": "app-que-no-existe" }))).unwrap();
            let mut loc = contrasenas::Localizador::default();
            let (jpeg, meta) = preparar(img, &pp, &o, &mut loc).unwrap();
            assert_eq!(meta.privacidad, "negro");
            assert!(matches!(meta.motivo_negro, Some("app_no_visible") | Some("ventanas_desconocidas")));
            assert!(meta.contrasenas_tapadas, "en negro no se ve ninguna contraseña");
            let gris = image::load_from_memory(&jpeg).unwrap().to_luma8();
            assert!(gris.pixels().all(|g| g.0[0] < 8), "todo negro");
        }
    }

    // ── Localizadores de contraseñas por sistema ──

    mod contrasenas {
        use super::*;

        /// Cachea la última respuesta un instante: los localizadores preguntan a otras apps y no deben ir a 4 fps.
        #[derive(Default)]
        pub struct Localizador {
            ultima: Option<(Instant, l::Contrasenas)>,
        }

        const CACHE: Duration = Duration::from_millis(700);

        impl Localizador {
            pub fn localizar(&mut self, p: &l::Pantalla, ventanas: Option<&[VentanaSistema]>) -> l::Contrasenas {
                if let Some((t, c)) = &self.ultima {
                    if t.elapsed() < CACHE {
                        return c.clone();
                    }
                }
                let c = buscar(p, ventanas);
                self.ultima = Some((Instant::now(), c.clone()));
                c
            }
        }

        #[cfg(target_os = "linux")]
        fn buscar(_p: &l::Pantalla, _ventanas: Option<&[VentanaSistema]>) -> l::Contrasenas {
            if super::wayland() {
                // AT-SPI no da coordenadas de pantalla fiables en Wayland.
                return l::Contrasenas::NoSePuede("wayland");
            }
            super::super::atspi::contrasenas()
        }

        #[cfg(target_os = "macos")]
        fn buscar(_p: &l::Pantalla, ventanas: Option<&[VentanaSistema]>) -> l::Contrasenas {
            let Some(vs) = ventanas else { return l::Contrasenas::NoSePuede("ventanas_desconocidas") };
            super::super::ax::contrasenas(vs)
        }

        #[cfg(target_os = "windows")]
        fn buscar(_p: &l::Pantalla, ventanas: Option<&[VentanaSistema]>) -> l::Contrasenas {
            let Some(vs) = ventanas else { return l::Contrasenas::NoSePuede("ventanas_desconocidas") };
            super::super::uia::contrasenas(vs)
        }

        #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
        fn buscar(_p: &l::Pantalla, _ventanas: Option<&[VentanaSistema]>) -> l::Contrasenas {
            l::Contrasenas::NoSePuede("sin_soporte")
        }
    }
}

// ─────────────────────────── Android / iOS ───────────────────────────

#[cfg(any(target_os = "android", target_os = "ios"))]
mod sistema {
    use super::*;

    // La proyección de Android (`ProyeccionPantallaStarSeed.kt`) es de las sesiones remotas y Android pregunta en cada
    // sesión; la captura propia del control directo en Android queda como seguimiento (ver informe FF1221N).
    fn sin_soporte() -> Value {
        json!({ "ok": false, "motivo": "sin-soporte" })
    }
    pub fn iniciar(_app: &tauri::AppHandle, _o: Option<&Value>) -> Value {
        sin_soporte()
    }
    pub fn parar(_m: &'static str) -> Value {
        json!({ "ok": true })
    }
    pub fn cuadro(_app: &tauri::AppHandle, _d: Option<u64>) -> Value {
        sin_soporte()
    }
    pub fn pantallas() -> Value {
        sin_soporte()
    }
    pub fn vigente(_id: u64) -> Result<(), &'static str> {
        Err("no_frames")
    }
}

// ─────────────────────────── Linux: AT-SPI (PASSWORD_TEXT) ───────────────────────────

#[cfg(target_os = "linux")]
mod atspi {
    use super::l;
    use std::collections::HashMap;
    use std::sync::{Mutex, OnceLock};
    use std::time::{Duration, Instant};
    use zbus::blocking::Connection;
    use zbus::zvariant::OwnedObjectPath;

    /// `ATSPI_ROLE_PASSWORD_TEXT`.
    pub const ROL_CONTRASENA: u32 = 40;
    /// `ATSPI_STATE_SHOWING`.
    pub const ESTADO_VISIBLE: u32 = 25;
    const RAIZ: &str = "/org/a11y/atspi/accessible/root";
    const PRESUPUESTO: Duration = Duration::from_millis(400);
    const MAX_APPS: usize = 64;
    const MAX_NODOS: usize = 1500;

    /// Bits de un conjunto de AT-SPI (arreglo de i32).
    pub fn bits(n: u32) -> Vec<i32> {
        let mut v = vec![0i32; (n / 32 + 1) as usize];
        v[(n / 32) as usize] |= (1u32 << (n % 32)) as i32;
        v
    }

    type Regla = (Vec<i32>, i32, HashMap<String, String>, i32, Vec<i32>, i32, Vec<String>, i32, bool);
    type Refs = Vec<(String, OwnedObjectPath)>;

    /// Regla de `Collection.GetMatches`: rol contraseña (ANY) y visible (ALL).
    pub fn regla() -> Regla {
        (bits(ESTADO_VISIBLE), 1, HashMap::new(), 1, bits(ROL_CONTRASENA), 2, Vec::new(), 1, false)
    }

    fn conexion() -> Result<Connection, &'static str> {
        static C: OnceLock<Mutex<Option<Connection>>> = OnceLock::new();
        let mut g = C.get_or_init(|| Mutex::new(None)).lock().unwrap_or_else(|e| e.into_inner());
        if let Some(c) = g.as_ref() {
            return Ok(c.clone());
        }
        let sesion = Connection::session().map_err(|_| "sin_bus_sesion")?;
        let dir: String = sesion
            .call_method(Some("org.a11y.Bus"), "/org/a11y/bus", Some("org.a11y.Bus"), "GetAddress", &())
            .and_then(|m| m.body().deserialize::<String>())
            .map_err(|_| "sin_atspi")?;
        let c = zbus::blocking::connection::Builder::address(dir.as_str())
            .map_err(|_| "sin_atspi")?
            .method_timeout(Duration::from_millis(250))
            .build()
            .map_err(|_| "sin_atspi")?;
        *g = Some(c.clone());
        Ok(c)
    }

    fn hijos(c: &Connection, bus: &str, ruta: &str) -> Option<Refs> {
        c.call_method(Some(bus), ruta, Some("org.a11y.atspi.Accessible"), "GetChildren", &()).ok()?.body().deserialize::<Refs>().ok()
    }

    fn extension(c: &Connection, bus: &str, ruta: &str) -> Option<l::Rect> {
        let (x, y, w, h): (i32, i32, i32, i32) =
            c.call_method(Some(bus), ruta, Some("org.a11y.atspi.Component"), "GetExtents", &(0u32,)).ok()?.body().deserialize().ok()?;
        (w > 0 && h > 0).then(|| l::Rect::new(x, y, w as u32, h as u32))
    }

    fn rol(c: &Connection, bus: &str, ruta: &str) -> Option<u32> {
        c.call_method(Some(bus), ruta, Some("org.a11y.atspi.Accessible"), "GetRole", &()).ok()?.body().deserialize().ok()
    }

    fn visible(c: &Connection, bus: &str, ruta: &str) -> bool {
        let estados: Vec<u32> = match c.call_method(Some(bus), ruta, Some("org.a11y.atspi.Accessible"), "GetState", &()).and_then(|m| m.body().deserialize()) {
            Ok(e) => e,
            Err(_) => return true, // ante la duda se mira dentro
        };
        estados.first().is_none_or(|b| b & (1 << ESTADO_VISIBLE) != 0)
    }

    /// Recorrido acotado para las apps sin `Collection` (p. ej. Qt). `None` si se pasa del presupuesto.
    fn recorrer(c: &Connection, bus: &str, inicio: Instant, nodos: &mut usize, salida: &mut Vec<l::Rect>) -> Option<()> {
        let mut pila = vec![RAIZ.to_string()];
        while let Some(ruta) = pila.pop() {
            *nodos += 1;
            if *nodos > MAX_NODOS || inicio.elapsed() > PRESUPUESTO {
                return None;
            }
            if rol(c, bus, &ruta) == Some(ROL_CONTRASENA) {
                if let Some(r) = extension(c, bus, &ruta) {
                    salida.push(r);
                }
                continue;
            }
            if ruta != RAIZ && !visible(c, bus, &ruta) {
                continue;
            }
            for (b, p) in hijos(c, bus, &ruta).unwrap_or_default() {
                if b == bus {
                    pila.push(p.to_string());
                }
            }
        }
        Some(())
    }

    pub fn contrasenas() -> l::Contrasenas {
        let c = match conexion() {
            Ok(c) => c,
            Err(m) => return l::Contrasenas::NoSePuede(m),
        };
        let inicio = Instant::now();
        let Some(apps) = hijos(&c, "org.a11y.atspi.Registry", RAIZ) else {
            return l::Contrasenas::NoSePuede("sin_atspi");
        };
        let mut salida = Vec::new();
        let mut nodos = 0usize;
        for (bus, ruta) in apps.iter().take(MAX_APPS) {
            if inicio.elapsed() > PRESUPUESTO {
                return l::Contrasenas::NoSePuede("presupuesto");
            }
            let r = c
                .call_method(Some(bus.as_str()), ruta.as_str(), Some("org.a11y.atspi.Collection"), "GetMatches", &(regla(), 0u32, 0i32, true))
                .and_then(|m| m.body().deserialize::<Refs>());
            match r {
                Ok(encontrados) => {
                    for (b, p) in encontrados {
                        if let Some(r) = extension(&c, &b, p.as_str()) {
                            salida.push(r);
                        }
                    }
                }
                // Sin `Collection`: recorrido acotado.
                Err(_) => {
                    if recorrer(&c, bus, inicio, &mut nodos, &mut salida).is_none() {
                        return l::Contrasenas::NoSePuede("presupuesto");
                    }
                }
            }
        }
        if apps.len() > MAX_APPS {
            return l::Contrasenas::NoSePuede("demasiadas_apps");
        }
        l::Contrasenas::Localizadas(salida)
    }

    #[cfg(test)]
    mod pruebas {
        use super::*;

        #[test]
        fn la_regla_pide_rol_contrasena_y_visible() {
            assert_eq!(bits(40), vec![0, 1 << 8]);
            assert_eq!(bits(25), vec![1 << 25]);
            let r = regla();
            assert_eq!((r.0, r.1, r.4, r.5, r.8), (vec![1 << 25], 1, vec![0, 1 << 8], 2, false));
            // La firma D-Bus de la regla es la de AT-SPI: (aiia{ss}iaiiasib).
            use zbus::zvariant::Type;
            assert_eq!(Regla::SIGNATURE.to_string(), "(aiia{ss}iaiiasib)");
        }
    }
}

// ─────────────────────────── macOS: AX (AXSecureTextField) ───────────────────────────

#[cfg(target_os = "macos")]
mod ax {
    use super::l;
    use std::ffi::{c_char, c_void, CString};
    use std::time::{Duration, Instant};

    type CFTypeRef = *const c_void;
    type CFStringRef = *const c_void;
    type AXUIElementRef = *const c_void;

    #[repr(C)]
    #[derive(Default, Clone, Copy)]
    struct Punto {
        x: f64,
        y: f64,
    }
    #[repr(C)]
    #[derive(Default, Clone, Copy)]
    struct Tamano {
        w: f64,
        h: f64,
    }

    const K_AX_VALUE_CGPOINT: u32 = 1;
    const K_AX_VALUE_CGSIZE: u32 = 2;
    const K_CF_STRING_UTF8: u32 = 0x0800_0100;

    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" {
        fn AXIsProcessTrusted() -> bool;
        fn AXUIElementCreateApplication(pid: i32) -> AXUIElementRef;
        fn AXUIElementCopyAttributeValue(el: AXUIElementRef, attr: CFStringRef, valor: *mut CFTypeRef) -> i32;
        fn AXUIElementSetMessagingTimeout(el: AXUIElementRef, segundos: f32) -> i32;
        fn AXValueGetValue(v: CFTypeRef, tipo: u32, salida: *mut c_void) -> bool;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFRelease(v: CFTypeRef);
        fn CFRetain(v: CFTypeRef) -> CFTypeRef;
        fn CFGetTypeID(v: CFTypeRef) -> usize;
        fn CFArrayGetTypeID() -> usize;
        fn CFStringGetTypeID() -> usize;
        fn CFArrayGetCount(a: CFTypeRef) -> isize;
        fn CFArrayGetValueAtIndex(a: CFTypeRef, i: isize) -> CFTypeRef;
        fn CFStringCreateWithCString(alloc: CFTypeRef, s: *const c_char, codificacion: u32) -> CFStringRef;
        fn CFStringGetCString(s: CFStringRef, buf: *mut c_char, largo: isize, codificacion: u32) -> bool;
    }

    const PRESUPUESTO: Duration = Duration::from_millis(400);
    const MAX_NODOS: usize = 6000;

    /// Una referencia de CoreFoundation que se suelta sola.
    struct Cf(CFTypeRef);
    impl Drop for Cf {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe { CFRelease(self.0) }
            }
        }
    }

    fn cadena(s: &str) -> Cf {
        let c = CString::new(s).unwrap_or_default();
        Cf(unsafe { CFStringCreateWithCString(std::ptr::null(), c.as_ptr(), K_CF_STRING_UTF8) })
    }

    struct Nombres {
        rol: Cf,
        subrol: Cf,
        hijos: Cf,
        ventanas: Cf,
        posicion: Cf,
        tamano: Cf,
    }

    fn atributo(el: AXUIElementRef, nombre: &Cf) -> Option<Cf> {
        let mut v: CFTypeRef = std::ptr::null();
        let e = unsafe { AXUIElementCopyAttributeValue(el, nombre.0, &mut v) };
        (e == 0 && !v.is_null()).then(|| Cf(v))
    }

    fn texto(v: &Cf) -> Option<String> {
        if unsafe { CFGetTypeID(v.0) } != unsafe { CFStringGetTypeID() } {
            return None;
        }
        let mut buf = [0 as c_char; 128];
        if !unsafe { CFStringGetCString(v.0, buf.as_mut_ptr(), buf.len() as isize, K_CF_STRING_UTF8) } {
            return None;
        }
        let bytes: Vec<u8> = buf.iter().take_while(|b| **b != 0).map(|b| *b as u8).collect();
        String::from_utf8(bytes).ok()
    }

    /// Elementos de un arreglo de CF, retenidos (cada uno se suelta al caer).
    fn elementos(v: &Cf) -> Vec<Cf> {
        if unsafe { CFGetTypeID(v.0) } != unsafe { CFArrayGetTypeID() } {
            return Vec::new();
        }
        let n = unsafe { CFArrayGetCount(v.0) };
        (0..n).map(|i| Cf(unsafe { CFRetain(CFArrayGetValueAtIndex(v.0, i)) })).collect()
    }

    fn rect(el: AXUIElementRef, n: &Nombres) -> Option<l::Rect> {
        let (mut p, mut t) = (Punto::default(), Tamano::default());
        let pv = atributo(el, &n.posicion)?;
        let tv = atributo(el, &n.tamano)?;
        let ok = unsafe { AXValueGetValue(pv.0, K_AX_VALUE_CGPOINT, &mut p as *mut Punto as *mut c_void) && AXValueGetValue(tv.0, K_AX_VALUE_CGSIZE, &mut t as *mut Tamano as *mut c_void) };
        (ok && t.w > 0.0 && t.h > 0.0).then(|| l::Rect::new(p.x.floor() as i32, p.y.floor() as i32, t.w.ceil() as u32, t.h.ceil() as u32))
    }

    pub fn contrasenas(ventanas: &[super::sistema::VentanaSistema]) -> l::Contrasenas {
        if !unsafe { AXIsProcessTrusted() } {
            return l::Contrasenas::NoSePuede("sin_permiso_accesibilidad");
        }
        let n = Nombres {
            rol: cadena("AXRole"),
            subrol: cadena("AXSubrole"),
            hijos: cadena("AXChildren"),
            ventanas: cadena("AXWindows"),
            posicion: cadena("AXPosition"),
            tamano: cadena("AXSize"),
        };
        let mut pids: Vec<i32> = ventanas.iter().filter(|v| !v.ventana.minimizada && v.pid > 0).map(|v| v.pid as i32).collect();
        pids.dedup();
        let mut vistos = std::collections::HashSet::new();
        pids.retain(|p| vistos.insert(*p));
        let inicio = Instant::now();
        let mut nodos = 0usize;
        let mut salida = Vec::new();
        for pid in pids {
            let app = Cf(unsafe { AXUIElementCreateApplication(pid) });
            if app.0.is_null() {
                continue;
            }
            unsafe { AXUIElementSetMessagingTimeout(app.0, 0.1) };
            let Some(vs) = atributo(app.0, &n.ventanas) else { continue };
            let mut pila: Vec<Cf> = elementos(&vs);
            while let Some(el) = pila.pop() {
                nodos += 1;
                if nodos > MAX_NODOS || inicio.elapsed() > PRESUPUESTO {
                    return l::Contrasenas::NoSePuede("presupuesto");
                }
                let rol = atributo(el.0, &n.rol).and_then(|v| texto(&v)).unwrap_or_default();
                let subrol = atributo(el.0, &n.subrol).and_then(|v| texto(&v)).unwrap_or_default();
                if subrol == "AXSecureTextField" || rol == "AXSecureTextField" {
                    if let Some(r) = rect(el.0, &n) {
                        salida.push(r);
                    }
                    continue;
                }
                if let Some(h) = atributo(el.0, &n.hijos) {
                    pila.extend(elementos(&h));
                }
            }
        }
        l::Contrasenas::Localizadas(salida)
    }
}

// ─────────────────────────── Windows: UI Automation (IsPassword) ───────────────────────────

#[cfg(target_os = "windows")]
mod uia {
    use super::l;
    use std::time::{Duration, Instant};
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED};
    use windows::Win32::System::Variant::VARIANT;
    use windows::Win32::UI::Accessibility::{CUIAutomation, IUIAutomation, TreeScope_Descendants, UIA_IsPasswordPropertyId};

    const PRESUPUESTO: Duration = Duration::from_millis(600);
    const MAX_VENTANAS: usize = 24;

    fn automatizacion() -> Option<IUIAutomation> {
        thread_local! {
            static U: Option<IUIAutomation> = unsafe {
                // El hilo de captura es nuestro: se inicia COM una vez en él (MTA).
                let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
                CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).ok()
            };
        }
        U.with(|u| u.clone())
    }

    pub fn contrasenas(ventanas: &[super::sistema::VentanaSistema]) -> l::Contrasenas {
        let Some(u) = automatizacion() else { return l::Contrasenas::NoSePuede("sin_uia") };
        let condicion = match unsafe { u.CreatePropertyCondition(UIA_IsPasswordPropertyId, &VARIANT::from(true)) } {
            Ok(c) => c,
            Err(_) => return l::Contrasenas::NoSePuede("sin_uia"),
        };
        let inicio = Instant::now();
        let mut salida = Vec::new();
        let visibles: Vec<_> = ventanas.iter().filter(|v| !v.ventana.minimizada && v.id != 0).collect();
        if visibles.len() > MAX_VENTANAS {
            return l::Contrasenas::NoSePuede("demasiadas_ventanas");
        }
        for v in visibles {
            if inicio.elapsed() > PRESUPUESTO {
                return l::Contrasenas::NoSePuede("presupuesto");
            }
            let hwnd = HWND(v.id as usize as *mut core::ffi::c_void);
            let Ok(raiz) = (unsafe { u.ElementFromHandle(hwnd) }) else { continue };
            let Ok(lista) = (unsafe { raiz.FindAll(TreeScope_Descendants, &condicion) }) else {
                return l::Contrasenas::NoSePuede("uia_fallo");
            };
            let n = unsafe { lista.Length() }.unwrap_or(0);
            for i in 0..n {
                let Ok(el) = (unsafe { lista.GetElement(i) }) else { continue };
                if unsafe { el.CurrentIsOffscreen() }.map(|b| b.as_bool()).unwrap_or(false) {
                    continue;
                }
                if let Ok(r) = unsafe { el.CurrentBoundingRectangle() } {
                    if r.right > r.left && r.bottom > r.top {
                        salida.push(l::Rect::new(r.left, r.top, (r.right - r.left) as u32, (r.bottom - r.top) as u32));
                    }
                }
            }
        }
        l::Contrasenas::Localizadas(salida)
    }
}
