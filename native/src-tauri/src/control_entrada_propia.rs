//! FF1221N1 · FFS1221-09/10/11 — NÚCLEO de la puerta nativa de entrada PROPIA del control directo.
//!
//! Une las piezas del contrato (`control_entrada_propia_logica.rs`) con el sistema:
//! 1. `control_entrada_propia(sobre)`: lee el sobre de TypeScript (`SobreEntradaPropia` de `ejecutor.ts`), lee el estado de
//!    la puerta en ESTE aparato (ajuste local `puerta-propia.json`, apagado de fábrica), pregunta al motor del sistema su
//!    `estado()`, llama a `decidir` y SOLO entonces pasa a `eventos` / `elemento` / `abrir`. Devuelve `{ ok, motivo?,
//!    observado? }` como espera `PuertoNativo.invocar` (`motivo` = `Rechazo::codigo()`).
//! 2. `control_puerta_propia_estado` / `control_puerta_propia_poner`: leer y cambiar la puerta. ENCENDER solo tras el «Sí» de
//!    un diálogo NATIVO de este aparato (la página no puede contestarlo; mientras está abierto cuenta como diálogo de
//!    consentimiento y la entrada remota de escritorio se niega) y nunca con una sesión de control remoto viva (quien
//!    controla a distancia no puede pulsar ese «Sí»). APAGAR no pide nada. Ninguna orden remota llega a estos comandos: solo
//!    la página principal (`pagina_ok`), y la sincronización de cuenta no conoce el archivo.
//! 3. `control_tabla_elementos_propia`: la tabla nativa `#N` de la app al frente (nunca el valor de un campo seguro).
//! 4. Pausa por entrada FÍSICA y parada por Esc dos veces: los vigías de cada sistema llaman a `nota_entrada_local` y
//!    `nota_esc_fisico`. Esc doble = `soltar_todo` + puerta parada (persistida: hay que volver a encenderla). Un sistema sin
//!    vigía deja `desde_entrada_local_ms` en `None` y `control_puerta_propia_estado` lo dice (`vigia: false`).
//!
//! Lo puro (`Nucleo`, `ejecutar`, `respuesta`, `tabla_publica`, textos) se prueba en todas las plataformas.

use crate::control_ajustes::PuertaPropia;
use crate::control_entrada_propia_logica as l;
use serde_json::{json, Map, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::Instant;

// ─────────────────────────── Parte pura ───────────────────────────

/// Estado en memoria de la puerta: lo de disco (`puerta`) más lo que dicen los vigías.
#[derive(Debug, Default, Clone)]
pub struct Nucleo {
    pub puerta: PuertaPropia,
    ultima_entrada_ms: Option<u64>,
    doble_esc: l::DobleEsc,
}

impl Nucleo {
    pub fn estado_puerta(&self, ahora_ms: u64) -> l::EstadoPuerta {
        l::EstadoPuerta {
            concedida: self.puerta.concedida,
            parada: self.puerta.parada,
            desde_entrada_local_ms: self.ultima_entrada_ms.map(|t| ahora_ms.saturating_sub(t)),
        }
    }

    /// Una tecla, clic o movimiento FÍSICO de la persona en `t_ms`.
    pub fn entrada_local(&mut self, t_ms: u64) {
        self.ultima_entrada_ms = Some(self.ultima_entrada_ms.map_or(t_ms, |u| u.max(t_ms)));
    }

    /// Un Esc FÍSICO. Devuelve `true` si este paró la puerta (segundo Esc dentro de `DOBLE_ESC_MS` con la puerta en marcha).
    pub fn esc_fisico(&mut self, t_ms: u64) -> bool {
        self.entrada_local(t_ms);
        let par = self.doble_esc.esc(t_ms);
        if par && self.puerta.concedida && !self.puerta.parada {
            self.puerta.parada = true;
            return true;
        }
        false
    }

    /// Encendida por la persona (tras el diálogo): concedida y sin parar; el Esc viejo no cuenta.
    pub fn encender(&mut self) {
        self.puerta = PuertaPropia { concedida: true, parada: false };
        self.doble_esc = l::DobleEsc::default();
    }

    pub fn apagar(&mut self) {
        self.puerta = PuertaPropia { concedida: false, parada: false };
    }
}

/// Lo de disco (la fuente de verdad) más la parada en memoria: un Esc×2 que no llegó al disco no se pierde mientras la
/// puerta siga concedida; apagada en disco, apagada.
pub fn fusionar(en_disco: PuertaPropia, en_memoria: PuertaPropia) -> PuertaPropia {
    PuertaPropia { concedida: en_disco.concedida, parada: en_disco.parada || (en_disco.concedida && en_memoria.parada) }
}

/// (FF1221NI) Suma a la puerta lo que dice un vigía EXTERNO al núcleo (Android: el servicio de accesibilidad de Kotlin ve
/// los toques y teclas físicas y su propia parada por Atrás/Esc dos veces): gana la entrada más reciente, y una parada
/// de fuera para la puerta si estaba concedida.
pub fn con_entrada_externa(p: l::EstadoPuerta, desde_ms: Option<u64>, parada: bool) -> l::EstadoPuerta {
    let desde = match (p.desde_entrada_local_ms, desde_ms) {
        (Some(a), Some(b)) => Some(a.min(b)),
        (a, b) => a.or(b),
    };
    l::EstadoPuerta { concedida: p.concedida, parada: p.parada || (p.concedida && parada), desde_entrada_local_ms: desde }
}

/// `{ ok, motivo?, observado? }` como `PuertoNativo.invocar`.
pub fn respuesta(r: Result<l::Observado, l::Rechazo>) -> Value {
    match r {
        Ok(obs) => {
            let mut o = Map::new();
            for (k, v) in obs {
                o.insert(k, Value::String(v));
            }
            if o.is_empty() {
                json!({ "ok": true })
            } else {
                json!({ "ok": true, "observado": o })
            }
        }
        Err(e) => json!({ "ok": false, "motivo": e.codigo() }),
    }
}

/// (FF1221NR) Lo que el núcleo sabe de la app y del aparato en el instante de actuar (no lo sabe el motor).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Entorno {
    /// Hay un diálogo de consentimiento o confirmación de StarSeed abierto: nada lo puede contestar.
    pub dialogo_propio: bool,
    /// Hay una sesión de control remoto viva en este aparato.
    pub sesion_remota: bool,
    /// Hay vigía de entrada física (pausa por la persona, Esc×2). Sin él, no se conduce.
    pub vigia: bool,
}

impl Entorno {
    /// Nada abierto, sin sesión remota y con vigía (las pruebas).
    #[cfg(test)]
    pub const LIBRE: Entorno = Entorno { dialogo_propio: false, sesion_remota: false, vigia: true };
}

/// Lee, valida y decide un sobre. Nada toca el sistema antes de `decidir` salvo `motor.estado()` (que solo MIRA), y ni
/// eso con la puerta apagada, el sobre roto, un diálogo propio abierto o una sesión remota viva.
fn decidir_sobre(motor: &dyn l::MotorEntradaPropia, puerta: &l::EstadoPuerta, ent: &Entorno, s: &l::Sobre) -> Result<(), l::Rechazo> {
    l::validar(s).map_err(|_| l::Rechazo::SobreInvalido)?;
    if !puerta.concedida {
        return Err(l::Rechazo::PuertaApagada);
    }
    if ent.dialogo_propio {
        return Err(l::Rechazo::VentanaPropia);
    }
    if ent.sesion_remota {
        return Err(l::Rechazo::SesionRemota);
    }
    let sis = motor.estado();
    l::decidir_con(s, puerta, &sis, &|e| motor.tecla_escribe(e))?;
    if !s.eventos.is_empty() && s.modo == l::Modo::Conducir && !ent.vigia {
        return Err(l::Rechazo::SinVigia);
    }
    Ok(())
}

