//! (CTL1117M · CTL1118L) Control entre mis neuronas · un Mac o un Linux (X11) como aparato CONTROLADO: la PANTALLA hacia quien
//! lo controla. Un solo motor para los dos; lo que cambia (qué falta antes de capturar, cómo se sabe si está bloqueado y el
//! nombre de la fuente en el registro) está en las funciones `plataforma_*` de abajo.
//!
//! · Los tres comandos `control_pantalla_*` (seam 1) contestan aquí en macOS con la misma cabecera de 12 bytes que Android
//!   (`l::cabecera_cuadro`) y un JPEG de la pantalla principal, a `lado_max` y `calidad`.
//! · Solo dentro de una sesión abierta con el indicador a la vista, VERIFICADA en lo nativo (el controlador firmó la
//!   apertura y sigue en la lista aceptada de este Mac) y sin pausa local. Con la pantalla bloqueada no se captura.
//! · Si falta «Grabación de pantalla», se dice qué falta (`grabacion-pantalla`) y la persona la da en Ajustes del Sistema
//!   (`control_abrir_ajuste` abre ese panel). Aquí NUNCA se pide ni se contesta el aviso del sistema: se usa
//!   `CGPreflightScreenCaptureAccess`, que solo mira.
//! · Un cuadro no se guarda ni se anota; el registro lleva fuente, tamaño y fps al empezar y al acabar.

use crate::control_calidad_logica as q;
use crate::control_captura::{capturar_cuadro, cerrar as cerrar_captura, reiniciar_via, via_actual, via_fluida};
use crate::control_entrada_logica as l;
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, OnceLock};
use tauri::AppHandle;

#[cfg(target_os = "macos")]
const FUENTE_REGISTRO: &str = "mac-pantalla";
#[cfg(target_os = "linux")]
const FUENTE_REGISTRO: &str = "linux-pantalla";

/// Lo que falta antes de poder capturar: (motivo del seam, falta). `None` = se puede.
#[cfg(target_os = "macos")]
fn plataforma_falta() -> Option<(&'static str, &'static str)> {
    (!crate::control_entrada_macos::grabacion_ok()).then_some(("sin-consentimiento", crate::control_entrada_macos_logica::FALTA_GRABACION))
}
#[cfg(target_os = "linux")]
fn plataforma_falta() -> Option<(&'static str, &'static str)> {
    crate::control_entrada_linux::falta_para_ver()
}

#[cfg(target_os = "macos")]
fn plataforma_bloqueada() -> bool {
    crate::control_entrada_macos::bloqueada()
}
#[cfg(target_os = "linux")]
fn plataforma_bloqueada() -> bool {
    crate::control_entrada_linux::bloqueada()
}

/// Una línea de registro cuando la pantalla no se puede iniciar (para diagnosticar en el aparato).
fn nota_sin_pantalla(motivo: &str, falta: &str) {
    #[cfg(target_os = "linux")]
    crate::ble::nota(None, "control-pantalla", &crate::control_escritorio_linux_logica::linea_pantalla_sin(motivo, falta, crate::control_entrada_linux::grafica()));
    #[cfg(not(target_os = "linux"))]
    crate::ble::nota(None, "control-pantalla", &format!("sin-pantalla motivo={motivo} falta={falta} fuente={FUENTE_REGISTRO}"));
}

/// Última vez que la página pidió un cuadro, lo hubiera o no (CTL1224A).
static ULTIMA_PETICION_MS: AtomicU64 = AtomicU64::new(0);
/// Desde cuándo hay un cuadro publicado que la página todavía no se llevó (0 = ninguno).
static SIN_ENTREGAR_DESDE_MS: AtomicU64 = AtomicU64::new(0);
static RETARDO_RECEPTOR_MS: AtomicU64 = AtomicU64::new(0);
static ENTREGAS_CONTADOR: AtomicU64 = AtomicU64::new(0);

// ── CTL1124E · empuje por el enlace directo (Linux sin WebRTC) ─────────────────────────────────────
// La pantalla no va de una orden por cuadro: el aparato manda cuadros JPEG seguidos y el ritmo se
// adapta al retardo medido, con suelo y tope. Lógica PURA (sin E/S, sin reloj), probada abajo.
// No baja ningún freno de seguridad: el permiso sigue apagado por defecto y la firma/antirrepetición intactas.

