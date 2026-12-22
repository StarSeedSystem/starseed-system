//! FF1221 · FFS1221-10 — Motor de la PUERTA PROPIA en Android (solo Android): Astraura maneja ESTA tableta.
//!
//! Habla con el MISMO servicio de accesibilidad que la entrada remota (`ServicioControlEntrada`) por el MISMO puente de
//! archivos (`control_entrada::es`, carpeta `files/starseed/control-entrada`), con la familia de peticiones `propia-*`
//! que atiende `EntradaPropiaStarSeed.kt`. No pide sesión remota ni `mostrando`.
//!
//! El núcleo (`control_entrada_propia.rs`) llama a `estado()`, luego a `decidir`, y SOLO si pasa, a `eventos` /
//! `elemento` / `abrir`. Kotlin vuelve a mirar en el instante de tocar lo que puede haber cambiado (bloqueo, regla G de
//! «protegido», contraseña con el foco y teclado, consentimiento abierto, sesión remota, toque o tecla física, parada).
//! Lo puro (plan de eventos, respuestas, tabla) está en `control_entrada_propia_android_logica.rs` y se prueba allí.

use crate::control_entrada_propia_android_logica as l;
use crate::control_entrada_propia_logica::{Elemento, EstadoSistema, Evento, Modo, MotorEntradaPropia, Observado, Rechazo, TablaNativa};
use serde_json::{json, Value};

/// Lo que se espera a Kotlin en una pregunta que no actúa (estado, tabla, soltar, rearmar).
const ESPERA_MS: u64 = crate::control_entrada::ESPERA_MS;
/// Margen sobre el plazo que Kotlin se da a sí mismo (Kotlin corta 250 ms antes).
const MARGEN_MS: u64 = 500;

thread_local! {
    /// El motivo del último rechazo de Kotlin EN ESTE HILO (el núcleo lo pide justo después de actuar, en el mismo hilo).
    static ULTIMO_MOTIVO: std::cell::RefCell<Option<String>> = const { std::cell::RefCell::new(None) };
}

pub fn motor() -> Box<dyn MotorEntradaPropia> {
    Box::new(MotorAndroid)
}

struct MotorAndroid;

fn llamar(p: Value, espera_ms: u64) -> Option<Value> {
    let d = crate::android::dir_datos()?.join(crate::control_entrada::CARPETA);
    crate::control_entrada::es::llamar_en(&d, p, espera_ms)
}

/// Guarda el motivo saneado del último rechazo de Kotlin (`regla-g`, `sin-indicador`…): el contrato solo tiene
/// `fallo_sistema` para ellos y el núcleo lo añade como `detalle` (`MotorEntradaPropia::nota`).
fn anotar(r: Option<&Value>) {
    let m = if r.and_then(|r| r.get("ok")).and_then(Value::as_bool) == Some(true) { None } else { l::motivo_de_kotlin(r).or(Some("sin-respuesta".into())) };
    ULTIMO_MOTIVO.with(|g| *g.borrow_mut() = m);
}

fn actuar(p: Value, plazo_ms: u64) -> Result<Observado, Rechazo> {
    let r = llamar(p, plazo_ms + MARGEN_MS);
    anotar(r.as_ref());
    l::resultado_de_kotlin(r.as_ref())
}

impl MotorEntradaPropia for MotorAndroid {
    fn nombre(&self) -> &'static str {
        l::MOTOR
    }

    fn estado(&self) -> EstadoSistema {
        l::estado_de_kotlin(llamar(json!({ "tipo": "propia-estado" }), ESPERA_MS).as_ref())
    }

    fn eventos(&self, eventos: &[Evento], modo: Modo) -> Result<Observado, Rechazo> {
        let plan = l::planificar(eventos, modo)?;
        actuar(l::eventos_json(&plan), l::plazo_ms(&plan))
    }

    fn elemento(&self, el: &Elemento, modo: Modo) -> Result<Observado, Rechazo> {
        let p = l::elemento_json(el, modo)?;
        let plazo = p.get("plazo_ms").and_then(Value::as_u64).unwrap_or(ESPERA_MS);
        actuar(p, plazo)
    }

    fn abrir(&self, que: &str) -> Result<Observado, Rechazo> {
        actuar(l::abrir_json(que)?, ESPERA_MS)
    }

    fn soltar_todo(&self) {
        let _ = llamar(json!({ "tipo": "propia-soltar" }), ESPERA_MS);
    }

    fn tabla(&self) -> Result<TablaNativa, Rechazo> {
        tabla_elementos().map(l::a_tabla_nativa)
    }

    fn nota(&self) -> Option<String> {
        ultimo_motivo()
    }

    /// StarSeed a la vista: Kotlin mira TODAS las ventanas (y la regla G lo vuelve a negar en el instante de tocar).
    /// Sin respuesta: no se sabe (el núcleo niega).
    fn propia_al_frente(&self) -> Option<bool> {
        l::propia_de_kotlin(llamar(json!({ "tipo": "propia-estado" }), ESPERA_MS).as_ref())
    }

    /// En Android la ventana bajo el punto no se mira aparte: cualquier ventana de StarSeed a la vista ya niega todo.
    fn ventana_propia_en(&self, _punto: Option<(f64, f64)>) -> Option<bool> {
        self.propia_al_frente()
    }
}

/// La tabla de elementos de la ventana activa (máx. 150; nunca el texto de una contraseña) para las órdenes `#N`.
pub fn tabla_elementos() -> Result<l::TablaAndroid, Rechazo> {
    let r = llamar(json!({ "tipo": "propia-tabla" }), ESPERA_MS);
    anotar(r.as_ref());
    l::tabla_de_kotlin(r.as_ref())
}

/// Toques y teclas físicas de la persona y la parada por Esc doble, para `EstadoPuerta` del núcleo. `None` = el servicio
/// de accesibilidad no contestó (no hay vigía).
/// Solo se pregunta con la puerta concedida, y se lo dice a Kotlin: desde ahí escucha teclas y toques siempre.
pub fn entrada_local() -> Option<l::EntradaLocal> {
    llamar(json!({ "tipo": "propia-estado", "concedida": true }), ESPERA_MS).map(|r| l::entrada_local_de_kotlin(Some(&r)))
}

/// La puerta se apagó en esta neurona: Kotlin quita el vigía (si no hay cartel).
pub fn avisar_apagada() {
    let _ = llamar(json!({ "tipo": "propia-puerta", "concedida": false }), ESPERA_MS);
}

/// ¿Kotlin dejó en disco la marca de una parada por Esc/Atrás dos veces?
pub fn marca_de_parada() -> bool {
    crate::android::dir_datos().map(|d| d.join(crate::control_entrada::CARPETA).join(l::ARCHIVO_PARADA).exists()).unwrap_or(false)
}

/// La persona volvió a encender la puerta en ESTA neurona: Kotlin olvida la parada por Esc doble. Solo lo llama el núcleo
/// desde el ajuste local (nunca una orden remota).
pub fn rearmar() -> bool {
    llamar(json!({ "tipo": "propia-rearmar" }), ESPERA_MS).and_then(|r| r.get("ok").and_then(Value::as_bool)) == Some(true)
}

/// El motivo saneado del último rechazo de Kotlin (None si la última acción salió bien).
pub fn ultimo_motivo() -> Option<String> {
    ULTIMO_MOTIVO.with(|g| g.borrow().clone())
}