/// De dónde vino un rechazo al actuar: del núcleo (sin `detalle`) o del motor (con su nota).
enum Fallo {
    Nucleo(l::Rechazo),
    Motor(l::Rechazo),
}

impl Fallo {
    #[cfg(test)]
    fn rechazo(&self) -> l::Rechazo {
        match self {
            Fallo::Nucleo(r) | Fallo::Motor(r) => *r,
        }
    }
}

/// (FF1221NR) ¿Toca este tramo a StarSeed misma? Con teclas y StarSeed al frente, FF-SEG-33: se reactiva la app de la
/// última tabla y se vuelve a mirar; si no se logra, se niega (nunca se teclea en StarSeed).
fn tramo_propio(motor: &dyn l::MotorEntradaPropia, tramo: &[l::Evento]) -> Result<(), l::Rechazo> {
    let mut frente = if l::tramo_teclea(tramo) { motor.propia_al_frente() } else { Some(false) };
    if frente == Some(true) && motor.reactivar_objetivo() {
        frente = motor.propia_al_frente();
    }
    if l::toca_lo_propio(tramo, frente, &|p| motor.ventana_propia_en(p)) {
        return Err(l::Rechazo::VentanaPropia);
    }
    Ok(())
}

/// Los eventos de un sobre ya decidido, TRAMO A TRAMO (`l::partir_saltos` + `l::tramos`): antes de cada tramo, lo propio
/// (`tramo_propio`) y, si escribe, la contraseña con el foco SIN caché (`foco_contrasena_ahora`).
fn actuar_eventos(motor: &dyn l::MotorEntradaPropia, s: &l::Sobre) -> Result<l::Observado, Fallo> {
    let escribe = |e: &l::Evento| motor.tecla_escribe(e);
    let tramos = l::tramos(&l::partir_saltos(&s.eventos), &escribe);
    let n = tramos.len();
    let mut obs = Vec::new();
    for tramo in &tramos {
        tramo_propio(motor, tramo).map_err(Fallo::Nucleo)?;
        if l::tramo_escribe(tramo, &escribe) && motor.foco_contrasena_ahora() != Some(false) {
            return Err(Fallo::Nucleo(l::Rechazo::SecureField));
        }
        obs = motor.eventos(tramo, s.modo).map_err(Fallo::Motor)?;
    }
    if n > 1 {
        obs.push(("tramos".into(), n.to_string()));
    }
    Ok(obs)
}

/// Lo que hace el motor con un sobre ya decidido.
fn actuar(motor: &dyn l::MotorEntradaPropia, s: &l::Sobre) -> Result<l::Observado, Fallo> {
    let r = if !s.eventos.is_empty() {
        actuar_eventos(motor, s)
    } else if let Some(el) = &s.elemento {
        motor.elemento(el, s.modo).map_err(Fallo::Motor)
    } else if let Some(a) = &s.abrir {
        motor.abrir(a).map_err(Fallo::Motor)
    } else {
        Err(Fallo::Nucleo(l::Rechazo::SobreInvalido))
    };
    if r.is_err() {
        // Un sobre cortado a medias no deja una tecla o un botón pulsados.
        motor.soltar_todo();
    }
    r
}

/// (FF1221NR) Un sobre que no pasa: si solo SUELTA teclas o botones, se suelta TODO lo que el motor tenga pulsado
/// (soltar siempre es seguro, también en pausa, parada o con la puerta apagada); si no, y la puerta estaba concedida, se
/// suelta igual lo que quedara pulsado de un sobre anterior (un `key_down` sin su `key_up` no se queda abajo).
fn al_rechazar(motor: &dyn l::MotorEntradaPropia, s: Option<&l::Sobre>, e: l::Rechazo) -> Result<l::Observado, Fallo> {
    match s {
        Some(s) if l::validar(s).is_ok() && l::solo_suelta(s) => {
            motor.soltar_todo();
            Ok(vec![("via".into(), "soltar-todo".into())])
        }
        _ => {
            if !matches!(e, l::Rechazo::SobreInvalido | l::Rechazo::PuertaApagada) {
                motor.soltar_todo();
            }
            Err(Fallo::Nucleo(e))
        }
    }
}

/// El camino entero de un sobre: `decidir` y solo entonces el motor.
fn camino(motor: &dyn l::MotorEntradaPropia, puerta: &l::EstadoPuerta, ent: &Entorno, sobre: &Value) -> Result<l::Observado, Fallo> {
    let Ok(s) = serde_json::from_value::<l::Sobre>(sobre.clone()) else { return Err(Fallo::Nucleo(l::Rechazo::SobreInvalido)) };
    match decidir_sobre(motor, puerta, ent, &s) {
        Ok(()) => actuar(motor, &s),
        Err(e) => al_rechazar(motor, Some(&s), e),
    }
}

/// `camino` sin el detalle (lo usan las pruebas).
#[cfg(test)]
pub fn ejecutar(motor: &dyn l::MotorEntradaPropia, puerta: &l::EstadoPuerta, sobre: &Value) -> Result<l::Observado, l::Rechazo> {
    ejecutar_en(motor, puerta, &Entorno::LIBRE, sobre)
}

#[cfg(test)]
pub fn ejecutar_en(motor: &dyn l::MotorEntradaPropia, puerta: &l::EstadoPuerta, ent: &Entorno, sobre: &Value) -> Result<l::Observado, l::Rechazo> {
    camino(motor, puerta, ent, sobre).map_err(|f| f.rechazo())
}

/// Añade `detalle` (la nota del motor, saneada) a un rechazo.
fn con_detalle(mut v: Value, nota: Option<String>) -> Value {
    if let (Some(d), Some(o)) = (nota.as_deref().and_then(l::detalle), v.as_object_mut()) {
        o.insert("detalle".into(), Value::String(d));
    }
    v
}

/// `camino` con la respuesta para TS: un rechazo DEL MOTOR lleva su `detalle` (por qué, en una línea); uno del núcleo
/// (`decidir`, lo propio, la contraseña entre tramos) no, para que una nota vieja del motor nunca se cuele.
pub fn ejecutar_respuesta(motor: &dyn l::MotorEntradaPropia, puerta: &l::EstadoPuerta, ent: &Entorno, sobre: &Value) -> Value {
    match camino(motor, puerta, ent, sobre) {
        Ok(o) => respuesta(Ok(o)),
        Err(Fallo::Nucleo(e)) => respuesta(Err(e)),
        Err(Fallo::Motor(e)) => con_detalle(respuesta(Err(e)), motor.nota()),
    }
}

/// La tabla nativa tal como sale hacia TypeScript (después de `puede_leer_tabla`, con cada fila por `fila_publica`).
pub fn tabla_publica(motor: &dyn l::MotorEntradaPropia, puerta: &l::EstadoPuerta) -> Value {
    if let Err(e) = l::puede_leer_tabla(puerta, &motor.estado()) {
        return json!({ "ok": false, "motivo": e.codigo() });
    }
    match motor.tabla() {
        Ok(mut t) => {
            t.filas = t.filas.into_iter().take(l::MAX_FILAS).map(l::fila_publica).collect();
            json!({ "ok": true, "tabla": t })
        }
        Err(e) => con_detalle(json!({ "ok": false, "motivo": e.codigo() }), motor.nota()),
    }
}

