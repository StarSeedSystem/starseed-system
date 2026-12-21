//! FF1221N · FFS1221-09 (Linux) — Lógica PURA del motor de la puerta propia del control directo en Linux.
//!
//! Sin X11, sin D-Bus, sin enigo y sin reloj: se prueba en cualquier sistema. Lo que toca el sistema vive en
//! `control_entrada_propia_linux.rs`. Aquí se decide:
//!   · nombre de tecla del sobre (`gramatica-teclas.ts`) → keysym de X11 (`codigo` es un código de macOS: no se usa);
//!   · eventos del sobre → acciones de XTest, y qué NO se puede hacer en `fondo` (nada que mueva o use el puntero);
//!   · X11 o Wayland: qué vía hay y qué se le dice a la persona cuando no la hay (Wayland = sin soporte, sin trucos);
//!   · AT-SPI: roles y estados (contraseña, editable, accionable, capa), si el foco es una contraseña, la tabla de
//!     elementos (orden, tope de 150, valores que NUNCA se leen) y si un elemento sigue siendo el mismo;
//!   · `abrir`: qué cadenas se aceptan (enlace, ruta absoluta, app) sin pasar nunca por una shell;
//!   · el bloqueo de pantalla con tres valores (sí, no, no se sabe), que es lo que pide `decidir`.

// La usa el motor de Linux; en el resto solo se prueba. Mientras el núcleo no llame a `motor()` (integración de
// FFS1221-09) también parece muerta en Linux: quitar `not(test)` al integrar y dejar solo `not(target_os = "linux")`.

use crate::control_entrada_macos_logica::{partir_texto, ParteTexto};
use crate::control_entrada_propia_logica::{AccionElemento, Boton, Evento, FilaElemento, Modo, Rechazo, TablaNativa, TipoEvento};
use crate::control_escritorio_linux_logica as ll;
use serde::Serialize;

/// Nombre del motor (`MotorEntradaPropia::nombre`).
pub const NOMBRE_MOTOR: &str = "linux-xtest";

// ─────────────────────────── Teclas: nombre → keysym ───────────────────────────

/// Keysym de X11 (`X11/keysymdef.h` y `XF86keysym.h`) del nombre canónico de `gramatica-teclas.ts`. `None` = no existe en X11
/// (p. ej. `fn`, que el servidor X nunca ve): el motor lo dice como `sin_soporte`, no lo inventa.
pub fn keysym_de(tecla: &str) -> Option<u32> {
    let t = tecla.to_ascii_lowercase();
    let mut cs = t.chars();
    if let (Some(c), None) = (cs.next(), cs.clone().next()) {
        // Letras, dígitos y signos ASCII imprimibles: en X11 su keysym es su propio código (Latin-1).
        if c.is_ascii_graphic() {
            return Some(c as u32);
        }
        return None;
    }
    Some(match t.as_str() {
        "space" => 0x0020,
        "return" => 0xff0d,
        "tab" => 0xff09,
        "delete" => 0xff08, // retroceso (en el Mac «delete» borra hacia atrás)
        "forwarddelete" => 0xffff,
        "escape" => 0xff1b,
        "home" => 0xff50,
        "left" => 0xff51,
        "up" => 0xff52,
        "right" => 0xff53,
        "down" => 0xff54,
        "pageup" => 0xff55,
        "pagedown" => 0xff56,
        "end" => 0xff57,
        "help" => 0xff6a,
        "capslock" => 0xffe5,
        "shift" => 0xffe1,
        "rightshift" => 0xffe2,
        "control" => 0xffe3,
        "rightcontrol" => 0xffe4,
        "option" => 0xffe9,      // Alt_L
        "rightoption" => 0xffea, // Alt_R
        "cmd" => 0xffeb,         // Super_L (cmd_es_super)
        "rightcmd" => 0xffec,    // Super_R
        "volumeup" => 0x1008_ff13,
        "volumedown" => 0x1008_ff11,
        "mute" => 0x1008_ff12,
        f if f.starts_with('f') => {
            let n: u32 = f[1..].parse().ok()?;
            if (1..=12).contains(&n) {
                0xffbe + n - 1
            } else {
                return None;
            }
        }
        _ => return None,
    })
}

/// (FF1221NR) ¿Pone un carácter este keysym? Latin-1 imprimible (incluido el espacio) y los keysym Unicode.
pub fn keysym_escribe(ks: u32) -> bool {
    (0x20..=0x7e).contains(&ks) || (0xa0..=0xff).contains(&ks) || (0x0100_0000..0x1100_0000).contains(&ks)
}

/// (FF1221NR) `MotorEntradaPropia::tecla_escribe` en X11: sobre el keysym RESUELTO del nombre (lo que de verdad se inyecta).
/// Un nombre sin keysym escribe (ante la duda, sí: el motor tampoco lo inyectaría). Ctrl/Super+V pega.
pub fn tecla_escribe(e: &Evento) -> bool {
    match e.tecla.as_deref().and_then(keysym_de) {
        None => true,
        Some(ks) => crate::control_entrada_propia_logica::escribe_con_banderas(e.banderas.unwrap_or(0), keysym_escribe(ks), ks == 0x76 || ks == 0x56),
    }
}

// ─────────────────────────── Eventos → acciones de XTest ───────────────────────────

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BotonX {
    Izquierdo,
    Derecho,
    Central,
}

/// Lo que el motor de X11 hace, en orden. Ninguna acción lleva contenido de pantalla.
#[derive(Debug, Clone, PartialEq)]
pub enum AccionX {
    Mover(i32, i32),
    Boton(BotonX, bool),
    /// Líneas en el sentido de enigo: `v` positivo = hacia abajo, `h` positivo = hacia la derecha.
    Rueda { v: i32, h: i32 },
    Tecla(u32, bool),
    Texto(ParteTexto),
    Pausa(u64),
}

/// Por qué no se puede planificar un sobre (todos salen como `sin_soporte`; el texto va a `ultima_nota`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FaltaPlan {
    /// `fondo` no mueve ni usa el puntero de la persona: en X11 no hay forma de hacer clic o rueda sin él.
    PunteroEnFondo,
    /// Tecla sin keysym en X11 (p. ej. `fn`) o sin nombre.
    TeclaDesconocida(String),
}

impl FaltaPlan {
    pub fn nota(&self) -> String {
        match self {
            FaltaPlan::PunteroEnFondo => "fondo-sin-puntero: en Linux el modo fondo no mueve ni usa el puntero; usa #N (AT-SPI) o el modo conducir".into(),
            FaltaPlan::TeclaDesconocida(t) => format!("tecla-desconocida: «{}» no existe en X11", t.chars().take(24).collect::<String>()),
        }
    }
}

fn redondo(v: f64) -> i32 {
    v.round().clamp(i32::MIN as f64, i32::MAX as f64) as i32
}

fn boton_x(b: Option<Boton>) -> BotonX {
    match b.unwrap_or(Boton::Left) {
        Boton::Left => BotonX::Izquierdo,
        Boton::Right => BotonX::Derecho,
        Boton::Middle => BotonX::Central,
    }
}

fn mover_si_hay(e: &Evento, fuera: &mut Vec<AccionX>) {
    if let (Some(x), Some(y)) = (e.x, e.y) {
        fuera.push(AccionX::Mover(redondo(x), redondo(y)));
    }
}

/// ¿Usa este evento el puntero? (todo lo de ratón y la rueda, que en X11 va donde esté el puntero).
pub fn usa_puntero(e: &Evento) -> bool {
    matches!(e.tipo, TipoEvento::MouseMove | TipoEvento::MouseDown | TipoEvento::MouseUp | TipoEvento::MouseDrag | TipoEvento::Scroll)
}