/// Suelo del intervalo entre cuadros del empuje (ms).
pub const EMPUJE_MIN_MS: u64 = q::PERIODO_MIN_MS;
/// Tope del intervalo (ms): si el enlace no da más, no se apila.
pub const EMPUJE_TOPE_MS: u64 = 250;

/// Intervalo entre cuadros del empuje (ms): el base, o el retardo medido si es mayor, acotado al [suelo, tope].
pub fn intervalo_empuje_ms(retardo_ms: u64, base_ms: u64, tope_ms: u64) -> u64 {
    let base = if base_ms > 0 { base_ms } else { q::PERIODO_OBJETIVO_MS };
    let retardo = retardo_ms.min(5_000);
    let tope = if tope_ms >= EMPUJE_MIN_MS { tope_ms } else { EMPUJE_TOPE_MS };
    base.max(retardo).clamp(EMPUJE_MIN_MS, tope)
}

/// ¿Se descarta el cuadro viejo? Sí cuando el anterior aún no salió y ya hay uno nuevo listo.
pub fn descartar_viejo(pendiente: bool, nuevo_listo: bool) -> bool {
    pendiente && nuevo_listo
}

/// Prioridad de la orden en el canal: 0 la pantalla (empuje), 1 las lecturas, 2 el resto.
pub fn prioridad_orden(nombre: &str) -> u8 {
    match nombre {
        "pantalla-cuadro" => 0,
        "leer-estado" | "leer-aparato" => 1,
        _ => 2,
    }
}

/// (CTL1128Lss) Con la pantalla quieta la huella no cambia y no salía ningún cuadro nuevo: quien controla veía 1 cuadro en
/// 28 s y medía fps=0. Pasado este tiempo sin cambios se vuelve a publicar el último cuadro con número nuevo (sin recapturar
/// ni recodificar): la otra neurona sabe que la captura sigue viva y los fps medidos son reales.
pub const REFRESCO_QUIETO_MS: u64 = 1_000;

/// ¿Toca volver a publicar el último cuadro? Solo si hay uno guardado y lleva `REFRESCO_QUIETO_MS` o más sin cambiar.
pub fn refrescar_quieto(hay_cuadro: bool, ms_sin_cambio: u64) -> bool {
    hay_cuadro && ms_sin_cambio >= REFRESCO_QUIETO_MS
}

/// Cambia el número de un cuadro ya codificado (los 4 primeros bytes de la cabecera del seam). Sin cabecera, no hace nada.
pub fn renumerar(cuadro: &mut [u8], numero: u32) -> bool {
    if cuadro.len() < l::CABECERA_CUADRO {
        return false;
    }
    cuadro[0..4].copy_from_slice(&numero.to_le_bytes());
    true
}

/// Cuadros por segundo con un decimal; 0 si no pasó tiempo.
pub fn fps(cuadros: u64, seg: f64) -> f64 {
    if seg <= 0.0 {
        return 0.0;
    }
    (cuadros as f64 / seg * 10.0).round() / 10.0
}

struct Activa {
    ancho: Arc<AtomicU32>,
    alto: Arc<AtomicU32>,
    desde: std::time::Instant,
    parar: Arc<AtomicBool>,
    cuadros: Arc<AtomicU32>,
    capturas: Arc<AtomicU32>,
}

fn activa() -> MutexGuard<'static, Option<Activa>> {
    static A: OnceLock<Mutex<Option<Activa>>> = OnceLock::new();
    A.get_or_init(|| Mutex::new(None)).lock().unwrap_or_else(|e| e.into_inner())
}

fn buffer() -> MutexGuard<'static, Vec<u8>> {
    static B: OnceLock<Mutex<Vec<u8>>> = OnceLock::new();
    B.get_or_init(|| Mutex::new(Vec::new())).lock().unwrap_or_else(|e| e.into_inner())
}