fn tri(v: Option<bool>) -> Value {
    v.map(Value::Bool).unwrap_or(Value::Null)
}

/// Lo que enseña la página de ajustes (`null` = este sistema no lo sabe).
pub fn estado_json(motor: &str, puerta: &l::EstadoPuerta, sis: &l::EstadoSistema, vigia: bool) -> Value {
    json!({
        "concedida": puerta.concedida,
        "parada": puerta.parada,
        "motor": motor,
        "soporte": motor != "sin-soporte",
        "permiso_sistema": tri(sis.permiso_sistema),
        "pantalla_bloqueada": tri(sis.pantalla_bloqueada),
        "foco_contrasena": tri(sis.foco_contrasena),
        "vigia": vigia,
        "pausa_ms": puerta.desde_entrada_local_ms.filter(|ms| *ms < l::PAUSA_LOCAL_MS).map(|ms| l::PAUSA_LOCAL_MS - ms),
    })
}

pub const TITULO_DIALOGO: &str = "StarSeed OS · ¿Encender la puerta nativa propia?";
pub const SI_DIALOGO: &str = "Encender en este aparato";

/// El texto del diálogo nativo: qué permite exactamente y qué nunca hace.
pub fn texto_dialogo() -> String {
    [
        "Astraura (el control directo de StarSeed OS) podrá mover el puntero, hacer clic, desplazar, pulsar teclas, escribir texto y abrir apps o enlaces en ESTE aparato, solo cuando se lo pidas y después de pasar su compuerta de seguridad.",
        "Nunca escribe en un campo de contraseña ni lee lo que hay en él. Con la pantalla bloqueada no hace nada. Si tocas el ratón, el teclado o la pantalla, se pausa 3 segundos; Esc dos veces la para y habrá que volver a encenderla aquí.",
        "Es un ajuste de este aparato: no viaja con tu cuenta y ninguna otra neurona puede encenderlo. Se apaga en Ajustes → Astraura → Control directo.",
    ]
    .join("\n\n")
}

// ─────────────────────────── Estado global y motor ───────────────────────────

fn reloj() -> &'static Instant {
    static A: OnceLock<Instant> = OnceLock::new();
    A.get_or_init(Instant::now)
}

/// Milisegundos monótonos de la puerta propia (los vigías y el núcleo usan el mismo reloj).
pub(crate) fn ahora_ms() -> u64 {
    reloj().elapsed().as_millis() as u64
}

fn nucleo() -> MutexGuard<'static, Nucleo> {
    static N: OnceLock<Mutex<Nucleo>> = OnceLock::new();
    N.get_or_init(|| Mutex::new(Nucleo::default())).lock().unwrap_or_else(|e| e.into_inner())
}

fn app_guardada() -> &'static OnceLock<tauri::AppHandle> {
    static A: OnceLock<tauri::AppHandle> = OnceLock::new();
    &A
}

/// ¿Algún vigía de entrada física de este sistema está mirando? (lo pone el vigía al arrancar).
static VIGIA: AtomicBool = AtomicBool::new(false);

#[cfg(target_os = "macos")]
fn crear_motor() -> Box<dyn l::MotorEntradaPropia> {
    crate::control_entrada_propia_macos::motor()
}
#[cfg(target_os = "linux")]
fn crear_motor() -> Box<dyn l::MotorEntradaPropia> {
    crate::control_entrada_propia_linux::motor()
}
#[cfg(target_os = "windows")]
fn crear_motor() -> Box<dyn l::MotorEntradaPropia> {
    crate::control_entrada_propia_windows::motor()
}
#[cfg(target_os = "android")]
fn crear_motor() -> Box<dyn l::MotorEntradaPropia> {
    crate::control_entrada_propia_android::motor()
}
#[cfg(not(any(target_os = "macos", target_os = "linux", target_os = "windows", target_os = "android")))]
fn crear_motor() -> Box<dyn l::MotorEntradaPropia> {
    Box::new(l::MotorSinSoporte)
}

fn motor() -> &'static dyn l::MotorEntradaPropia {
    static M: OnceLock<Box<dyn l::MotorEntradaPropia>> = OnceLock::new();
    M.get_or_init(crear_motor).as_ref()
}

/// ¿Contraseña con el foco ahora, sin caché? (para la captura propia cuando no pudo tapar las contraseñas)
#[allow(dead_code)]
pub(crate) fn foco_contrasena_ahora() -> Option<bool> {
    motor().foco_contrasena_ahora()
}

/// Vuelve a leer el disco (la fuente de verdad) y da el estado de la puerta ahora.
fn refrescar(app: &tauri::AppHandle) -> l::EstadoPuerta {
    let _ = app_guardada().set(app.clone());
    let en_disco = crate::control_ajustes::puerta_propia(app);
    // El vigía externo (Android) se pregunta fuera del cerrojo y solo con la puerta concedida.
    let externa = if en_disco.concedida { entrada_externa() } else { None };
    let (p, guardar) = {
        let mut n = nucleo();
        n.puerta = fusionar(en_disco, n.puerta);
        let p = n.estado_puerta(ahora_ms());
        match externa {
            Some((desde, parada)) => {
                let q = con_entrada_externa(p, desde, parada);
                // Una parada nueva de fuera queda también en el núcleo y en disco: hay que volver a encender.
                let nueva = q.parada && !p.parada;
                if nueva {
                    n.puerta.parada = true;
                }
                (q, nueva.then_some(n.puerta))
            }
            None => (p, None),
        }
    };
    if let Some(puerta) = guardar {
        motor().soltar_todo();
        let _ = crate::control_ajustes::guardar_puerta_propia(app, &puerta);
    }
    p
}

/// Android: lo que el servicio de accesibilidad vio (ms desde el último toque o tecla física, parada por Atrás/Esc
/// dos veces). Si el servicio contesta, hay vigía; si no, no (y la página lo dice).
/// La marca en disco de una parada (`ARCHIVO_PARADA`) cuenta aunque el servicio no conteste (FF1221NR).
#[cfg(target_os = "android")]
fn entrada_externa() -> Option<(Option<u64>, bool)> {
    use crate::control_entrada_propia_android_logica as l_android;
    let r = crate::control_entrada_propia_android::entrada_local();
    if r.is_some() {
        vigia_presente();
    } else {
        vigia_ausente();
    }
    let marca = crate::control_entrada_propia_android::marca_de_parada();
    l_android::parada_externa(r.map(|e| (e.desde_entrada_local_ms, e.parada)), marca)
}

#[cfg(not(target_os = "android"))]
fn entrada_externa() -> Option<(Option<u64>, bool)> {
    None
}

/// La puerta de ESTE aparato, abierta (concedida y sin parar), tal como la ve el núcleo. La usa también la captura propia
/// (`control_captura_propia.rs`): mirar la pantalla exige la misma puerta que actuar.
pub(crate) fn puerta_abierta(app: &tauri::AppHandle) -> bool {
    refrescar(app);
    nucleo().puerta.abierta()
}

/// Al arrancar la app: guarda el `AppHandle` y, si la puerta quedó encendida, arranca el vigía del sistema.
pub fn iniciar(app: &tauri::AppHandle) {
    let p = refrescar(app);
    if p.concedida && !p.parada {
        arrancar_vigia();
    }
}