/// Eventos del sobre (puntos GLOBALES = píxeles de la raíz de X11) → acciones de XTest. Se planifica TODO antes de tocar
/// nada: si algo no se puede, no se hace nada (nunca medio sobre).
pub fn planificar(eventos: &[Evento], modo: Modo) -> Result<Vec<AccionX>, FaltaPlan> {
    if modo == Modo::Fondo && eventos.iter().any(usa_puntero) {
        return Err(FaltaPlan::PunteroEnFondo);
    }
    let mut fuera = Vec::new();
    for e in eventos {
        match e.tipo {
            TipoEvento::MouseMove | TipoEvento::MouseDrag => mover_si_hay(e, &mut fuera),
            TipoEvento::MouseDown | TipoEvento::MouseUp => {
                mover_si_hay(e, &mut fuera);
                fuera.push(AccionX::Boton(boton_x(e.boton), e.tipo == TipoEvento::MouseDown));
            }
            TipoEvento::Scroll => {
                mover_si_hay(e, &mut fuera);
                // `planificarEventos` manda líneas de CGEvent (negativo = hacia abajo / hacia la derecha); enigo, al revés.
                let v = -redondo(e.dy.unwrap_or(0.0));
                let h = -redondo(e.dx.unwrap_or(0.0));
                if v != 0 || h != 0 {
                    fuera.push(AccionX::Rueda { v, h });
                }
            }
            TipoEvento::KeyDown | TipoEvento::KeyUp => {
                let nombre = e.tecla.clone().unwrap_or_default();
                let ks = keysym_de(&nombre).ok_or_else(|| FaltaPlan::TeclaDesconocida(nombre.clone()))?;
                fuera.push(AccionX::Tecla(ks, e.tipo == TipoEvento::KeyDown));
            }
            TipoEvento::Unicode => {
                for p in partir_texto(e.texto.as_deref().unwrap_or("")) {
                    fuera.push(AccionX::Texto(p));
                }
            }
            TipoEvento::Sleep => fuera.push(AccionX::Pausa(e.ms.unwrap_or(0))),
        }
    }
    Ok(fuera)
}

/// Lo que queda pulsado tras unas acciones (para soltarlo si algo falla a medias o al parar).
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct Pulsado {
    pub teclas: Vec<u32>,
    pub botones: Vec<BotonX>,
}

impl Pulsado {
    pub fn anotar(&mut self, a: &AccionX) {
        match a {
            AccionX::Tecla(k, true) if !self.teclas.contains(k) => self.teclas.push(*k),
            AccionX::Tecla(k, false) => self.teclas.retain(|t| t != k),
            AccionX::Boton(b, true) if !self.botones.contains(b) => self.botones.push(*b),
            AccionX::Boton(b, false) => self.botones.retain(|t| t != b),
            _ => {}
        }
    }
    /// Acciones que lo sueltan todo (teclas en orden inverso, luego botones) y lo olvida.
    pub fn soltar(&mut self) -> Vec<AccionX> {
        let mut v: Vec<AccionX> = self.teclas.drain(..).rev().map(|k| AccionX::Tecla(k, false)).collect();
        v.extend(self.botones.drain(..).map(|b| AccionX::Boton(b, false)));
        v
    }
}

// ─────────────────────────── X11 o Wayland ───────────────────────────

/// Texto honrado para la persona (va a `ultima_nota` y al registro) de lo que falta para inyectar eventos crudos.
pub fn explicacion_falta(falta: &str) -> &'static str {
    match falta {
        f if f == ll::FALTA_WAYLAND => {
            "wayland: en una sesión Wayland no se inyectan clics ni teclas en silencio. Funcionan #N (AT-SPI) y abrir; \
             para conducir, inicia la sesión en X11 (Xorg)"
        }
        f if f == ll::FALTA_ENTRADA => "entrada-x11: el servidor X no tiene la extensión XTEST",
        _ => "sin-pantalla-x11: no hay sesión gráfica a la que conectarse",
    }
}

/// ¿Hay vía para eventos crudos? Reutiliza la regla de las sesiones remotas (`falta_entrada`): SOLO X11 con XTEST.
///
/// Decisión (FFS1221-09): en Wayland NO se usa el portal `org.freedesktop.portal.RemoteDesktop`. El portal pide su propio
/// diálogo al empezar cada sesión, el puntero ABSOLUTO exige además un flujo de ScreenCast (PipeWire) para tener el
/// identificador de la pantalla, y sus respuestas llegan por señales asíncronas. Hacerlo a medias daría «ejecutado» sin
/// efecto real (regla 5). Se contesta `sin_soporte` con una explicación clara; AT-SPI (#N) y `abrir` sí funcionan en Wayland.
pub fn via_eventos(g: ll::Grafica, conecta_x11: bool, xtest: bool) -> Result<(), &'static str> {
    match ll::falta_entrada(g, conecta_x11, xtest) {
        None => Ok(()),
        Some(f) => Err(f),
    }
}

// ─────────────────────────── Bloqueo con tres valores ───────────────────────────

/// Une las fuentes (logind `LockedHint`, salvapantallas): bloqueada si CUALQUIERA lo dice; no bloqueada si alguna dice
/// que no y ninguna que sí; `None` si ninguna sabe (y entonces `decidir` niega: ante la duda, no).
pub fn bloqueo_de_fuentes(fuentes: &[Option<bool>]) -> Option<bool> {
    if ll::bloqueada_de(fuentes) {
        Some(true)
    } else if ll::bloqueo_conocido(fuentes) {
        Some(false)
    } else {
        None
    }
}

// ─────────────────────────── AT-SPI: roles y estados ───────────────────────────

/// Roles de AT-SPI que se usan (`AtspiRole` de `atspi-constants.h`).
pub mod rol {
    pub const ALERT: u32 = 2;
    pub const CHECK_BOX: u32 = 7;
    pub const CHECK_MENU_ITEM: u32 = 8;
    pub const COMBO_BOX: u32 = 11;
    pub const DIALOG: u32 = 16;
    pub const FILE_CHOOSER: u32 = 19;
    #[cfg(test)]
    pub const FRAME: u32 = 23;
    pub const LABEL: u32 = 29;
    pub const LIST_ITEM: u32 = 32;
    pub const MENU: u32 = 33;
    #[cfg(test)]
    pub const MENU_BAR: u32 = 34;
    pub const MENU_ITEM: u32 = 35;
    pub const PAGE_TAB: u32 = 37;
    pub const PASSWORD_TEXT: u32 = 40;
    pub const POPUP_MENU: u32 = 41;
    pub const PUSH_BUTTON: u32 = 43;
    pub const RADIO_BUTTON: u32 = 44;
    pub const RADIO_MENU_ITEM: u32 = 45;
    pub const SLIDER: u32 = 51;
    pub const SPIN_BUTTON: u32 = 52;
    pub const TABLE_CELL: u32 = 56;
    pub const TEAROFF_MENU_ITEM: u32 = 59;
    pub const TERMINAL: u32 = 60;
    pub const TEXT: u32 = 61;
    pub const TOGGLE_BUTTON: u32 = 62;
    pub const WINDOW: u32 = 69;
    pub const PARAGRAPH: u32 = 73;
    pub const EDITBAR: u32 = 77;
    pub const ENTRY: u32 = 79;
    pub const HEADING: u32 = 83;
    pub const LINK: u32 = 88;
    pub const TREE_ITEM: u32 = 91;
    pub const NOTIFICATION: u32 = 101;
    pub const STATIC: u32 = 116;
    pub const PUSH_BUTTON_MENU: u32 = 129;
    pub const SWITCH: u32 = 130;
}

/// Estados de AT-SPI que se usan (`AtspiStateType`; bit `n` del par de `u32` de `GetState`).
pub mod estado {
    pub const ACTIVE: u32 = 1;
    pub const ENABLED: u32 = 8;
    pub const FOCUSED: u32 = 12;
    pub const SENSITIVE: u32 = 24;
    pub const SHOWING: u32 = 25;
    pub const VISIBLE: u32 = 30;
}

/// ¿Está el estado `n` en el conjunto que devuelve `GetState` (`au`, dos palabras de 32 bits)?
pub fn tiene_estado(bits: &[u32], n: u32) -> bool {
    bits.get((n / 32) as usize).is_some_and(|w| w & (1 << (n % 32)) != 0)
}

/// Un campo de contraseña. Además del rol, el nombre del rol (algunos puentes, p. ej. Java, solo lo dan bien así).
pub fn es_contrasena(rol_n: u32, nombre_rol: &str) -> bool {
    rol_n == rol::PASSWORD_TEXT || nombre_rol.trim().eq_ignore_ascii_case("password text")
}

/// Roles en los que se escribe texto (para el valor del prompt y para `type`).
pub fn es_texto_editable(rol_n: u32) -> bool {
    matches!(rol_n, rol::TEXT | rol::ENTRY | rol::PASSWORD_TEXT | rol::SPIN_BUTTON | rol::EDITBAR | rol::TERMINAL)
}

