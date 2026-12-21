//! FF1221 · FFS1221-10 — Puerta propia de ANDROID, parte PURA (se prueba en cualquier sistema).
//!
//! El control directo de Astraura sobre ESTA tableta (no una sesión remota de otra neurona). La decisión de seguridad
//! es `decidir` de `control_entrada_propia_logica` (la llama el núcleo antes que nada); aquí:
//!   · `planificar`: los `Evento`s del sobre (puntos GLOBALES de la pantalla, en píxeles reales de Android) → pasos que
//!     entiende `EntradaPropiaStarSeed.kt` (gesto, acción sobre un nodo, tecla, texto, pausa). Todo o nada: si un solo
//!     evento no tiene equivalente honrado en Android, el sobre entero es `SinSoporte` y no se toca nada.
//!   · `elemento_json`, `abrir_json`: las órdenes `#N` y `abrir`.
//!   · Lo que contesta Kotlin → `EstadoSistema`, `Observado`, `Rechazo`, la tabla de elementos y la entrada local.
//!   · `motivo_propio`: la MISMA cascada que `EntradaPropia.motivoPropio` de Kotlin (una prueba compara las cláusulas).
//!
//! Reglas de la puerta propia en Android (contrato 1221 §8, decisión del dueño D6 21-12, encargo nativo 1221):
//!   · No hace falta sesión remota ni `mostrando`; sí el servicio de accesibilidad encendido por la persona, la pantalla
//!     desbloqueada, ningún consentimiento de este control abierto y NINGUNA ventana protegida a la vista: la regla G se
//!     aplica SIEMPRE como «protegido» (la lista de `control_regla_g.txt`), sea cual sea el alcance de las sesiones remotas.
//!   · Con una contraseña con el foco: ni texto ni toques sobre el teclado en pantalla (`tocaTeclado`).
//!   · Un toque, una tecla o un Atrás físicos de la persona pausan 3 s; Esc o Atrás dos veces paran (hay que rearmar).
//!   · Indicador visible mientras Astraura actúa; sin indicador no se actúa.

#![allow(dead_code)] // FF1221: el motor (solo Android) usa esto; en escritorio solo lo usan las pruebas