/// Arranca el vigía de entrada física de este sistema (si no está ya). Cada uno se apaga solo cuando `en_marcha()` es
/// falso. Android no tiene vigía aquí: lo ve Kotlin y llega por `entrada_externa`. Wayland, ninguno (y se dice).
fn arrancar_vigia() {
    #[cfg(target_os = "macos")]
    crate::control_entrada_propia_macos::vigia_arrancar();
    #[cfg(target_os = "linux")]
    crate::control_entrada_propia_vigia_linux::arrancar();
    #[cfg(target_os = "windows")]
    crate::control_entrada_propia_vigia_windows::arrancar();
}

/// Lo llama el vigía de cada sistema al empezar a mirar (para que la página diga si hay pausa por entrada física).
pub(crate) fn vigia_presente() {
    VIGIA.store(true, Ordering::SeqCst);
}

/// Lo llama el vigía al dejar de mirar (puerta apagada o parada, o el sistema no lo deja).
pub(crate) fn vigia_ausente() {
    VIGIA.store(false, Ordering::SeqCst);
}

/// ¿Sigue la puerta encendida y sin parar? (los vigías se apagan solos cuando no).
pub(crate) fn en_marcha() -> bool {
    let n = nucleo();
    n.puerta.concedida && !n.puerta.parada
}

/// Un vigía vio entrada FÍSICA de la persona en `t_ms` (reloj `ahora_ms`).
pub(crate) fn nota_entrada_local(t_ms: u64) {
    nucleo().entrada_local(t_ms);
}

/// Un vigía vio un Esc FÍSICO. Con el segundo: se suelta todo y la puerta queda parada (también en disco).
pub(crate) fn nota_esc_fisico(t_ms: u64) {
    let paro = nucleo().esc_fisico(t_ms);
    if paro {
        // (FF1221NR) La parada ya vale en memoria (el sobre en marcha se corta en su próximo evento). Soltar y guardar
        // van en otro hilo: soltar espera al cerrojo del motor (que tiene el sobre en marcha) y el vigía no debe quedarse
        // parado esperando (dejaría de ver a la persona).
        let r = std::thread::Builder::new().name("parada-puerta-propia".into()).spawn(|| {
            motor().soltar_todo();
            if let Some(app) = app_guardada().get() {
                let p = nucleo().puerta;
                let _ = crate::control_ajustes::guardar_puerta_propia(app, &p);
            }
        });
        if r.is_err() {
            motor().soltar_todo();
        }
    }
}

/// (FF1221NR) Lo que corta un sobre a mitad (lo mira el motor entre evento y evento): la puerta apagada desde la página,
/// parada por Esc×2, la persona tocando algo, un diálogo propio que se abrió o una sesión remota que empezó.
pub fn interrupcion(p: &l::EstadoPuerta, ent: &Entorno) -> Result<(), l::Rechazo> {
    if !p.concedida {
        return Err(l::Rechazo::PuertaApagada);
    }
    if p.parada {
        return Err(l::Rechazo::PuertaParada);
    }
    if matches!(p.desde_entrada_local_ms, Some(ms) if ms < l::PAUSA_LOCAL_MS) {
        return Err(l::Rechazo::PausaLocal);
    }
    if ent.dialogo_propio {
        return Err(l::Rechazo::VentanaPropia);
    }
    if ent.sesion_remota {
        return Err(l::Rechazo::SesionRemota);
    }
    Ok(())
}

/// (FF1221NR) ¿Hay un diálogo de consentimiento o confirmación de StarSeed abierto? En escritorio lo cuenta
/// `acceso_equipo` (todos los diálogos nativos de sí/no de la app pasan por su cuenta); en Android lo mira Kotlin
/// (`congelado()`) en el instante de tocar.
fn dialogo_propio() -> bool {
    #[cfg(desktop)]
    {
        crate::acceso_equipo::dialogo_abierto()
    }
    #[cfg(not(desktop))]
    {
        false
    }
}

/// El entorno de AHORA (diálogo propio, sesión remota, vigía).
fn entorno() -> Entorno {
    Entorno { dialogo_propio: dialogo_propio(), sesion_remota: crate::control_neuronas::sesion_viva(), vigia: VIGIA.load(Ordering::SeqCst) }
}

/// Entre evento y evento de un sobre largo (Linux y Windows por tandas, macOS por evento): ¿se puede seguir?
pub(crate) fn sin_interrupcion() -> Result<(), l::Rechazo> {
    let p = nucleo().estado_puerta(ahora_ms());
    interrupcion(&p, &entorno())
}

/// Las pruebas de humo de un motor real (Xvfb) inyectan con la puerta encendida en memoria, como tras el diálogo.
#[cfg(test)]
pub(crate) fn encender_para_pruebas() {
    nucleo().puerta = PuertaPropia { concedida: true, parada: false };
}

/// Lo mismo, con el nombre que usa el motor de macOS.
#[cfg(target_os = "macos")]
pub(crate) fn sigue_permitido() -> Result<(), l::Rechazo> {
    sin_interrupcion()
}

// ─────────────────────────── Comandos ───────────────────────────

/// Ejecuta UN sobre del control directo en esta neurona. Solo la página principal.
#[tauri::command]
pub async fn control_entrada_propia(app: tauri::AppHandle, webview: tauri::Webview, sobre: Value) -> Result<Value, String> {
    crate::control_neuronas::pagina_ok(&app, &webview)?;
    let puerta = refrescar(&app);
    // (FF1221NR) Diálogo propio abierto, sesión remota viva y vigía: se miran AL ACTUAR (y entre evento y evento).
    let ent = entorno();
    // La inyección (con sus pausas `sleep`) nunca corre en el hilo de la interfaz.
    Ok(tauri::async_runtime::spawn_blocking(move || ejecutar_respuesta(motor(), &puerta, &ent, &sobre))
        .await
        .unwrap_or_else(|_| respuesta(Err(l::Rechazo::FalloSistema))))
}

/// Estado de la puerta en este aparato (para la página de ajustes y `PuertoNativo.puertaPropia`).
#[tauri::command]
pub async fn control_puerta_propia_estado(app: tauri::AppHandle, webview: tauri::Webview) -> Result<Value, String> {
    crate::control_neuronas::pagina_ok(&app, &webview)?;
    let puerta = refrescar(&app);
    let sis = tauri::async_runtime::spawn_blocking(|| motor().estado()).await.unwrap_or_default();
    Ok(estado_json(motor().nombre(), &puerta, &sis, VIGIA.load(Ordering::SeqCst)))
}

/// Diálogo nativo de sí/no. En escritorio, el de «acceso al equipo» (cuenta como diálogo de consentimiento abierto).
async fn dialogo_nativo(app: &tauri::AppHandle) -> bool {
    #[cfg(desktop)]
    {
        crate::acceso_equipo::dialogo(app, TITULO_DIALOGO, texto_dialogo(), SI_DIALOGO, "No").await
    }
    #[cfg(not(desktop))]
    {
        use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
        let d = app
            .dialog()
            .message(texto_dialogo())
            .title(TITULO_DIALOGO.to_string())
            .kind(MessageDialogKind::Warning)
            .buttons(MessageDialogButtons::OkCancelCustom(SI_DIALOGO.into(), "No".into()));
        tauri::async_runtime::spawn_blocking(move || d.blocking_show()).await.unwrap_or(false)
    }
}