/// Roles que se listan como controles (se pulsan, marcan o escriben).
pub fn es_accionable(rol_n: u32) -> bool {
    es_texto_editable(rol_n)
        || matches!(
            rol_n,
            rol::PUSH_BUTTON
                | rol::PUSH_BUTTON_MENU
                | rol::TOGGLE_BUTTON
                | rol::CHECK_BOX
                | rol::RADIO_BUTTON
                | rol::COMBO_BOX
                | rol::MENU
                | rol::MENU_ITEM
                | rol::CHECK_MENU_ITEM
                | rol::RADIO_MENU_ITEM
                | rol::TEAROFF_MENU_ITEM
                | rol::PAGE_TAB
                | rol::LINK
                | rol::LIST_ITEM
                | rol::TREE_ITEM
                | rol::SLIDER
                | rol::SWITCH
                | rol::TABLE_CELL
        )
}

/// Roles de texto que se listan aunque no se pulsen (contexto, como hace Freefall con los textos de un diálogo).
pub fn es_texto_visible(rol_n: u32) -> bool {
    matches!(rol_n, rol::LABEL | rol::HEADING | rol::STATIC | rol::PARAGRAPH | rol::NOTIFICATION | rol::ALERT)
}

/// Nombre de rol que ve el modelo (mismo vocabulario corto que la tabla del DOM y AX de macOS).
pub fn nombre_rol(rol_n: u32) -> &'static str {
    match rol_n {
        rol::PUSH_BUTTON | rol::PUSH_BUTTON_MENU => "button",
        rol::TOGGLE_BUTTON => "togglebutton",
        rol::CHECK_BOX => "checkbox",
        rol::RADIO_BUTTON => "radio",
        rol::COMBO_BOX => "combobox",
        rol::MENU => "menu",
        rol::MENU_ITEM | rol::TEAROFF_MENU_ITEM => "menuitem",
        rol::CHECK_MENU_ITEM => "menuitemcheckbox",
        rol::RADIO_MENU_ITEM => "menuitemradio",
        rol::PAGE_TAB => "tab",
        rol::LINK => "link",
        rol::LIST_ITEM => "listitem",
        rol::TREE_ITEM => "treeitem",
        rol::SLIDER => "slider",
        rol::SWITCH => "switch",
        rol::TABLE_CELL => "cell",
        rol::PASSWORD_TEXT => "securetextfield",
        rol::SPIN_BUTTON => "spinbutton",
        rol::TERMINAL => "terminal",
        rol::TEXT | rol::ENTRY | rol::EDITBAR => "textfield",
        rol::HEADING => "heading",
        rol::ALERT | rol::NOTIFICATION => "alert",
        _ => "text",
    }
}

/// Capa de un elemento según los roles de sus antepasados (del más cercano a la ventana): menú abierto o diálogo. Los
/// elementos en una capa van primero en la tabla. La barra de menús NO es capa (solo lo que cuelga de un menú abierto).
pub fn capa_de(antepasados: &[u32]) -> Option<&'static str> {
    if antepasados.iter().any(|r| matches!(*r, rol::MENU | rol::POPUP_MENU)) {
        return Some("menu");
    }
    if antepasados.iter().any(|r| matches!(*r, rol::DIALOG | rol::ALERT | rol::FILE_CHOOSER)) {
        return Some("dialog");
    }
    None
}

/// Lo que se sabe del foco por AT-SPI para decidir si es una contraseña.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ObservacionFoco {
    /// ¿Respondió el bus de accesibilidad?
    pub atspi: bool,
    /// ¿Hay una ventana con el estado ACTIVE en el árbol de AT-SPI? (si la ventana al frente es de una app sin
    /// accesibilidad, ninguna lo tiene y entonces no se sabe qué tiene el foco).
    pub ventana_activa: bool,
    /// Rol y nombre de rol del elemento con FOCUSED dentro de esa ventana, si se encontró.
    pub foco: Option<(u32, String)>,
}

/// `foco_contrasena` de `EstadoSistema`: contraseña con el foco → `Some(true)`; foco legible y no contraseña →
/// `Some(false)`; cualquier duda (sin AT-SPI, sin ventana activa accesible, sin foco encontrado) → `None` (el texto se niega).
pub fn foco_contrasena_de(o: &ObservacionFoco) -> Option<bool> {
    let (r, nombre) = o.foco.as_ref()?;
    if es_contrasena(*r, nombre) {
        return Some(true);
    }
    if !o.atspi || !o.ventana_activa {
        return None;
    }
    Some(false)
}

/// Acción de `Action` que se usa para `press`, por orden de preferencia de nombre. `None` = el elemento no tiene ninguna.
pub fn accion_preferida(nombres: &[String]) -> Option<usize> {
    const PREFERIDAS: [&str; 7] = ["click", "press", "activate", "jump", "toggle", "open", "select"];
    for p in PREFERIDAS {
        if let Some(i) = nombres.iter().position(|n| n.trim().eq_ignore_ascii_case(p)) {
            return Some(i);
        }
    }
    (!nombres.is_empty()).then_some(0)
}

/// Qué interfaces de AT-SPI tiene el elemento.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Interfaces {
    pub accion: bool,
    pub componente: bool,
    pub texto_editable: bool,
}

impl Interfaces {
    pub fn de(nombres: &[String]) -> Self {
        let t = |n: &str| nombres.iter().any(|x| x == n);
        Interfaces { accion: t("org.a11y.atspi.Action"), componente: t("org.a11y.atspi.Component"), texto_editable: t("org.a11y.atspi.EditableText") }
    }
}

/// Cómo se hace una acción `#N`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PlanElemento {
    /// `Action.DoAction` (sin puntero).
    HacerAccion,
    /// `Component.GrabFocus` (sin puntero).
    Foco,
    /// `Component.GrabFocus` + `EditableText.SetTextContents` (sin puntero).
    FijarTexto,
    /// Solo `conducir` en X11: clic con el puntero en el centro del elemento.
    ClicConPuntero,
    /// Solo `conducir` en X11: llevar el puntero al centro.
    MoverPuntero,
    /// Solo `conducir` en X11: foco y teclear con XTest (para campos sin `EditableText`).
    FocoYTeclear,
}

/// Plan de una acción sobre un elemento. Nunca escribe en una contraseña (aunque el foco esté en otro sitio: el destino
/// manda). En `fondo` nada usa el puntero.
pub fn plan_elemento(accion: AccionElemento, modo: Modo, x11: bool, i: Interfaces, destino_contrasena: bool) -> Result<PlanElemento, Rechazo> {
    let puntero = modo == Modo::Conducir && x11 && i.componente;
    match accion {
        AccionElemento::Type if destino_contrasena => Err(Rechazo::SecureField),
        AccionElemento::Press if i.accion => Ok(PlanElemento::HacerAccion),
        AccionElemento::Press if puntero => Ok(PlanElemento::ClicConPuntero),
        AccionElemento::Focus if i.componente => Ok(PlanElemento::Foco),
        AccionElemento::Type if i.texto_editable => Ok(PlanElemento::FijarTexto),
        AccionElemento::Type if puntero => Ok(PlanElemento::FocoYTeclear),
        AccionElemento::Point if puntero => Ok(PlanElemento::MoverPuntero),
        _ => Err(Rechazo::SinSoporte),
    }
}

/// Centro de un marco `(x, y, w, h)`.
pub fn centro(m: (i32, i32, i32, i32)) -> (i32, i32) {
    (m.0 + m.2 / 2, m.1 + m.3 / 2)
}

// ─────────────────────────── Tabla de elementos ───────────────────────────

/// Tope de la tabla (`MAX_ELEMENTOS` de tabla-elementos.ts).
pub const MAX_ELEMENTOS: usize = 150;
/// Tablas recientes que se recuerdan (`CAPACIDAD_ALMACEN`).
pub const CAPACIDAD_ALMACEN: usize = 8;
pub const LIMITE_NOMBRE: usize = 120;
pub const LIMITE_VALOR: usize = 60;
pub const TOLERANCIA_MARCO: i32 = 1;

/// Lo que se recuerda de un elemento al listarlo y se vuelve a leer antes de actuar (`FotoElemento` de TS).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Foto {
    pub rol: u32,
    pub nombre: String,
    pub marco: (i32, i32, i32, i32),
    pub habilitado: bool,
    /// Nombre único del proceso en el bus de accesibilidad.
    pub origen: String,
}