use crate::control_entrada_propia_logica::{
    AccionElemento, Boton, Elemento, EstadoSistema, Evento, FilaElemento, Modo, Observado, Rechazo, TablaNativa, TipoEvento, MASCARA_ALT, MASCARA_CMD, MASCARA_CTRL, MASCARA_SHIFT,
    MAX_TEXTO, PAUSA_LOCAL_MS,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

/// Nombre del motor (`MotorEntradaPropia::nombre`).
pub const MOTOR: &str = "android-accesibilidad";
/// El texto del indicador (Kotlin lleva el mismo; una prueba lo compara).
pub const TEXTO_INDICADOR: &str = "Astraura está manejando esta tableta. Toca la pantalla para pausar; Esc o Atrás dos veces para parar.";
/// Sin órdenes durante este tiempo, el indicador se quita y la puerta deja de estar «actuando».
pub const INDICADOR_INACTIVO_MS: u64 = 8_000;
/// Un botón mantenido sin moverse al menos esto es una pulsación larga.
pub const UMBRAL_LARGO_MS: u64 = 500;
/// Duración de la pulsación larga (Android la reconoce a partir de ~400-500 ms).
pub const TOQUE_LARGO_MS: u64 = 600;
/// Píxeles de pantalla por «línea» de rueda (`PX_POR_LINEA` de mapeo.ts) para pasar la rueda a un deslizamiento.
pub const PX_POR_LINEA: f64 = 40.0;
/// Un deslizamiento más corto no pasa el umbral de arrastre de Android: se alarga a esto, con su dirección.
pub const DESLIZAR_MIN_PX: f64 = 120.0;
/// Duración de un deslizamiento de rueda (lento para que no salga disparado como un lanzamiento).
pub const DESLIZAR_MS: u64 = 300;
/// Tiempo mínimo entre dos puntos de un trazo.
pub const PASO_MIN_MS: u64 = 16;
/// Tope de un gesto entero (Android tiene su propio tope, `getMaxGestureDuration`).
pub const MAX_GESTO_MS: u64 = 10_000;
/// Tope de elementos de la tabla (`MAX_ELEMENTOS` de tabla-elementos.ts).
pub const MAX_ELEMENTOS: usize = 150;
pub const MAX_NOMBRE: usize = 120;
pub const MAX_VALOR: usize = 60;
/// Lo que Rust espera a Kotlin además de lo que dura el plan.
pub const ESPERA_BASE_MS: u64 = 1_500;
pub const ESPERA_MAX_MS: u64 = 30_000;
/// Margen por paso (despachar, esperar al sistema).
pub const ESPERA_POR_PASO_MS: u64 = 250;
/// El paquete de StarSeed OS: nunca se abre ni se toca con la puerta propia (la regla G protege la propia app).
pub const PAQUETE_PROPIO: &str = "app.starseed.os";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AccionNodo {
    Clic,
    Largo,
    Adelante,
    Atras,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TeclaAndroid {
    /// GLOBAL_ACTION_BACK
    Atras,
    /// GLOBAL_ACTION_HOME
    Inicio,
    /// GLOBAL_ACTION_RECENTS
    Recientes,
    /// GLOBAL_ACTION_NOTIFICATIONS
    Notificaciones,
    /// ACTION_IME_ENTER en el campo con el foco (Android 11+)
    Intro,
    /// Quita el último carácter del campo con el foco (ACTION_SET_TEXT; nunca en una contraseña)
    Borrar,
}

pub const TECLAS_ANDROID: [&str; 6] = ["atras", "inicio", "recientes", "notificaciones", "intro", "borrar"];
pub const PASOS: [&str; 5] = ["gesto", "nodo", "tecla", "texto", "pausa"];

/// Un paso del plan que ejecuta Kotlin EN ORDEN (un gesto termina antes de que empiece el paso siguiente).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "paso", rename_all = "lowercase")]
pub enum Paso {
    /// Un dedo: puntos `[x, y, ms desde el punto anterior]` en píxeles globales. Un solo punto = toque.
    Gesto { puntos: Vec<[f64; 3]> },
    /// Modo `fondo`: acción de accesibilidad sobre el nodo que hay en el punto (sin gesto).
    Nodo { x: f64, y: f64, accion: AccionNodo },
    Tecla { cual: TeclaAndroid },
    Texto { texto: String },
    Pausa { ms: u64 },
}

struct Trazo {
    boton: Boton,
    puntos: Vec<[f64; 3]>,
    pendiente_ms: u64,
    mantenido_ms: u64,
    se_movio: bool,
}

const MODIFICADORES: [&str; 9] = ["shift", "control", "option", "cmd", "fn", "rightshift", "rightcontrol", "rightoption", "rightcmd"];

fn tecla_de(e: &Evento) -> Result<Option<Paso>, Rechazo> {
    let t = e.tecla.as_deref().unwrap_or("").to_ascii_lowercase();
    if MODIFICADORES.contains(&t.as_str()) {
        return Ok(None); // un modificador solo no hace nada; cuenta en las banderas de la tecla siguiente
    }
    let b = e.banderas.unwrap_or(0);
    let cmd = b & MASCARA_CMD != 0;
    let otros = b & (MASCARA_CTRL | MASCARA_ALT) != 0;
    let tecla = |c: TeclaAndroid| -> Result<Option<Paso>, Rechazo> { Ok(Some(Paso::Tecla { cual: c })) };
    if cmd && !otros {
        // Los atajos de Android con la tecla Meta (la «cmd» del sobre): Meta+Intro = Inicio, Meta+Retroceso = Atrás,
        // Meta+Tab = Recientes, Meta+N = notificaciones.
        return match t.as_str() {
            "return" => tecla(TeclaAndroid::Inicio),
            "delete" => tecla(TeclaAndroid::Atras),
            "tab" => tecla(TeclaAndroid::Recientes),
            "n" => tecla(TeclaAndroid::Notificaciones),
            _ => Err(Rechazo::SinSoporte),
        };
    }
    if cmd || otros {
        return Err(Rechazo::SinSoporte); // Ctrl/Alt+…: sin equivalente honrado por accesibilidad
    }
    match t.as_str() {
        "escape" => tecla(TeclaAndroid::Atras),
        "return" => tecla(TeclaAndroid::Intro),
        "delete" => tecla(TeclaAndroid::Borrar),
        "space" => Ok(Some(Paso::Texto { texto: " ".into() })),
        _ if t.chars().count() == 1 => {
            let s = if b & MASCARA_SHIFT != 0 { t.to_uppercase() } else { t.clone() };
            Ok(Some(Paso::Texto { texto: s }))
        }
        // Tab, flechas, Inicio/Fin, F1…, volumen: el servicio de accesibilidad no puede pulsarlas sin mentir.
        _ => Err(Rechazo::SinSoporte),
    }
}

fn empujar(plan: &mut Vec<Paso>, p: Paso) {
    match (plan.last_mut(), p) {
        (Some(Paso::Texto { texto }), Paso::Texto { texto: t }) => texto.push_str(&t),
        (Some(Paso::Pausa { ms }), Paso::Pausa { ms: m }) => *ms += m,
        (_, p) => plan.push(p),
    }
}

fn cerrar_trazo(tr: Trazo, modo: Modo, plan: &mut Vec<Paso>) -> Result<(), Rechazo> {
    let [x, y, _] = tr.puntos[0];
    if !tr.se_movio {
        let largo = tr.boton == Boton::Right || tr.mantenido_ms >= UMBRAL_LARGO_MS;
        empujar(
            plan,
            match modo {
                Modo::Fondo => Paso::Nodo { x, y, accion: if largo { AccionNodo::Largo } else { AccionNodo::Clic } },
                Modo::Conducir if largo => Paso::Gesto { puntos: vec![[x, y, 0.0], [x, y, tr.mantenido_ms.max(TOQUE_LARGO_MS).min(MAX_GESTO_MS) as f64]] },
                Modo::Conducir => Paso::Gesto { puntos: vec![[x, y, 0.0]] },
            },
        );
        return Ok(());
    }
    if modo == Modo::Fondo || tr.boton != Boton::Left {
        return Err(Rechazo::SinSoporte); // arrastrar sin gesto no existe; arrastrar con el botón derecho tampoco
    }
    let total: f64 = tr.puntos.iter().map(|p| p[2]).sum();
    if total > MAX_GESTO_MS as f64 {
        return Err(Rechazo::SinSoporte);
    }
    empujar(plan, Paso::Gesto { puntos: tr.puntos });
    Ok(())
}

/// Los eventos del sobre → pasos de Android. Todo o nada.
pub fn planificar(eventos: &[Evento], modo: Modo) -> Result<Vec<Paso>, Rechazo> {
    let mut plan: Vec<Paso> = Vec::new();
    let mut cursor: Option<(f64, f64)> = None;
    let mut trazo: Option<Trazo> = None;
    for e in eventos {
        let punto = match (e.x, e.y) {
            (Some(x), Some(y)) if x.is_finite() && y.is_finite() => Some((x, y)),
            (None, None) => None,
            _ => return Err(Rechazo::SobreInvalido),
        };
        match e.tipo {
            TipoEvento::MouseMove | TipoEvento::MouseDrag => {
                if let Some(tr) = trazo.as_mut() {
                    if let Some((x, y)) = punto {
                        let u = *tr.puntos.last().unwrap();
                        if (x - u[0]).hypot(y - u[1]) > 1.0 {
                            tr.se_movio = true;
                        }
                        tr.puntos.push([x, y, tr.pendiente_ms.max(PASO_MIN_MS) as f64]);
                        tr.pendiente_ms = 0;
                    }
                } else if e.tipo == TipoEvento::MouseMove {
                    if punto.is_some() {
                        cursor = punto;
                    }
                } else {
                    return Err(Rechazo::SinSoporte); // arrastrar sin botón abajo (lo mantuvo otro sobre): no hay dedo que mover
                }
            }
            TipoEvento::MouseDown => {
                if trazo.is_some() {
                    return Err(Rechazo::SinSoporte);
                }
                let boton = e.boton.unwrap_or(Boton::Left);
                if boton == Boton::Middle {
                    return Err(Rechazo::SinSoporte);
                }
                // Android no tiene puntero: sin un punto conocido no se sabe dónde tocar.
                let (x, y) = punto.or(cursor).ok_or(Rechazo::SinSoporte)?;
                cursor = Some((x, y));
                trazo = Some(Trazo { boton, puntos: vec![[x, y, 0.0]], pendiente_ms: 0, mantenido_ms: 0, se_movio: false });
            }
            TipoEvento::MouseUp => {
                let Some(mut tr) = trazo.take() else {
                    continue; // soltar lo que no está pulsado (p. ej. `release all`): nada que hacer
                };
                if let Some((x, y)) = punto {
                    let u = *tr.puntos.last().unwrap();
                    if (x - u[0]).hypot(y - u[1]) > 1.0 {
                        tr.se_movio = true;
                        tr.puntos.push([x, y, tr.pendiente_ms.max(PASO_MIN_MS) as f64]);
                    }
                    cursor = Some((x, y));
                }
                cerrar_trazo(tr, modo, &mut plan)?;
            }
            TipoEvento::Sleep => {
                let ms = e.ms.unwrap_or(0);
                if let Some(tr) = trazo.as_mut() {
                    tr.pendiente_ms += ms;
                    tr.mantenido_ms += ms;
                } else if ms > 0 {
                    empujar(&mut plan, Paso::Pausa { ms });
                }
            }
            TipoEvento::Scroll => {
                if trazo.is_some() {
                    return Err(Rechazo::SinSoporte);
                }
                let (x, y) = punto.or(cursor).ok_or(Rechazo::SinSoporte)?;
                let (dx, dy) = (e.dx.unwrap_or(0.0), e.dy.unwrap_or(0.0));
                if !(dx.is_finite() && dy.is_finite()) {
                    return Err(Rechazo::SobreInvalido);
                }
                if dx == 0.0 && dy == 0.0 {
                    continue;
                }
                match modo {
                    // Líneas de CGEvent: negativo = bajar por la página = avanzar.
                    Modo::Fondo => empujar(&mut plan, Paso::Nodo { x, y, accion: if dy < 0.0 || (dy == 0.0 && dx < 0.0) { AccionNodo::Adelante } else { AccionNodo::Atras } }),
                    Modo::Conducir => {
                        // Bajar por la página = el dedo sube: el dedo va en el sentido de las líneas (dy<0 → hacia arriba).
                        let (mut fx, mut fy) = (dx * PX_POR_LINEA, dy * PX_POR_LINEA);
                        let largo = fx.hypot(fy);
                        if largo < DESLIZAR_MIN_PX {
                            let k = DESLIZAR_MIN_PX / largo;
                            fx *= k;
                            fy *= k;
                        }
                        let mitad = (DESLIZAR_MS / 2) as f64;
                        empujar(&mut plan, Paso::Gesto { puntos: vec![[x, y, 0.0], [x + fx / 2.0, y + fy / 2.0, mitad], [x + fx, y + fy, mitad]] });
                    }
                }
            }
            TipoEvento::KeyDown => {
                if let Some(p) = tecla_de(e)? {
                    empujar(&mut plan, p);
                }
            }
            TipoEvento::KeyUp => {}
            TipoEvento::Unicode => {
                let t = e.texto.clone().unwrap_or_default();
                if t.is_empty() || t.chars().count() > MAX_TEXTO {
                    return Err(Rechazo::SobreInvalido);
                }
                empujar(&mut plan, Paso::Texto { texto: t });
            }
        }
    }
    if trazo.is_some() {
        // Un botón que queda abajo al acabar el sobre (`hold mouse`): un dedo no puede esperar al sobre siguiente.
        return Err(Rechazo::SinSoporte);
    }
    if plan.is_empty() {
        // Solo mover el puntero o soltar teclas: en Android no tiene efecto. Nunca «ejecutado» sin efecto.
        return Err(Rechazo::SinSoporte);
    }
    Ok(plan)
}

/// Cuánto puede tardar un plan en Kotlin (Rust espera esto; Kotlin corta lo que quede al pasarlo).
pub fn plazo_ms(plan: &[Paso]) -> u64 {
    let mut t = ESPERA_BASE_MS;
    for p in plan {
        t += ESPERA_POR_PASO_MS
            + match p {
                Paso::Gesto { puntos } => puntos.iter().map(|q| q[2].max(0.0) as u64).sum::<u64>().max(50),
                Paso::Pausa { ms } => *ms,
                _ => 0,
            };
    }
    t.min(ESPERA_MAX_MS)
}

/// La petición para Kotlin con el plan.
pub fn eventos_json(plan: &[Paso]) -> Value {
    json!({ "tipo": "propia-eventos", "pasos": plan, "plazo_ms": plazo_ms(plan) })
}

/// La petición para una orden `#N`. `point` no existe en Android (no hay puntero): `SinSoporte` sin tocar nada.
pub fn elemento_json(el: &Elemento, modo: Modo) -> Result<Value, Rechazo> {
    let accion = match el.accion {
        AccionElemento::Press => "press",
        AccionElemento::Focus => "focus",
        AccionElemento::Type => "type",
        AccionElemento::Point => return Err(Rechazo::SinSoporte),
    };
    if el.n == 0 || el.n as usize > MAX_ELEMENTOS {
        return Err(Rechazo::SobreInvalido);
    }
    let mut o = json!({ "tipo": "propia-elemento", "n": el.n, "accion": accion, "modo": if modo == Modo::Fondo { "fondo" } else { "conducir" }, "plazo_ms": ESPERA_BASE_MS * 2 });
    if let Some(t) = &el.tabla {
        o["tabla"] = json!(t);
    }
    if el.accion == AccionElemento::Type {
        let t = el.texto.as_deref().unwrap_or("");
        if t.chars().count() > MAX_TEXTO {
            return Err(Rechazo::SobreInvalido);
        }
        o["texto"] = json!(t);
    }
    Ok(o)
}

/// Qué es lo que se pide abrir.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClaseAbrir {
    /// http(s)://…
    Enlace,
    /// com.ejemplo.app
    Paquete,
    /// El nombre visible de una app del lanzador («Calendario»).
    Nombre,
}

impl ClaseAbrir {
    pub fn codigo(self) -> &'static str {
        match self {
            ClaseAbrir::Enlace => "enlace",
            ClaseAbrir::Paquete => "paquete",
            ClaseAbrir::Nombre => "nombre",
        }
    }
}