/// Avisa a quien espera en `cuadro` de que hay uno nuevo.
fn aviso() -> &'static Condvar {
    static C: Condvar = Condvar::new();
    &C
}

/// Deja un cuadro a la vista de la página y despierta a quien lo espera.
fn publicar(jpeg: Option<Vec<u8>>, numero: u32) -> bool {
    let mut b = buffer();
    match jpeg {
        Some(j) => *b = j,
        // CTL1128Lss: pantalla quieta → el mismo cuadro con número nuevo (ver `REFRESCO_QUIETO_MS`).
        None if !renumerar(&mut b, numero) => return false,
        None => {}
    }
    let _ = SIN_ENTREGAR_DESDE_MS.compare_exchange(0, crate::control_neuronas::mono_k().max(1), Ordering::Relaxed, Ordering::Relaxed);
    drop(b);
    aviso().notify_all();
    true
}

fn anotar_entrega() {
    let desde = SIN_ENTREGAR_DESDE_MS.swap(0, Ordering::Relaxed);
    let espera = if desde == 0 { 0 } else { crate::control_neuronas::mono_k().saturating_sub(desde) };
    RETARDO_RECEPTOR_MS.store(q::retardo_de_espera(espera), Ordering::Relaxed);
    ENTREGAS_CONTADOR.fetch_add(1, Ordering::Relaxed);
}

/// La captura de prueba falló aunque nada faltaba: en el Mac es casi siempre el permiso; en Linux, el servidor X.
#[cfg(target_os = "macos")]
fn plataforma_captura_fallida() -> (&'static str, &'static str) {
    ("sin-consentimiento", crate::control_entrada_macos_logica::FALTA_GRABACION)
}
#[cfg(target_os = "linux")]
fn plataforma_captura_fallida() -> (&'static str, &'static str) {
    ("sin-servicio", crate::control_escritorio_linux_logica::FALTA_X11)
}

/// La respuesta de `pantalla-iniciar`. «lista» SOLO si ya hay un primer cuadro; si no, «iniciandose» y la web espera ese
/// cuadro hasta 30 s (CTL1128L). El tamaño es el del último cuadro (0 = aún no se sabe; cada cuadro trae el suyo en la cabecera).
pub fn respuesta_inicio(ancho: u32, alto: u32, hay_cuadro: bool) -> Value {
    let estado = if hay_cuadro && ancho > 0 && alto > 0 { "lista" } else { "iniciandose" };
    json!({ "ok": true, "fuente": "proyeccion", "ancho": ancho, "alto": alto, "giro": 0, "estado": estado })
}

/// Lo que `pantalla-iniciar` espera al primer cuadro antes de contestar. Lo normal son décimas (Mac, Linux con MIT-SHM): así
/// se contesta «lista» con el tamaño real, o el fallo con su motivo, como siempre. Pasado esto se contesta «iniciandose» y el
/// hilo sigue: quien controla nunca se queda sin respuesta (su orden caduca a los 15 s).
pub const ESPERA_PRIMER_CUADRO_MS: u64 = 2_500;
/// Intentos del primer cuadro antes de decir que no se puede capturar.
const INTENTOS_PRIMER_CUADRO: u32 = 3;

/// (CTL1128L · DIR1129A) Al ABRIR una sesión se prepara lo que NO es capturar (en Linux: X11/MIT-SHM y la sonda de GStreamer
/// en segundo plano). Aquí NO se mira la pantalla: solo se captura cuando quien controla la pide, dentro de una sesión
/// verificada, con lo que falta comprobado, sin bloqueo y sin pausa (las reglas de la cabecera).
#[cfg(target_os = "linux")]
pub fn preparar() {
    crate::control_captura::preparar_linux();
}