/// `cambioElemento` de tabla-elementos.ts: `None` si sigue siendo el mismo; si no, por qué (TS lo informa como `stale_target`).
pub fn cambio_elemento(antes: &Foto, ahora: Option<&Foto>) -> Option<&'static str> {
    let Some(a) = ahora else { return Some("element gone") };
    if a.origen != antes.origen {
        return Some("element in another process");
    }
    if a.rol != antes.rol {
        return Some("role changed");
    }
    if a.nombre != antes.nombre {
        return Some("label changed");
    }
    let (p, q) = (antes.marco, a.marco);
    if [(p.0, q.0), (p.1, q.1), (p.2, q.2), (p.3, q.3)].iter().any(|(x, y)| (x - y).abs() > TOLERANCIA_MARCO) {
        return Some("frame changed");
    }
    None
}

/// Una fila de la tabla tal como la ve TypeScript (`InfoElemento` de tabla-elementos.ts; mismos nombres de campo).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct InfoElemento {
    pub n: u32,
    pub role: String,
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub help: Option<String>,
    /// Nunca en un campo de contraseña; recortado y descartado si parece una clave.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub value: Option<String>,
    /// Solo `Some(false)` (como TS: un elemento habilitado no lleva el campo).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub enabled: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub layer: Option<&'static str>,
}

/// La tabla que devuelve `tabla_elementos()` (forma documentada para el núcleo).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TablaElementos {
    /// Identificador para `Elemento.tabla` («l1», «l2»…); vacío si no hay tabla.
    pub tabla: String,
    pub elementos: Vec<InfoElemento>,
    /// ¿Se cortó en `MAX_ELEMENTOS`?
    pub cortada: bool,
    /// `pantalla` (X11: píxeles globales de la raíz) o `ventana` (Wayland: relativos a la ventana; no sirven para el puntero).
    pub coordenadas: &'static str,
    /// Por qué está vacía o incompleta, en una línea (nunca contenido de pantalla).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub aviso: Option<String>,
}

impl TablaElementos {
    pub fn vacia(coordenadas: &'static str, aviso: &str) -> Self {
        TablaElementos { tabla: String::new(), elementos: Vec::new(), cortada: false, coordenadas, aviso: Some(aviso.to_string()) }
    }
}

/// Un elemento leído de AT-SPI antes de numerar. `R` es la referencia del sistema (bus y ruta).
#[derive(Debug, Clone, PartialEq)]
pub struct Candidato<R> {
    pub foto: Foto,
    pub nombre_rol_atspi: String,
    pub descripcion: String,
    pub valor: Option<String>,
    pub capa: Option<&'static str>,
    pub referencia: R,
}

impl<R> Candidato<R> {
    pub fn accionable(&self) -> bool {
        es_accionable(self.foto.rol)
    }
}

/// Recorta a `n` caracteres y une los espacios.
pub fn recortar(s: &str, n: usize) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(n).collect()
}

/// ¿Parece una clave o un token? (una tira larga sin espacios de letras, cifras y signos de base64/hex). Se descarta del prompt.
pub fn parece_clave(s: &str) -> bool {
    let t = s.trim();
    t.chars().count() >= 20
        && !t.contains(char::is_whitespace)
        && t.chars().all(|c| c.is_ascii_alphanumeric() || "-_+/=.:".contains(c))
        && t.chars().any(|c| c.is_ascii_digit())
        && t.chars().any(|c| c.is_ascii_alphabetic())
}

/// El valor que puede ir al prompt: nunca de una contraseña, solo de campos de texto, recortado, y nunca si parece clave.
pub fn valor_para_prompt(rol_n: u32, nombre_rol: &str, valor: Option<&str>) -> Option<String> {
    if es_contrasena(rol_n, nombre_rol) || !es_texto_editable(rol_n) {
        return None;
    }
    let v = recortar(valor?, LIMITE_VALOR);
    (!v.is_empty() && !parece_clave(&v)).then_some(v)
}

/// ¿Se lista este elemento? Visible, con tamaño, y control o texto con nombre.
pub fn se_lista(rol_n: u32, estados: &[u32], marco: (i32, i32, i32, i32), nombre: &str) -> bool {
    let visible = tiene_estado(estados, estado::SHOWING) && tiene_estado(estados, estado::VISIBLE);
    visible && marco.2 > 0 && marco.3 > 0 && (es_accionable(rol_n) || (es_texto_visible(rol_n) && !nombre.trim().is_empty()))
}

/// `numerarElementos` de TS: primero lo que está en un menú o diálogo; en cada grupo, controles habilitados, luego
/// deshabilitados, luego texto; en orden de lectura. Recorta a `limite`. Devuelve si se cortó algo.
pub fn numerar<R>(mut c: Vec<Candidato<R>>, limite: usize) -> (Vec<Candidato<R>>, bool) {
    let grupo = |e: &Candidato<R>| -> i32 {
        (if e.capa.is_none() { 3 } else { 0 }) + if e.accionable() { if e.foto.habilitado { 0 } else { 1 } } else { 2 }
    };
    let mut idx: Vec<usize> = (0..c.len()).collect();
    idx.sort_by_key(|&i| (grupo(&c[i]), c[i].foto.marco.1.div_euclid(8), c[i].foto.marco.0, i));
    let total = c.len();
    let mut ordenados: Vec<Option<Candidato<R>>> = c.drain(..).map(Some).collect();
    let fuera: Vec<Candidato<R>> = idx.into_iter().take(limite).filter_map(|i| ordenados[i].take()).collect();
    let cortada = total > fuera.len();
    (fuera, cortada)
}

/// La fila que ve TypeScript.
pub fn info_de<R>(n: u32, c: &Candidato<R>) -> InfoElemento {
    let nombre = recortar(&c.foto.nombre, LIMITE_NOMBRE);
    let ayuda = recortar(&c.descripcion, LIMITE_NOMBRE);
    InfoElemento {
        n,
        // Una contraseña por nombre de rol (sin el número de rol) también sale como tal: TS la trata como campo seguro.
        role: if es_contrasena(c.foto.rol, &c.nombre_rol_atspi) { "securetextfield" } else { nombre_rol(c.foto.rol) }.to_string(),
        x: c.foto.marco.0,
        y: c.foto.marco.1,
        w: c.foto.marco.2,
        h: c.foto.marco.3,
        title: (!nombre.is_empty()).then_some(nombre),
        help: (!ayuda.is_empty() && c.foto.nombre.trim().is_empty()).then_some(ayuda),
        value: valor_para_prompt(c.foto.rol, &c.nombre_rol_atspi, c.valor.as_deref()),
        enabled: (!c.foto.habilitado).then_some(false),
        layer: c.capa,
    }
}

/// (FF1221NI) La tabla de AT-SPI en la forma del contrato (`TablaNativa`), con el mismo id (`Elemento.tabla`). Sin tabla
/// (sin bus de accesibilidad, sin ventana accesible o la ventana es StarSeed) no se inventa una: `SinSoporte` (el motivo
/// va en `aviso`, que el motor anota). En Wayland los rectángulos son de la ventana y se dice (`coordenadas`).
pub fn a_tabla_nativa(t: TablaElementos) -> Result<TablaNativa, Rechazo> {
    if t.tabla.is_empty() {
        return Err(Rechazo::SinSoporte);
    }
    let filas = t
        .elementos
        .into_iter()
        .map(|e| {
            let seguro = e.role == "securetextfield";
            FilaElemento {
                n: e.n,
                rol: e.role,
                nombre: e.title.or(e.help).unwrap_or_default(),
                x: e.x as f64,
                y: e.y as f64,
                w: e.w as f64,
                h: e.h as f64,
                habilitado: e.enabled != Some(false),
                capa: e.layer.map(str::to_string),
                seguro,
                valor: if seguro { None } else { e.value },
            }
        })
        .collect();
    Ok(TablaNativa { tabla: t.tabla, app: None, filas, recortada: t.cortada, coordenadas: (t.coordenadas == "ventana").then_some("ventana") })
}

/// Las últimas tablas (`AlmacenTablas` de TS): ids «l1», «l2»…
#[derive(Debug)]
pub struct Almacen<R> {
    orden: Vec<(String, Vec<Candidato<R>>)>,
    contador: u64,
}