/// Enciende (con diálogo nativo) o apaga (sin él) la puerta propia de ESTE aparato. Solo la página principal.
#[tauri::command]
pub async fn control_puerta_propia_poner(app: tauri::AppHandle, webview: tauri::Webview, encender: bool) -> Result<Value, String> {
    crate::control_neuronas::pagina_ok(&app, &webview)?;
    if encender {
        if crate::control_neuronas::sesion_viva() {
            return Err("sesion-remota-viva: cierra el control remoto de este aparato para encender la puerta propia".into());
        }
        if !dialogo_nativo(&app).await {
            return Err("no-confirmada".into());
        }
        // Una sesión remota pudo abrirse mientras el diálogo estaba arriba: tampoco vale.
        if crate::control_neuronas::sesion_viva() {
            return Err("sesion-remota-viva".into());
        }
        let p = {
            let mut n = nucleo();
            n.encender();
            n.puerta
        };
        crate::control_ajustes::guardar_puerta_propia(&app, &p)?;
        // Android: Kotlin olvida su parada por Atrás/Esc dos veces SOLO aquí, tras el «Sí» de la persona.
        #[cfg(target_os = "android")]
        if !crate::control_entrada_propia_android::rearmar() {
            crate::ble::nota(None, "control-propio", "rearmar: el servicio de accesibilidad no contestó");
        }
        arrancar_vigia();
    } else {
        // Primero apagada en memoria (un sobre en marcha se corta en su próximo evento: `sin_interrupcion`), luego se
        // suelta todo FUERA del hilo de la interfaz (soltar inyecta y puede tardar) y se guarda.
        let p = {
            let mut n = nucleo();
            n.apagar();
            n.puerta
        };
        let _ = tauri::async_runtime::spawn_blocking(|| {
            motor().soltar_todo();
            // Android: Kotlin deja de escuchar (quita el vigía) solo cuando la puerta se apaga aquí.
            #[cfg(target_os = "android")]
            crate::control_entrada_propia_android::avisar_apagada();
        })
        .await;
        crate::control_ajustes::guardar_puerta_propia(&app, &p)?;
    }
    control_puerta_propia_estado(app, webview).await
}

