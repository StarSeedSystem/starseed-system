//! FF1221 · FFS1221-09/10/11 — Contrato de la PUERTA NATIVA DE ENTRADA PROPIA del control directo (Freefall en StarSeed OS).
//!
//! Hasta ahora la entrada nativa (`control_entrada*.rs`, Kotlin de Android) solo aceptaba SESIONES REMOTAS de otra neurona.
//! El control directo necesita que Astraura actúe sobre ESTA neurona (la propia), con las mismas garantías que Freefall:
//! la compuerta de TypeScript (`src/lib/control-directo/compuerta.ts`) decide primero, y esta capa nativa vuelve a decidir
//! con lo que solo el sistema sabe (pantalla bloqueada, campo de contraseña con el foco, entrada física de la persona).
//!
//! Este archivo es PURO (sin sistema): tipos del sobre que manda TypeScript (`SobreEntradaPropia` de
//! `src/lib/control-directo/ejecutor.ts`), validación, la decisión de seguridad y el `trait` que implementa cada sistema
//! (macOS, Linux X11, Windows, Android). Lo comparten todos los motores para que la regla sea UNA.
//!
//! Reglas pétreas (contrato 1221 §8 y decisión del dueño D6, 21-12):
//! - La puerta propia está APAGADA de fábrica. Solo la enciende la persona en ESTA neurona (ajuste local); ninguna orden
//!   remota, voto ni sincronización de cuenta puede encenderla.
//! - Nunca se escribe texto ni se pulsan teclas de carácter con un campo de contraseña con el foco. Si el sistema no puede
//!   saber si el foco es una contraseña, el texto se niega (ante la duda, se niega).
//! - Con la pantalla bloqueada no pasa nada.
//! - Un toque, clic o tecla FÍSICA de la persona pausa la puerta (`PAUSA_LOCAL_MS`); Esc dos veces la para.
//! - Nunca combinaciones globales peligrosas (bloquear, cerrar sesión, forzar salida, apagar) en modo `fondo`.

use serde::{Deserialize, Serialize};

/// Comando de Tauri (lo nombra `COMANDO_ENTRADA_PROPIA` en ejecutor.ts). Las pruebas comprueban que el núcleo lo registra.
#[cfg(test)]
pub const COMANDO: &str = "control_entrada_propia";
/// Versión del sobre que se acepta.
pub const VERSION_SOBRE: u32 = 1;
/// Pausa tras una entrada física de la persona (igual que la sesión remota de Android, 3 s).
pub const PAUSA_LOCAL_MS: u64 = 3_000;
/// Tope de eventos por sobre (una orden de Freefall nunca llega a tanto; protege de un sobre desbocado).
pub const MAX_EVENTOS: usize = 400;
/// Tope de texto por evento `unicode` (Freefall corta en 2000).
pub const MAX_TEXTO: usize = 2_000;
/// Tope de una pausa `sleep` dentro de un sobre.
pub const MAX_SLEEP_MS: u64 = 5_000;
/// Ventana de dos Esc físicos seguidos que paran la puerta.
pub const DOBLE_ESC_MS: u64 = 600;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Modo {
    /// Sin mover el puntero de la persona: AX/UIA/AT-SPI/Android sobre el elemento cuando se pueda.
    Fondo,
    /// Mueve el puntero y teclea como una persona (necesita `drive_allowed` en la compuerta de TS).
    Conducir,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TipoEvento {
    MouseMove,
    MouseDown,
    MouseUp,
    MouseDrag,
    KeyDown,
    KeyUp,
    Scroll,
    Unicode,
    Sleep,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Boton {
    Left,
    Right,
    Middle,
}

/// `EventoSO` de `src/lib/control-directo/mapeo.ts`: puntos GLOBALES de la pantalla destino.
/// `codigo` es el código virtual de macOS (como Freefall); los demás sistemas traducen por `tecla` (nombre).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Evento {
    pub tipo: TipoEvento,
    #[serde(default)]
    pub x: Option<f64>,
    #[serde(default)]
    pub y: Option<f64>,
    #[serde(default)]
    pub boton: Option<Boton>,
    #[serde(default)]
    pub clic: Option<u32>,
    #[serde(default)]
    pub codigo: Option<u32>,
    #[serde(default)]
    pub tecla: Option<String>,
    #[serde(default)]
    pub banderas: Option<u64>,
    #[serde(default)]
    pub texto: Option<String>,
    #[serde(default)]
    pub dx: Option<f64>,
    #[serde(default)]
    pub dy: Option<f64>,
    #[serde(default)]
    pub ms: Option<u64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AccionElemento {
    Press,
    Focus,
    Type,
    Point,
}

/// Órdenes `#N`: las resuelve la tabla nativa de elementos (AX/UIA/AT-SPI/Android).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Elemento {
    #[serde(default)]
    pub tabla: Option<String>,
    pub n: u32,
    pub accion: AccionElemento,
    #[serde(default)]
    pub texto: Option<String>,
}

/// `SobreEntradaPropia` de ejecutor.ts.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Sobre {
    pub v: u32,
    pub origen: String,
    pub modo: Modo,
    pub linea: String,
    #[serde(default)]
    pub pantalla: Option<i64>,
    #[serde(default)]
    pub eventos: Vec<Evento>,
    #[serde(default)]
    pub elemento: Option<Elemento>,
    #[serde(default)]
    pub abrir: Option<String>,
}