fn parece_paquete(s: &str) -> bool {
    let partes: Vec<&str> = s.split('.').collect();
    partes.len() >= 2
        && partes.iter().all(|p| {
            let mut c = p.chars();
            matches!(c.next(), Some(x) if x.is_ascii_alphabetic()) && c.all(|x| x.is_ascii_alphanumeric() || x == '_')
        })
}

/// ¿Es un paquete que la puerta propia nunca abre? (los `protegido` y `sistema` de la regla G y StarSeed OS).
pub fn paquete_prohibido(p: &str) -> bool {
    let p = p.to_ascii_lowercase();
    let (prot, sis) = crate::control_entrada_logica::regla_g_listas();
    p == PAQUETE_PROPIO || prot.contains(&p.as_str()) || sis.contains(&p.as_str())
}

/// Clasifica `abrir`. Solo http(s) entre los esquemas (nada de `intent:`, `file:`, `content:`, `javascript:`…).
pub fn clasificar_abrir(que: &str) -> Result<ClaseAbrir, Rechazo> {
    let q = que.trim();
    if q.is_empty() || q.len() > 2_048 || q.chars().any(char::is_control) {
        return Err(Rechazo::SobreInvalido);
    }
    let minus = q.to_ascii_lowercase();
    if minus.starts_with("https://") || minus.starts_with("http://") {
        return Ok(ClaseAbrir::Enlace);
    }
    if q.contains(':') || q.contains('/') {
        return Err(Rechazo::SinSoporte);
    }
    if parece_paquete(q) {
        if paquete_prohibido(q) {
            return Err(Rechazo::FalloSistema); // regla G: Ajustes, instaladores, tiendas, permisos y StarSeed OS no se abren desde aquí
        }
        return Ok(ClaseAbrir::Paquete);
    }
    if q.chars().count() > 80 {
        return Err(Rechazo::SobreInvalido);
    }
    Ok(ClaseAbrir::Nombre)
}

pub fn abrir_json(que: &str) -> Result<Value, Rechazo> {
    let c = clasificar_abrir(que)?;
    Ok(json!({ "tipo": "propia-abrir", "clase": c.codigo(), "que": que.trim() }))
}

// ─────────────────────────── lo que contesta Kotlin ───────────────────────────

/// Motivos de Kotlin → `Rechazo` del contrato. Lo desconocido (o nada) es `FalloSistema`: nunca «ejecutado».
pub fn rechazo_de_motivo(m: &str) -> Rechazo {
    match m {
        "pantalla-bloqueada" => Rechazo::PantallaBloqueada,
        "secure-field" => Rechazo::SecureField,
        "pausa-local" => Rechazo::PausaLocal,
        "parada" => Rechazo::PuertaParada,
        "sin-servicio" => Rechazo::SinPermisoSistema,
        "sin-soporte" => Rechazo::SinSoporte,
        "obsoleto" => Rechazo::ElementoObsoleto,
        // regla-g, dialogo-abierto, sesion-remota, sin-indicador, ocupado, plazo, sin-elemento, sin-campo, no-aplicado…
        _ => Rechazo::FalloSistema,
    }
}

/// Un motivo o detalle corto que se puede enseñar (minúsculas, cifras y `-`, ≤ 40). Lo demás, fuera.
pub fn saneado(s: &str) -> Option<String> {
    (!s.is_empty() && s.len() <= 40 && s.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')).then(|| s.to_string())
}

/// La respuesta de Kotlin a `propia-eventos`, `propia-elemento` o `propia-abrir`.
pub fn resultado_de_kotlin(r: Option<&Value>) -> Result<Observado, Rechazo> {
    let Some(r) = r else { return Err(Rechazo::FalloSistema) };
    if r.get("ok").and_then(Value::as_bool) != Some(true) {
        return Err(rechazo_de_motivo(r.get("motivo").and_then(Value::as_str).unwrap_or("")));
    }
    let mut o: Observado = vec![("motor".into(), MOTOR.into())];
    if let Some(n) = r.get("pasos").and_then(Value::as_u64) {
        o.push(("pasos".into(), n.to_string()));
    }
    if let Some(d) = r.get("detalle").and_then(Value::as_str).and_then(saneado) {
        o.push(("detalle".into(), d));
    }
    Ok(o)
}

/// El motivo de un rechazo de Kotlin, saneado, para el registro y para `observado` del núcleo.
pub fn motivo_de_kotlin(r: Option<&Value>) -> Option<String> {
    r.and_then(|r| r.get("motivo")).and_then(Value::as_str).and_then(saneado)
}

fn opt_bool(v: &Value, c: &str) -> Option<bool> {
    v.get(c).and_then(Value::as_bool)
}

/// `propia-estado` → lo que solo el sistema sabe. Sin respuesta, nada se sabe (y `decidir` niega).
pub fn estado_de_kotlin(r: Option<&Value>) -> EstadoSistema {
    let Some(r) = r else { return EstadoSistema::default() };
    let servicio = opt_bool(r, "servicio");
    if servicio != Some(true) {
        return EstadoSistema { permiso_sistema: servicio.map(|_| false), ..EstadoSistema::default() };
    }
    EstadoSistema { pantalla_bloqueada: opt_bool(r, "bloqueada"), foco_contrasena: opt_bool(r, "contrasena"), permiso_sistema: Some(true), cmd_es_super: false }
}

/// La marca en disco de una parada por Esc/Atrás dos veces (en la carpeta del puente). Kotlin la escribe al momento y
/// la borra al rearmar; Rust la lee aunque el servicio no conteste, así una parada no se pierde si Kotlin se va.
pub const ARCHIVO_PARADA: &str = "propia-parada";

/// Suma la marca en disco a lo que contestó Kotlin (ms desde la entrada local, parada).
pub fn parada_externa(respuesta: Option<(Option<u64>, bool)>, marca: bool) -> Option<(Option<u64>, bool)> {
    match (respuesta, marca) {
        (Some((desde, parada)), m) => Some((desde, parada || m)),
        (None, true) => Some((None, true)),
        (None, false) => None,
    }
}

/// ¿Alguna ventana de StarSeed misma a la vista? (`propia` de Kotlin, mirando TODAS las ventanas). Sin respuesta, sin
/// servicio o sin el campo: no se sabe (el núcleo niega).
pub fn propia_de_kotlin(r: Option<&Value>) -> Option<bool> {
    let r = r?;
    if opt_bool(r, "servicio") != Some(true) {
        return None;
    }
    opt_bool(r, "propia")
}

/// La entrada física de la persona según Kotlin (para `EstadoPuerta` del núcleo).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct EntradaLocal {
    /// ms desde el último toque o tecla física (None = nunca o no se sabe).
    pub desde_entrada_local_ms: Option<u64>,
    /// Esc o Atrás dos veces: parada hasta `rearmar`.
    pub parada: bool,
}

pub fn entrada_local_de_kotlin(r: Option<&Value>) -> EntradaLocal {
    let Some(r) = r else { return EntradaLocal::default() };
    EntradaLocal {
        desde_entrada_local_ms: r.get("desde_toque_ms").and_then(Value::as_i64).filter(|ms| *ms >= 0).map(|ms| ms as u64),
        parada: opt_bool(r, "parada").unwrap_or(false),
    }
}

/// Un elemento de la tabla nativa de Android (la forma de `FotoElemento` de tabla-elementos.ts, más lo propio).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ElementoAndroid {
    pub n: u32,
    pub rol: String,
    pub nombre: String,
    /// x, y, ancho, alto en píxeles globales.
    pub marco: [f64; 4],
    pub habilitado: bool,
    /// Paquete de la app.
    pub origen: String,
    #[serde(default)]
    pub editable: bool,
    /// Campo de contraseña: su contenido NUNCA viaja (ni aquí ni en `valor`).
    #[serde(default)]
    pub contrasena: bool,
    /// Valor de un campo editable que no es contraseña (≤ 60).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub valor: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
pub struct TablaAndroid {
    /// Id de la tabla en Kotlin (las órdenes `#N` lo citan en `tabla`).
    pub tabla: String,
    /// Paquete de la ventana activa.
    #[serde(default)]
    pub paquete: Option<String>,
    /// Hay una ventana protegida a la vista: la tabla va vacía y no se puede actuar.
    #[serde(default)]
    pub protegida: bool,
    pub elementos: Vec<ElementoAndroid>,
    /// (FF1221NI) Llegaron más de `MAX_ELEMENTOS` y Rust cortó (o Kotlin lo dice).
    #[serde(default)]
    pub recortada: bool,
}

fn cortar(s: &str, n: usize) -> String {
    s.chars().filter(|c| !c.is_control()).take(n).collect()
}

/// `propia-tabla` → la tabla, con los topes puestos otra vez en Rust y el valor de las contraseñas tirado aunque llegara.
pub fn tabla_de_kotlin(r: Option<&Value>) -> Result<TablaAndroid, Rechazo> {
    let Some(r) = r else { return Err(Rechazo::FalloSistema) };
    if r.get("ok").and_then(Value::as_bool) != Some(true) {
        return Err(rechazo_de_motivo(r.get("motivo").and_then(Value::as_str).unwrap_or("")));
    }
    let mut t: TablaAndroid = serde_json::from_value(r.clone()).map_err(|_| Rechazo::FalloSistema)?;
    t.recortada |= t.elementos.len() > MAX_ELEMENTOS;
    t.elementos.truncate(MAX_ELEMENTOS);
    if t.protegida {
        t.elementos.clear();
    }
    for e in t.elementos.iter_mut() {
        e.nombre = cortar(&e.nombre, MAX_NOMBRE);
        e.rol = cortar(&e.rol, 24);
        e.valor = if e.contrasena || !e.editable { None } else { e.valor.as_deref().map(|v| cortar(v, MAX_VALOR)) };
    }
    Ok(t)
}