impl<R> Default for Almacen<R> {
    fn default() -> Self {
        Almacen { orden: Vec::new(), contador: 0 }
    }
}

impl<R> Almacen<R> {
    pub fn agregar(&mut self, numerados: Vec<Candidato<R>>) -> String {
        self.contador += 1;
        let id = format!("l{}", self.contador);
        self.orden.push((id.clone(), numerados));
        while self.orden.len() > CAPACIDAD_ALMACEN {
            self.orden.remove(0);
        }
        id
    }
    /// `tabla = None` → la última.
    pub fn buscar(&self, tabla: Option<&str>, n: u32) -> Option<&Candidato<R>> {
        let (_, v) = match tabla {
            Some(t) => self.orden.iter().find(|(id, _)| id == t)?,
            None => self.orden.last()?,
        };
        v.get((n as usize).checked_sub(1)?)
    }
}

// ─────────────────────────── abrir ───────────────────────────

/// Qué se abre y con qué (sin shell: `Command::new(programa).arg(...)`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Abrir {
    /// `xdg-open <enlace>` (solo http, https y mailto).
    Enlace(String),
    /// `xdg-open <ruta>` (ruta absoluta; el sistema comprueba que existe y que no es un ejecutable ni un .desktop).
    Ruta(String),
    /// `gtk-launch <id>` tras buscar el .desktop por id o por su `Name=`.
    App(String),
}

/// Valida la cadena de `abrir`. Nada que empiece por «-» (no se cuela como opción), nada con caracteres de control,
/// ningún esquema raro (`javascript:`, `file:`, `data:`…), ninguna ruta relativa.
pub fn clasificar_abrir(que: &str) -> Result<Abrir, &'static str> {
    let s = que.trim();
    if s.is_empty() || s.len() > 2_048 {
        return Err("vacío o demasiado largo");
    }
    if s.chars().any(|c| c.is_control()) {
        return Err("caracteres de control");
    }
    if s.starts_with('-') {
        return Err("empieza por guion");
    }
    let minus = s.to_ascii_lowercase();
    if minus.starts_with("http://") || minus.starts_with("https://") {
        return if s.contains(char::is_whitespace) || s.len() < 10 { Err("enlace mal formado") } else { Ok(Abrir::Enlace(s.to_string())) };
    }
    if minus.starts_with("mailto:") {
        return if s.contains(char::is_whitespace) { Err("enlace mal formado") } else { Ok(Abrir::Enlace(s.to_string())) };
    }
    if s.starts_with('/') {
        let m = minus.as_str();
        if s.split('/').any(|p| p == "..") || m.ends_with(".desktop") || m.ends_with(".sh") || m.ends_with(".appimage") || m.ends_with(".run") {
            return Err("ruta no permitida");
        }
        return Ok(Abrir::Ruta(s.to_string()));
    }
    if s.contains(':') || s.contains('/') || s.contains('\\') {
        return Err("esquema o ruta no permitidos");
    }
    let nombre = s.strip_suffix(".desktop").unwrap_or(s);
    if nombre.chars().count() <= 100 && nombre.chars().all(|c| c.is_alphanumeric() || " ._+-".contains(c)) {
        return Ok(Abrir::App(nombre.to_string()));
    }
    Err("nombre de app no válido")
}

/// `Name=` de la sección `[Desktop Entry]` de un .desktop, si se puede lanzar (no `NoDisplay`, no `Hidden`, tipo Application).
pub fn nombre_de_desktop(contenido: &str) -> Option<String> {
    let mut en_entrada = false;
    let (mut nombre, mut oculto, mut aplicacion) = (None, false, false);
    for l in contenido.lines() {
        let l = l.trim();
        if l.starts_with('[') {
            en_entrada = l == "[Desktop Entry]";
            continue;
        }
        if !en_entrada {
            continue;
        }
        if let Some(v) = l.strip_prefix("Name=") {
            nombre = Some(v.trim().to_string());
        } else if l == "NoDisplay=true" || l == "Hidden=true" {
            oculto = true;
        } else if l == "Type=Application" {
            aplicacion = true;
        }
    }
    if oculto || !aplicacion {
        return None;
    }
    nombre
}