/// Lo que solo el sistema sabe en el momento de actuar. `None` = no se puede saber en este sistema.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct EstadoSistema {
    pub pantalla_bloqueada: Option<bool>,
    pub foco_contrasena: Option<bool>,
    /// ¿Concedió el sistema el permiso que hace falta (Accesibilidad en macOS, servicio de accesibilidad en Android…)?
    pub permiso_sistema: Option<bool>,
    /// `true` en Windows y Linux: la tecla `cmd` del sobre es la tecla Super/Windows (Super+L bloquea la sesión).
    pub cmd_es_super: bool,
}

/// Estado de la puerta en ESTA neurona (lo guarda el núcleo; los motores solo lo leen).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct EstadoPuerta {
    /// Ajuste local de la persona. Apagado de fábrica.
    pub concedida: bool,
    /// Parada por Esc doble o por la persona; hay que volver a encenderla.
    pub parada: bool,
    /// ms desde la última entrada física de la persona (`None` = nunca o no se sabe).
    pub desde_entrada_local_ms: Option<u64>,
}

/// Códigos de rechazo estables (los lee `ejecutor.ts` en `motivo`; `secure_field` lo reconoce `pareceCampoSeguro`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Rechazo {
    SobreInvalido,
    PuertaApagada,
    PuertaParada,
    SinPermisoSistema,
    PantallaBloqueada,
    SecureField,
    PausaLocal,
    ComboProhibido,
    SinSoporte,
    FalloSistema,
    /// (FF1221N1) El elemento `#N` ya no es el que se listó (otro rol, nombre o marco), o la tabla caducó.
    ElementoObsoleto,
}

impl Rechazo {
    pub fn codigo(self) -> &'static str {
        match self {
            Rechazo::SobreInvalido => "sobre_invalido",
            Rechazo::PuertaApagada => "puerta_apagada",
            Rechazo::PuertaParada => "puerta_parada",
            Rechazo::SinPermisoSistema => "sin_permiso_sistema",
            Rechazo::PantallaBloqueada => "pantalla_bloqueada",
            Rechazo::SecureField => "secure_field",
            Rechazo::PausaLocal => "pausa_local",
            Rechazo::ComboProhibido => "combo_prohibido",
            Rechazo::SinSoporte => "sin_soporte",
            Rechazo::FalloSistema => "fallo_sistema",
            Rechazo::ElementoObsoleto => "stale_target",
        }
    }
}