/// `control_pantalla_iniciar` en macOS y Linux.
pub fn iniciar(app: &AppHandle, sesion: &str, lado: u32, calidad: u32) -> Value {
    use crate::control_neuronas::{de_de_sesion, puerta_sesion, ModoPuerta};
    if puerta_sesion(app, sesion, ModoPuerta::Actividad).is_err() {
        return json!({ "ok": false, "motivo": "sesion" });
    }
    // Como en Android (FSG1116 · A2): solo el controlador que abrió la sesión con su orden firmada y SIGUE aceptado aquí.
    match de_de_sesion(sesion) {
        Some(de) if crate::control_aceptados_escritorio::sigue_aceptado(app, &de) => {}
        _ => return json!({ "ok": false, "motivo": "sesion" }),
    }
    let t_inicio = std::time::Instant::now();
    if let Some((motivo, falta)) = plataforma_falta() {
        nota_sin_pantalla(motivo, falta);
        return json!({ "ok": false, "motivo": motivo, "falta": [falta] });
    }
    if plataforma_bloqueada() {
        nota_sin_pantalla("sin-servicio", "bloqueada");
        return json!({ "ok": false, "motivo": "sin-servicio" });
    }
    let comprobar_ms = t_inicio.elapsed().as_millis();
    if let Some(a) = activa().as_ref() {
        return respuesta_inicio(a.ancho.load(Ordering::SeqCst), a.alto.load(Ordering::SeqCst), a.cuadros.load(Ordering::SeqCst) > 0);
    }
    let lado = lado.clamp(l::LADO_MIN, l::LADO_MAX);
    let calidad = l::calidad_jpeg(calidad);
    parar_interno(app); // una captura compartida a la vez
    reiniciar_via();
    ULTIMA_PETICION_MS.store(0, Ordering::Relaxed);
    SIN_ENTREGAR_DESDE_MS.store(0, Ordering::Relaxed);
    RETARDO_RECEPTOR_MS.store(0, Ordering::Relaxed);
    ENTREGAS_CONTADOR.store(0, Ordering::Relaxed);
    let (ancho, alto) = (Arc::new(AtomicU32::new(0)), Arc::new(AtomicU32::new(0)));
    let parar = Arc::new(AtomicBool::new(false));
    let cuadros = Arc::new(AtomicU32::new(0));
    let capturas = Arc::new(AtomicU32::new(0));
    let fallo = Arc::new(AtomicBool::new(false));
    // La captura queda anotada como activa ANTES de arrancar el hilo: si el primer cuadro falla, el hilo la retira él mismo.
    *activa() = Some(Activa {
        ancho: ancho.clone(),
        alto: alto.clone(),
        desde: std::time::Instant::now(),
        parar: parar.clone(),
        cuadros: cuadros.clone(),
        capturas: capturas.clone(),
    });
    let hilo = {
        let (parar, cuadros, capturas, fallo, app2) = (parar.clone(), cuadros.clone(), capturas.clone(), fallo.clone(), app.clone());
        let (ancho_h, alto_h) = (ancho.clone(), alto.clone());
        std::thread::Builder::new().name("control-pantalla".into()).spawn(move || {
            let mut ritmo = q::Ritmo::nuevo(lado, calidad);
            let t_hilo = std::time::Instant::now();
            let mut entregas_vistas = 0u64;
            // CTL1128L: el primer cuadro sale AQUÍ, no en la orden. Se reintenta (el servidor gráfico puede tardar) y cada
            // intento deja su marca de tiempo en el registro.
            let mut intento = 0u32;
            let mut huella_previa = loop {
                if parar.load(Ordering::SeqCst) || !crate::control_neuronas::sesion_viva() {
                    return;
                }
                intento += 1;
                let t1 = std::time::Instant::now();
                let primero = capturar_cuadro(lado, calidad, 1, None);
                let (ms, desde) = (t1.elapsed().as_millis(), t_hilo.elapsed().as_millis());
                crate::ble::nota(None, "control-pantalla", &format!("marca paso=primer-cuadro intento={intento} ms={ms} desde_inicio_ms={desde} via={} ok={}", via_actual(), if primero.is_some() { "si" } else { "no" }));
                match primero {
                    Some(c) => {
                        ancho_h.store(c.ancho, Ordering::SeqCst);
                        alto_h.store(c.alto, Ordering::SeqCst);
                        publicar(Some(c.jpeg), 1);
                        cuadros.store(1, Ordering::SeqCst);
                        capturas.store(1, Ordering::SeqCst);
                        break c.huella;
                    }
                    None if intento >= INTENTOS_PRIMER_CUADRO => {
                        // No se puede capturar: se dice, y esta captura deja de ser la activa (si lo sigue siendo) para que
                        // la siguiente `pantalla-iniciar` empiece de nuevo en vez de contestar «iniciandose» para siempre.
                        fallo.store(true, Ordering::SeqCst);
                        {
                            let mut g = activa();
                            if g.as_ref().is_some_and(|a| Arc::ptr_eq(&a.parar, &parar)) {
                                *g = None;
                            }
                        }
                        let (motivo, falta) = plataforma_captura_fallida();
                        nota_sin_pantalla(motivo, falta);
                        return;
                    }
                    None => std::thread::sleep(std::time::Duration::from_millis(500)),
                }
            };
            let mut ultimo_cambio = std::time::Instant::now();
            while !parar.load(Ordering::SeqCst) {
                if !crate::control_neuronas::sesion_viva() {
                    break;
                }
                let t0 = std::time::Instant::now();
                let en_pausa = crate::control_neuronas::alguna_pausada();
                if en_pausa || plataforma_bloqueada() {
                    if en_pausa {
                        buffer().clear(); // en pausa local no sale ningún cuadro (lo que la persona teclea no se ve)
                        huella_previa = None; // al volver, el primer cuadro sale aunque la pantalla esté igual
                    }
                    cerrar_captura(); // ni se captura: la vía continua se vuelve a abrir al salir de la pausa o del bloqueo
                    let _ = &app2;
                    std::thread::sleep(std::time::Duration::from_millis(q::PERIODO_OBJETIVO_MS));
                    continue;
                }
                let nivel = ritmo.nivel();
                let n = cuadros.load(Ordering::SeqCst) + 1;
                match capturar_cuadro(nivel.lado, nivel.calidad, n, huella_previa) {
                    Some(c) => {
                        capturas.fetch_add(1, Ordering::SeqCst);
                        if !c.igual {
                            ancho_h.store(c.ancho, Ordering::SeqCst);
                            alto_h.store(c.alto, Ordering::SeqCst);
                            publicar(Some(c.jpeg), n);
                            cuadros.store(n, Ordering::SeqCst);
                            huella_previa = c.huella;
                            ultimo_cambio = std::time::Instant::now();
                        } else if refrescar_quieto(!buffer().is_empty(), ultimo_cambio.elapsed().as_millis() as u64) {
                            if publicar(None, n) {
                                cuadros.store(n, Ordering::SeqCst);
                            }
                            ultimo_cambio = std::time::Instant::now();
                        }
                    }
                    None => {
                        let _ = &app2;
                        std::thread::sleep(std::time::Duration::from_millis(q::PERIODO_MAX_MS));
                        continue;
                    }
                }
                let trabajo = t0.elapsed().as_millis() as u64;
                let entregas_ahora = ENTREGAS_CONTADOR.load(Ordering::Relaxed);
                // Solo consume el retardo cuando hubo una entrega real desde el ciclo anterior.
                let retardo = if entregas_ahora > entregas_vistas {
                    entregas_vistas = entregas_ahora;
                    RETARDO_RECEPTOR_MS.load(Ordering::Relaxed)
                } else {
                    0
                };
                let cambio = ritmo.muestra(trabajo, retardo);
                let linea = q::linea_cambio(cambio, trabajo, retardo);
                if !linea.is_empty() {
                    crate::ble::nota(None, "control-pantalla", &format!("ritmo {linea}"));
                }
                // Si la página dejó de pedir, se baja el ritmo. Pedir y no recibir (pantalla quieta) también es pedir.
                let ultima_peticion = ULTIMA_PETICION_MS.load(Ordering::Relaxed);
                let sin_peticion_reciente = ultima_peticion != 0
                    && crate::control_neuronas::mono_k().saturating_sub(ultima_peticion) > 600;
                let periodo = if sin_peticion_reciente {
                    q::PERIODO_MAX_MS
                } else {
                    // CTL1124E: el empuje adapta el intervalo al retardo medido (con suelo y tope).
                    intervalo_empuje_ms(retardo, ritmo.periodo_ms(trabajo), q::PERIODO_MAX_MS)
                };
                let _ = &app2;
                std::thread::sleep(std::time::Duration::from_millis(periodo.saturating_sub(trabajo).max(10)));
            }
            // La sesión acabó. Si esta captura sigue siendo la activa (o no hay ninguna), se suelta la vía; si ya hay otra, es suya.
            if activa().as_ref().map_or(true, |a| Arc::ptr_eq(&a.parar, &parar)) {
                cerrar_captura();
            }
        })
    };
    if hilo.is_err() {
        // Sin hilo no hay captura: no se deja una «activa» que nadie alimenta.
        activa().take();
        nota_sin_pantalla("sin-servicio", "hilo");
        return json!({ "ok": false, "motivo": "sin-servicio" });
    }
    // Se espera un poco al primer cuadro (ver `ESPERA_PRIMER_CUADRO_MS`); el cerrojo de `activa` NO se tiene mientras tanto.
    let t_espera = std::time::Instant::now();
    while cuadros.load(Ordering::SeqCst) == 0 && !fallo.load(Ordering::SeqCst) && (t_espera.elapsed().as_millis() as u64) < ESPERA_PRIMER_CUADRO_MS {
        std::thread::sleep(std::time::Duration::from_millis(20));
    }
    if fallo.load(Ordering::SeqCst) {
        let (motivo, falta) = plataforma_captura_fallida();
        return json!({ "ok": false, "motivo": motivo, "falta": [falta] });
    }
    let via = via_actual();
    let (an, al, hay) = (ancho.load(Ordering::SeqCst), alto.load(Ordering::SeqCst), cuadros.load(Ordering::SeqCst) > 0);
    let estado = if hay { "lista" } else { "iniciandose" };
    crate::ble::nota(
        None,
        "control-pantalla",
        &format!("inicio fuente={FUENTE_REGISTRO} via={via} ancho={an} alto={al} estado={estado} comprobar_ms={comprobar_ms} espera_ms={} fps=-", t_espera.elapsed().as_millis()),
    );
    if let Some(fluida) = via_fluida() {
        crate::ble::nota(None, "control-pantalla", &format!("fluida-lista via={fluida}"));
    }
    crate::control_neuronas::anotar_k(app, "pantalla-iniciada", &format!("fuente={FUENTE_REGISTRO} via={via} ancho={an} alto={al}"));
    // La web solo conoce dos valores de `fuente`; la captura de pantalla completa es la de «proyeccion».
    respuesta_inicio(an, al, hay)
}