/// (FF1221NI) La tabla de Kotlin en la forma del contrato (`TablaNativa`), con el mismo id (`Elemento.tabla`). Píxeles
/// globales. Una contraseña nunca lleva valor; un campo no editable tampoco.
pub fn a_tabla_nativa(t: TablaAndroid) -> TablaNativa {
    let filas = t
        .elementos
        .into_iter()
        .map(|e| FilaElemento {
            n: e.n,
            rol: e.rol,
            nombre: e.nombre,
            x: e.marco[0],
            y: e.marco[1],
            w: e.marco[2],
            h: e.marco[3],
            habilitado: e.habilitado,
            capa: None,
            seguro: e.contrasena,
            valor: if e.contrasena || !e.editable { None } else { e.valor },
        })
        .collect();
    TablaNativa { tabla: t.tabla, app: t.paquete, filas, recortada: t.recortada, coordenadas: None }
}

/// La MISMA cascada que `EntradaPropia.motivoPropio` de Kotlin, cláusula a cláusula y en el mismo orden. `None` = se puede.
pub fn motivo_propio(servicio: bool, remota: bool, parada: bool, bloqueada: bool, congelada: bool, protegida: bool, ms_desde_toque: i64) -> Option<&'static str> {
    if !servicio {
        return Some("sin-servicio");
    }
    if parada {
        return Some("parada");
    }
    if bloqueada {
        return Some("pantalla-bloqueada");
    }
    if remota {
        return Some("sesion-remota");
    }
    if congelada {
        return Some("dialogo-abierto");
    }
    if ms_desde_toque < PAUSA_LOCAL_MS as i64 {
        return Some("pausa-local");
    }
    if protegida {
        return Some("regla-g");
    }
    None
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::control_entrada_propia_logica::{decidir, DobleEsc, EstadoPuerta, Sobre, DOBLE_ESC_MS};

    const KOTLIN: &str = include_str!("../android/EntradaPropiaStarSeed.kt");
    const KOTLIN_ENTRADA: &str = include_str!("../android/ControlEntradaStarSeed.kt");

    fn ev(tipo: TipoEvento, x: f64, y: f64) -> Evento {
        Evento { tipo, x: Some(x), y: Some(y), boton: Some(Boton::Left), clic: Some(1), codigo: None, tecla: None, banderas: None, texto: None, dx: None, dy: None, ms: None }
    }
    fn sin_punto(tipo: TipoEvento) -> Evento {
        Evento { x: None, y: None, boton: None, clic: None, ..ev(tipo, 0.0, 0.0) }
    }
    fn dormir(ms: u64) -> Evento {
        Evento { ms: Some(ms), ..sin_punto(TipoEvento::Sleep) }
    }
    fn tecla(n: &str, banderas: u64) -> Evento {
        Evento { tecla: Some(n.into()), banderas: Some(banderas), ..sin_punto(TipoEvento::KeyDown) }
    }
    fn texto(t: &str) -> Evento {
        Evento { texto: Some(t.into()), ..sin_punto(TipoEvento::Unicode) }
    }
    fn clic(x: f64, y: f64) -> Vec<Evento> {
        vec![ev(TipoEvento::MouseMove, x, y), ev(TipoEvento::MouseDown, x, y), ev(TipoEvento::MouseUp, x, y)]
    }

    // ───────────── planificar ─────────────

    #[test]
    fn un_clic_es_un_toque_en_conducir_y_un_clic_de_nodo_en_fondo() {
        assert_eq!(planificar(&clic(640.5, 360.0), Modo::Conducir), Ok(vec![Paso::Gesto { puntos: vec![[640.5, 360.0, 0.0]] }]));
        assert_eq!(planificar(&clic(640.5, 360.0), Modo::Fondo), Ok(vec![Paso::Nodo { x: 640.5, y: 360.0, accion: AccionNodo::Clic }]));
        // Doble clic (como lo planifica mapeo.ts): dos toques seguidos.
        let mut d = clic(10.0, 20.0);
        d.push(ev(TipoEvento::MouseDown, 10.0, 20.0));
        d.push(ev(TipoEvento::MouseUp, 10.0, 20.0));
        assert_eq!(planificar(&d, Modo::Conducir).unwrap().len(), 2);
    }

    #[test]
    fn el_boton_derecho_o_mantener_es_una_pulsacion_larga() {
        let mut der = clic(5.0, 6.0);
        der[1].boton = Some(Boton::Right);
        assert_eq!(planificar(&der, Modo::Conducir), Ok(vec![Paso::Gesto { puntos: vec![[5.0, 6.0, 0.0], [5.0, 6.0, TOQUE_LARGO_MS as f64]] }]));
        assert_eq!(planificar(&der, Modo::Fondo), Ok(vec![Paso::Nodo { x: 5.0, y: 6.0, accion: AccionNodo::Largo }]));
        let mantener = vec![ev(TipoEvento::MouseDown, 5.0, 6.0), dormir(1_200), ev(TipoEvento::MouseUp, 5.0, 6.0)];
        assert_eq!(planificar(&mantener, Modo::Conducir), Ok(vec![Paso::Gesto { puntos: vec![[5.0, 6.0, 0.0], [5.0, 6.0, 1_200.0]] }]));
        assert_eq!(planificar(&[sin_punto(TipoEvento::MouseDown), sin_punto(TipoEvento::MouseUp)], Modo::Conducir), Err(Rechazo::SinSoporte), "sin punto ni cursor no se sabe dónde");
        let mut medio = clic(1.0, 1.0);
        medio[1].boton = Some(Boton::Middle);
        assert_eq!(planificar(&medio, Modo::Conducir), Err(Rechazo::SinSoporte));
    }

    #[test]
    fn un_arrastre_de_mapeo_ts_es_un_trazo_con_sus_tiempos_y_en_fondo_no_existe() {
        let mut a = vec![ev(TipoEvento::MouseMove, 100.0, 100.0), ev(TipoEvento::MouseDown, 100.0, 100.0), dormir(50)];
        for i in 1..=8 {
            a.push(ev(TipoEvento::MouseDrag, 100.0 + 25.0 * i as f64, 100.0));
            a.push(dormir(12));
        }
        a.push(ev(TipoEvento::MouseUp, 300.0, 100.0));
        let p = planificar(&a, Modo::Conducir).unwrap();
        let Paso::Gesto { puntos } = &p[0] else { panic!("{p:?}") };
        assert_eq!(puntos.len(), 9);
        assert_eq!(puntos[0], [100.0, 100.0, 0.0]);
        assert_eq!(puntos[1], [125.0, 100.0, 50.0]);
        assert_eq!(puntos[2][2], PASO_MIN_MS as f64, "12 ms suben al mínimo");
        assert_eq!(*puntos.last().unwrap(), [300.0, 100.0, 16.0]);
        assert_eq!(planificar(&a, Modo::Fondo), Err(Rechazo::SinSoporte));
        // Arrastrar sin botón abajo, o dejarlo abajo al acabar el sobre: no hay dedo.
        assert_eq!(planificar(&[ev(TipoEvento::MouseDrag, 1.0, 1.0)], Modo::Conducir), Err(Rechazo::SinSoporte));
        assert_eq!(planificar(&[ev(TipoEvento::MouseDown, 1.0, 1.0)], Modo::Conducir), Err(Rechazo::SinSoporte));
    }

    #[test]
    fn la_rueda_es_un_deslizamiento_en_su_sentido_y_en_fondo_un_desplazamiento_de_nodo() {
        // dy = -3 líneas = bajar por la página: el dedo SUBE 120 px.
        let r = Evento { dx: Some(0.0), dy: Some(-3.0), ..ev(TipoEvento::Scroll, 500.0, 800.0) };
        let p = planificar(&[r.clone()], Modo::Conducir).unwrap();
        assert_eq!(p, vec![Paso::Gesto { puntos: vec![[500.0, 800.0, 0.0], [500.0, 740.0, 150.0], [500.0, 680.0, 150.0]] }]);
        // Una línea se alarga al mínimo que Android reconoce como arrastre.
        let una = Evento { dy: Some(1.0), ..r.clone() };
        let Paso::Gesto { puntos } = &planificar(&[una.clone()], Modo::Conducir).unwrap()[0] else { panic!() };
        assert_eq!(puntos[2], [500.0, 800.0 + DESLIZAR_MIN_PX, 150.0]);
        assert_eq!(planificar(&[r], Modo::Fondo), Ok(vec![Paso::Nodo { x: 500.0, y: 800.0, accion: AccionNodo::Adelante }]));
        assert_eq!(planificar(&[una], Modo::Fondo), Ok(vec![Paso::Nodo { x: 500.0, y: 800.0, accion: AccionNodo::Atras }]));
        let sin_donde = Evento { dy: Some(-1.0), ..sin_punto(TipoEvento::Scroll) };
        assert_eq!(planificar(&[sin_donde], Modo::Conducir), Err(Rechazo::SinSoporte));
    }

    #[test]
    fn teclas_globales_intro_borrar_y_atajos_meta_y_lo_demas_sin_soporte() {
        let p = |e: Evento| planificar(&[e], Modo::Fondo);
        assert_eq!(p(tecla("escape", 0)), Ok(vec![Paso::Tecla { cual: TeclaAndroid::Atras }]));
        assert_eq!(p(tecla("return", 0)), Ok(vec![Paso::Tecla { cual: TeclaAndroid::Intro }]));
        assert_eq!(p(tecla("delete", 0)), Ok(vec![Paso::Tecla { cual: TeclaAndroid::Borrar }]));
        assert_eq!(p(tecla("return", MASCARA_CMD)), Ok(vec![Paso::Tecla { cual: TeclaAndroid::Inicio }]));
        assert_eq!(p(tecla("delete", MASCARA_CMD)), Ok(vec![Paso::Tecla { cual: TeclaAndroid::Atras }]));
        assert_eq!(p(tecla("tab", MASCARA_CMD)), Ok(vec![Paso::Tecla { cual: TeclaAndroid::Recientes }]));
        assert_eq!(p(tecla("n", MASCARA_CMD)), Ok(vec![Paso::Tecla { cual: TeclaAndroid::Notificaciones }]));
        for (t, b) in [("c", MASCARA_CMD), ("tab", 0), ("left", 0), ("f5", 0), ("a", MASCARA_CTRL), ("q", MASCARA_CMD | MASCARA_CTRL), ("home", 0)] {
            assert_eq!(p(tecla(t, b)), Err(Rechazo::SinSoporte), "{t}");
        }
        // `press cmd+return` tal como lo planifica mapeo.ts: el modificador solo no hace nada.
        let combo = vec![tecla("cmd", MASCARA_CMD), tecla("return", MASCARA_CMD), Evento { tipo: TipoEvento::KeyUp, ..tecla("return", MASCARA_CMD) }, Evento { tipo: TipoEvento::KeyUp, ..tecla("cmd", 0) }];
        assert_eq!(planificar(&combo, Modo::Conducir), Ok(vec![Paso::Tecla { cual: TeclaAndroid::Inicio }]));
    }

    #[test]
    fn el_texto_se_junta_y_las_teclas_de_caracter_son_texto() {
        let p = planificar(&[texto("hola "), texto("mundo"), tecla("a", MASCARA_SHIFT), tecla("space", 0)], Modo::Conducir).unwrap();
        assert_eq!(p, vec![Paso::Texto { texto: "hola mundoA ".into() }]);
        assert_eq!(planificar(&[texto("")], Modo::Conducir), Err(Rechazo::SobreInvalido));
    }

    #[test]
    fn nunca_ejecutado_sin_efecto_y_las_pausas_se_respetan() {
        assert_eq!(planificar(&[ev(TipoEvento::MouseMove, 1.0, 1.0)], Modo::Conducir), Err(Rechazo::SinSoporte));
        assert_eq!(planificar(&[sin_punto(TipoEvento::MouseUp), Evento { tipo: TipoEvento::KeyUp, ..tecla("a", 0) }], Modo::Conducir), Err(Rechazo::SinSoporte));
        assert_eq!(planificar(&[dormir(200), dormir(100)], Modo::Conducir), Ok(vec![Paso::Pausa { ms: 300 }]));
        assert_eq!(planificar(&[Evento { x: Some(1.0), y: None, ..ev(TipoEvento::MouseMove, 0.0, 0.0) }], Modo::Conducir), Err(Rechazo::SobreInvalido));
    }

    #[test]
    fn el_plan_viaja_con_la_forma_que_lee_kotlin_y_un_plazo_acotado() {
        let plan = vec![Paso::Gesto { puntos: vec![[1.0, 2.0, 0.0]] }, Paso::Tecla { cual: TeclaAndroid::Atras }, Paso::Pausa { ms: 500 }, Paso::Texto { texto: "x".into() }, Paso::Nodo { x: 1.0, y: 2.0, accion: AccionNodo::Largo }];
        let j = eventos_json(&plan);
        assert_eq!(j["tipo"], "propia-eventos");
        assert_eq!(j["pasos"][0], json!({ "paso": "gesto", "puntos": [[1.0, 2.0, 0.0]] }));
        assert_eq!(j["pasos"][1], json!({ "paso": "tecla", "cual": "atras" }));
        assert_eq!(j["pasos"][4], json!({ "paso": "nodo", "x": 1.0, "y": 2.0, "accion": "largo" }));
        assert_eq!(plazo_ms(&plan), ESPERA_BASE_MS + 5 * ESPERA_POR_PASO_MS + 50 + 500);
        assert_eq!(plazo_ms(&vec![Paso::Pausa { ms: 5_000 }; 20]), ESPERA_MAX_MS);
    }

    // ───────────── elemento y abrir ─────────────

    #[test]
    fn elementos_point_no_existe_y_type_lleva_su_texto() {
        let el = |accion, texto: Option<&str>| Elemento { tabla: Some("a3".into()), n: 4, accion, texto: texto.map(String::from) };
        assert_eq!(elemento_json(&el(AccionElemento::Point, None), Modo::Fondo), Err(Rechazo::SinSoporte));
        let j = elemento_json(&el(AccionElemento::Type, Some("hola")), Modo::Conducir).unwrap();
        assert_eq!((j["tipo"].as_str(), j["n"].as_u64(), j["accion"].as_str(), j["texto"].as_str(), j["tabla"].as_str(), j["modo"].as_str()), (Some("propia-elemento"), Some(4), Some("type"), Some("hola"), Some("a3"), Some("conducir")));
        assert!(elemento_json(&el(AccionElemento::Press, None), Modo::Fondo).unwrap().get("texto").is_none());
        assert_eq!(elemento_json(&Elemento { n: 0, ..el(AccionElemento::Press, None) }, Modo::Fondo), Err(Rechazo::SobreInvalido));
        assert_eq!(elemento_json(&Elemento { n: 151, ..el(AccionElemento::Press, None) }, Modo::Fondo), Err(Rechazo::SobreInvalido));
    }

    #[test]
    fn abrir_solo_http_paquetes_no_protegidos_y_nombres() {
        assert_eq!(clasificar_abrir("https://example.org/x"), Ok(ClaseAbrir::Enlace));
        assert_eq!(clasificar_abrir("com.google.android.calendar"), Ok(ClaseAbrir::Paquete));
        assert_eq!(clasificar_abrir("Calendario"), Ok(ClaseAbrir::Nombre));
        for x in ["intent://x#Intent;end", "file:///sdcard/a", "content://x", "javascript:alert(1)", "tel:123", "/system/bin/sh"] {
            assert_eq!(clasificar_abrir(x), Err(Rechazo::SinSoporte), "{x}");
        }
        // Regla G: Ajustes, tiendas, instaladores, permisos, systemui y la propia app no se abren.
        for x in ["com.android.settings", "com.android.vending", "com.google.android.packageinstaller", "com.android.systemui", "app.starseed.os", "COM.ANDROID.SETTINGS"] {
            assert_eq!(clasificar_abrir(x), Err(Rechazo::FalloSistema), "{x}");
        }
        assert_eq!(clasificar_abrir(""), Err(Rechazo::SobreInvalido));
        assert_eq!(clasificar_abrir("a\nb"), Err(Rechazo::SobreInvalido));
        assert_eq!(abrir_json(" Calendario ").unwrap(), json!({ "tipo": "propia-abrir", "clase": "nombre", "que": "Calendario" }));
    }

    // ───────────── respuestas de Kotlin ─────────────

    #[test]
    fn el_estado_de_kotlin_ante_la_duda_no_sabe() {
        assert_eq!(estado_de_kotlin(None), EstadoSistema::default());
        assert_eq!(estado_de_kotlin(Some(&json!({ "servicio": false, "bloqueada": false }))).permiso_sistema, Some(false));
        assert_eq!(estado_de_kotlin(Some(&json!({ "servicio": false }))).pantalla_bloqueada, None);
        let e = estado_de_kotlin(Some(&json!({ "servicio": true, "bloqueada": false, "contrasena": null })));
        assert_eq!(e, EstadoSistema { pantalla_bloqueada: Some(false), foco_contrasena: None, permiso_sistema: Some(true), cmd_es_super: false });
        // Con la decisión ÚNICA: sin saber el foco, el texto se niega; sin saber el bloqueo, todo se niega.
        let puerta = EstadoPuerta { concedida: true, parada: false, desde_entrada_local_ms: None };
        let s: Sobre = serde_json::from_value(json!({ "v": 1, "origen": "control-directo", "modo": "conducir", "linea": "type x", "eventos": [{ "tipo": "unicode", "texto": "x" }] })).unwrap();
        assert_eq!(decidir(&s, &puerta, &e), Err(Rechazo::SecureField));
        assert_eq!(decidir(&s, &puerta, &estado_de_kotlin(None)), Err(Rechazo::PantallaBloqueada));
        assert_eq!(decidir(&s, &puerta, &estado_de_kotlin(Some(&json!({ "servicio": false })))), Err(Rechazo::SinPermisoSistema));
        let libre = estado_de_kotlin(Some(&json!({ "servicio": true, "bloqueada": false, "contrasena": false })));
        assert_eq!(decidir(&s, &puerta, &libre), Ok(()));
    }

    #[test]
    fn la_entrada_local_de_kotlin() {
        assert_eq!(entrada_local_de_kotlin(None), EntradaLocal::default());
        assert_eq!(entrada_local_de_kotlin(Some(&json!({ "desde_toque_ms": -1, "parada": false }))), EntradaLocal { desde_entrada_local_ms: None, parada: false });
        assert_eq!(entrada_local_de_kotlin(Some(&json!({ "desde_toque_ms": 1200, "parada": true }))), EntradaLocal { desde_entrada_local_ms: Some(1200), parada: true });
    }

    #[test]
    fn los_resultados_de_kotlin_se_acotan_al_contrato() {
        assert_eq!(resultado_de_kotlin(None), Err(Rechazo::FalloSistema));
        assert_eq!(resultado_de_kotlin(Some(&json!({ "ok": "true" }))), Err(Rechazo::FalloSistema));
        for (m, r) in [("pantalla-bloqueada", Rechazo::PantallaBloqueada), ("secure-field", Rechazo::SecureField), ("pausa-local", Rechazo::PausaLocal), ("parada", Rechazo::PuertaParada), ("sin-servicio", Rechazo::SinPermisoSistema), ("sin-soporte", Rechazo::SinSoporte), ("regla-g", Rechazo::FalloSistema), ("obsoleto", Rechazo::ElementoObsoleto), ("<script>", Rechazo::FalloSistema)] {
            assert_eq!(resultado_de_kotlin(Some(&json!({ "ok": false, "motivo": m }))), Err(r), "{m}");
        }
        let o = resultado_de_kotlin(Some(&json!({ "ok": true, "pasos": 3, "detalle": "<b>contenido</b>" }))).unwrap();
        assert_eq!(o, vec![("motor".to_string(), MOTOR.to_string()), ("pasos".to_string(), "3".to_string())], "un detalle raro no viaja");
        assert_eq!(motivo_de_kotlin(Some(&json!({ "ok": false, "motivo": "regla-g" }))).as_deref(), Some("regla-g"));
        assert_eq!(motivo_de_kotlin(Some(&json!({ "ok": false, "motivo": "Contenido De Pantalla" }))), None);
    }

    #[test]
    fn la_tabla_tiene_topes_y_nunca_lleva_el_valor_de_una_contrasena() {
        let fila = |n: u32, contrasena: bool| json!({ "n": n, "rol": "textfield", "nombre": "x".repeat(300), "marco": [1, 2, 3, 4], "habilitado": true, "origen": "com.ejemplo", "editable": true, "contrasena": contrasena, "valor": "secreto" });
        let filas: Vec<Value> = (1..=200).map(|n| fila(n, n == 2)).collect();
        let t = tabla_de_kotlin(Some(&json!({ "ok": true, "tabla": "a1", "paquete": "com.ejemplo", "elementos": filas }))).unwrap();
        assert_eq!(t.elementos.len(), MAX_ELEMENTOS);
        assert_eq!(t.elementos[0].nombre.chars().count(), MAX_NOMBRE);
        assert_eq!(t.elementos[0].valor.as_deref(), Some("secreto"));
        assert_eq!(t.elementos[1].valor, None, "el valor de una contraseña se tira aunque llegue");
        assert_eq!(t.elementos[0].marco, [1.0, 2.0, 3.0, 4.0]);
        let p = tabla_de_kotlin(Some(&json!({ "ok": true, "tabla": "a2", "protegida": true, "elementos": [fila(1, false)] }))).unwrap();
        assert!(p.protegida && p.elementos.is_empty());
        assert_eq!(tabla_de_kotlin(Some(&json!({ "ok": false, "motivo": "pantalla-bloqueada" }))), Err(Rechazo::PantallaBloqueada));
        assert_eq!(tabla_de_kotlin(None), Err(Rechazo::FalloSistema));
        assert_eq!(tabla_de_kotlin(Some(&json!({ "ok": true }))), Err(Rechazo::FalloSistema));
    }

    #[test]
    fn ff1221ni_la_tabla_de_android_pasa_a_la_tabla_nativa_del_contrato() {
        let fila = |n: u32, contrasena: bool, editable: bool, habilitado: bool| json!({ "n": n, "rol": "textfield", "nombre": format!("campo {n}"), "marco": [10, 20, 30, 40], "habilitado": habilitado, "origen": "com.ejemplo", "editable": editable, "contrasena": contrasena, "valor": "secreto" });
        let k = json!({ "ok": true, "tabla": "a7", "paquete": "com.ejemplo", "elementos": [fila(1, true, true, true), fila(2, false, true, true), fila(3, false, false, false)] });
        let t = a_tabla_nativa(tabla_de_kotlin(Some(&k)).unwrap());
        assert_eq!(t.tabla, "a7", "el id de Kotlin se conserva: `Elemento.tabla` lo resuelve");
        assert_eq!(t.app.as_deref(), Some("com.ejemplo"));
        assert_eq!(t.coordenadas, None, "píxeles globales");
        assert!(!t.recortada);
        assert!(t.filas[0].seguro && t.filas[0].valor.is_none(), "una contraseña nunca lleva valor");
        assert_eq!((t.filas[0].x, t.filas[0].y, t.filas[0].w, t.filas[0].h), (10.0, 20.0, 30.0, 40.0));
        assert_eq!(t.filas[1].valor.as_deref(), Some("secreto"));
        assert!(!t.filas[1].seguro);
        assert!(!t.filas[2].habilitado && t.filas[2].valor.is_none());
        // Una ventana protegida (regla G): tabla vacía, nada que listar.
        let p = a_tabla_nativa(tabla_de_kotlin(Some(&json!({ "ok": true, "tabla": "a8", "protegida": true, "elementos": [fila(1, false, true, true)] }))).unwrap());
        assert!(p.filas.is_empty());
        // Kotlin cortó (llegaron más de las que caben): se dice.
        let muchas: Vec<Value> = (1..=200).map(|n| fila(n, false, false, true)).collect();
        let m = a_tabla_nativa(tabla_de_kotlin(Some(&json!({ "ok": true, "tabla": "a9", "elementos": muchas }))).unwrap());
        assert_eq!(m.filas.len(), MAX_ELEMENTOS);
        assert!(m.recortada);
    }

    #[test]
    fn la_cascada_de_la_puerta_propia() {
        let libre = |ms| motivo_propio(true, false, false, false, false, false, ms);
        assert_eq!(libre(10_000), None);
        assert_eq!(libre(PAUSA_LOCAL_MS as i64 - 1), Some("pausa-local"));
        assert_eq!(motivo_propio(false, true, true, true, true, true, 0), Some("sin-servicio"));
        assert_eq!(motivo_propio(true, true, true, true, true, true, 0), Some("parada"));
        assert_eq!(motivo_propio(true, true, false, true, true, true, 0), Some("pantalla-bloqueada"));
        assert_eq!(motivo_propio(true, true, false, false, true, true, 0), Some("sesion-remota"));
        assert_eq!(motivo_propio(true, false, false, false, true, true, 0), Some("dialogo-abierto"));
        assert_eq!(motivo_propio(true, false, false, false, false, true, 10_000), Some("regla-g"));
    }

    // ───────────── Kotlin dice lo mismo (se lee como texto) ─────────────

    #[test]
    fn kotlin_repite_la_cascada_clausula_a_clausula_y_en_el_mismo_orden() {
        let f = KOTLIN.find("fun motivoPropio(").expect("motivoPropio");
        let cuerpo = &KOTLIN[f..f + 900];
        let orden = [
            "if (!servicio) return \"sin-servicio\"",
            "if (parada) return \"parada\"",
            "if (bloqueada) return \"pantalla-bloqueada\"",
            "if (remota) return \"sesion-remota\"",
            "if (congelada) return \"dialogo-abierto\"",
            "if (msDesdeToque < ControlEntradaNativo.PAUSA_LOCAL_MS) return \"pausa-local\"",
            "if (protegida) return \"regla-g\"",
            "return null",
        ];
        let mut desde = 0;
        for c in orden {
            let i = cuerpo[desde..].find(c).unwrap_or_else(|| panic!("falta o desordenada: {c}"));
            desde += i + c.len();
        }
        // Todos los motivos de Kotlin los conoce `rechazo_de_motivo` (o caen, a propósito, en FalloSistema).
        for m in ["sin-servicio", "parada", "pantalla-bloqueada", "pausa-local", "secure-field", "sin-soporte"] {
            assert!(KOTLIN.contains(&format!("\"{m}\"")), "{m}");
            assert_ne!(rechazo_de_motivo(m), Rechazo::FalloSistema, "{m}");
        }
    }

    #[test]
    fn kotlin_la_regla_g_es_siempre_la_de_protegido_y_sale_de_la_lista_de_rust() {
        let f = KOTLIN.find("fun protegida(s: AccessibilityService): Boolean").expect("protegida");
        let cuerpo = &KOTLIN[f..f + 1500];
        assert!(cuerpo.contains("ControlEntradaNativo.reglaG(vs, s.packageName, bloqueada, ControlEntradaNativo.congelado(), false)"));
        assert!(cuerpo.contains("isKeyguardLocked } catch (_: Throwable) { true }"), "bloqueo ilegible = bloqueado");
        assert!(cuerpo.contains("TYPE_ACCESSIBILITY_OVERLAY") && cuerpo.contains("TYPE_APPLICATION"));
        // El alcance de las sesiones remotas (`total`) NUNCA ensancha la puerta propia, y la lista no se escribe a mano.
        assert!(!KOTLIN.contains("alcance") && !KOTLIN.contains("reglaGTotal"));
        let (p, s) = crate::control_entrada_logica::regla_g_listas();
        for x in p.iter().chain(s.iter()) {
            assert!(!KOTLIN.contains(&format!("\"{x}\"")), "«{x}» escrito a mano");
        }
        assert!(KOTLIN.contains("ReglaGLista.PROTEGIDOS") && KOTLIN.contains("ReglaGLista.SISTEMA"));
        // El servicio usa la regla de la puerta propia cuando actúa Astraura (y la de siempre en una sesión remota).
        let v = KOTLIN_ENTRADA.find("private fun ventanaProtegida()").unwrap();
        let primera = &KOTLIN_ENTRADA[v..v + 900];
        assert!(primera.contains("if (EntradaPropia.activa && !ControlNeuronasNativo.mostrando) return EntradaPropia.protegida(this)"));
        assert!(primera.find("EntradaPropia.protegida(this)").unwrap() < primera.find("ControlNeuronasNativo.alcance").unwrap(), "antes que el alcance remoto");
    }

    #[test]
    fn kotlin_cada_paso_vuelve_a_mirar_todo_antes_de_tocar() {
        let f = KOTLIN.find("private fun seguir()").expect("seguir");
        let cuerpo = &KOTLIN[f..f + 1800];
        let m = cuerpo.find("motivoAhora(s)?.let").expect("motivoAhora antes de cada paso");
        for p in ["\"gesto\" ->", "\"nodo\" ->", "\"tecla\" ->", "\"texto\" ->", "\"pausa\" ->"] {
            assert!(cuerpo.find(p).unwrap_or_else(|| panic!("{p}")) > m, "{p} después de mirar");
        }
        let a = KOTLIN.find("private fun motivoAhora(").unwrap();
        let ma = &KOTLIN[a..a + 900];
        for x in ["isKeyguardLocked } catch (_: Throwable) { true }", "ControlNeuronasNativo.mostrando", "ControlEntradaNativo.congelado()", "protegida(s)", "ControlEntradaNativo.ultimoToqueLocal"] {
            assert!(ma.contains(x), "{x}");
        }
        // Las órdenes que se ejecutan sin plan (elemento y abrir) también miran antes.
        for fun in ["private fun elemento(", "private fun abrir("] {
            let i = KOTLIN.find(fun).unwrap();
            assert!(KOTLIN[i..i + 900].contains("motivoAhora(s"), "{fun}");
        }
        // Sin indicador no se actúa.
        assert!(KOTLIN.contains("if (!ponerIndicador(s)) return \"sin-indicador\""));
    }

    #[test]
    fn kotlin_nunca_escribe_ni_toca_el_teclado_con_una_contrasena() {
        // Texto y borrar: el foco se mira en el momento; contraseña (o no se sabe) = no.
        let f = KOTLIN.find("private fun escribir(").expect("escribir");
        let cuerpo = &KOTLIN[f..f + 1400];
        assert!(cuerpo.contains("if (esContrasena(foco)) return \"secure-field\""));
        assert!(cuerpo.find("esContrasena(foco)").unwrap() < cuerpo.find("ACTION_SET_TEXT").unwrap());
        assert!(KOTLIN.contains("fun esContrasena(n: AccessibilityNodeInfo?): Boolean = try { n?.isPassword == true } catch (_: Throwable) { true }"));
        // El tipo de un elemento: igual.
        let e = KOTLIN.find("\"type\" ->").expect("type");
        assert!(KOTLIN[e..e + 400].contains("if (esContrasena(n)) return no(\"secure-field\")"));
        // Toques: ningún punto sobre el teclado en pantalla con una contraseña con foco (la MISMA `tocaTeclado`), antes de encolar y en cada trozo.
        assert!(KOTLIN.contains("ControlEntradaNativo.tocaTeclado(contrasena, teclados, puntos)"));
        let g = KOTLIN.find("private fun gesto(").unwrap();
        let gc = &KOTLIN[g..g + 1800];
        assert!(gc.find("tocaTecladoConContrasena(s, puntos)").unwrap() < gc.find("s.gestoPropio(").unwrap());
        let n = KOTLIN.find("private fun nodo(").unwrap();
        assert!(KOTLIN[n..n + 1400].contains("tocaTecladoConContrasena(s, listOf(floatArrayOf(x, y)))"));
        let b = KOTLIN_ENTRADA.find("private fun bombear()").unwrap();
        assert!(KOTLIN_ENTRADA[b..b + 1500].contains("if (tocaTecladoDeContrasena(actual!!)) { cortar(); return }"));
        // La tabla nunca lee el texto de una contraseña.
        let t = KOTLIN.find("fun nombreDe(").unwrap();
        let tc = &KOTLIN[t..t + 700];
        assert!(tc.contains("if (n.isPassword || n.isEditable)") && tc.find("n.isPassword").unwrap() < tc.find("n.text").unwrap());
        let v = KOTLIN.find("fun valorDe(").unwrap();
        assert!(KOTLIN[v..v + 400].contains("if (esContrasena(n) || !n.isEditable"));
    }

    #[test]
    fn kotlin_ninguna_accion_de_nodo_sin_mirar_el_paquete_del_nodo() {
        // ACTION_CLICK, LONG_CLICK, SCROLL, FOCUS y SET_TEXT: cada sitio que las hace mira antes `nodoProtegido`.
        assert!(KOTLIN.contains("fun nodoProtegido(n: AccessibilityNodeInfo?): Boolean"));
        let np = KOTLIN.find("fun nodoProtegido(").unwrap();
        assert!(KOTLIN[np..np + 400].contains("p == null || p in ReglaGLista.PROTEGIDOS || p == yo"));
        for f in ["private fun nodo(", "private fun escribir(", "private fun elemento("] {
            let i = KOTLIN.find(f).unwrap();
            let c = &KOTLIN[i..];
            let fin = c[1..].find("\n    private fun ").map(|j| j + 1).unwrap_or(c.len());
            let c = &c[..fin];
            let primera_accion = ["performAction("].iter().filter_map(|a| c.find(a)).min().unwrap_or_else(|| panic!("{f} sin acción"));
            assert!(c.find("nodoProtegido(").unwrap() < primera_accion, "{f}: el paquete del nodo se mira antes de actuar");
        }
        // Lo que nunca hace: conceder permisos, encender servicios, tocar ajustes del sistema.
        for x in ["grantRuntimePermission", "pm grant", "appops set", "WRITE_SECURE_SETTINGS", "ENABLED_ACCESSIBILITY_SERVICES", "Settings.Secure.put", "Settings.Global.put", "performClick", "Log."] {
            assert!(!KOTLIN.contains(x), "{x}");
        }
    }

    #[test]
    fn kotlin_toque_fisico_pausa_y_esc_doble_para_como_rust() {
        assert!(KOTLIN.contains(&format!("const val DOBLE_ESC_MS = {DOBLE_ESC_MS}L")));
        // La MISMA cuenta que `DobleEsc::esc`.
        assert!(KOTLIN.contains("val par = ultimoEsc != 0L && ahora - ultimoEsc <= DOBLE_ESC_MS"));
        assert!(KOTLIN.contains("ultimoEsc = if (par) 0L else ahora"));
        let mut d = DobleEsc::default();
        assert!(!d.esc(1_000) && d.esc(1_000 + DOBLE_ESC_MS) && !d.esc(1_700));
        // Teclas físicas: Esc y Atrás (no el Atrás que mandó Astraura); cualquier tecla de la persona pausa.
        let t = KOTLIN.find("fun teclaFisica(ev: KeyEvent)").unwrap();
        let tc = &KOTLIN[t..t + 1300];
        for x in ["KeyEvent.KEYCODE_ESCAPE", "KeyEvent.KEYCODE_BACK", "ahora < teclaPropiaHasta", "ControlEntradaNativo.toqueLocal()", "if (esc && dobleEsc(ahora)) parar(\"esc-doble\")"] {
            assert!(tc.contains(x), "{x}");
        }
        assert!(tc.find("ControlEntradaNativo.toqueLocal()").unwrap() < tc.find("dobleEsc(ahora)").unwrap());
        assert!(KOTLIN_ENTRADA.contains("override fun onKeyEvent(ev: KeyEvent?): Boolean {") && KOTLIN_ENTRADA.contains("EntradaPropia.teclaFisica(ev)"));
        assert!(KOTLIN_ENTRADA.contains("return false // FF1221: nunca se traga una tecla"));
        // Toque físico: la ventana que oye ACTION_OUTSIDE, como la de la sesión remota (lo nuestro, por `esGestoPropio`).
        assert!(KOTLIN.contains("if (ev.actionMasked == MotionEvent.ACTION_OUTSIDE) { if (!ControlEntradaNativo.esGestoPropio()) toqueDeLaPersona() else ControlEntradaNativo.ignorado() }"));
        assert!(KOTLIN.contains("FLAG_WATCH_OUTSIDE_TOUCH"));
        let p = KOTLIN.find("private fun toqueDeLaPersona()").unwrap();
        assert!(KOTLIN[p..p + 500].contains("ControlEntradaNativo.toqueLocal()") && KOTLIN[p..p + 500].contains("ServicioControlEntrada.instancia?.cortar()"));
        // Parada: se queda parada hasta que Rust rearma (la persona vuelve a encender la puerta).
        assert!(KOTLIN.contains("\"propia-rearmar\"") && KOTLIN.contains("parada = true"));
        // Mientras actúa la puerta propia, la cola de gestos pausa con la regla propia (los 3 s y la parada).
        let b = KOTLIN_ENTRADA.find("private fun bombear()").unwrap();
        assert!(KOTLIN_ENTRADA[b..b + 900].contains("if (EntradaPropia.activa && !ControlNeuronasNativo.mostrando) EntradaPropia.enPausa() else"));
        assert!(KOTLIN.contains("fun enPausa(): Boolean = parada || System.currentTimeMillis() - ControlEntradaNativo.ultimoToqueLocal < ControlEntradaNativo.PAUSA_LOCAL_MS"));
    }

    #[test]
    fn kotlin_el_indicador_dice_lo_mismo_que_rust_y_no_tapa_los_toques() {
        assert!(KOTLIN.contains(&format!("const val TEXTO_INDICADOR = \"{TEXTO_INDICADOR}\"")));
        assert!(KOTLIN.contains(&format!("const val INDICADOR_INACTIVO_MS = {}L", INDICADOR_INACTIVO_MS).replace("8000L", "8_000L")));
        assert!(KOTLIN.contains("TYPE_ACCESSIBILITY_OVERLAY") && KOTLIN.contains("FLAG_NOT_TOUCHABLE"), "el cartel no se toca: los toques de Astraura pasan por debajo");
        assert!(KOTLIN.contains("1, 1, WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY"), "el vigía de toques es de 1×1 px");
        // Lo que concede la persona en Ajustes > Accesibilidad dice también lo de la puerta propia y lo de las teclas.
        let x = crate::control_entrada_parche::XML_SERVICIO;
        assert!(x.contains("flagRequestFilterKeyEvents") && x.contains("android:canRequestFilterKeyEvents=\"true\""));
        let t = crate::control_entrada_parche::XML_TEXTOS;
        assert!(t.contains("Astraura") && t.contains("Esc o Atrás dos veces") && t.contains("nunca escribe en un campo de contraseña"));
    }

    #[test]
    fn kotlin_conoce_todos_los_pasos_y_teclas_y_el_parche_lo_instala() {
        for p in PASOS {
            assert!(KOTLIN.contains(&format!("\"{p}\" ->")), "paso {p}");
        }
        for t in TECLAS_ANDROID {
            assert!(KOTLIN.contains(&format!("\"{t}\" ->")), "tecla {t}");
        }
        for t in ["\"propia-estado\"", "\"propia-eventos\"", "\"propia-elemento\"", "\"propia-tabla\"", "\"propia-abrir\"", "\"propia-soltar\"", "\"propia-rearmar\""] {
            assert!(KOTLIN.contains(t), "{t}");
        }
        for c in ["\"enlace\"", "\"paquete\"", "\"nombre\""] {
            assert!(KOTLIN.contains(c), "abrir {c}");
        }
        assert!(KOTLIN.contains("AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER") && KOTLIN.contains("Build.VERSION.SDK_INT >= 30"));
        assert!(KOTLIN.contains(&format!("const val MAX_ELEMENTOS = {MAX_ELEMENTOS}")));
        assert!(KOTLIN.contains("package app.starseed.nativa") && KOTLIN.contains("object EntradaPropia"));
        assert!(KOTLIN_ENTRADA.contains("startsWith(\"propia-\")) EntradaPropia.responder(p, srv)"));
        assert_eq!(crate::control_entrada_parche::KOTLIN_PROPIA, KOTLIN);
        let m = crate::control_entrada_parche::parchear_manifiesto("<manifest>\n    <application>\n    </application>\n</manifest>\n").unwrap();
        assert!(m.contains("<queries>") && m.find("<queries>").unwrap() < m.find("<application>").unwrap(), "las apps del lanzador se ven (Android 11+) para `abrir`");
        assert!(m.contains("android.intent.category.LAUNCHER"));
    }

    /// El cuerpo de una función de Kotlin (desde `fun nombre(` hasta la siguiente `fun ` del mismo nivel o el final).
    fn cuerpo<'a>(fuente: &'a str, firma: &str) -> &'a str {
        let i = fuente.find(firma).unwrap_or_else(|| panic!("no está {firma}"));
        let resto = &fuente[i + firma.len()..];
        let fin = ["\n    fun ", "\n    private fun ", "\n    override fun ", "\n    /**", "\n    // ─"].iter().filter_map(|m| resto.find(m)).min().unwrap_or(resto.len());
        &resto[..fin]
    }

    #[test]
    fn ff1221nr_android_escucha_siempre_que_la_puerta_esta_concedida() {
        // Las teclas físicas cuentan con la puerta concedida, no solo con el cartel a la vista.
        let tecla = cuerpo(KOTLIN, "fun teclaFisica(");
        assert!(tecla.contains("if (!activa && !concedida) return"), "teclaFisica: {tecla}");
        // El vigía de 1×1 vive aparte del cartel: se pone con la puerta concedida y quitar el cartel no lo quita.
        assert!(KOTLIN.contains("@Volatile var concedida = false"));
        assert!(KOTLIN.contains("fun ponerVigia("));
        let quitar = cuerpo(KOTLIN, "private fun quitarIndicador(");
        assert!(!quitar.contains("vigia"), "quitar el cartel deja el vigía: {quitar}");
        let estado = cuerpo(KOTLIN, "private fun estado(");
        assert!(estado.contains("optBoolean(\"concedida\""), "Rust dice en cada estado si la puerta está concedida");
        assert!(KOTLIN.contains("\"propia-puerta\""));
        // El servicio, al volver, pone el vigía si la puerta estaba concedida.
        assert!(KOTLIN_ENTRADA.contains("EntradaPropia.alConectar(this)"));
        // Rust: el estado que pregunta el núcleo con la puerta concedida lo dice; apagar se lo dice a Kotlin.
        let motor = include_str!("control_entrada_propia_android.rs");
        assert!(motor.contains("\"concedida\": true"));
        assert!(motor.contains("pub fn avisar_apagada("));
        let nucleo = include_str!("control_entrada_propia.rs");
        assert!(nucleo.contains("control_entrada_propia_android::avisar_apagada()"));
    }

    #[test]
    fn ff1221nr_la_parada_de_android_queda_en_disco_al_momento() {
        let parar = cuerpo(KOTLIN, "fun parar(");
        assert!(parar.contains("marcarParada(true)"), "parar escribe la marca: {parar}");
        assert!(KOTLIN.contains(&format!("const val ARCHIVO_PARADA = \"{ARCHIVO_PARADA}\"")));
        assert!(KOTLIN.contains("\"propia-rearmar\" -> { marcarParada(false)"));
        // Rust la lee aunque el servicio no conteste.
        assert_eq!(parada_externa(None, false), None);
        assert_eq!(parada_externa(None, true), Some((None, true)), "sin servicio pero con marca: parada");
        assert_eq!(parada_externa(Some((Some(5), false)), true), Some((Some(5), true)));
        assert_eq!(parada_externa(Some((Some(5), false)), false), Some((Some(5), false)));
        let nucleo = include_str!("control_entrada_propia.rs");
        assert!(nucleo.contains("l_android::parada_externa("));
    }

    #[test]
    fn ff1221nr_android_sin_raiz_es_no_se_sabe() {
        // Sin ventana activa legible no se sabe si hay contraseña: null (Rust niega el texto), nunca false.
        let f = cuerpo(KOTLIN, "fun focoEsContrasena(");
        assert!(f.contains("?: return null"), "sin raíz: null: {f}");
        let estado = cuerpo(KOTLIN, "private fun estado(");
        assert!(estado.contains("focoEsContrasena(s) ?: JSONObject.NULL"), "estado: {estado}");
        let teclado = cuerpo(KOTLIN, "private fun tocaTecladoConContrasena(");
        assert!(teclado.contains("focoEsContrasena(s) ?: true"), "{teclado}");
        let remoto = cuerpo(KOTLIN_ENTRADA, "private fun tocaTecladoDeContrasena(");
        assert!(remoto.contains("if (raiz == null) true"), "sin raíz: se supone contraseña: {remoto}");
        assert!(!remoto.contains("rootInActiveWindow?.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)?.isPassword == true"), "{remoto}");
        // Lo propio en Android: cualquier ventana de StarSeed a la vista (Kotlin `propia`); sin leer ventanas, null.
        assert_eq!(propia_de_kotlin(None), None);
        assert_eq!(propia_de_kotlin(Some(&json!({"servicio": true, "propia": false, "protegida": true}))), Some(false));
        assert_eq!(propia_de_kotlin(Some(&json!({"servicio": true, "propia": true}))), Some(true));
        assert_eq!(propia_de_kotlin(Some(&json!({"servicio": true, "propia": null}))), None);
        assert_eq!(propia_de_kotlin(Some(&json!({"servicio": false, "propia": false}))), None);
        let estado = cuerpo(KOTLIN, "private fun estado(");
        assert!(estado.contains("propiaALaVista(s) ?: JSONObject.NULL"));
        let motor = include_str!("control_entrada_propia_android.rs");
        assert!(motor.contains("fn propia_al_frente(") && motor.contains("fn ventana_propia_en("));
    }
}