/// Valida forma y topes del sobre (sin mirar el sistema).
pub fn validar(s: &Sobre) -> Result<(), String> {
    if s.v != VERSION_SOBRE {
        return Err(format!("versión {} no soportada", s.v));
    }
    if s.origen != "control-directo" {
        return Err("origen distinto de control-directo".into());
    }
    if s.eventos.len() > MAX_EVENTOS {
        return Err(format!("más de {MAX_EVENTOS} eventos"));
    }
    let acciones = (!s.eventos.is_empty()) as u8 + s.elemento.is_some() as u8 + s.abrir.is_some() as u8;
    if acciones != 1 {
        return Err("el sobre lleva exactamente una cosa: eventos, elemento o abrir".into());
    }
    for e in &s.eventos {
        match e.tipo {
            TipoEvento::MouseMove | TipoEvento::MouseDown | TipoEvento::MouseUp | TipoEvento::MouseDrag => {
                // Sin x/y = en el cursor (lo permite Freefall para clic sin moverse); si vienen, finitos.
                for v in [e.x, e.y].into_iter().flatten() {
                    if !v.is_finite() {
                        return Err("coordenada no finita".into());
                    }
                }
            }
            TipoEvento::KeyDown | TipoEvento::KeyUp => {
                if e.tecla.as_deref().map(str::is_empty).unwrap_or(true) && e.codigo.is_none() {
                    return Err("tecla sin nombre ni código".into());
                }
            }
            TipoEvento::Scroll => {
                for v in [e.dx, e.dy, e.x, e.y].into_iter().flatten() {
                    if !v.is_finite() {
                        return Err("desplazamiento no finito".into());
                    }
                }
            }
            TipoEvento::Unicode => {
                let t = e.texto.as_deref().unwrap_or("");
                if t.is_empty() || t.chars().count() > MAX_TEXTO {
                    return Err("texto vacío o demasiado largo".into());
                }
            }
            TipoEvento::Sleep => {
                if e.ms.unwrap_or(0) > MAX_SLEEP_MS {
                    return Err("pausa demasiado larga".into());
                }
            }
        }
    }
    if let Some(a) = &s.abrir {
        if a.trim().is_empty() || a.len() > 2_048 {
            return Err("abrir vacío o demasiado largo".into());
        }
    }
    Ok(())
}

/// ¿Escribe caracteres este sobre? (texto, `el_type` o teclas de carácter sin modificadores de orden).
pub fn escribe_texto(s: &Sobre) -> bool {
    if let Some(el) = &s.elemento {
        if el.accion == AccionElemento::Type {
            return true;
        }
    }
    s.eventos.iter().any(|e| match e.tipo {
        TipoEvento::Unicode => true,
        TipoEvento::KeyDown => es_tecla_de_caracter(e),
        _ => false,
    })
}

/// Tecla que produce un carácter (letra, número, signo, espacio) sin Cmd/Ctrl/Alt. Las de edición (Return, Tab, flechas,
/// Borrar) no escriben contenido nuevo; Freefall las deja pasar en un campo seguro solo para salir de él.
pub fn es_tecla_de_caracter(e: &Evento) -> bool {
    let t = e.tecla.as_deref().unwrap_or("").to_ascii_lowercase();
    let con_orden = e.banderas.unwrap_or(0) & (MASCARA_CMD | MASCARA_CTRL | MASCARA_ALT) != 0;
    if con_orden {
        return false;
    }
    t.chars().count() == 1 || t == "space"
}

/// Banderas de modificador como CGEventFlags (las que manda `planificarEventos`).
pub const MASCARA_SHIFT: u64 = 0x0002_0000;
pub const MASCARA_CTRL: u64 = 0x0004_0000;
pub const MASCARA_ALT: u64 = 0x0008_0000;
pub const MASCARA_CMD: u64 = 0x0010_0000;

/// Combos globales que el control directo nunca pulsa en `fondo` (FF-SEG-38): bloquear, cerrar sesión, forzar salida.
pub fn combo_prohibido(s: &Sobre, cmd_es_super: bool) -> bool {
    if s.modo != Modo::Fondo {
        return false;
    }
    let mut mods = 0u64;
    let mut teclas: Vec<String> = Vec::new();
    for e in &s.eventos {
        if e.tipo == TipoEvento::KeyDown {
            mods |= e.banderas.unwrap_or(0);
            teclas.push(e.tecla.as_deref().unwrap_or("").to_ascii_lowercase());
        }
    }
    let cmd = mods & MASCARA_CMD != 0;
    let ctrl = mods & MASCARA_CTRL != 0;
    let alt = mods & MASCARA_ALT != 0;
    let shift = mods & MASCARA_SHIFT != 0;
    let tiene = |n: &str| teclas.iter().any(|t| t == n);
    (cmd && ctrl && tiene("q")) // macOS: bloquear pantalla
        || (cmd && shift && tiene("q")) // macOS: cerrar sesión
        || (cmd && alt && tiene("escape")) // macOS: forzar salida
        || (ctrl && alt && (tiene("delete") || tiene("forwarddelete"))) // Windows/Linux: pantalla de seguridad
        || (cmd_es_super && cmd && tiene("l")) // Windows/GNOME: Super+L bloquea
        || (cmd_es_super && ctrl && alt && tiene("l")) // varios escritorios Linux: Ctrl+Alt+L bloquea
        || teclas.iter().any(|t| t == "power" || t == "lock")
}