/// ¿Es este .desktop (`id` sin «.desktop» y su `Name=`) la app pedida? Por id exacto o por nombre, sin mayúsculas.
pub fn coincide_app(pedida: &str, id: &str, nombre: Option<&str>) -> bool {
    let p = pedida.trim().to_lowercase();
    let id = id.to_lowercase();
    p == id || id.rsplit('.').next() == Some(p.as_str()) || nombre.is_some_and(|n| n.trim().to_lowercase() == p)
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::control_entrada_propia_logica::{MASCARA_SHIFT, TipoEvento as T};

    #[test]
    fn ff1221nr_la_tecla_se_juzga_por_su_keysym() {
        use crate::control_entrada_propia_logica::{MASCARA_ALT, MASCARA_CMD, MASCARA_CTRL};
        let t = |n: &str, b: u64| Evento { tipo: T::KeyDown, x: None, y: None, boton: None, clic: None, codigo: None, tecla: Some(n.into()), banderas: Some(b), texto: None, dx: None, dy: None, ms: None };
        assert!(tecla_escribe(&t("a", 0)) && tecla_escribe(&t("space", 0)) && tecla_escribe(&t(".", 0)));
        assert!(tecla_escribe(&t("a", MASCARA_ALT)), "Alt+letra puede poner un carácter");
        assert!(tecla_escribe(&t("e", MASCARA_CTRL | MASCARA_ALT)), "AltGr");
        assert!(tecla_escribe(&t("v", MASCARA_CTRL)), "pegar");
        assert!(tecla_escribe(&t("period", 0)), "sin keysym: ante la duda, escribe");
        assert!(!tecla_escribe(&t("c", MASCARA_CTRL)) && !tecla_escribe(&t("l", MASCARA_CMD)));
        assert!(!tecla_escribe(&t("tab", 0)) && !tecla_escribe(&t("return", 0)) && !tecla_escribe(&t("f5", 0)) && !tecla_escribe(&t("shift", 0)));
    }

    fn ev(tipo: T) -> Evento {
        Evento { tipo, x: None, y: None, boton: None, clic: None, codigo: None, tecla: None, banderas: None, texto: None, dx: None, dy: None, ms: None }
    }
    fn en(tipo: T, x: f64, y: f64) -> Evento {
        Evento { x: Some(x), y: Some(y), ..ev(tipo) }
    }
    fn tecla(t: T, n: &str) -> Evento {
        Evento { tecla: Some(n.into()), codigo: Some(999), banderas: Some(MASCARA_SHIFT), ..ev(t) }
    }

    #[test]
    fn teclas_por_nombre_no_por_codigo_de_macos() {
        assert_eq!(keysym_de("a"), Some(0x61));
        assert_eq!(keysym_de("A"), Some(0x61), "el nombre canónico es minúscula; la mayúscula la pone Shift");
        assert_eq!(keysym_de("5"), Some(0x35));
        assert_eq!(keysym_de("\\"), Some(0x5c));
        assert_eq!(keysym_de("`"), Some(0x60));
        assert_eq!(keysym_de("return"), Some(0xff0d));
        assert_eq!(keysym_de("delete"), Some(0xff08), "delete del Mac = retroceso");
        assert_eq!(keysym_de("forwarddelete"), Some(0xffff));
        assert_eq!(keysym_de("cmd"), Some(0xffeb), "cmd = Super");
        assert_eq!(keysym_de("option"), Some(0xffe9));
        assert_eq!(keysym_de("f1"), Some(0xffbe));
        assert_eq!(keysym_de("f12"), Some(0xffc9));
        assert_eq!(keysym_de("volumeup"), Some(0x1008_ff13));
        // No se sabe → None (nunca se inventa una tecla).
        assert_eq!(keysym_de("fn"), None);
        assert_eq!(keysym_de("f13"), None);
        assert_eq!(keysym_de(""), None);
        assert_eq!(keysym_de("ñ"), None);
        assert_eq!(keysym_de("hyper"), None);
    }

    #[test]
    fn todos_los_nombres_de_gramatica_teclas_tienen_keysym_menos_fn() {
        // Copia de CODIGOS_TECLA de gramatica-teclas.ts (nombres canónicos).
        let nombres = "a s d f h g z x c v b q w e r y t o u i p l j k n m 1 2 3 4 6 5 9 7 8 0 = + - ] [ ' ; \\ , / . ` \
            return tab space delete escape forwarddelete home end pageup pagedown left right down up help capslock \
            f1 f2 f3 f4 f5 f6 f7 f8 f9 f10 f11 f12 volumeup volumedown mute cmd shift option control rightcmd rightshift \
            rightoption rightcontrol";
        for n in nombres.split_whitespace() {
            assert!(keysym_de(n).is_some(), "{n} sin keysym");
        }
        assert!(keysym_de("fn").is_none());
    }

    #[test]
    fn clic_doble_arrastre_y_rueda_en_conducir() {
        let evs = vec![
            en(T::MouseMove, 10.4, 20.6),
            Evento { boton: Some(Boton::Right), clic: Some(1), ..en(T::MouseDown, 10.0, 20.0) },
            Evento { boton: Some(Boton::Right), ..en(T::MouseUp, 10.0, 20.0) },
            en(T::MouseDrag, 30.0, 40.0),
            Evento { dy: Some(-3.0), dx: Some(1.0), ..en(T::Scroll, 5.0, 5.0) },
            Evento { ms: Some(12), ..ev(T::Sleep) },
            ev(T::MouseUp),
        ];
        let p = planificar(&evs, Modo::Conducir).unwrap();
        assert_eq!(
            p,
            vec![
                AccionX::Mover(10, 21),
                AccionX::Mover(10, 20),
                AccionX::Boton(BotonX::Derecho, true),
                AccionX::Mover(10, 20),
                AccionX::Boton(BotonX::Derecho, false),
                AccionX::Mover(30, 40),
                AccionX::Mover(5, 5),
                AccionX::Rueda { v: 3, h: -1 },
                AccionX::Pausa(12),
                AccionX::Boton(BotonX::Izquierdo, false),
            ]
        );
    }

    #[test]
    fn fondo_nunca_usa_el_puntero_pero_si_teclas_y_texto() {
        assert_eq!(planificar(&[en(T::MouseMove, 1.0, 1.0)], Modo::Fondo), Err(FaltaPlan::PunteroEnFondo));
        assert_eq!(planificar(&[Evento { dy: Some(-1.0), ..ev(T::Scroll) }], Modo::Fondo), Err(FaltaPlan::PunteroEnFondo));
        assert_eq!(planificar(&[ev(T::MouseUp)], Modo::Fondo), Err(FaltaPlan::PunteroEnFondo));
        let p = planificar(&[tecla(T::KeyDown, "shift"), tecla(T::KeyDown, "a"), tecla(T::KeyUp, "a"), tecla(T::KeyUp, "shift")], Modo::Fondo).unwrap();
        assert_eq!(p, vec![AccionX::Tecla(0xffe1, true), AccionX::Tecla(0x61, true), AccionX::Tecla(0x61, false), AccionX::Tecla(0xffe1, false)]);
        let t = planificar(&[Evento { texto: Some("hola\nadiós".into()), ..ev(T::Unicode) }], Modo::Fondo).unwrap();
        assert_eq!(t, vec![AccionX::Texto(ParteTexto::Texto("hola".into())), AccionX::Texto(ParteTexto::Intro), AccionX::Texto(ParteTexto::Texto("adiós".into()))]);
        assert!(FaltaPlan::PunteroEnFondo.nota().starts_with("fondo-sin-puntero"));
    }

    #[test]
    fn una_tecla_desconocida_no_hace_nada_del_sobre() {
        let r = planificar(&[tecla(T::KeyDown, "a"), tecla(T::KeyDown, "fn")], Modo::Conducir);
        assert_eq!(r, Err(FaltaPlan::TeclaDesconocida("fn".into())));
        assert!(r.unwrap_err().nota().contains("fn"));
        assert!(matches!(planificar(&[ev(T::KeyDown)], Modo::Conducir), Err(FaltaPlan::TeclaDesconocida(_))));
    }

    #[test]
    fn lo_pulsado_se_suelta_al_reves() {
        let mut p = Pulsado::default();
        for a in [AccionX::Tecla(1, true), AccionX::Tecla(2, true), AccionX::Boton(BotonX::Izquierdo, true), AccionX::Tecla(1, true), AccionX::Mover(0, 0)] {
            p.anotar(&a);
        }
        assert_eq!(p.teclas, vec![1, 2]);
        assert_eq!(p.soltar(), vec![AccionX::Tecla(2, false), AccionX::Tecla(1, false), AccionX::Boton(BotonX::Izquierdo, false)]);
        assert!(p.soltar().is_empty(), "nada que soltar dos veces");
        p.anotar(&AccionX::Tecla(3, true));
        p.anotar(&AccionX::Tecla(3, false));
        assert!(p.soltar().is_empty());
    }

    #[test]
    fn solo_x11_con_xtest_inyecta_y_wayland_lo_dice_claro() {
        assert_eq!(via_eventos(ll::Grafica::X11, true, true), Ok(()));
        assert_eq!(via_eventos(ll::Grafica::Wayland, true, true), Err(ll::FALTA_WAYLAND), "XWayland no cuenta: solo ve apps X11");
        assert_eq!(via_eventos(ll::Grafica::X11, true, false), Err(ll::FALTA_ENTRADA));
        assert_eq!(via_eventos(ll::Grafica::X11, false, false), Err(ll::FALTA_X11));
        assert_eq!(via_eventos(ll::Grafica::SinPantalla, false, false), Err(ll::FALTA_X11));
        assert!(explicacion_falta(ll::FALTA_WAYLAND).contains("#N"));
        assert!(explicacion_falta(ll::FALTA_ENTRADA).contains("XTEST"));
    }

    #[test]
    fn bloqueo_con_tres_valores() {
        assert_eq!(bloqueo_de_fuentes(&[Some(false), None, Some(true)]), Some(true));
        assert_eq!(bloqueo_de_fuentes(&[Some(false), None]), Some(false));
        assert_eq!(bloqueo_de_fuentes(&[None, None]), None, "nadie sabe = no se sabe (y decidir niega)");
        assert_eq!(bloqueo_de_fuentes(&[]), None);
    }

    #[test]
    fn estados_por_bits() {
        let bits = [(1 << estado::FOCUSED) | (1 << estado::SHOWING), 0];
        assert!(tiene_estado(&bits, estado::FOCUSED));
        assert!(!tiene_estado(&bits, estado::ACTIVE));
        let alto = [0u32, 1 << (40 - 32)];
        assert!(tiene_estado(&alto, 40));
        assert!(!tiene_estado(&[], estado::FOCUSED), "sin estados no se sabe nada");
    }

    #[test]
    fn foco_contrasena_si_no_y_no_se_sabe() {
        let base = ObservacionFoco { atspi: true, ventana_activa: true, foco: Some((rol::ENTRY, "entry".into())) };
        assert_eq!(foco_contrasena_de(&base), Some(false));
        assert_eq!(foco_contrasena_de(&ObservacionFoco { foco: Some((rol::PASSWORD_TEXT, "password text".into())), ..base.clone() }), Some(true));
        assert_eq!(foco_contrasena_de(&ObservacionFoco { foco: Some((rol::TEXT, "Password Text".into())), ..base.clone() }), Some(true), "por nombre de rol");
        // Una contraseña con el foco es contraseña aunque lo demás no cuadre.
        assert_eq!(foco_contrasena_de(&ObservacionFoco { ventana_activa: false, foco: Some((rol::PASSWORD_TEXT, String::new())), ..base.clone() }), Some(true));
        // Dudas → None.
        assert_eq!(foco_contrasena_de(&ObservacionFoco { foco: None, ..base.clone() }), None);
        assert_eq!(foco_contrasena_de(&ObservacionFoco { ventana_activa: false, ..base.clone() }), None, "la ventana al frente no es accesible");
        assert_eq!(foco_contrasena_de(&ObservacionFoco { atspi: false, ventana_activa: false, foco: None }), None);
    }

    #[test]
    fn roles_y_capas() {
        assert!(es_contrasena(rol::PASSWORD_TEXT, ""));
        assert!(!es_contrasena(rol::ENTRY, "entry"));
        assert!(es_accionable(rol::PUSH_BUTTON) && es_accionable(rol::PASSWORD_TEXT) && es_accionable(rol::LINK));
        assert!(!es_accionable(rol::LABEL) && !es_accionable(rol::FRAME) && !es_accionable(rol::WINDOW));
        assert_eq!(nombre_rol(rol::PASSWORD_TEXT), "securetextfield");
        assert_eq!(nombre_rol(rol::PUSH_BUTTON), "button");
        assert_eq!(nombre_rol(9999), "text");
        assert_eq!(capa_de(&[rol::FRAME, rol::MENU_BAR, rol::MENU]), Some("menu"));
        assert_eq!(capa_de(&[rol::FRAME, rol::MENU_BAR]), None, "la barra de menús no es capa");
        assert_eq!(capa_de(&[rol::DIALOG]), Some("dialog"));
        assert_eq!(capa_de(&[rol::WINDOW, rol::POPUP_MENU]), Some("menu"));
        assert_eq!(capa_de(&[]), None);
    }

    #[test]
    fn accion_preferida_por_nombre() {
        let v = |xs: &[&str]| xs.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(accion_preferida(&v(&["menu", "Click"])), Some(1));
        assert_eq!(accion_preferida(&v(&["toggle", "activate"])), Some(1));
        assert_eq!(accion_preferida(&v(&["rara"])), Some(0));
        assert_eq!(accion_preferida(&[]), None);
        let i = Interfaces::de(&v(&["org.a11y.atspi.Accessible", "org.a11y.atspi.Action", "org.a11y.atspi.Component"]));
        assert!(i.accion && i.componente && !i.texto_editable);
    }

    #[test]
    fn plan_de_elemento_fondo_conducir_y_contrasena() {
        use AccionElemento::*;
        let todo = Interfaces { accion: true, componente: true, texto_editable: true };
        let solo_comp = Interfaces { componente: true, ..Interfaces::default() };
        assert_eq!(plan_elemento(Press, Modo::Fondo, true, todo, false), Ok(PlanElemento::HacerAccion));
        assert_eq!(plan_elemento(Press, Modo::Fondo, true, solo_comp, false), Err(Rechazo::SinSoporte), "fondo no hace clic con el puntero");
        assert_eq!(plan_elemento(Press, Modo::Conducir, true, solo_comp, false), Ok(PlanElemento::ClicConPuntero));
        assert_eq!(plan_elemento(Press, Modo::Conducir, false, solo_comp, false), Err(Rechazo::SinSoporte), "Wayland: sin puntero");
        assert_eq!(plan_elemento(Focus, Modo::Fondo, false, solo_comp, false), Ok(PlanElemento::Foco));
        assert_eq!(plan_elemento(Type, Modo::Fondo, false, todo, false), Ok(PlanElemento::FijarTexto));
        assert_eq!(plan_elemento(Type, Modo::Conducir, true, solo_comp, false), Ok(PlanElemento::FocoYTeclear));
        assert_eq!(plan_elemento(Type, Modo::Fondo, true, solo_comp, false), Err(Rechazo::SinSoporte));
        // El destino es una contraseña: nunca, en ningún modo, aunque tenga EditableText.
        assert_eq!(plan_elemento(Type, Modo::Fondo, true, todo, true), Err(Rechazo::SecureField));
        assert_eq!(plan_elemento(Type, Modo::Conducir, true, todo, true), Err(Rechazo::SecureField));
        // Pulsar una contraseña (para salir de ella o enfocarla) sí.
        assert_eq!(plan_elemento(Focus, Modo::Fondo, true, todo, true), Ok(PlanElemento::Foco));
        assert_eq!(plan_elemento(Point, Modo::Fondo, true, todo, false), Err(Rechazo::SinSoporte));
        assert_eq!(plan_elemento(Point, Modo::Conducir, true, todo, false), Ok(PlanElemento::MoverPuntero));
        assert_eq!(centro((10, 20, 30, 41)), (25, 40));
    }

    fn cand(rol_n: u32, nombre: &str, marco: (i32, i32, i32, i32), habilitado: bool, capa: Option<&'static str>, r: u32) -> Candidato<u32> {
        Candidato {
            foto: Foto { rol: rol_n, nombre: nombre.into(), marco, habilitado, origen: ":1.5".into() },
            nombre_rol_atspi: String::new(),
            descripcion: String::new(),
            valor: None,
            capa,
            referencia: r,
        }
    }

    #[test]
    fn la_tabla_pone_menus_y_dialogos_primero_y_corta_en_150() {
        let c = vec![
            cand(rol::LABEL, "Texto", (0, 0, 10, 10), true, None, 1),
            cand(rol::PUSH_BUTTON, "Deshabilitado", (0, 0, 10, 10), false, None, 2),
            cand(rol::PUSH_BUTTON, "Abajo", (0, 100, 10, 10), true, None, 3),
            cand(rol::PUSH_BUTTON, "Arriba", (50, 0, 10, 10), true, None, 4),
            cand(rol::MENU_ITEM, "Abrir…", (0, 300, 10, 10), true, Some("menu"), 5),
        ];
        let (n, cortada) = numerar(c, MAX_ELEMENTOS);
        assert!(!cortada);
        assert_eq!(n.iter().map(|c| c.referencia).collect::<Vec<_>>(), vec![5, 4, 3, 2, 1]);
        let muchos: Vec<_> = (0..200).map(|i| cand(rol::PUSH_BUTTON, "b", (i, 0, 5, 5), true, None, i as u32)).collect();
        let (n, cortada) = numerar(muchos, MAX_ELEMENTOS);
        assert_eq!(n.len(), 150);
        assert!(cortada);
        let (n, cortada) = numerar(Vec::<Candidato<u32>>::new(), MAX_ELEMENTOS);
        assert!(n.is_empty() && !cortada);
    }

    #[test]
    fn nunca_se_lee_el_valor_de_una_contrasena_ni_algo_con_forma_de_clave() {
        assert_eq!(valor_para_prompt(rol::PASSWORD_TEXT, "", Some("secreto")), None);
        assert_eq!(valor_para_prompt(rol::TEXT, "password text", Some("secreto")), None);
        assert_eq!(valor_para_prompt(rol::ENTRY, "entry", Some("  hola   mundo ")), Some("hola mundo".into()));
        assert_eq!(valor_para_prompt(rol::PUSH_BUTTON, "", Some("x")), None, "solo campos de texto");
        assert_eq!(valor_para_prompt(rol::ENTRY, "", Some(&"a".repeat(100))).map(|v| v.len()), Some(LIMITE_VALOR));
        assert_eq!(valor_para_prompt(rol::ENTRY, "", Some("Zx81aaaaQQQQ9999bbbbCCCC")), None);
        assert_eq!(valor_para_prompt(rol::ENTRY, "", None), None);
        assert!(parece_clave("ab12cd34ef56gh78ij90kl"));
        assert!(!parece_clave("una frase con espacios y 123 números"));
        assert!(!parece_clave("corto123"));
        // La fila que ve TS: la contraseña sale como securetextfield y sin valor.
        let mut c = cand(rol::PASSWORD_TEXT, "Contraseña", (1, 2, 3, 4), true, Some("dialog"), 0);
        c.valor = Some("secreto".into());
        let info = info_de(7, &c);
        assert_eq!(info.role, "securetextfield");
        assert_eq!(info.value, None);
        let j = serde_json::to_value(&info).unwrap();
        assert_eq!(j, serde_json::json!({"n":7,"role":"securetextfield","x":1,"y":2,"w":3,"h":4,"title":"Contraseña","layer":"dialog"}));
        let des = info_de(1, &cand(rol::PUSH_BUTTON, "", (0, 0, 1, 1), false, None, 0));
        assert_eq!(serde_json::to_value(&des).unwrap(), serde_json::json!({"n":1,"role":"button","x":0,"y":0,"w":1,"h":1,"enabled":false}));
    }

    #[test]
    fn ff1221ni_una_contrasena_por_nombre_de_rol_tambien_sale_como_securetextfield() {
        let mut c = cand(rol::TEXT, "Clave", (1, 2, 3, 4), true, None, 0);
        c.nombre_rol_atspi = "password text".into();
        c.valor = Some("secreto".into());
        let info = info_de(1, &c);
        assert_eq!(info.role, "securetextfield");
        assert_eq!(info.value, None);
    }

    fn tabla_x11() -> TablaElementos {
        let mut pw = cand(rol::PASSWORD_TEXT, "Contraseña", (10, 20, 30, 40), true, Some("dialog"), 0);
        pw.valor = Some("secreto".into());
        let mut campo = cand(rol::ENTRY, "Nombre", (1, 2, 3, 4), true, None, 0);
        campo.valor = Some("maggie".into());
        let mut sin_titulo = cand(rol::PUSH_BUTTON, "", (5, 6, 7, 8), false, None, 0);
        sin_titulo.descripcion = "Cerrar la ventana".into();
        TablaElementos {
            tabla: "l3".into(),
            elementos: vec![info_de(1, &pw), info_de(2, &campo), info_de(3, &sin_titulo)],
            cortada: true,
            coordenadas: "pantalla",
            aviso: None,
        }
    }

    #[test]
    fn ff1221ni_la_tabla_de_atspi_pasa_a_la_tabla_nativa_del_contrato() {
        let t = a_tabla_nativa(tabla_x11()).expect("tabla");
        assert_eq!(t.tabla, "l3", "el id se conserva: `Elemento.tabla` lo resuelve");
        assert!(t.recortada);
        assert_eq!(t.coordenadas, None, "X11: píxeles globales de la raíz");
        assert_eq!(t.filas.len(), 3);
        let pw = &t.filas[0];
        assert!(pw.seguro && pw.valor.is_none(), "una contraseña nunca lleva valor");
        assert_eq!((pw.n, pw.rol.as_str(), pw.nombre.as_str(), pw.x, pw.y, pw.w, pw.h), (1, "securetextfield", "Contraseña", 10.0, 20.0, 30.0, 40.0));
        assert_eq!(pw.capa.as_deref(), Some("dialog"));
        assert!(!t.filas[1].seguro);
        assert_eq!(t.filas[1].valor.as_deref(), Some("maggie"));
        assert_eq!(t.filas[2].nombre, "Cerrar la ventana", "sin título, la ayuda");
        assert!(!t.filas[2].habilitado);
    }

    #[test]
    fn ff1221ni_en_wayland_la_tabla_dice_que_sus_rectangulos_son_de_la_ventana() {
        let mut w = tabla_x11();
        w.coordenadas = "ventana";
        assert_eq!(a_tabla_nativa(w).unwrap().coordenadas, Some("ventana"));
    }

    #[test]
    fn ff1221ni_sin_tabla_no_se_inventa_una() {
        assert_eq!(a_tabla_nativa(TablaElementos::vacia("pantalla", "sin-atspi: el bus de accesibilidad no responde")), Err(Rechazo::SinSoporte));
        assert_eq!(a_tabla_nativa(TablaElementos::vacia("ventana", "sin-ventana-accesible: x")), Err(Rechazo::SinSoporte));
    }

    #[test]
    fn que_se_lista() {
        let vis = [(1 << estado::SHOWING) | (1 << estado::VISIBLE), 0];
        assert!(se_lista(rol::PUSH_BUTTON, &vis, (0, 0, 5, 5), ""));
        assert!(!se_lista(rol::PUSH_BUTTON, &[1 << estado::VISIBLE, 0], (0, 0, 5, 5), "x"), "no se muestra");
        assert!(!se_lista(rol::PUSH_BUTTON, &vis, (0, 0, 0, 5), "x"), "sin tamaño");
        assert!(se_lista(rol::LABEL, &vis, (0, 0, 5, 5), "Hola"));
        assert!(!se_lista(rol::LABEL, &vis, (0, 0, 5, 5), "  "));
        assert!(!se_lista(rol::FRAME, &vis, (0, 0, 5, 5), "Ventana"));
    }

    #[test]
    fn el_elemento_debe_seguir_siendo_el_mismo() {
        let a = Foto { rol: rol::PUSH_BUTTON, nombre: "Aceptar".into(), marco: (10, 10, 50, 20), habilitado: true, origen: ":1.5".into() };
        assert_eq!(cambio_elemento(&a, Some(&a.clone())), None);
        assert_eq!(cambio_elemento(&a, Some(&Foto { marco: (11, 9, 50, 21), ..a.clone() })), None, "tolerancia de 1");
        assert_eq!(cambio_elemento(&a, Some(&Foto { marco: (13, 10, 50, 20), ..a.clone() })), Some("frame changed"));
        assert_eq!(cambio_elemento(&a, Some(&Foto { nombre: "Borrar".into(), ..a.clone() })), Some("label changed"));
        assert_eq!(cambio_elemento(&a, Some(&Foto { rol: rol::LINK, ..a.clone() })), Some("role changed"));
        assert_eq!(cambio_elemento(&a, Some(&Foto { origen: ":1.9".into(), ..a.clone() })), Some("element in another process"));
        assert_eq!(cambio_elemento(&a, None), Some("element gone"));
    }

    #[test]
    fn el_almacen_recuerda_ocho_tablas() {
        let mut al: Almacen<u32> = Almacen::default();
        let t1 = al.agregar(vec![cand(rol::PUSH_BUTTON, "a", (0, 0, 1, 1), true, None, 11)]);
        assert_eq!(t1, "l1");
        assert_eq!(al.buscar(None, 1).map(|c| c.referencia), Some(11));
        assert_eq!(al.buscar(Some("l1"), 1).map(|c| c.referencia), Some(11));
        assert!(al.buscar(None, 0).is_none());
        assert!(al.buscar(None, 2).is_none());
        for _ in 0..8 {
            al.agregar(vec![]);
        }
        assert!(al.buscar(Some("l1"), 1).is_none(), "la primera ya se olvidó");
        assert!(al.buscar(Some("nada"), 1).is_none());
        assert!(Almacen::<u32>::default().buscar(None, 1).is_none());
    }

    #[test]
    fn abrir_valida_sin_shell() {
        assert_eq!(clasificar_abrir("https://starseed.example/x?a=1"), Ok(Abrir::Enlace("https://starseed.example/x?a=1".into())));
        assert_eq!(clasificar_abrir("mailto:alguien@example.org"), Ok(Abrir::Enlace("mailto:alguien@example.org".into())));
        assert_eq!(clasificar_abrir("/home/x/Documentos"), Ok(Abrir::Ruta("/home/x/Documentos".into())));
        assert_eq!(clasificar_abrir("firefox"), Ok(Abrir::App("firefox".into())));
        assert_eq!(clasificar_abrir("org.gnome.Nautilus.desktop"), Ok(Abrir::App("org.gnome.Nautilus".into())));
        assert_eq!(clasificar_abrir("Visual Studio Code"), Ok(Abrir::App("Visual Studio Code".into())));
        for malo in [
            "",
            "   ",
            "--help",
            "-e firefox",
            "javascript:alert(1)",
            "file:///etc/passwd",
            "data:text/html,x",
            "firefox; rm -rf ~",
            "$(reboot)",
            "a`b`",
            "relativa/ruta",
            "/tmp/../etc/shadow",
            "/home/x/lanzador.desktop",
            "/home/x/script.sh",
            "/home/x/App.AppImage",
            "https://con espacio",
            "linea\nnueva",
        ] {
            assert!(clasificar_abrir(malo).is_err(), "debía rechazar «{malo}»");
        }
        assert!(clasificar_abrir(&format!("https://{}", "a".repeat(3000))).is_err());
    }

    #[test]
    fn desktop_por_id_o_por_nombre() {
        let d = "[Desktop Entry]\nType=Application\nName=Firefox\nName[es]=Firefox ES\nExec=firefox %u\n[Desktop Action nueva]\nName=Nueva ventana\n";
        assert_eq!(nombre_de_desktop(d), Some("Firefox".into()));
        assert_eq!(nombre_de_desktop("[Desktop Entry]\nType=Application\nName=X\nNoDisplay=true\n"), None);
        assert_eq!(nombre_de_desktop("[Desktop Entry]\nType=Link\nName=X\n"), None);
        assert_eq!(nombre_de_desktop("sin secciones"), None);
        assert!(coincide_app("firefox", "firefox", None));
        assert!(coincide_app("Nautilus", "org.gnome.Nautilus", None));
        assert!(coincide_app("visual studio code", "code", Some("Visual Studio Code")));
        assert!(!coincide_app("code", "codeblocks", Some("Code::Blocks")));
    }
}