/// Lo que `control_pantalla_cuadro` espera a que haya un cuadro nuevo antes de contestar vacío (CTL1224A). Así el cambio sale
/// en cuanto existe, en vez de esperar a la siguiente pregunta de la página (hasta 200 ms).
pub const ESPERA_CUADRO_MS: u64 = 120;

fn esperar_cuadro(desde: u32, tope: std::time::Duration) -> Vec<u8> {
    let hasta = std::time::Instant::now() + tope;
    let mut b = buffer();
    loop {
        if let Some(c) = l::cuadro_si_nuevo(&b, desde) {
            return c.to_vec();
        }
        let queda = hasta.saturating_duration_since(std::time::Instant::now());
        if queda.is_zero() {
            return Vec::new();
        }
        b = aviso().wait_timeout(b, queda).unwrap_or_else(|e| e.into_inner()).0;
    }
}

/// `control_pantalla_cuadro` en macOS y Linux (en un hilo que puede esperar): el cuadro más nuevo que `desde`, o cero bytes.
pub fn cuadro(app: &AppHandle, sesion: &str, desde: u32) -> Vec<u8> {
    use crate::control_neuronas::{puerta_sesion, ModoPuerta};
    static ULTIMA_ACTIVIDAD: AtomicU64 = AtomicU64::new(0);
    if activa().is_none() {
        return Vec::new();
    }
    // Ver la pantalla cuenta como actividad (como mucho una vez cada 10 s): una sesión mirada no caduca a los 45 s sin latidos.
    let ahora = crate::control_neuronas::mono_k();
    let modo = if ahora.saturating_sub(ULTIMA_ACTIVIDAD.load(Ordering::Relaxed)) >= 10_000 { ModoPuerta::Actividad } else { ModoPuerta::Lectura };
    if puerta_sesion(app, sesion, modo).is_err() {
        return Vec::new();
    }
    if modo == ModoPuerta::Actividad {
        ULTIMA_ACTIVIDAD.store(ahora, Ordering::Relaxed);
    }
    if crate::control_neuronas::sesion_pausada(sesion) {
        return Vec::new();
    }
    // La lista aceptada se vuelve a mirar: si la persona quitó al controlador o apagó el control, no sale nada más.
    match crate::control_neuronas::de_de_sesion(sesion) {
        Some(de) if crate::control_aceptados_escritorio::sigue_aceptado(app, &de) => {}
        _ => return Vec::new(),
    }
    ULTIMA_PETICION_MS.store(ahora.max(1), Ordering::Relaxed);
    let salida = esperar_cuadro(desde, std::time::Duration::from_millis(ESPERA_CUADRO_MS));
    // La espera es corta, pero la pausa local manda: si llegó mientras tanto, no sale nada.
    if salida.is_empty() || crate::control_neuronas::sesion_pausada(sesion) || activa().is_none() {
        return Vec::new();
    }
    anotar_entrega();
    salida
}