/// LA decisión de seguridad de la capa nativa. La comparten todos los motores; ninguno decide por su cuenta.
pub fn decidir(s: &Sobre, puerta: &EstadoPuerta, sis: &EstadoSistema) -> Result<(), Rechazo> {
    if validar(s).is_err() {
        return Err(Rechazo::SobreInvalido);
    }
    if !puerta.concedida {
        return Err(Rechazo::PuertaApagada);
    }
    if puerta.parada {
        return Err(Rechazo::PuertaParada);
    }
    if sis.permiso_sistema == Some(false) {
        return Err(Rechazo::SinPermisoSistema);
    }
    // Ante la duda, se niega: un bloqueo que no se puede leer cuenta como bloqueado.
    if sis.pantalla_bloqueada != Some(false) {
        return Err(Rechazo::PantallaBloqueada);
    }
    if let Some(ms) = puerta.desde_entrada_local_ms {
        if ms < PAUSA_LOCAL_MS {
            return Err(Rechazo::PausaLocal);
        }
    }
    if escribe_texto(s) && sis.foco_contrasena != Some(false) {
        return Err(Rechazo::SecureField);
    }
    if combo_prohibido(s, sis.cmd_es_super) {
        return Err(Rechazo::ComboProhibido);
    }
    Ok(())
}

/// Detector de Esc doble FÍSICO (lo alimenta el vigía de cada sistema con sus marcas de tiempo en ms).
#[derive(Debug, Default, Clone, Copy)]
pub struct DobleEsc {
    ultimo: Option<u64>,
}

impl DobleEsc {
    /// Devuelve `true` cuando este Esc es el segundo dentro de `DOBLE_ESC_MS`.
    pub fn esc(&mut self, ahora_ms: u64) -> bool {
        let par = matches!(self.ultimo, Some(t) if ahora_ms.saturating_sub(t) <= DOBLE_ESC_MS);
        self.ultimo = if par { None } else { Some(ahora_ms) };
        par
    }
}

/// Lo que devuelve un motor al actuar (va a `observado` de TS: solo texto corto, nunca contenido de pantalla).
pub type Observado = Vec<(String, String)>;

/// (FF1221N1) Una fila de la tabla nativa de elementos (`#N`) de la app al frente. Puntos GLOBALES de la pantalla.
/// `valor` NUNCA va con un campo seguro (`fila_publica` lo quita aunque un motor se equivoque).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct FilaElemento {
    pub n: u32,
    /// Rol del sistema (`AXButton`, `push button`, `Button`…).
    pub rol: String,
    /// Título, etiqueta, marcador o ayuda: cómo se llama.
    pub nombre: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub habilitado: bool,
    /// `menu` | `popover` | `sheet` | `dialog` cuando vive en una capa abierta.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub capa: Option<String>,
    /// Campo de contraseña (o el sistema no puede decir que no lo es).
    pub seguro: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub valor: Option<String>,
}

/// La tabla que devuelve `control_tabla_elementos_propia`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TablaNativa {
    /// Id de la tabla («p1», «p2»…): `Elemento.tabla` la nombra para que un `#N` viejo no caiga en otro elemento.
    pub tabla: String,
    /// La app al frente (paquete o nombre) si se sabe.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub app: Option<String>,
    pub filas: Vec<FilaElemento>,
    /// Había más de `MAX_FILAS` y se cortó.
    pub recortada: bool,
    /// (FF1221NI) `None` = puntos o píxeles GLOBALES de la pantalla (lo normal). `Some("ventana")` = el sistema solo da
    /// rectángulos relativos a la ventana (Linux en Wayland): no se pueden pasar a la pantalla, y TS no debe fingirlo
    /// (las filas valen para `#N` por accesibilidad, sin posición).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub coordenadas: Option<&'static str>,
}