/// La tabla nativa `#N` de la app al frente. Solo la página principal y con la puerta encendida.
#[tauri::command]
pub async fn control_tabla_elementos_propia(app: tauri::AppHandle, webview: tauri::Webview) -> Result<Value, String> {
    crate::control_neuronas::pagina_ok(&app, &webview)?;
    let puerta = refrescar(&app);
    Ok(tauri::async_runtime::spawn_blocking(move || tabla_publica(motor(), &puerta)).await.unwrap_or_else(|_| json!({ "ok": false, "motivo": "fallo_sistema" })))
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use l::{Elemento, EstadoPuerta, EstadoSistema, Evento, FilaElemento, Modo, MotorEntradaPropia, Observado, Rechazo, TablaNativa};
    use std::sync::Mutex as M;

    /// Motor de mentira que apunta lo que le piden.
    struct Doble {
        sis: EstadoSistema,
        llamadas: M<Vec<String>>,
        falla: bool,
        nota: Option<String>,
        /// StarSeed al frente (y lo que pasa al reactivar el objetivo).
        frente: M<Option<bool>>,
        reactiva_a: Option<Option<bool>>,
        /// ¿Ventana de StarSeed en el punto?
        propia_en: Option<bool>,
        /// Respuestas sucesivas de `foco_contrasena_ahora` (vacío = la de `sis`).
        focos: M<Vec<Option<bool>>>,
    }

    impl Doble {
        fn libre() -> Self {
            Doble {
                sis: EstadoSistema { pantalla_bloqueada: Some(false), foco_contrasena: Some(false), permiso_sistema: Some(true), cmd_es_super: false },
                llamadas: M::new(vec![]),
                falla: false,
                nota: None,
                frente: M::new(Some(false)),
                reactiva_a: None,
                propia_en: Some(false),
                focos: M::new(vec![]),
            }
        }
        fn hechas(&self) -> Vec<String> {
            self.llamadas.lock().unwrap().clone()
        }
    }

    impl MotorEntradaPropia for Doble {
        fn nombre(&self) -> &'static str {
            "doble"
        }
        fn estado(&self) -> EstadoSistema {
            self.llamadas.lock().unwrap().push("estado".into());
            self.sis
        }
        fn eventos(&self, e: &[Evento], _: Modo) -> Result<Observado, Rechazo> {
            self.llamadas.lock().unwrap().push(format!("eventos:{}", e.len()));
            if self.falla {
                Err(Rechazo::FalloSistema)
            } else {
                Ok(vec![("via".into(), "doble".into())])
            }
        }
        fn elemento(&self, el: &Elemento, _: Modo) -> Result<Observado, Rechazo> {
            self.llamadas.lock().unwrap().push(format!("elemento:{}", el.n));
            Ok(vec![])
        }
        fn abrir(&self, que: &str) -> Result<Observado, Rechazo> {
            self.llamadas.lock().unwrap().push(format!("abrir:{que}"));
            Ok(vec![])
        }
        fn soltar_todo(&self) {
            self.llamadas.lock().unwrap().push("soltar".into());
        }
        fn nota(&self) -> Option<String> {
            self.nota.clone()
        }
        fn foco_contrasena_ahora(&self) -> Option<bool> {
            self.llamadas.lock().unwrap().push("foco".into());
            let mut f = self.focos.lock().unwrap();
            if f.is_empty() {
                self.sis.foco_contrasena
            } else {
                f.remove(0)
            }
        }
        fn propia_al_frente(&self) -> Option<bool> {
            *self.frente.lock().unwrap()
        }
        fn ventana_propia_en(&self, _: Option<(f64, f64)>) -> Option<bool> {
            self.propia_en
        }
        fn reactivar_objetivo(&self) -> bool {
            self.llamadas.lock().unwrap().push("reactivar".into());
            match self.reactiva_a {
                Some(v) => {
                    *self.frente.lock().unwrap() = v;
                    true
                }
                None => false,
            }
        }
        fn tabla(&self) -> Result<TablaNativa, Rechazo> {
            Ok(TablaNativa {
                tabla: "p1".into(),
                app: Some("com.ejemplo".into()),
                recortada: false,
                coordenadas: None,
                filas: vec![FilaElemento { n: 1, rol: "AXSecureTextField".into(), nombre: "Contraseña".into(), x: 1.0, y: 2.0, w: 3.0, h: 4.0, habilitado: true, capa: None, seguro: true, valor: Some("no-debe-salir".into()) }],
            })
        }
    }

    const ABIERTA: EstadoPuerta = EstadoPuerta { concedida: true, parada: false, desde_entrada_local_ms: None };

    fn clic() -> Value {
        json!({ "v": 1, "origen": "control-directo", "modo": "conducir", "linea": "click 1 1", "eventos": [{ "tipo": "mouse_move", "x": 1, "y": 1 }] })
    }
    fn escribe() -> Value {
        json!({ "v": 1, "origen": "control-directo", "modo": "conducir", "linea": "type hola", "eventos": [{ "tipo": "unicode", "texto": "hola" }] })
    }

    #[test]
    fn caso_feliz_decide_y_luego_actua() {
        let m = Doble::libre();
        let r = ejecutar(&m, &ABIERTA, &clic());
        assert_eq!(respuesta(r), json!({ "ok": true, "observado": { "via": "doble" } }));
        assert_eq!(m.hechas(), vec!["estado", "eventos:1"]);
        let ab = json!({ "v": 1, "origen": "control-directo", "modo": "fondo", "linea": "open Safari", "eventos": [], "abrir": "Safari" });
        assert_eq!(respuesta(ejecutar(&m, &ABIERTA, &ab)), json!({ "ok": true }));
        let el = json!({ "v": 1, "origen": "control-directo", "modo": "fondo", "linea": "#3 press", "eventos": [], "elemento": { "tabla": "p1", "n": 3, "accion": "press" } });
        assert!(ejecutar(&m, &ABIERTA, &el).is_ok());
        assert!(m.hechas().contains(&"elemento:3".to_string()));
    }

    #[test]
    fn apagada_o_sobre_roto_no_pregunta_ni_toca_el_sistema() {
        let m = Doble::libre();
        assert_eq!(respuesta(ejecutar(&m, &EstadoPuerta::default(), &clic())), json!({ "ok": false, "motivo": "puerta_apagada" }));
        assert_eq!(ejecutar(&m, &ABIERTA, &json!({ "v": 1, "origen": "x" })), Err(Rechazo::SobreInvalido));
        assert_eq!(ejecutar(&m, &ABIERTA, &json!("no es un sobre")), Err(Rechazo::SobreInvalido));
        assert!(m.hechas().is_empty(), "{:?}", m.hechas());
    }

    #[test]
    fn rechazo_de_seguridad_contrasena_con_foco_o_desconocida() {
        let mut m = Doble::libre();
        m.sis.foco_contrasena = Some(true);
        assert_eq!(respuesta(ejecutar(&m, &ABIERTA, &escribe())), json!({ "ok": false, "motivo": "secure_field" }));
        m.sis.foco_contrasena = None;
        assert_eq!(ejecutar(&m, &ABIERTA, &escribe()), Err(Rechazo::SecureField), "ante la duda, no se escribe");
        assert!(!m.hechas().iter().any(|h| h.starts_with("eventos")), "nada se inyectó");
        // Pantalla que no se sabe leer: bloqueada.
        let mut b = Doble::libre();
        b.sis.pantalla_bloqueada = None;
        assert_eq!(ejecutar(&b, &ABIERTA, &clic()), Err(Rechazo::PantallaBloqueada));
    }

    fn sobre(modo: &str, eventos: Value) -> Value {
        json!({ "v": 1, "origen": "control-directo", "modo": modo, "linea": "x", "eventos": eventos })
    }

    #[test]
    fn ff1221nr_un_dialogo_propio_abierto_o_una_sesion_remota_niegan_todo_sin_preguntar_al_motor() {
        let m = Doble::libre();
        let dialogo = Entorno { dialogo_propio: true, ..Entorno::LIBRE };
        assert_eq!(ejecutar_en(&m, &ABIERTA, &dialogo, &clic()), Err(Rechazo::VentanaPropia));
        let ab = json!({ "v": 1, "origen": "control-directo", "modo": "fondo", "linea": "open x", "eventos": [], "abrir": "Safari" });
        assert_eq!(ejecutar_en(&m, &ABIERTA, &dialogo, &ab), Err(Rechazo::VentanaPropia), "ni abrir");
        let remota = Entorno { sesion_remota: true, ..Entorno::LIBRE };
        assert_eq!(respuesta(ejecutar_en(&m, &ABIERTA, &remota, &clic())), json!({ "ok": false, "motivo": "sesion_remota" }));
        assert!(!m.hechas().iter().any(|h| h == "estado" || h.starts_with("eventos") || h.starts_with("abrir")), "{:?}", m.hechas());
    }

    #[test]
    fn ff1221nr_sin_vigia_no_se_conduce_pero_fondo_y_elementos_siguen() {
        let m = Doble::libre();
        let sin = Entorno { vigia: false, ..Entorno::LIBRE };
        assert_eq!(respuesta(ejecutar_en(&m, &ABIERTA, &sin, &clic())), json!({ "ok": false, "motivo": "sin_vigia" }));
        assert!(ejecutar_en(&m, &ABIERTA, &sin, &sobre("fondo", json!([{ "tipo": "key_down", "tecla": "return" }]))).is_ok());
        let el = json!({ "v": 1, "origen": "control-directo", "modo": "fondo", "linea": "#3 press", "eventos": [], "elemento": { "tabla": "p1", "n": 3, "accion": "press" } });
        assert!(ejecutar_en(&m, &ABIERTA, &sin, &el).is_ok());
    }

    #[test]
    fn ff1221nr_un_clic_sobre_starseed_o_teclas_con_starseed_al_frente_se_niegan() {
        let mut m = Doble::libre();
        m.propia_en = Some(true);
        let clic_pleno = sobre("conducir", json!([{ "tipo": "mouse_move", "x": 5, "y": 5 }, { "tipo": "mouse_down", "x": 5, "y": 5 }, { "tipo": "mouse_up", "x": 5, "y": 5 }]));
        assert_eq!(respuesta(ejecutar(&m, &ABIERTA, &clic_pleno)), json!({ "ok": false, "motivo": "own_window" }));
        m.propia_en = None;
        assert_eq!(ejecutar(&m, &ABIERTA, &clic_pleno), Err(Rechazo::VentanaPropia), "no se sabe: no");
        assert!(!m.hechas().iter().any(|h| h.starts_with("eventos")));
        // Teclas con StarSeed al frente: FF-SEG-33 reactiva el objetivo; si no se logra, no.
        let m2 = Doble::libre();
        *m2.frente.lock().unwrap() = Some(true);
        assert_eq!(ejecutar(&m2, &ABIERTA, &escribe()), Err(Rechazo::VentanaPropia));
        assert!(m2.hechas().contains(&"reactivar".to_string()));
        let mut m3 = Doble::libre();
        *m3.frente.lock().unwrap() = Some(true);
        m3.reactiva_a = Some(Some(false));
        assert!(ejecutar(&m3, &ABIERTA, &escribe()).is_ok(), "reactivado el objetivo, se teclea");
        let mut m4 = Doble::libre();
        *m4.frente.lock().unwrap() = None;
        m4.reactiva_a = Some(None);
        assert_eq!(ejecutar(&m4, &ABIERTA, &escribe()), Err(Rechazo::VentanaPropia), "al frente desconocido: no");
    }

    #[test]
    fn ff1221nr_un_tab_dentro_de_type_vuelve_a_mirar_la_contrasena_y_para() {
        let m = Doble::libre();
        // El primer tramo («usuario» + Tab) ve un campo normal; tras el Tab, el foco es una contraseña.
        *m.focos.lock().unwrap() = vec![Some(false), Some(true)];
        let s = sobre("conducir", json!([{ "tipo": "unicode", "texto": "usuario\tclave" }]));
        assert_eq!(respuesta(ejecutar(&m, &ABIERTA, &s)), json!({ "ok": false, "motivo": "secure_field" }));
        let hechas = m.hechas();
        assert_eq!(hechas.iter().filter(|h| h.starts_with("eventos")).count(), 1, "solo el primer tramo: {hechas:?}");
        assert!(hechas.contains(&"eventos:3".to_string()), "texto + Tab abajo + Tab arriba: {hechas:?}");
        assert_eq!(hechas.last().map(String::as_str), Some("soltar"));
        // No se sabe tras el Tab: tampoco.
        let n = Doble::libre();
        *n.focos.lock().unwrap() = vec![Some(false), None];
        assert_eq!(ejecutar(&n, &ABIERTA, &s), Err(Rechazo::SecureField));
        // Todo normal: dos tramos, y se dice.
        let ok = Doble::libre();
        let r = ejecutar(&ok, &ABIERTA, &s).unwrap();
        assert!(r.contains(&("tramos".to_string(), "2".to_string())), "{r:?}");
        assert_eq!(ok.hechas().iter().filter(|h| *h == "foco").count(), 2, "se mira antes de cada tramo que escribe");
    }

    #[test]
    fn ff1221nr_soltar_pasa_siempre_y_un_rechazo_suelta_lo_pulsado() {
        let m = Doble::libre();
        let suelta = sobre("conducir", json!([{ "tipo": "key_up", "tecla": "shift" }, { "tipo": "mouse_up" }]));
        for puerta in [EstadoPuerta::default(), EstadoPuerta { parada: true, ..ABIERTA }, EstadoPuerta { desde_entrada_local_ms: Some(10), ..ABIERTA }] {
            assert_eq!(respuesta(ejecutar(&m, &puerta, &suelta)), json!({ "ok": true, "observado": { "via": "soltar-todo" } }), "{puerta:?}");
        }
        assert!(!m.hechas().iter().any(|h| h.starts_with("eventos")), "soltar no inyecta el sobre: suelta todo");
        // Un sobre que pulsa y se niega por la pausa suelta lo que quedó pulsado de antes.
        let p = Doble::libre();
        assert_eq!(ejecutar(&p, &EstadoPuerta { desde_entrada_local_ms: Some(10), ..ABIERTA }, &clic()), Err(Rechazo::PausaLocal));
        assert_eq!(p.hechas().last().map(String::as_str), Some("soltar"));
        // Con la puerta apagada o el sobre roto, nada (apagar ya soltó).
        let q = Doble::libre();
        let _ = ejecutar(&q, &EstadoPuerta::default(), &clic());
        assert!(q.hechas().is_empty());
    }

    #[test]
    fn ff1221nr_esc_doble_suelta_fuera_del_hilo_del_vigia() {
        let fuente = include_str!("control_entrada_propia.rs");
        let real = &fuente[..fuente.find(concat!("mod ", "pruebas")).unwrap()];
        let esc = &real[real.find(concat!("pub(crate) fn ", "nota_esc_fisico")).unwrap()..];
        let esc = &esc[..esc.find("\n}\n").unwrap()];
        let i_hilo = esc.find("thread::Builder::new()").expect("otro hilo");
        let i_soltar = esc.find("motor().soltar_todo()").unwrap();
        assert!(i_hilo < i_soltar, "soltar no bloquea al vigía");
    }

    #[test]
    fn ff1221nr_apagar_la_puerta_corta_un_sobre_en_marcha() {
        assert_eq!(interrupcion(&EstadoPuerta { concedida: false, ..ABIERTA }, &Entorno::LIBRE), Err(Rechazo::PuertaApagada));
        assert_eq!(interrupcion(&ABIERTA, &Entorno::LIBRE), Ok(()));
        assert_eq!(interrupcion(&ABIERTA, &Entorno { dialogo_propio: true, ..Entorno::LIBRE }), Err(Rechazo::VentanaPropia));
        assert_eq!(interrupcion(&ABIERTA, &Entorno { sesion_remota: true, ..Entorno::LIBRE }), Err(Rechazo::SesionRemota));
        assert_eq!(interrupcion(&EstadoPuerta { desde_entrada_local_ms: Some(1), ..ABIERTA }, &Entorno::LIBRE), Err(Rechazo::PausaLocal));
        // Apagar desde la página: primero en memoria, luego soltar fuera del hilo de la interfaz.
        let fuente = include_str!("control_entrada_propia.rs");
        let real = &fuente[..fuente.find(concat!("mod ", "pruebas")).unwrap()];
        let poner = &real[real.find(concat!("pub async fn ", "control_puerta_propia_poner")).unwrap()..];
        let apagar = &poner[poner.find("} else {").unwrap()..];
        let i_apagar = apagar.find("n.apagar()").unwrap();
        let i_soltar = apagar.find(concat!("spawn_blocking(|| {\n            motor().", "soltar_todo();")).expect("soltar en spawn_blocking");
        assert!(i_apagar < i_soltar);
        // Lo que se mira entre eventos es `interrupcion` con el entorno de ahora.
        let sin = &real[real.find(concat!("pub(crate) fn ", "sin_interrupcion")).unwrap()..];
        assert!(sin[..200].contains("interrupcion(&p, &entorno())"));
    }

    #[test]
    fn un_fallo_a_medias_suelta_todo() {
        let mut m = Doble::libre();
        m.falla = true;
        assert_eq!(ejecutar(&m, &ABIERTA, &clic()), Err(Rechazo::FalloSistema));
        assert_eq!(m.hechas().last().map(String::as_str), Some("soltar"));
    }

    #[test]
    fn ff1221ni_un_rechazo_del_motor_lleva_su_detalle_y_uno_de_decidir_no() {
        let mut m = Doble::libre();
        m.falla = true;
        m.nota = Some("stale_target: label changed\nlo demás no sale".into());
        assert_eq!(ejecutar_respuesta(&m, &ABIERTA, &Entorno::LIBRE, &clic()), json!({ "ok": false, "motivo": "fallo_sistema", "detalle": "stale_target: label changed" }));
        // La compuerta nativa dice que no antes de llegar al motor: la nota vieja del motor no se cuela.
        m.sis.foco_contrasena = Some(true);
        assert_eq!(ejecutar_respuesta(&m, &ABIERTA, &Entorno::LIBRE, &escribe()), json!({ "ok": false, "motivo": "secure_field" }));
        assert_eq!(ejecutar_respuesta(&m, &EstadoPuerta::default(), &Entorno::LIBRE, &clic()), json!({ "ok": false, "motivo": "puerta_apagada" }));
        // Si sale bien, sin detalle aunque haya nota.
        let mut ok = Doble::libre();
        ok.nota = Some("vieja".into());
        assert_eq!(ejecutar_respuesta(&ok, &ABIERTA, &Entorno::LIBRE, &clic()), json!({ "ok": true, "observado": { "via": "doble" } }));
    }

    #[test]
    fn ff1221ni_la_tabla_rechazada_por_el_motor_lleva_su_detalle() {
        struct SinTabla;
        impl MotorEntradaPropia for SinTabla {
            fn nombre(&self) -> &'static str {
                "sin-tabla"
            }
            fn estado(&self) -> EstadoSistema {
                Doble::libre().sis
            }
            fn eventos(&self, _: &[Evento], _: Modo) -> Result<Observado, Rechazo> {
                Err(Rechazo::SinSoporte)
            }
            fn elemento(&self, _: &Elemento, _: Modo) -> Result<Observado, Rechazo> {
                Err(Rechazo::SinSoporte)
            }
            fn abrir(&self, _: &str) -> Result<Observado, Rechazo> {
                Err(Rechazo::SinSoporte)
            }
            fn soltar_todo(&self) {}
            fn nota(&self) -> Option<String> {
                Some("sin-atspi: el bus de accesibilidad no responde".into())
            }
        }
        assert_eq!(tabla_publica(&SinTabla, &ABIERTA), json!({ "ok": false, "motivo": "sin_soporte", "detalle": "sin-atspi: el bus de accesibilidad no responde" }));
        assert_eq!(tabla_publica(&SinTabla, &EstadoPuerta::default()), json!({ "ok": false, "motivo": "puerta_apagada" }), "sin puerta, ni se pregunta");
    }

    #[test]
    fn la_entrada_fisica_pausa_y_esc_doble_para_y_hay_que_volver_a_encender() {
        let mut n = Nucleo::default();
        assert_eq!(n.estado_puerta(10), EstadoPuerta::default(), "apagada de fábrica, sin vigía: None");
        n.encender();
        n.entrada_local(1_000);
        assert_eq!(n.estado_puerta(2_000).desde_entrada_local_ms, Some(1_000));
        let m = Doble::libre();
        assert_eq!(ejecutar(&m, &n.estado_puerta(2_000), &clic()), Err(Rechazo::PausaLocal));
        assert!(ejecutar(&m, &n.estado_puerta(4_000), &clic()).is_ok());
        assert!(!n.esc_fisico(5_000));
        assert!(n.esc_fisico(5_300), "segundo Esc: para");
        assert!(n.puerta.parada && n.puerta.concedida);
        assert_eq!(ejecutar(&m, &n.estado_puerta(9_000), &clic()), Err(Rechazo::PuertaParada));
        assert!(!n.esc_fisico(9_100) && !n.esc_fisico(9_200), "ya parada: no vuelve a «parar»");
        n.encender();
        assert!(!n.puerta.parada);
        n.apagar();
        assert_eq!(n.puerta, PuertaPropia::default());
    }

    #[test]
    fn ff1221ni_la_parada_en_memoria_se_suma_al_disco_mientras_siga_concedida() {
        let si = PuertaPropia { concedida: true, parada: false };
        let parada = PuertaPropia { concedida: true, parada: true };
        let no = PuertaPropia::default();
        assert_eq!(fusionar(si, parada), parada, "Esc×2 que no llegó al disco: sigue parada");
        assert_eq!(fusionar(parada, no), parada, "el disco dice parada");
        assert_eq!(fusionar(no, parada), no, "apagada en disco: apagada (y la parada vieja se olvida)");
        assert_eq!(fusionar(si, si), si);
        assert!(fusionar(si, si).abierta() && !fusionar(si, parada).abierta());
    }

    #[test]
    fn ff1221ni_la_entrada_local_de_android_se_suma_a_la_puerta() {
        let abierta = EstadoPuerta { concedida: true, parada: false, desde_entrada_local_ms: None };
        // Kotlin vio un toque hace 1 s: pausa.
        let p = con_entrada_externa(abierta, Some(1_000), false);
        assert_eq!(p.desde_entrada_local_ms, Some(1_000));
        assert_eq!(ejecutar(&Doble::libre(), &p, &clic()), Err(Rechazo::PausaLocal));
        // Gana la entrada más reciente de las dos fuentes.
        assert_eq!(con_entrada_externa(EstadoPuerta { desde_entrada_local_ms: Some(500), ..abierta }, Some(9_000), false).desde_entrada_local_ms, Some(500));
        assert_eq!(con_entrada_externa(EstadoPuerta { desde_entrada_local_ms: Some(9_000), ..abierta }, Some(200), false).desde_entrada_local_ms, Some(200));
        assert_eq!(con_entrada_externa(abierta, None, false), abierta, "Kotlin no sabe: nada cambia");
        // Atrás/Esc dos veces en Kotlin: parada (hay que volver a encender).
        let parada = con_entrada_externa(abierta, None, true);
        assert!(parada.parada);
        assert_eq!(ejecutar(&Doble::libre(), &parada, &clic()), Err(Rechazo::PuertaParada));
        // Con la puerta apagada, una parada de Kotlin no la marca (apagada ya no deja hacer nada).
        assert!(!con_entrada_externa(EstadoPuerta::default(), None, true).parada);
    }

    #[test]
    fn ff1221ni_rearmar_android_solo_tras_el_dialogo_de_encender() {
        let fuente = include_str!("control_entrada_propia.rs");
        let real = &fuente[..fuente.find(concat!("mod ", "pruebas")).unwrap()];
        let llamada = concat!("control_entrada_propia_android::", "rearmar()");
        assert_eq!(real.matches(llamada).count(), 1, "una sola ruta rearma Kotlin");
        let poner = &real[real.find(concat!("pub async fn ", "control_puerta_propia_poner")).unwrap()..];
        let i_dialogo = poner.find("dialogo_nativo(&app)").unwrap();
        let i_rearmar = poner.find(llamada).expect("rearmar en poner");
        let i_apagar = poner.find("} else {").unwrap();
        assert!(i_dialogo < i_rearmar && i_rearmar < i_apagar, "rearmar va tras el «Sí» del diálogo, en la rama de encender");
    }

    #[test]
    fn esc_doble_con_la_puerta_apagada_no_la_marca_parada() {
        let mut n = Nucleo::default();
        n.esc_fisico(1);
        assert!(!n.esc_fisico(2));
        assert!(!n.puerta.parada);
    }

    #[test]
    fn la_tabla_nunca_saca_el_valor_seguro_y_pide_la_puerta() {
        let m = Doble::libre();
        let t = tabla_publica(&m, &ABIERTA);
        assert_eq!(t["ok"], json!(true));
        assert_eq!(t["tabla"]["filas"][0]["seguro"], json!(true));
        assert!(!t.to_string().contains("no-debe-salir"));
        assert_eq!(tabla_publica(&m, &EstadoPuerta::default()), json!({ "ok": false, "motivo": "puerta_apagada" }));
        let mut b = Doble::libre();
        b.sis.pantalla_bloqueada = Some(true);
        assert_eq!(tabla_publica(&b, &ABIERTA)["motivo"], json!("pantalla_bloqueada"));
        assert_eq!(tabla_publica(&l::MotorSinSoporte, &ABIERTA)["motivo"], json!("pantalla_bloqueada"), "sin motor: tampoco se sabe el bloqueo");
    }

    #[test]
    fn el_estado_dice_null_lo_que_no_se_sabe() {
        let e = estado_json("sin-soporte", &EstadoPuerta::default(), &EstadoSistema::default(), false);
        assert_eq!(e["soporte"], json!(false));
        assert_eq!(e["permiso_sistema"], Value::Null);
        assert_eq!(e["pantalla_bloqueada"], Value::Null);
        assert_eq!(e["vigia"], json!(false));
        let p = EstadoPuerta { concedida: true, parada: false, desde_entrada_local_ms: Some(1_000) };
        assert_eq!(estado_json("macos-cgevent", &p, &EstadoSistema::default(), true)["pausa_ms"], json!(2_000));
    }

    #[test]
    fn el_dialogo_explica_lo_que_permite_y_que_las_contrasenas_nunca() {
        let t = texto_dialogo();
        for frase in ["clic", "escribir texto", "abrir apps", "contraseña", "bloqueada", "Esc dos veces", "ninguna otra neurona"] {
            assert!(t.contains(frase), "{frase}");
        }
    }

    #[test]
    fn el_comando_se_llama_como_dice_el_contrato() {
        assert_eq!(l::COMANDO, "control_entrada_propia");
        let fuente = include_str!("control_entrada_propia.rs");
        assert!(fuente.contains(concat!("pub async fn ", "control_entrada_propia(")));
        // Encender pasa por el diálogo nativo; ninguna ruta escribe `concedida: true` sin él.
        let poner = &fuente[fuente.find(concat!("pub async fn ", "control_puerta_propia_poner")).unwrap()..];
        let i_dialogo = poner.find("dialogo_nativo(&app)").unwrap();
        let i_encender = poner.find("n.encender()").unwrap();
        assert!(i_dialogo < i_encender);
        let real = &fuente[..fuente.find(concat!("mod ", "pruebas")).unwrap()];
        assert_eq!(real.matches(concat!(".encender", "()")).count(), 1, "una sola ruta enciende: la del diálogo");
    }
}