/// Para la captura y deja la línea de fin (con los fps medidos). Sin pantalla activa, no hace nada.
pub fn parar_interno(app: &AppHandle) {
    let Some(a) = activa().take() else { return };
    a.parar.store(true, Ordering::SeqCst);
    buffer().clear();
    let via = via_actual();
    cerrar_captura();
    let seg = a.desde.elapsed().as_secs_f64().max(0.001);
    // `fps` = cuadros publicados (con el refresco de la pantalla quieta); `capturas_fps` = lo que de verdad se capturó.
    let linea = format!(
        "fin fuente={FUENTE_REGISTRO} ancho={} alto={} fps={:.1} capturas_fps={:.1} cuadros={} via={} retardo_ms={}",
        a.ancho.load(Ordering::SeqCst),
        a.alto.load(Ordering::SeqCst),
        fps(u64::from(a.cuadros.load(Ordering::SeqCst)), seg),
        fps(u64::from(a.capturas.load(Ordering::SeqCst)), seg),
        a.cuadros.load(Ordering::SeqCst),
        via,
        RETARDO_RECEPTOR_MS.load(Ordering::Relaxed)
    );
    crate::ble::nota(None, "control-pantalla", &linea);
    crate::control_neuronas::anotar_k(app, "pantalla-parada", &linea);
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn fuente_registro_linux() {
        #[cfg(target_os = "linux")]
        assert_eq!(FUENTE_REGISTRO, "linux-pantalla");
        #[cfg(not(target_os = "linux"))]
        assert_eq!(FUENTE_REGISTRO, "mac-pantalla");
    }

    #[test]
    fn ctl1128l_pantalla_iniciar_contesta_iniciandose_sin_tamano_y_lista_con_el() {
        assert_eq!(respuesta_inicio(0, 0, false)["estado"], "iniciandose");
        assert_eq!(respuesta_inicio(0, 0, false)["ok"], true);
        assert_eq!(respuesta_inicio(1280, 720, true)["estado"], "lista");
        assert_eq!(respuesta_inicio(1280, 720, true)["ancho"], 1280);
        // DIR1129A: sin primer cuadro NO es «lista» aunque se sepa un tamaño; y un cuadro sin tamaño tampoco.
        assert_eq!(respuesta_inicio(1280, 720, false)["estado"], "iniciandose");
        assert_eq!(respuesta_inicio(0, 0, true)["estado"], "iniciandose");
        // La espera al primer cuadro cabe de sobra en lo que tarda en caducar la orden en quien controla (15 s).
        assert!(ESPERA_PRIMER_CUADRO_MS < 15_000 / 2);
    }

    #[test]
    fn ctl1128lss_pantalla_quieta_sigue_publicando_y_los_fps_son_reales() {
        // Medido 29-11: 1 cuadro en 28 s con la pantalla quieta. Ahora, pasado un segundo sin cambios, se republica.
        assert!(!refrescar_quieto(true, REFRESCO_QUIETO_MS - 1));
        assert!(refrescar_quieto(true, REFRESCO_QUIETO_MS));
        assert!(!refrescar_quieto(false, 60_000)); // sin cuadro guardado (o en pausa local) no sale nada
        // 28 s quietos dan al menos 27 cuadros (≈1 fps), no 1.
        assert!(28_000 / REFRESCO_QUIETO_MS >= 27);
        // El mismo JPEG con número nuevo pasa el filtro de quien pide «más nuevo que el último».
        let mut c = l::cabecera_cuadro(1, 1280, 720, 0).to_vec();
        c.extend_from_slice(&[0xFF, 0xD8, 0xFF, 0xD9]);
        assert!(l::cuadro_si_nuevo(&c, 1).is_none());
        assert!(renumerar(&mut c, 2));
        assert!(l::cuadro_si_nuevo(&c, 1).is_some());
        assert_eq!(&c[4..8], &l::cabecera_cuadro(2, 1280, 720, 0)[4..8]); // el tamaño no se toca
        assert!(!renumerar(&mut [0u8; 4], 9));
        assert_eq!(fps(1, 28.0), 0.0);
        assert_eq!(fps(28, 28.0), 1.0);
        assert_eq!(fps(5, 0.0), 0.0);
    }

    #[test]
    fn constantes_captura_existen() {
        use crate::control_calidad_logica as q;
        assert!(q::PERIODO_OBJETIVO_MS > 0);
        assert!(q::PERIODO_MAX_MS > q::PERIODO_OBJETIVO_MS);
    }

    #[test]
    fn ctl1124e_el_intervalo_del_empuje_se_adapta_al_retardo_con_suelo_y_tope() {
        // Sin retardo manda el base: 66 ms ≈ 15 fps; 200 ms = 5 fps.
        assert_eq!(intervalo_empuje_ms(0, q::PERIODO_OBJETIVO_MS, q::PERIODO_MAX_MS), q::PERIODO_OBJETIVO_MS);
        assert_eq!(intervalo_empuje_ms(0, 200, q::PERIODO_MAX_MS), 200);
        // Un retardo menor que el base no frena el ritmo (enlace directo a 44 ms sigue dando 5 fps).
        assert_eq!(intervalo_empuje_ms(44, 200, q::PERIODO_MAX_MS), 200);
        // Un retardo mayor que el base baja el ritmo para no apilar cuadros.
        assert_eq!(intervalo_empuje_ms(120, q::PERIODO_OBJETIVO_MS, q::PERIODO_MAX_MS), 120);
        // El tope acota y el suelo mantiene útil el intervalo.
        assert_eq!(intervalo_empuje_ms(5_000, q::PERIODO_OBJETIVO_MS, q::PERIODO_MAX_MS), EMPUJE_TOPE_MS);
        assert_eq!(intervalo_empuje_ms(0, 1, q::PERIODO_MAX_MS), EMPUJE_MIN_MS);
        assert_eq!(intervalo_empuje_ms(500, q::PERIODO_OBJETIVO_MS, 100), 100);
    }

    #[test]
    fn ctl1124e_descarte_del_cuadro_viejo_y_prioridad_de_ordenes() {
        assert!(descartar_viejo(true, true));
        assert!(!descartar_viejo(true, false));
        assert!(!descartar_viejo(false, true));
        assert!(!descartar_viejo(false, false));
        // La pantalla manda; las lecturas ceden y no compiten con ella.
        assert_eq!(prioridad_orden("pantalla-cuadro"), 0);
        assert_eq!(prioridad_orden("leer-estado"), 1);
        assert_eq!(prioridad_orden("leer-aparato"), 1);
        assert_eq!(prioridad_orden("gesto"), 2);
        assert!(prioridad_orden("leer-estado") > prioridad_orden("pantalla-cuadro"));
        assert!(prioridad_orden("pantalla-cuadro") < prioridad_orden("leer-aparato"));
    }
}