/// Tope de filas de una tabla nativa (como `MAX_ELEMENTOS` de tabla-elementos.ts y `ElementTable` de Freefall).
pub const MAX_FILAS: usize = 150;
/// Tope del texto de un nombre o valor en la tabla.
pub const MAX_NOMBRE: usize = 120;

/// La fila tal como sale hacia TypeScript: sin valor si es segura, nombre y valor recortados.
pub fn fila_publica(mut f: FilaElemento) -> FilaElemento {
    if f.seguro {
        f.valor = None;
    }
    f.nombre = f.nombre.chars().take(MAX_NOMBRE).collect();
    f.valor = f.valor.map(|v| v.chars().take(MAX_NOMBRE).collect());
    f
}

/// ¿Se puede LEER la tabla de elementos? Leer la interfaz de otras apps también es delicado: hace falta la puerta
/// concedida y sin parar, el permiso del sistema (si se sabe que falta, no) y la pantalla sin bloquear (ante la duda, no).
pub fn puede_leer_tabla(puerta: &EstadoPuerta, sis: &EstadoSistema) -> Result<(), Rechazo> {
    if !puerta.concedida {
        return Err(Rechazo::PuertaApagada);
    }
    if puerta.parada {
        return Err(Rechazo::PuertaParada);
    }
    if sis.permiso_sistema == Some(false) {
        return Err(Rechazo::SinPermisoSistema);
    }
    if sis.pantalla_bloqueada != Some(false) {
        return Err(Rechazo::PantallaBloqueada);
    }
    Ok(())
}

/// Lo que implementa cada sistema. El núcleo (`control_entrada_propia.rs`) llama a `estado()`, luego a `decidir`, y solo
/// si pasa, a `eventos` / `elemento` / `abrir`. Un motor NUNCA se salta `decidir`.
pub trait MotorEntradaPropia: Send + Sync {
    /// Nombre corto del motor (`macos-cgevent`, `linux-xtest`, `windows-sendinput`, `android-accesibilidad`).
    fn nombre(&self) -> &'static str;
    /// Lo que solo el sistema sabe AHORA (bloqueo, contraseña con foco, permiso).
    fn estado(&self) -> EstadoSistema;
    /// Inyecta los eventos en orden. `modo == Fondo` no debe mover el puntero de la persona si el sistema lo permite;
    /// si no puede, devuelve `Err(Rechazo::SinSoporte)` en vez de moverlo.
    fn eventos(&self, eventos: &[Evento], modo: Modo) -> Result<Observado, Rechazo>;
    /// Acción sobre el elemento `n` de la última tabla nativa.
    fn elemento(&self, el: &Elemento, modo: Modo) -> Result<Observado, Rechazo>;
    /// Abre una app, carpeta o enlace con el sistema.
    fn abrir(&self, que: &str) -> Result<Observado, Rechazo>;
    /// Suelta teclas y botones mantenidos (`release all`, también al parar).
    fn soltar_todo(&self);
    /// (FF1221N1) La tabla nativa de elementos de la app al frente (`#N`). Por defecto, sin soporte: un motor que no la
    /// tiene lo dice en vez de inventarla. El núcleo pasa cada fila por `fila_publica`.
    fn tabla(&self) -> Result<TablaNativa, Rechazo> {
        Err(Rechazo::SinSoporte)
    }
    /// (FF1221NI) Por qué fue el ÚLTIMO rechazo del propio motor (una línea, nunca contenido de pantalla), si lo sabe.
    /// El núcleo lo añade como `detalle` a la respuesta de un rechazo del motor (nunca a uno de `decidir`).
    fn nota(&self) -> Option<String> {
        None
    }
}

/// Tope de caracteres de un `detalle`.
pub const MAX_DETALLE: usize = 100;

/// (FF1221NI) La nota de un motor tal como sale hacia TypeScript: la primera línea, sin caracteres de control, recortada.
pub fn detalle(nota: &str) -> Option<String> {
    let d: String = nota.trim().lines().next().unwrap_or("").chars().filter(|c| !c.is_control()).take(MAX_DETALLE).collect();
    let d = d.trim().to_string();
    (!d.is_empty()).then_some(d)
}

/// Un motor que no hace nada (sistemas sin puerta todavía y pruebas): siempre `SinSoporte`, nunca «ejecutado».
#[cfg(any(test, not(any(target_os = "macos", target_os = "linux", target_os = "windows", target_os = "android"))))]
pub struct MotorSinSoporte;

#[cfg(any(test, not(any(target_os = "macos", target_os = "linux", target_os = "windows", target_os = "android"))))]
impl MotorEntradaPropia for MotorSinSoporte {
    fn nombre(&self) -> &'static str {
        "sin-soporte"
    }
    fn estado(&self) -> EstadoSistema {
        EstadoSistema::default()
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
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn sobre(eventos: Vec<Evento>) -> Sobre {
        Sobre { v: 1, origen: "control-directo".into(), modo: Modo::Conducir, linea: "x".into(), pantalla: None, eventos, elemento: None, abrir: None }
    }
    fn ev(tipo: TipoEvento) -> Evento {
        Evento { tipo, x: Some(10.0), y: Some(10.0), boton: None, clic: None, codigo: None, tecla: None, banderas: None, texto: None, dx: None, dy: None, ms: None }
    }
    fn texto(t: &str) -> Evento {
        Evento { texto: Some(t.into()), x: None, y: None, ..ev(TipoEvento::Unicode) }
    }
    fn tecla(n: &str, banderas: u64) -> Evento {
        Evento { tecla: Some(n.into()), banderas: Some(banderas), x: None, y: None, ..ev(TipoEvento::KeyDown) }
    }
    const ABIERTA: EstadoPuerta = EstadoPuerta { concedida: true, parada: false, desde_entrada_local_ms: None };
    const LIBRE: EstadoSistema = EstadoSistema { pantalla_bloqueada: Some(false), foco_contrasena: Some(false), permiso_sistema: Some(true), cmd_es_super: false };

    #[test]
    fn el_sobre_de_typescript_se_lee_tal_cual() {
        let j = r#"{"v":1,"origen":"control-directo","modo":"fondo","linea":"click 500 500","pantalla":null,
            "eventos":[{"tipo":"mouse_move","x":640.5,"y":360},{"tipo":"mouse_down","x":640.5,"y":360,"boton":"left","clic":1},
            {"tipo":"mouse_up","x":640.5,"y":360,"boton":"left","clic":1}]}"#;
        let s: Sobre = serde_json::from_str(j).unwrap();
        assert_eq!(s.modo, Modo::Fondo);
        assert_eq!(s.eventos.len(), 3);
        assert_eq!(s.eventos[1].boton, Some(Boton::Left));
        assert!(validar(&s).is_ok());
        let el: Sobre = serde_json::from_str(r##"{"v":1,"origen":"control-directo","modo":"fondo","linea":"#3 press","eventos":[],"elemento":{"tabla":"t1","n":3,"accion":"press"}}"##).unwrap();
        assert!(validar(&el).is_ok());
    }

    #[test]
    fn la_puerta_esta_apagada_de_fabrica_y_nada_pasa() {
        let s = sobre(vec![ev(TipoEvento::MouseMove)]);
        assert_eq!(decidir(&s, &EstadoPuerta::default(), &LIBRE), Err(Rechazo::PuertaApagada));
        assert_eq!(decidir(&s, &ABIERTA, &LIBRE), Ok(()));
        assert_eq!(decidir(&s, &EstadoPuerta { parada: true, ..ABIERTA }, &LIBRE), Err(Rechazo::PuertaParada));
    }

    #[test]
    fn ante_la_duda_se_niega_bloqueo_y_contrasena() {
        let clic = sobre(vec![ev(TipoEvento::MouseMove)]);
        let escribe = sobre(vec![texto("hola")]);
        assert_eq!(decidir(&clic, &ABIERTA, &EstadoSistema { pantalla_bloqueada: None, ..LIBRE }), Err(Rechazo::PantallaBloqueada));
        assert_eq!(decidir(&clic, &ABIERTA, &EstadoSistema { pantalla_bloqueada: Some(true), ..LIBRE }), Err(Rechazo::PantallaBloqueada));
        // Clic con contraseña con foco: pasa (para poder salir del campo). Texto: nunca, tampoco sin saber.
        assert_eq!(decidir(&clic, &ABIERTA, &EstadoSistema { foco_contrasena: Some(true), ..LIBRE }), Ok(()));
        assert_eq!(decidir(&escribe, &ABIERTA, &EstadoSistema { foco_contrasena: Some(true), ..LIBRE }), Err(Rechazo::SecureField));
        assert_eq!(decidir(&escribe, &ABIERTA, &EstadoSistema { foco_contrasena: None, ..LIBRE }), Err(Rechazo::SecureField));
        assert_eq!(Rechazo::SecureField.codigo(), "secure_field");
    }

    #[test]
    fn teclas_de_caracter_cuentan_como_texto_pero_los_atajos_y_la_edicion_no() {
        assert!(escribe_texto(&sobre(vec![tecla("a", 0)])));
        assert!(escribe_texto(&sobre(vec![tecla("space", MASCARA_SHIFT)])));
        assert!(!escribe_texto(&sobre(vec![tecla("c", MASCARA_CMD)])));
        assert!(!escribe_texto(&sobre(vec![tecla("return", 0)])));
        assert!(!escribe_texto(&sobre(vec![tecla("tab", 0)])));
        let mut el = sobre(vec![]);
        el.elemento = Some(Elemento { tabla: None, n: 2, accion: AccionElemento::Type, texto: Some("x".into()) });
        assert!(escribe_texto(&el));
    }

    #[test]
    fn la_entrada_fisica_pausa_y_el_permiso_del_sistema_manda() {
        let s = sobre(vec![ev(TipoEvento::MouseMove)]);
        assert_eq!(decidir(&s, &EstadoPuerta { desde_entrada_local_ms: Some(1_000), ..ABIERTA }, &LIBRE), Err(Rechazo::PausaLocal));
        assert_eq!(decidir(&s, &EstadoPuerta { desde_entrada_local_ms: Some(3_000), ..ABIERTA }, &LIBRE), Ok(()));
        assert_eq!(decidir(&s, &ABIERTA, &EstadoSistema { permiso_sistema: Some(false), ..LIBRE }), Err(Rechazo::SinPermisoSistema));
    }

    #[test]
    fn combos_globales_prohibidos_en_fondo() {
        let mut s = sobre(vec![tecla("q", MASCARA_CMD | MASCARA_CTRL)]);
        s.modo = Modo::Fondo;
        assert_eq!(decidir(&s, &ABIERTA, &LIBRE), Err(Rechazo::ComboProhibido));
        let mut s2 = sobre(vec![tecla("escape", MASCARA_CMD | MASCARA_ALT)]);
        s2.modo = Modo::Fondo;
        assert!(combo_prohibido(&s2, false));
        let mut s3 = sobre(vec![tecla("delete", MASCARA_CTRL | MASCARA_ALT)]);
        s3.modo = Modo::Fondo;
        assert!(combo_prohibido(&s3, true));
        let mut s4 = sobre(vec![tecla("c", MASCARA_CMD)]);
        s4.modo = Modo::Fondo;
        assert!(!combo_prohibido(&s4, false));
        // Cmd+L es la barra de direcciones en macOS; Super+L bloquea en Windows y GNOME.
        let mut l = sobre(vec![tecla("l", MASCARA_CMD)]);
        l.modo = Modo::Fondo;
        assert!(!combo_prohibido(&l, false));
        assert!(combo_prohibido(&l, true));
        l.modo = Modo::Conducir;
        assert!(!combo_prohibido(&l, true), "en conducir manda la compuerta de TS y la persona");
    }

    #[test]
    fn validacion_de_topes_y_de_una_sola_cosa() {
        assert!(validar(&sobre(vec![])).is_err(), "nada que hacer");
        let mut dos = sobre(vec![ev(TipoEvento::MouseMove)]);
        dos.abrir = Some("Safari".into());
        assert!(validar(&dos).is_err());
        assert!(validar(&sobre(vec![texto(&"a".repeat(MAX_TEXTO + 1))])).is_err());
        assert!(validar(&sobre(vec![Evento { ms: Some(MAX_SLEEP_MS + 1), ..ev(TipoEvento::Sleep) }])).is_err());
        assert!(validar(&sobre(vec![Evento { x: Some(f64::NAN), ..ev(TipoEvento::MouseMove) }])).is_err());
        let mut v2 = sobre(vec![ev(TipoEvento::MouseMove)]);
        v2.v = 2;
        assert!(validar(&v2).is_err());
        let mut otro = sobre(vec![ev(TipoEvento::MouseMove)]);
        otro.origen = "remoto".into();
        assert!(validar(&otro).is_err());
    }

    #[test]
    fn doble_esc_fisico_para() {
        let mut d = DobleEsc::default();
        assert!(!d.esc(1_000));
        assert!(d.esc(1_400));
        assert!(!d.esc(1_500), "tras parar, el contador empieza de cero");
        assert!(!d.esc(3_000));
    }

    #[test]
    fn el_motor_sin_soporte_nunca_dice_ejecutado() {
        let m = MotorSinSoporte;
        assert_eq!(m.eventos(&[], Modo::Fondo), Err(Rechazo::SinSoporte));
        assert_eq!(m.abrir("x"), Err(Rechazo::SinSoporte));
        assert_eq!(m.tabla(), Err(Rechazo::SinSoporte), "sin tabla nativa: se dice, no se inventa");
        assert_eq!(m.nota(), None, "sin motor, sin nota");
    }

    #[test]
    fn ff1221ni_el_detalle_es_una_linea_corta_sin_controles() {
        assert_eq!(detalle("stale_target: label changed").as_deref(), Some("stale_target: label changed"));
        assert_eq!(detalle("  wayland: sin inyección  \nsegunda línea").as_deref(), Some("wayland: sin inyección"));
        assert_eq!(detalle("a\u{7}b").as_deref(), Some("ab"));
        assert_eq!(detalle(&"x".repeat(500)).map(|d| d.chars().count()), Some(MAX_DETALLE));
        assert_eq!(detalle(""), None);
        assert_eq!(detalle("  \n"), None);
    }

    fn fila(seguro: bool) -> FilaElemento {
        FilaElemento { n: 1, rol: "AXTextField".into(), nombre: "Nombre".into(), x: 0.0, y: 0.0, w: 10.0, h: 10.0, habilitado: true, capa: None, seguro, valor: Some("secreto".into()) }
    }

    #[test]
    fn la_fila_publica_nunca_lleva_el_valor_de_un_campo_seguro() {
        assert_eq!(fila_publica(fila(true)).valor, None);
        assert_eq!(fila_publica(fila(false)).valor.as_deref(), Some("secreto"));
        let mut larga = fila(false);
        larga.nombre = "n".repeat(MAX_NOMBRE + 30);
        assert_eq!(fila_publica(larga).nombre.chars().count(), MAX_NOMBRE);
        let j = serde_json::to_string(&fila_publica(fila(true))).unwrap();
        assert!(!j.contains("secreto") && !j.contains("valor"), "{j}");
    }

    #[test]
    fn leer_la_tabla_pide_puerta_permiso_y_pantalla_libre() {
        assert_eq!(puede_leer_tabla(&ABIERTA, &LIBRE), Ok(()));
        assert_eq!(puede_leer_tabla(&EstadoPuerta::default(), &LIBRE), Err(Rechazo::PuertaApagada));
        assert_eq!(puede_leer_tabla(&EstadoPuerta { parada: true, ..ABIERTA }, &LIBRE), Err(Rechazo::PuertaParada));
        assert_eq!(puede_leer_tabla(&ABIERTA, &EstadoSistema { permiso_sistema: Some(false), ..LIBRE }), Err(Rechazo::SinPermisoSistema));
        assert_eq!(puede_leer_tabla(&ABIERTA, &EstadoSistema { pantalla_bloqueada: None, ..LIBRE }), Err(Rechazo::PantallaBloqueada));
        assert_eq!(Rechazo::ElementoObsoleto.codigo(), "stale_target");
    }
}
