//! FF1221 · FFS1221-11 — Parte PURA del motor de entrada propia de Windows (sin sistema: se prueba en todas las plataformas).
//!
//! El motor (`control_entrada_propia_windows.rs`) solo traduce lo que aquí se planifica a `INPUT` de `SendInput` y a
//! llamadas de UI Automation. Todo lo que se puede decidir sin el sistema vive aquí, con sus pruebas:
//!
//! - nombre de tecla del sobre (`tecla`, los nombres de `src/lib/control-directo/gramatica-teclas.ts`) → código virtual
//!   (VK) de Windows. `codigo` es un código de macOS: solo se usa si falta el nombre, traducido primero a nombre;
//! - coordenadas → 0..65535 sobre el ESCRITORIO VIRTUAL (todas las pantallas, `MOUSEEVENTF_VIRTUALDESK`);
//! - líneas de rueda del sobre (convención de CGEvent) → `mouseData` de Windows;
//! - texto → unidades UTF-16 (`KEYEVENTF_UNICODE`, pares sustitutos en orden) con saltos de línea como Intro;
//! - qué se admite en modo `fondo` (nada que mueva el puntero de la persona);
//! - nivel de integridad (UIPI), bloqueo, foco de contraseña combinados «ante la duda, no»;
//! - tabla de elementos de UI Automation: roles, capas, orden y huella para volver a encontrar un elemento;
//! - plan de una orden `#N` según los patrones que ofrece el elemento;
//! - validación de lo que se abre con `ShellExecuteW` (sin cmd.exe, sin parámetros).
//!
//! Unidades: en Windows la app es «consciente de DPI por monitor» (Tauri), así que las coordenadas del sobre son PÍXELES
//! FÍSICOS del escritorio virtual (origen en la esquina superior izquierda de la pantalla principal; puede haber negativos a
//! la izquierda/arriba). Es lo mismo que dan `GetSystemMetrics(SM_*VIRTUALSCREEN)`, `GetCursorPos` y los rectángulos de UIA.

use crate::control_entrada_propia_logica::{
    AccionElemento, Boton, Evento, FilaElemento, Modo, Rechazo, TablaNativa, TipoEvento, MAX_SLEEP_MS, MAX_TEXTO,
};
use serde::Serialize;

/// Marca de `dwExtraInfo` en todo lo que inyecta StarSeed («SSOS»): el vigía de solo escucha (gancho de bajo nivel)
/// distingue así lo nuestro de la mano de la persona, sin adivinar por tiempos.
pub const MARCA_PROPIA: usize = 0x5353_4F53;

// ── Banderas de SendInput (winuser.h) ───────────────────────────────────────────────────────────────────────────────
pub const KEYEVENTF_EXTENDEDKEY: u32 = 0x0001;
pub const KEYEVENTF_KEYUP: u32 = 0x0002;
pub const KEYEVENTF_UNICODE: u32 = 0x0004;
pub const MOUSEEVENTF_MOVE: u32 = 0x0001;
pub const MOUSEEVENTF_LEFTDOWN: u32 = 0x0002;
pub const MOUSEEVENTF_LEFTUP: u32 = 0x0004;
pub const MOUSEEVENTF_RIGHTDOWN: u32 = 0x0008;
pub const MOUSEEVENTF_RIGHTUP: u32 = 0x0010;
pub const MOUSEEVENTF_MIDDLEDOWN: u32 = 0x0020;
pub const MOUSEEVENTF_MIDDLEUP: u32 = 0x0040;
pub const MOUSEEVENTF_WHEEL: u32 = 0x0800;
pub const MOUSEEVENTF_HWHEEL: u32 = 0x1000;
pub const MOUSEEVENTF_VIRTUALDESK: u32 = 0x4000;
pub const MOUSEEVENTF_ABSOLUTE: u32 = 0x8000;
/// Una «línea» de rueda en Windows.
pub const WHEEL_DELTA: i32 = 120;
/// Tope de líneas de rueda por evento (un sobre desbocado no hace girar la página mil veces).
pub const MAX_LINEAS_RUEDA: i32 = 50;

// ── Códigos virtuales (VK_*) ───────────────────────────────────────────────────────────────────────────────────────
pub const VK_BACK: u16 = 0x08;
pub const VK_TAB: u16 = 0x09;
pub const VK_RETURN: u16 = 0x0D;
pub const VK_SHIFT: u16 = 0x10;
pub const VK_CONTROL: u16 = 0x11;
pub const VK_MENU: u16 = 0x12;
pub const VK_CAPITAL: u16 = 0x14;
pub const VK_ESCAPE: u16 = 0x1B;
pub const VK_SPACE: u16 = 0x20;
pub const VK_PRIOR: u16 = 0x21;
pub const VK_NEXT: u16 = 0x22;
pub const VK_END: u16 = 0x23;
pub const VK_HOME: u16 = 0x24;
pub const VK_LEFT: u16 = 0x25;
pub const VK_UP: u16 = 0x26;
pub const VK_RIGHT: u16 = 0x27;
pub const VK_DOWN: u16 = 0x28;
pub const VK_INSERT: u16 = 0x2D;
pub const VK_DELETE: u16 = 0x2E;
pub const VK_LWIN: u16 = 0x5B;
pub const VK_RWIN: u16 = 0x5C;
pub const VK_F1: u16 = 0x70;
pub const VK_RSHIFT: u16 = 0xA1;
pub const VK_RCONTROL: u16 = 0xA3;
pub const VK_RMENU: u16 = 0xA5;
pub const VK_VOLUME_MUTE: u16 = 0xAD;
pub const VK_VOLUME_DOWN: u16 = 0xAE;
pub const VK_VOLUME_UP: u16 = 0xAF;
pub const VK_OEM_1: u16 = 0xBA; // ;
pub const VK_OEM_PLUS: u16 = 0xBB; // =
pub const VK_OEM_COMMA: u16 = 0xBC;
pub const VK_OEM_MINUS: u16 = 0xBD;
pub const VK_OEM_PERIOD: u16 = 0xBE;
pub const VK_OEM_2: u16 = 0xBF; // /
pub const VK_OEM_3: u16 = 0xC0; // `
pub const VK_OEM_4: u16 = 0xDB; // [
pub const VK_OEM_5: u16 = 0xDC; // \
pub const VK_OEM_6: u16 = 0xDD; // ]
pub const VK_OEM_7: u16 = 0xDE; // '

/// Alias de `ALIAS_TECLA` (gramatica-teclas.ts) → nombre canónico. El sobre ya llega normalizado; esto es por si acaso.
fn canonico(nombre: &str) -> String {
    let k = nombre.trim().to_lowercase();
    let c = match k.as_str() {
        "command" | "meta" | "super" | "win" | "⌘" => "cmd",
        "rightwin" => "rightcmd",
        "rightalt" => "rightoption",
        "rightctrl" => "rightcontrol",
        "alt" | "opt" | "⌥" => "option",
        "ctrl" | "ctl" | "⌃" => "control",
        "⇧" => "shift",
        "enter" | "ret" | "↩" => "return",
        "esc" => "escape",
        "backspace" | "bksp" => "delete",
        "del" => "forwarddelete",
        "pgup" | "page_up" => "pageup",
        "pgdn" | "page_down" => "pagedown",
        "arrowleft" => "left",
        "arrowright" => "right",
        "arrowup" => "up",
        "arrowdown" => "down",
        "spacebar" => "space",
        "minus" => "-",
        "equal" | "equals" => "=",
        "comma" => ",",
        "period" => ".",
        "slash" => "/",
        "backslash" => "\\",
        "semicolon" => ";",
        "quote" => "'",
        "backtick" | "grave" => "`",
        "plus" => "+",
        _ => return k,
    };
    c.to_string()
}

/// Nombre de tecla del sobre → (VK, ¿tecla extendida?). `None` = no hay equivalente en Windows (p. ej. `fn`).
/// `delete` es Retroceso (como en macOS y en gramatica-teclas.ts); suprimir es `forwarddelete`. `cmd` es la tecla Windows
/// y `option` es Alt (`VK_MENU`). `help` (la tecla de macOS en el sitio de Insert) se envía como Insert.
pub fn vk_de_tecla(nombre: &str) -> Option<(u16, bool)> {
    let k = canonico(nombre);
    let mut cs = k.chars();
    if let (Some(c), None) = (cs.next(), cs.next()) {
        if c.is_ascii_alphabetic() {
            return Some((c.to_ascii_uppercase() as u16, false));
        }
        if c.is_ascii_digit() {
            return Some((c as u16, false));
        }
        let vk = match c {
            '=' | '+' => VK_OEM_PLUS,
            '-' => VK_OEM_MINUS,
            ']' => VK_OEM_6,
            '[' => VK_OEM_4,
            '\'' => VK_OEM_7,
            ';' => VK_OEM_1,
            '\\' => VK_OEM_5,
            ',' => VK_OEM_COMMA,
            '/' => VK_OEM_2,
            '.' => VK_OEM_PERIOD,
            '`' => VK_OEM_3,
            _ => return None,
        };
        return Some((vk, false));
    }
    if let Some(n) = k.strip_prefix('f') {
        if let Ok(n) = n.parse::<u16>() {
            if (1..=12).contains(&n) {
                return Some((VK_F1 + n - 1, false));
            }
            return None;
        }
    }
    let r = match k.as_str() {
        "return" => (VK_RETURN, false),
        "tab" => (VK_TAB, false),
        "space" => (VK_SPACE, false),
        "delete" => (VK_BACK, false),
        "escape" => (VK_ESCAPE, false),
        "forwarddelete" => (VK_DELETE, true),
        "help" => (VK_INSERT, true),
        "home" => (VK_HOME, true),
        "end" => (VK_END, true),
        "pageup" => (VK_PRIOR, true),
        "pagedown" => (VK_NEXT, true),
        "left" => (VK_LEFT, true),
        "right" => (VK_RIGHT, true),
        "up" => (VK_UP, true),
        "down" => (VK_DOWN, true),
        "capslock" => (VK_CAPITAL, false),
        "volumeup" => (VK_VOLUME_UP, true),
        "volumedown" => (VK_VOLUME_DOWN, true),
        "mute" => (VK_VOLUME_MUTE, true),
        "cmd" => (VK_LWIN, true),
        "rightcmd" => (VK_RWIN, true),
        "shift" => (VK_SHIFT, false),
        "rightshift" => (VK_RSHIFT, false),
        "option" => (VK_MENU, false),
        "rightoption" => (VK_RMENU, true),
        "control" => (VK_CONTROL, false),
        "rightcontrol" => (VK_RCONTROL, true),
        _ => return None, // fn y lo desconocido
    };
    Some(r)
}

/// Código virtual de macOS (`CODIGOS_TECLA` de gramatica-teclas.ts) → nombre. Solo para sobres sin `tecla`.
pub fn nombre_de_codigo_macos(codigo: u32) -> Option<&'static str> {
    const T: &[(u32, &str)] = &[
        (0, "a"), (1, "s"), (2, "d"), (3, "f"), (4, "h"), (5, "g"), (6, "z"), (7, "x"), (8, "c"), (9, "v"), (11, "b"),
        (12, "q"), (13, "w"), (14, "e"), (15, "r"), (16, "y"), (17, "t"), (31, "o"), (32, "u"), (34, "i"), (35, "p"),
        (37, "l"), (38, "j"), (40, "k"), (45, "n"), (46, "m"), (18, "1"), (19, "2"), (20, "3"), (21, "4"), (22, "6"),
        (23, "5"), (25, "9"), (26, "7"), (28, "8"), (29, "0"), (24, "="), (27, "-"), (30, "]"), (33, "["), (39, "'"),
        (41, ";"), (42, "\\"), (43, ","), (44, "/"), (47, "."), (50, "`"), (36, "return"), (48, "tab"), (49, "space"),
        (51, "delete"), (53, "escape"), (117, "forwarddelete"), (115, "home"), (119, "end"), (116, "pageup"),
        (121, "pagedown"), (123, "left"), (124, "right"), (125, "down"), (126, "up"), (114, "help"), (57, "capslock"),
        (122, "f1"), (120, "f2"), (99, "f3"), (118, "f4"), (96, "f5"), (97, "f6"), (98, "f7"), (100, "f8"), (101, "f9"),
        (109, "f10"), (103, "f11"), (111, "f12"), (72, "volumeup"), (73, "volumedown"), (74, "mute"), (55, "cmd"),
        (56, "shift"), (58, "option"), (59, "control"), (63, "fn"), (54, "rightcmd"), (60, "rightshift"),
        (61, "rightoption"), (62, "rightcontrol"),
    ];
    T.iter().find(|(c, _)| *c == codigo).map(|(_, n)| *n)
}

/// VK de un evento de tecla: por nombre; si no trae nombre, por el código de macOS traducido a nombre.
pub fn vk_de_evento(e: &Evento) -> Option<(u16, bool)> {
    match e.tecla.as_deref().filter(|t| !t.trim().is_empty()) {
        Some(t) => vk_de_tecla(t),
        None => vk_de_tecla(nombre_de_codigo_macos(e.codigo?)?),
    }
}

/// (FF1221NR) ¿Pone un carácter este VK? Letras, cifras, espacio, teclado numérico y los OEM de signos.
pub fn vk_escribe(vk: u16) -> bool {
    matches!(vk, 0x30..=0x39 | 0x41..=0x5A | VK_SPACE | 0x60..=0x6F | 0xBA..=0xC0 | 0xDB..=0xDF | 0xE2)
}

/// (FF1221NR) `MotorEntradaPropia::tecla_escribe` en Windows: sobre el VK RESUELTO (con sus alias: `period`, `minus`…).
/// Sin VK escribe (ante la duda, sí). Ctrl/Win+V pega, y Mayúsculas+Insert también.
pub fn tecla_escribe(e: &Evento) -> bool {
    let b = e.banderas.unwrap_or(0);
    match vk_de_evento(e) {
        None => true,
        Some((VK_INSERT, _)) if b & crate::control_entrada_propia_logica::MASCARA_SHIFT != 0 => true,
        Some((vk, _)) => crate::control_entrada_propia_logica::escribe_con_banderas(b, vk_escribe(vk), vk == 0x56),
    }
}

// ── Escritorio virtual y coordenadas ───────────────────────────────────────────────────────────────────────────────

/// El escritorio virtual en píxeles físicos (`SM_XVIRTUALSCREEN`, `SM_YVIRTUALSCREEN`, `SM_CXVIRTUALSCREEN`, `SM_CYVIRTUALSCREEN`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Escritorio {
    pub x: i32,
    pub y: i32,
    pub ancho: i32,
    pub alto: i32,
}

/// Punto global (píxeles físicos) → coordenadas absolutas 0..65535 sobre el escritorio virtual. Un punto fuera del
/// escritorio (más de medio píxel) o un escritorio vacío → `None`: no se adivina dónde quería tocar.
pub fn normalizar(px: f64, py: f64, e: &Escritorio) -> Option<(i32, i32)> {
    if e.ancho <= 0 || e.alto <= 0 || !px.is_finite() || !py.is_finite() {
        return None;
    }
    let rx = px - e.x as f64;
    let ry = py - e.y as f64;
    let (mx, my) = ((e.ancho - 1) as f64, (e.alto - 1) as f64);
    if rx < -0.5 || ry < -0.5 || rx > mx + 0.5 || ry > my + 0.5 {
        return None;
    }
    let n = |r: f64, m: f64| -> i32 {
        if m <= 0.0 {
            return 0;
        }
        ((r.clamp(0.0, m) * 65_535.0) / m).round() as i32
    };
    Some((n(rx, mx), n(ry, my)))
}

/// Líneas del sobre (convención de CGEvent que usa `planificarEventos`: `dy` positivo = hacia arriba, `dx` positivo =
/// hacia la izquierda) → (`mouseData` vertical, `mouseData` horizontal) de Windows (rueda positiva = arriba;
/// rueda horizontal positiva = derecha). Recortado a `MAX_LINEAS_RUEDA`.
pub fn rueda(dx: f64, dy: f64) -> (i32, i32) {
    let l = |v: f64| -> i32 {
        if !v.is_finite() {
            return 0;
        }
        (v.round() as i64).clamp(-(MAX_LINEAS_RUEDA as i64), MAX_LINEAS_RUEDA as i64) as i32
    };
    (l(dy) * WHEEL_DELTA, -l(dx) * WHEEL_DELTA)
}

// ── Plan de pasos (lo que el motor convierte a INPUT) ──────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PulsoRaton {
    pub dx: i32,
    pub dy: i32,
    pub datos: i32,
    pub banderas: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PulsoTecla {
    /// Código virtual (0 con `KEYEVENTF_UNICODE`).
    pub vk: u16,
    /// Unidad UTF-16 con `KEYEVENTF_UNICODE`; 0 si no.
    pub unidad: u16,
    pub banderas: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Paso {
    Raton(PulsoRaton),
    Tecla(PulsoTecla),
    Dormir(u64),
}

/// ¿Admite el modo `fondo` este evento? En Windows no hay forma de pulsar o mover «en una ventana» sin mover el puntero
/// de la persona, así que los eventos de puntero en `fondo` se niegan (`SinSoporte`), nunca se convierten en movimiento.
/// Las teclas, el texto y las pausas van a la ventana con el foco sin tocar el puntero; la rueda sin `x`/`y` va a lo que
/// haya bajo el puntero, donde la persona lo dejó.
pub fn admitido_en_fondo(e: &Evento) -> bool {
    match e.tipo {
        TipoEvento::MouseMove | TipoEvento::MouseDown | TipoEvento::MouseUp | TipoEvento::MouseDrag => false,
        // (FF1221NR) La rueda sin x/y iría a lo que haya bajo el puntero de la persona: en fondo, no (como macOS).
        TipoEvento::Scroll => false,
        TipoEvento::KeyDown | TipoEvento::KeyUp | TipoEvento::Unicode | TipoEvento::Sleep => true,
    }
}

fn banderas_boton(b: Boton, abajo: bool) -> u32 {
    match (b, abajo) {
        (Boton::Left, true) => MOUSEEVENTF_LEFTDOWN,
        (Boton::Left, false) => MOUSEEVENTF_LEFTUP,
        (Boton::Right, true) => MOUSEEVENTF_RIGHTDOWN,
        (Boton::Right, false) => MOUSEEVENTF_RIGHTUP,
        (Boton::Middle, true) => MOUSEEVENTF_MIDDLEDOWN,
        (Boton::Middle, false) => MOUSEEVENTF_MIDDLEUP,
    }
}

/// Texto → pulsos `KEYEVENTF_UNICODE` (abajo y arriba por unidad UTF-16; un emoji son dos unidades, alta y baja, en ese
/// orden). `\r\n`, `\r` y `\n` son Intro (`VK_RETURN`) y `\t` es Tab: muchas apps ignoran esos caracteres como Unicode.
pub fn pulsos_texto(texto: &str) -> Vec<PulsoTecla> {
    let mut v = Vec::new();
    let vk = |v: &mut Vec<PulsoTecla>, k: u16| {
        v.push(PulsoTecla { vk: k, unidad: 0, banderas: 0 });
        v.push(PulsoTecla { vk: k, unidad: 0, banderas: KEYEVENTF_KEYUP });
    };
    let mut cs = texto.chars().peekable();
    while let Some(c) = cs.next() {
        match c {
            '\r' => {
                if cs.peek() == Some(&'\n') {
                    cs.next();
                }
                vk(&mut v, VK_RETURN);
            }
            '\n' => vk(&mut v, VK_RETURN),
            '\t' => vk(&mut v, VK_TAB),
            _ => {
                let mut b = [0u16; 2];
                for u in c.encode_utf16(&mut b) {
                    v.push(PulsoTecla { vk: 0, unidad: *u, banderas: KEYEVENTF_UNICODE });
                    v.push(PulsoTecla { vk: 0, unidad: *u, banderas: KEYEVENTF_UNICODE | KEYEVENTF_KEYUP });
                }
            }
        }
    }
    v
}

/// Traduce los eventos del sobre a pasos de `SendInput`. Se planifica TODO antes de inyectar nada: si un evento no se
/// puede hacer en Windows (tecla sin equivalente, puntero en `fondo`, punto fuera del escritorio), no se hace ninguno.
pub fn planificar(eventos: &[Evento], modo: Modo, escritorio: &Escritorio) -> Result<Vec<Paso>, Rechazo> {
    let mut pasos = Vec::new();
    for e in eventos {
        if modo == Modo::Fondo && !admitido_en_fondo(e) {
            return Err(Rechazo::SinSoporte);
        }
        let absoluto = |e: &Evento| -> Result<Option<(i32, i32)>, Rechazo> {
            match (e.x, e.y) {
                (Some(x), Some(y)) => normalizar(x, y, escritorio).map(Some).ok_or(Rechazo::SobreInvalido),
                (None, None) => Ok(None),
                _ => Err(Rechazo::SobreInvalido),
            }
        };
        let mover = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK;
        match e.tipo {
            TipoEvento::MouseMove | TipoEvento::MouseDrag => {
                // Arrastrar es moverse con el botón ya pulsado (lo pulsó un `mouse_down` anterior).
                if let Some((dx, dy)) = absoluto(e)? {
                    pasos.push(Paso::Raton(PulsoRaton { dx, dy, datos: 0, banderas: mover }));
                }
            }
            TipoEvento::MouseDown | TipoEvento::MouseUp => {
                let b = banderas_boton(e.boton.unwrap_or(Boton::Left), e.tipo == TipoEvento::MouseDown);
                let p = match absoluto(e)? {
                    Some((dx, dy)) => PulsoRaton { dx, dy, datos: 0, banderas: mover | b },
                    None => PulsoRaton { dx: 0, dy: 0, datos: 0, banderas: b },
                };
                pasos.push(Paso::Raton(p));
            }
            TipoEvento::Scroll => {
                if let Some((dx, dy)) = absoluto(e)? {
                    pasos.push(Paso::Raton(PulsoRaton { dx, dy, datos: 0, banderas: mover }));
                }
                let (v, h) = rueda(e.dx.unwrap_or(0.0), e.dy.unwrap_or(0.0));
                if v != 0 {
                    pasos.push(Paso::Raton(PulsoRaton { dx: 0, dy: 0, datos: v, banderas: MOUSEEVENTF_WHEEL }));
                }
                if h != 0 {
                    pasos.push(Paso::Raton(PulsoRaton { dx: 0, dy: 0, datos: h, banderas: MOUSEEVENTF_HWHEEL }));
                }
            }
            TipoEvento::KeyDown | TipoEvento::KeyUp => {
                let (vk, ext) = vk_de_evento(e).ok_or(Rechazo::SinSoporte)?;
                let mut b = if ext { KEYEVENTF_EXTENDEDKEY } else { 0 };
                if e.tipo == TipoEvento::KeyUp {
                    b |= KEYEVENTF_KEYUP;
                }
                pasos.push(Paso::Tecla(PulsoTecla { vk, unidad: 0, banderas: b }));
            }
            TipoEvento::Unicode => {
                let t = e.texto.as_deref().unwrap_or("");
                if t.is_empty() || t.chars().count() > MAX_TEXTO {
                    return Err(Rechazo::SobreInvalido);
                }
                pasos.extend(pulsos_texto(t).into_iter().map(Paso::Tecla));
            }
            TipoEvento::Sleep => {
                let ms = e.ms.unwrap_or(0).min(MAX_SLEEP_MS);
                if ms > 0 {
                    pasos.push(Paso::Dormir(ms));
                }
            }
        }
    }
    Ok(pasos)
}

/// Teclas y botones que dejó pulsados lo inyectado (para `soltar_todo`, también al parar o al pausar).
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct Sostenidas {
    teclas: Vec<(u16, bool)>,
    botones: Vec<Boton>,
}

impl Sostenidas {
    /// Sin nada pulsado (`const` para la estática del motor).
    pub const fn nueva() -> Self {
        Sostenidas { teclas: Vec::new(), botones: Vec::new() }
    }

    /// Anota un paso YA inyectado.
    pub fn anotar(&mut self, p: &Paso) {
        match p {
            Paso::Tecla(t) if t.banderas & KEYEVENTF_UNICODE == 0 => {
                let ext = t.banderas & KEYEVENTF_EXTENDEDKEY != 0;
                self.teclas.retain(|(vk, _)| *vk != t.vk);
                if t.banderas & KEYEVENTF_KEYUP == 0 {
                    self.teclas.push((t.vk, ext));
                }
            }
            Paso::Raton(r) => {
                for (b, abajo, arriba) in [
                    (Boton::Left, MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP),
                    (Boton::Right, MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP),
                    (Boton::Middle, MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP),
                ] {
                    if r.banderas & arriba != 0 {
                        self.botones.retain(|x| *x != b);
                    } else if r.banderas & abajo != 0 && !self.botones.contains(&b) {
                        self.botones.push(b);
                    }
                }
            }
            _ => {}
        }
    }

    /// Los pasos que lo sueltan todo (teclas en orden inverso) y deja la cuenta a cero.
    pub fn soltar(&mut self) -> Vec<Paso> {
        let mut v: Vec<Paso> = self
            .botones
            .drain(..)
            .map(|b| Paso::Raton(PulsoRaton { dx: 0, dy: 0, datos: 0, banderas: banderas_boton(b, false) }))
            .collect();
        for (vk, ext) in self.teclas.drain(..).rev() {
            let b = KEYEVENTF_KEYUP | if ext { KEYEVENTF_EXTENDEDKEY } else { 0 };
            v.push(Paso::Tecla(PulsoTecla { vk, unidad: 0, banderas: b }));
        }
        v
    }

    #[cfg(test)]
    pub fn vacias(&self) -> bool {
        self.teclas.is_empty() && self.botones.is_empty()
    }
}

// ── Lo que solo el sistema sabe, combinado «ante la duda, no» ──────────────────────────────────────────────────────

/// Estado de bloqueo de `WTSQuerySessionInformationW(WTSSessionInfoEx)` → `SessionFlags`.
pub const WTS_SESSIONSTATE_LOCK: i32 = 0;
pub const WTS_SESSIONSTATE_UNLOCK: i32 = 1;

/// Bloqueo: `escritorio_entrada_ajeno` es `prestamo_ventana::sistema::pantalla_bloqueada()` (el escritorio de entrada
/// no es el nuestro: Winlogon, UAC, salvapantallas con contraseña; o la llamada falló). La marca de la sesión WTS lo
/// confirma; si dice bloqueada, manda. Sin ninguna de las dos señales, no se sabe (`None`, que `decidir` trata como bloqueo).
pub fn bloqueo(escritorio_entrada_ajeno: Option<bool>, wts: Option<i32>) -> Option<bool> {
    if escritorio_entrada_ajeno == Some(true) || wts == Some(WTS_SESSIONSTATE_LOCK) {
        return Some(true);
    }
    match (escritorio_entrada_ajeno, wts) {
        (Some(false), _) => Some(false),
        (None, Some(WTS_SESSIONSTATE_UNLOCK)) => Some(false),
        _ => None,
    }
}

/// Contraseña con el foco: UI Automation (`IsPassword` del elemento con el foco) manda; el «Edit» clásico con
/// `ES_PASSWORD` la confirma. Si UIA no contesta y el Edit clásico no lo es, NO se sabe (`None`): el texto se niega.
pub fn foco_contrasena(uia: Option<bool>, edit_clasico_contrasena: bool) -> Option<bool> {
    if edit_clasico_contrasena || uia == Some(true) {
        return Some(true);
    }
    uia
}

/// Lo que se sabe del proceso de la ventana en primer plano.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum IntegridadPrimerPlano {
    /// No hay ventana en primer plano (escritorio vacío): no hay nada más alto que nos bloquee.
    SinVentana,
    /// RID del nivel de integridad (`SECURITY_MANDATORY_*_RID`).
    Nivel(u32),
    /// Hay ventana pero no se pudo leer su nivel (proceso protegido, sin acceso).
    Desconocida,
}

#[cfg(test)]
pub const INTEGRIDAD_MEDIA: u32 = 0x2000;
#[cfg(test)]
pub const INTEGRIDAD_ALTA: u32 = 0x3000;
#[cfg(test)]
pub const INTEGRIDAD_SISTEMA: u32 = 0x4000;

/// UIPI: Windows descarta EN SILENCIO lo que inyectamos en una ventana de integridad más alta (una app «como
/// administrador», el Administrador de tareas). `SendInput` no avisa, y un motor nunca dice «ejecutado» sin efecto: así
/// que con una ventana más alta, o sin poder saberlo, el permiso del sistema es `Some(false)` → `SinPermisoSistema`.
pub fn permiso_uipi(propia: Option<u32>, primer_plano: IntegridadPrimerPlano) -> Option<bool> {
    match (propia, primer_plano) {
        (_, IntegridadPrimerPlano::SinVentana) => Some(true),
        (Some(p), IntegridadPrimerPlano::Nivel(a)) => Some(a <= p),
        _ => Some(false),
    }
}

/// El texto con que se explica el `SinPermisoSistema` de UIPI (va a `observado`/registro, nunca contenido de pantalla).
pub const MOTIVO_UIPI: &str =
    "La ventana en primer plano se ejecuta con más privilegios (administrador) que StarSeed OS: Windows descarta la entrada \
     que le mandemos sin avisar, así que no se intenta.";

// ── Tabla de elementos (UI Automation) ─────────────────────────────────────────────────────────────────────────────

/// Tope de la tabla (`MAX_ELEMENTOS` de tabla-elementos.ts).
pub const MAX_ELEMENTOS: usize = 150;
pub const LIMITE_NOMBRE: usize = 120;
pub const LIMITE_VALOR: usize = 60;
/// Tolerancia de píxeles para dar por bueno el rectángulo guardado al volver a buscar un elemento.
pub const TOLERANCIA_MARCO: i32 = 1;

/// `UIA_*ControlTypeId` (UIAutomationClient.h).
pub mod tipo_uia {
    pub const BUTTON: i32 = 50000;
    pub const CALENDAR: i32 = 50001;
    pub const CHECKBOX: i32 = 50002;
    pub const COMBOBOX: i32 = 50003;
    pub const EDIT: i32 = 50004;
    pub const HYPERLINK: i32 = 50005;
    pub const IMAGE: i32 = 50006;
    pub const LISTITEM: i32 = 50007;
    pub const LIST: i32 = 50008;
    pub const MENU: i32 = 50009;
    pub const MENUBAR: i32 = 50010;
    pub const MENUITEM: i32 = 50011;
    pub const PROGRESSBAR: i32 = 50012;
    pub const RADIOBUTTON: i32 = 50013;
    pub const SCROLLBAR: i32 = 50014;
    pub const SLIDER: i32 = 50015;
    pub const SPINNER: i32 = 50016;
    pub const STATUSBAR: i32 = 50017;
    pub const TAB: i32 = 50018;
    pub const TABITEM: i32 = 50019;
    pub const TEXT: i32 = 50020;
    pub const TOOLBAR: i32 = 50021;
    pub const TOOLTIP: i32 = 50022;
    pub const TREE: i32 = 50023;
    pub const TREEITEM: i32 = 50024;
    pub const CUSTOM: i32 = 50025;
    pub const GROUP: i32 = 50026;
    pub const THUMB: i32 = 50027;
    pub const DATAGRID: i32 = 50028;
    pub const DATAITEM: i32 = 50029;
    pub const DOCUMENT: i32 = 50030;
    pub const SPLITBUTTON: i32 = 50031;
    pub const WINDOW: i32 = 50032;
    pub const PANE: i32 = 50033;
    pub const HEADER: i32 = 50034;
    pub const HEADERITEM: i32 = 50035;
    pub const TABLE: i32 = 50036;
    pub const TITLEBAR: i32 = 50037;
    pub const SEPARATOR: i32 = 50038;
    pub const SEMANTICZOOM: i32 = 50039;
    pub const APPBAR: i32 = 50040;
}

/// Rol al estilo de la tabla de Freefall (AXButton, AXTextField…), el mismo vocabulario que `rolDom` de tabla-elementos.ts.
pub fn rol_de_tipo(tipo: i32) -> &'static str {
    use tipo_uia::*;
    match tipo {
        BUTTON | SPLITBUTTON => "AXButton",
        CHECKBOX => "AXCheckBox",
        RADIOBUTTON => "AXRadioButton",
        COMBOBOX => "AXComboBox",
        EDIT => "AXTextField",
        DOCUMENT => "AXTextArea",
        HYPERLINK => "AXLink",
        IMAGE => "AXImage",
        LIST => "AXList",
        LISTITEM | DATAITEM => "AXRow",
        MENU => "AXMenu",
        MENUBAR => "AXMenuBar",
        MENUITEM => "AXMenuItem",
        PROGRESSBAR => "AXProgressIndicator",
        SCROLLBAR => "AXScrollBar",
        SLIDER | THUMB => "AXSlider",
        SPINNER => "AXIncrementor",
        TAB => "AXTabGroup",
        TABITEM => "AXTab",
        TEXT => "AXStaticText",
        TOOLBAR => "AXToolbar",
        TREE => "AXOutline",
        TREEITEM => "AXOutlineRow",
        DATAGRID | TABLE => "AXTable",
        HEADER | HEADERITEM => "AXCell",
        WINDOW => "AXWindow",
        GROUP | PANE | CUSTOM | APPBAR | SEMANTICZOOM | CALENDAR | STATUSBAR => "AXGroup",
        _ => "AXUnknown",
    }
}

/// ¿Es un control con el que se hace algo (pulsar, elegir, escribir)? El texto estático, las imágenes y los contenedores
/// van al final de la tabla como en Freefall.
pub fn es_accionable(tipo: i32) -> bool {
    use tipo_uia::*;
    matches!(
        tipo,
        BUTTON | SPLITBUTTON | CHECKBOX | RADIOBUTTON | COMBOBOX | EDIT | DOCUMENT | HYPERLINK | LISTITEM | DATAITEM
            | MENUITEM | SLIDER | SPINNER | TABITEM | TREEITEM | HEADERITEM
    )
}

/// ¿Vale la pena listar este tipo? Las barras de título, separadores, barras de desplazamiento y contenedores vacíos no.
pub fn se_lista(tipo: i32, tiene_nombre: bool) -> bool {
    use tipo_uia::*;
    match tipo {
        TITLEBAR | SEPARATOR | SCROLLBAR | THUMB | WINDOW | PANE | GROUP | CUSTOM | TOOLBAR | MENUBAR | MENU | TAB
        | LIST | TREE | DATAGRID | TABLE | HEADER | STATUSBAR | APPBAR | SEMANTICZOOM => false,
        TEXT | IMAGE | PROGRESSBAR | TOOLTIP => tiene_nombre,
        _ => true,
    }
}

/// De dónde salió el elemento al recorrer.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Fuente {
    /// La ventana en primer plano (ventana normal).
    Ventana,
    /// La ventana en primer plano es un diálogo (modal o con dueño).
    Dialogo,
    /// Un menú emergente del mismo proceso (`#32768` o UIA Menu de primer nivel).
    MenuEmergente,
}

/// Capa de `CAPAS` de tabla-elementos.ts: lo que está en un menú o diálogo abierto va primero.
pub fn capa_de_fuente(f: Fuente) -> Option<&'static str> {
    match f {
        Fuente::Ventana => None,
        Fuente::Dialogo => Some("dialog"),
        Fuente::MenuEmergente => Some("menu"),
    }
}

/// Lo que viaja en la tabla (`InfoElemento` de tabla-elementos.ts). Rectángulo en píxeles físicos globales (el mismo
/// espacio que los eventos). NUNCA lleva el valor de un campo de contraseña.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct InfoElementoWin {
    pub n: u32,
    pub role: &'static str,
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub value: Option<String>,
    /// Solo `false` (como `enabled?: false` de TS).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub enabled: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub layer: Option<&'static str>,
    /// `true` si UIA dice que es un campo de contraseña, o no se pudo saber en un campo de texto.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub secure: bool,
}

/// La tabla que se entrega al núcleo (y de ahí a TS).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TablaElementosWin {
    /// Identificador de la tabla («w1», «w2»…): un `#N` con otra tabla no se resuelve.
    pub table: String,
    /// Título de la ventana en primer plano (recortado).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ventana: Option<String>,
    pub items: Vec<InfoElementoWin>,
    /// Había más de `MAX_ELEMENTOS`.
    pub truncated: bool,
}

/// (FF1221NI) La tabla de UI Automation en la forma del contrato (`TablaNativa`), con el mismo id. Rectángulos en
/// píxeles físicos globales (el espacio de los eventos). Un campo seguro nunca lleva valor.
pub fn a_tabla_nativa(t: TablaElementosWin) -> TablaNativa {
    let filas = t
        .items
        .into_iter()
        .map(|e| FilaElemento {
            n: e.n,
            rol: e.role.to_string(),
            nombre: e.title.or(e.id).unwrap_or_default(),
            x: e.x as f64,
            y: e.y as f64,
            w: e.w as f64,
            h: e.h as f64,
            habilitado: e.enabled != Some(false),
            capa: e.layer.map(str::to_string),
            seguro: e.secure,
            valor: if e.secure { None } else { e.value },
        })
        .collect();
    TablaNativa { tabla: t.table, app: None, filas, recortada: t.truncated, coordenadas: None }
}

/// Un elemento recogido del sistema, antes de numerar.
#[derive(Debug, Clone, PartialEq)]
pub struct Candidato {
    pub tipo: i32,
    pub nombre: String,
    pub id_automatizacion: String,
    /// `None` si no se pudo leer (campo de contraseña, o no se sabe): nunca se rellena para contraseñas.
    pub valor: Option<String>,
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
    pub habilitado: bool,
    /// `IsPassword` de UIA (`None` = no contestó).
    pub contrasena: Option<bool>,
    pub fuente: Fuente,
}

/// Recorta a `max` caracteres (no bytes) y quita saltos de línea.
pub fn recortar(s: &str, max: usize) -> String {
    let limpio: String = s.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    let t = limpio.trim();
    if t.chars().count() <= max {
        return t.to_string();
    }
    let mut r: String = t.chars().take(max.saturating_sub(1)).collect();
    r.push('…');
    r
}

fn es_campo_texto(tipo: i32) -> bool {
    tipo == tipo_uia::EDIT || tipo == tipo_uia::DOCUMENT || tipo == tipo_uia::COMBOBOX
}

/// Numera como `numerarElementos` de tabla-elementos.ts: primero lo de un menú o diálogo abierto; dentro de cada grupo,
/// controles habilitados, luego deshabilitados, luego lo no accionable; cada grupo en orden de lectura (filas de 8 px,
/// luego x). Se descartan rectángulos vacíos y tipos que no se listan; se recorta a `limite`. Devuelve la tabla y,
/// para cada número, el índice del candidato de origen (para la huella).
pub fn numerar(candidatos: &[Candidato], limite: usize) -> (Vec<InfoElementoWin>, Vec<usize>, bool) {
    let mut idx: Vec<usize> = candidatos
        .iter()
        .enumerate()
        .filter(|(_, c)| c.w > 0 && c.h > 0 && se_lista(c.tipo, !c.nombre.trim().is_empty()))
        .map(|(i, _)| i)
        .collect();
    let grupo = |c: &Candidato| -> i32 {
        let capa = if capa_de_fuente(c.fuente).is_none() { 3 } else { 0 };
        capa + if es_accionable(c.tipo) { if c.habilitado { 0 } else { 1 } } else { 2 }
    };
    idx.sort_by_key(|&i| {
        let c = &candidatos[i];
        (grupo(c), c.y.div_euclid(8), c.x, i)
    });
    let cortada = idx.len() > limite;
    idx.truncate(limite);
    let items = idx
        .iter()
        .enumerate()
        .map(|(k, &i)| {
            let c = &candidatos[i];
            // Un campo de texto que no sabe decir si es contraseña se trata como contraseña: ni valor ni escritura.
            let secreto = c.contrasena == Some(true) || (c.contrasena.is_none() && es_campo_texto(c.tipo));
            let opt = |s: &str, m: usize| Some(recortar(s, m)).filter(|t| !t.is_empty());
            InfoElementoWin {
                n: (k + 1) as u32,
                role: rol_de_tipo(c.tipo),
                x: c.x,
                y: c.y,
                w: c.w,
                h: c.h,
                title: opt(&c.nombre, LIMITE_NOMBRE),
                id: opt(&c.id_automatizacion, LIMITE_NOMBRE),
                value: if secreto { None } else { c.valor.as_deref().and_then(|v| opt(v, LIMITE_VALOR)) },
                enabled: if c.habilitado { None } else { Some(false) },
                layer: capa_de_fuente(c.fuente),
                secure: secreto,
            }
        })
        .collect();
    (items, idx, cortada)
}

/// Lo que se guarda de cada número para volver a encontrar el elemento al actuar (las referencias COM no se guardan
/// entre hilos): tipo, nombre, id de automatización y rectángulo.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Huella {
    pub tipo: i32,
    pub nombre: String,
    pub id_automatizacion: String,
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

impl Huella {
    pub fn de(c: &Candidato) -> Self {
        Huella { tipo: c.tipo, nombre: c.nombre.clone(), id_automatizacion: c.id_automatizacion.clone(), x: c.x, y: c.y, w: c.w, h: c.h }
    }
}

/// Busca entre los candidatos de ahora el que tiene la misma huella (mismo tipo, nombre e id; rectángulo dentro de
/// `TOLERANCIA_MARCO`). Si hay cero o más de uno, `None`: la tabla está vieja o es ambigua y no se actúa a ciegas.
pub fn buscar_por_huella(h: &Huella, ahora: &[Huella]) -> Option<usize> {
    let cerca = |a: i32, b: i32| (a - b).abs() <= TOLERANCIA_MARCO;
    let mut hallado = None;
    for (i, c) in ahora.iter().enumerate() {
        if c.tipo == h.tipo
            && c.nombre == h.nombre
            && c.id_automatizacion == h.id_automatizacion
            && cerca(c.x, h.x)
            && cerca(c.y, h.y)
            && cerca(c.w, h.w)
            && cerca(c.h, h.h)
        {
            if hallado.is_some() {
                return None;
            }
            hallado = Some(i);
        }
    }
    hallado
}

/// Centro de un rectángulo (para `point` y el clic de reserva en `conducir`).
pub fn centro(h: &Huella) -> (f64, f64) {
    (h.x as f64 + h.w as f64 / 2.0, h.y as f64 + h.h as f64 / 2.0)
}

/// Patrones de UIA que ofrece el elemento.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Patrones {
    pub invocar: bool,
    pub alternar: bool,
    pub seleccionar: bool,
    pub valor: bool,
    pub valor_solo_lectura: bool,
}

/// Lo que se hará sobre el elemento.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AccionUia {
    Invocar,
    Alternar,
    Seleccionar,
    PonerValor(String),
    Foco,
    /// Solo en `conducir`: foco y luego texto con `SendInput` (sin patrón Value).
    FocoYTeclear(String),
    /// Solo en `conducir`: clic izquierdo en el centro.
    ClicCentro,
    /// Solo en `conducir`: llevar el puntero al centro.
    MoverCentro,
}

/// Plan de una orden `#N`. `contrasena` es `IsPassword` del PROPIO elemento (no del foco): escribir en él exige saber
/// que no lo es. En `fondo` solo patrones de UIA; el puntero solo se mueve en `conducir`.
pub fn plan_elemento(accion: AccionElemento, modo: Modo, p: Patrones, contrasena: Option<bool>, texto: Option<&str>) -> Result<AccionUia, Rechazo> {
    match accion {
        AccionElemento::Press => {
            if p.invocar {
                Ok(AccionUia::Invocar)
            } else if p.alternar {
                Ok(AccionUia::Alternar)
            } else if p.seleccionar {
                Ok(AccionUia::Seleccionar)
            } else if modo == Modo::Conducir {
                Ok(AccionUia::ClicCentro)
            } else {
                Err(Rechazo::SinSoporte)
            }
        }
        AccionElemento::Focus => Ok(AccionUia::Foco),
        AccionElemento::Type => {
            if contrasena != Some(false) {
                return Err(Rechazo::SecureField);
            }
            let t = texto.unwrap_or("");
            if t.is_empty() || t.chars().count() > MAX_TEXTO {
                return Err(Rechazo::SobreInvalido);
            }
            if p.valor && !p.valor_solo_lectura {
                Ok(AccionUia::PonerValor(t.to_string()))
            } else if modo == Modo::Conducir {
                Ok(AccionUia::FocoYTeclear(t.to_string()))
            } else {
                Err(Rechazo::SinSoporte)
            }
        }
        AccionElemento::Point => {
            if modo == Modo::Conducir {
                Ok(AccionUia::MoverCentro)
            } else {
                Err(Rechazo::SinSoporte)
            }
        }
    }
}

// ── Abrir ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/// Extensiones que `ShellExecuteW("open")` EJECUTARÍA como guion o instalador: no se abren desde el control directo.
const EXTENSIONES_PROHIBIDAS: &[&str] = &[
    "bat", "cmd", "com", "ps1", "psm1", "vbs", "vbe", "js", "jse", "wsf", "wsh", "hta", "scr", "pif", "cpl", "msi", "msp",
    "reg", "lnk", "url", "inf", "jar", "application", "appref-ms", "msc", "scf", "settingcontent-ms",
];

/// Esquemas de enlace que se pueden abrir. El resto (file:, search-ms:, ms-msdt:…) lanzan manejadores con historial
/// de abusos y no se abren.
/// (FF1221NR) Sin `ms-settings:`: abre páginas de Ajustes (cuentas, seguridad, privacidad) que la puerta propia no toca.
const ESQUEMAS: &[&str] = &["http", "https", "mailto"];

/// (FF1221NR) Documentos que se pueden abrir por ruta (con su app por defecto). Lo demás con extensión, no: solo carpetas
/// y estos. Una ruta sin extensión solo se abre si es una carpeta (lo mira el motor).
pub const DOCUMENTOS: &[&str] = &[
    "pdf", "txt", "md", "rtf", "csv", "tsv", "json", "xml", "log", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods",
    "odp", "epub", "png", "jpg", "jpeg", "gif", "webp", "bmp", "tif", "tiff", "svg", "heic", "mp3", "wav", "flac", "ogg",
    "m4a", "mp4", "mkv", "mov", "avi", "webm",
];

/// La extensión de la última parte de una ruta (en minúsculas), si tiene.
pub fn extension(ruta: &str) -> Option<String> {
    let base = ruta.rsplit(['\\', '/']).next().unwrap_or(ruta).trim_end_matches(['.', ' ']);
    base.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase()).filter(|e| !e.is_empty())
}

/// (FF1221NR) Un nombre de app suelto SOLO se abre si Windows lo tiene registrado: en «App Paths» (`app_paths` recibe el
/// nombre con `.exe` y da la ruta del programa) o como acceso del menú Inicio (`accesos`: nombre sin extensión → ruta
/// del `.lnk`). Así nunca se busca en PATH ni en la carpeta actual. `None` = no se abre.
pub fn resolver_app(nombre: &str, app_paths: &dyn Fn(&str) -> Option<String>, accesos: &[(String, String)]) -> Option<String> {
    let n = nombre.trim();
    let tallo = n.strip_suffix(".exe").or_else(|| n.strip_suffix(".EXE")).unwrap_or(n);
    let con_exe = format!("{tallo}.exe");
    if let Some(r) = app_paths(&con_exe) {
        let r = r.trim().trim_matches('"').to_string();
        let b = r.as_bytes();
        let absoluta = b.len() >= 3 && b[0].is_ascii_alphabetic() && b[1] == b':' && b[2] == b'\\';
        if absoluta && r.to_ascii_lowercase().ends_with(".exe") && !r.contains("..") {
            return Some(r);
        }
    }
    accesos.iter().find(|(t, _)| t.eq_ignore_ascii_case(tallo)).map(|(_, r)| r.clone())
}

/// Hilos de UI Automation vivos a la vez como mucho; si se cuelgan más, se responde «no se sabe».
pub const MAX_HILOS_UIA: usize = 4;

/// Qué se va a abrir.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Abrible {
    Enlace(String),
    /// Nombre de app que resuelve Windows (App Paths): `notepad`, `mspaint.exe`.
    App(String),
    /// Ruta absoluta local (carpeta o documento) con letra de unidad.
    Ruta(String),
}

impl Abrible {
    pub fn texto(&self) -> &str {
        match self {
            Abrible::Enlace(s) | Abrible::App(s) | Abrible::Ruta(s) => s,
        }
    }
}

/// Valida lo que llega en `abrir`. Se pasa a `ShellExecuteW` con el verbo «open», SIN parámetros y sin cmd.exe: no hay
/// línea de órdenes que inyectar. Se niegan: caracteres de control, comillas, variables `%…%`, rutas UNC (`\\servidor`,
/// filtrarían credenciales de red), rutas relativas, guiones e instaladores, y esquemas fuera de la lista.
pub fn validar_abrir(que: &str) -> Result<Abrible, &'static str> {
    let t = que.trim();
    if t.is_empty() || t.chars().count() > 2_048 {
        return Err("vacío o demasiado largo");
    }
    if t.chars().any(|c| c.is_control() || matches!(c, '"' | '%' | '<' | '>' | '|' | '^' | '`')) {
        return Err("caracteres no permitidos");
    }
    let ext_prohibida = |s: &str| -> bool {
        let base = s.rsplit(['\\', '/']).next().unwrap_or(s).trim_end_matches(['.', ' ']);
        match base.rsplit_once('.') {
            Some((_, ext)) => EXTENSIONES_PROHIBIDAS.contains(&ext.to_ascii_lowercase().as_str()),
            None => false,
        }
    };
    // Ruta con letra de unidad: «C:\…» o «C:/…».
    let b = t.as_bytes();
    if b.len() >= 3 && b[0].is_ascii_alphabetic() && b[1] == b':' && (b[2] == b'\\' || b[2] == b'/') {
        if t.contains("..") {
            return Err("ruta con «..»");
        }
        if t[2..].contains(':') {
            return Err("ruta con flujo alternativo");
        }
        if ext_prohibida(t) {
            return Err("guion o instalador");
        }
        // (FF1221NR) Solo carpetas (sin extensión; el motor mira que lo sea) y documentos de la lista.
        if extension(t).is_some_and(|e| !DOCUMENTOS.contains(&e.as_str())) {
            return Err("solo carpetas y documentos");
        }
        return Ok(Abrible::Ruta(t.to_string()));
    }
    if t.starts_with("\\\\") || t.starts_with("//") {
        return Err("ruta de red");
    }
    if let Some((esq, resto)) = t.split_once(':') {
        let esq_l = esq.to_ascii_lowercase();
        if !esq_l.is_empty() && esq_l.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '+' | '.')) {
            if !ESQUEMAS.contains(&esq_l.as_str()) {
                return Err("esquema no permitido");
            }
            if resto.is_empty() || t.contains(char::is_whitespace) {
                return Err("enlace mal formado");
            }
            if (esq_l == "http" || esq_l == "https") && !resto.starts_with("//") {
                return Err("enlace mal formado");
            }
            return Ok(Abrible::Enlace(t.to_string()));
        }
        return Err("dos puntos fuera de sitio");
    }
    if t.contains(['\\', '/']) {
        return Err("ruta relativa");
    }
    if t.starts_with(['-', '.']) || !t.chars().all(|c| c.is_alphanumeric() || matches!(c, ' ' | '.' | '_' | '-' | '+')) {
        return Err("nombre de app no válido");
    }
    if ext_prohibida(t) {
        return Err("guion o instalador");
    }
    Ok(Abrible::App(t.to_string()))
}

/// `ShellExecuteW` devuelve un «HINSTANCE» que es un código: > 32 es éxito.
pub fn shell_execute_ok(codigo: isize) -> bool {
    codigo > 32
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn ff1221nr_la_tecla_se_juzga_por_su_vk_con_alias() {
        use crate::control_entrada_propia_logica::{MASCARA_ALT, MASCARA_CMD, MASCARA_CTRL, MASCARA_SHIFT};
        let t = |n: &str, b: u64| Evento { tipo: TipoEvento::KeyDown, x: None, y: None, boton: None, clic: None, codigo: None, tecla: Some(n.into()), banderas: Some(b), texto: None, dx: None, dy: None, ms: None };
        for n in ["a", "7", "space", "period", "minus", "comma", "slash", "semicolon", "quote", "backslash", "equal", "grave"] {
            assert!(tecla_escribe(&t(n, 0)), "{n}");
        }
        assert!(tecla_escribe(&t("e", MASCARA_CTRL | MASCARA_ALT)), "AltGr");
        assert!(tecla_escribe(&t("v", MASCARA_CTRL)) && tecla_escribe(&t("v", MASCARA_CMD)), "pegar");
        assert!(tecla_escribe(&t("help", MASCARA_SHIFT)), "Mayúsculas+Insert pega");
        assert!(tecla_escribe(&t("fn", 0)), "sin VK: ante la duda, escribe");
        assert!(!tecla_escribe(&t("c", MASCARA_CTRL)) && !tecla_escribe(&t("tab", 0)) && !tecla_escribe(&t("enter", 0)) && !tecla_escribe(&t("f4", MASCARA_ALT)));
    }

    fn ev(tipo: TipoEvento) -> Evento {
        Evento { tipo, x: None, y: None, boton: None, clic: None, codigo: None, tecla: None, banderas: None, texto: None, dx: None, dy: None, ms: None }
    }
    fn en(tipo: TipoEvento, x: f64, y: f64) -> Evento {
        Evento { x: Some(x), y: Some(y), ..ev(tipo) }
    }
    fn tecla(t: &str, tipo: TipoEvento) -> Evento {
        Evento { tecla: Some(t.into()), ..ev(tipo) }
    }
    const ESC: Escritorio = Escritorio { x: 0, y: 0, ancho: 1920, alto: 1080 };

    // ── teclas ──
    #[test]
    fn control_entrada_propia_windows_teclas_por_nombre() {
        assert_eq!(vk_de_tecla("a"), Some((0x41, false)));
        assert_eq!(vk_de_tecla("Z"), Some((0x5A, false)));
        assert_eq!(vk_de_tecla("7"), Some((0x37, false)));
        assert_eq!(vk_de_tecla("cmd"), Some((VK_LWIN, true)), "cmd es la tecla Windows");
        assert_eq!(vk_de_tecla("option"), Some((VK_MENU, false)), "option es Alt");
        assert_eq!(vk_de_tecla("alt"), Some((VK_MENU, false)));
        assert_eq!(vk_de_tecla("control"), Some((VK_CONTROL, false)));
        assert_eq!(vk_de_tecla("delete"), Some((VK_BACK, false)), "delete es Retroceso como en macOS");
        assert_eq!(vk_de_tecla("forwarddelete"), Some((VK_DELETE, true)));
        assert_eq!(vk_de_tecla("return"), Some((VK_RETURN, false)));
        assert_eq!(vk_de_tecla("left"), Some((VK_LEFT, true)), "las flechas son extendidas");
        assert_eq!(vk_de_tecla("f12"), Some((0x7B, false)));
        assert_eq!(vk_de_tecla("["), Some((VK_OEM_4, false)));
        assert_eq!(vk_de_tecla("+"), Some((VK_OEM_PLUS, false)));
        assert_eq!(vk_de_tecla("rightoption"), Some((VK_RMENU, true)));
    }

    #[test]
    fn control_entrada_propia_windows_teclas_sin_equivalente_se_niegan() {
        assert_eq!(vk_de_tecla("fn"), None);
        assert_eq!(vk_de_tecla("f13"), None);
        assert_eq!(vk_de_tecla("ñ"), None, "un carácter fuera del teclado US se escribe con unicode, no como tecla");
        assert_eq!(vk_de_tecla(""), None);
        let r = planificar(&[tecla("fn", TipoEvento::KeyDown)], Modo::Conducir, &ESC);
        assert_eq!(r, Err(Rechazo::SinSoporte));
    }

    #[test]
    fn control_entrada_propia_windows_codigo_de_macos_solo_si_falta_el_nombre() {
        assert_eq!(nombre_de_codigo_macos(0), Some("a"));
        assert_eq!(nombre_de_codigo_macos(55), Some("cmd"));
        assert_eq!(nombre_de_codigo_macos(10), None, "el 10 no existe en la tabla ANSI");
        let sin_nombre = Evento { codigo: Some(36), ..ev(TipoEvento::KeyDown) };
        assert_eq!(vk_de_evento(&sin_nombre), Some((VK_RETURN, false)));
        // El nombre manda sobre el código (el código es de macOS).
        let ambos = Evento { codigo: Some(0), tecla: Some("b".into()), ..ev(TipoEvento::KeyDown) };
        assert_eq!(vk_de_evento(&ambos), Some((0x42, false)));
        assert_eq!(vk_de_evento(&ev(TipoEvento::KeyDown)), None);
    }

    // ── coordenadas y rueda ──
    #[test]
    fn control_entrada_propia_windows_normaliza_sobre_el_escritorio_virtual() {
        assert_eq!(normalizar(0.0, 0.0, &ESC), Some((0, 0)));
        assert_eq!(normalizar(1919.0, 1079.0, &ESC), Some((65_535, 65_535)));
        assert_eq!(normalizar(959.5, 539.5, &ESC), Some((32_768, 32_768)));
        // Dos pantallas: la segunda a la izquierda (x negativas).
        let dos = Escritorio { x: -1280, y: 0, ancho: 3200, alto: 1080 };
        assert_eq!(normalizar(-1280.0, 0.0, &dos), Some((0, 0)));
        assert_eq!(normalizar(1919.0, 0.0, &dos), Some((65_535, 0)));
    }

    #[test]
    fn control_entrada_propia_windows_fuera_del_escritorio_no_se_adivina() {
        assert_eq!(normalizar(-5.0, 10.0, &ESC), None);
        assert_eq!(normalizar(10.0, 1200.0, &ESC), None);
        assert_eq!(normalizar(f64::NAN, 1.0, &ESC), None);
        assert_eq!(normalizar(1.0, 1.0, &Escritorio { x: 0, y: 0, ancho: 0, alto: 0 }), None, "escritorio desconocido");
        assert_eq!(planificar(&[en(TipoEvento::MouseMove, 5000.0, 1.0)], Modo::Conducir, &ESC), Err(Rechazo::SobreInvalido));
        let solo_x = Evento { x: Some(1.0), ..ev(TipoEvento::MouseMove) };
        assert_eq!(planificar(&[solo_x], Modo::Conducir, &ESC), Err(Rechazo::SobreInvalido));
    }

    #[test]
    fn control_entrada_propia_windows_rueda_en_convencion_de_windows() {
        // planificarEventos: bajar la página = dy negativo (CGEvent). Windows: rueda negativa = hacia abajo.
        assert_eq!(rueda(0.0, -3.0), (-360, 0));
        assert_eq!(rueda(0.0, 2.0), (240, 0));
        // dx negativo (CGEvent) = hacia la derecha; en Windows, rueda horizontal positiva = derecha.
        assert_eq!(rueda(-1.0, 0.0), (0, 120));
        assert_eq!(rueda(0.0, 1e9), (MAX_LINEAS_RUEDA * WHEEL_DELTA, 0), "tope");
        assert_eq!(rueda(f64::INFINITY, 0.0), (0, 0));
    }

    // ── texto ──
    #[test]
    fn control_entrada_propia_windows_texto_en_utf16_con_pares_sustitutos() {
        let p = pulsos_texto("añ😀");
        let unidades: Vec<u16> = p.iter().filter(|t| t.banderas & KEYEVENTF_KEYUP == 0).map(|t| t.unidad).collect();
        assert_eq!(unidades, vec![0x61, 0xF1, 0xD83D, 0xDE00], "el emoji va como alta y baja, en ese orden");
        assert!(p.iter().all(|t| t.banderas & KEYEVENTF_UNICODE != 0 && t.vk == 0));
        assert_eq!(p.len(), 8, "abajo y arriba por unidad");
    }

    #[test]
    fn control_entrada_propia_windows_saltos_de_linea_son_intro() {
        let p = pulsos_texto("a\r\nb\nc\td");
        let vks: Vec<u16> = p.iter().filter(|t| t.banderas & KEYEVENTF_KEYUP == 0 && t.vk != 0).map(|t| t.vk).collect();
        assert_eq!(vks, vec![VK_RETURN, VK_RETURN, VK_TAB], "\\r\\n cuenta una sola vez");
        assert!(pulsos_texto("").is_empty());
        assert_eq!(planificar(&[Evento { texto: Some(String::new()), ..ev(TipoEvento::Unicode) }], Modo::Fondo, &ESC), Err(Rechazo::SobreInvalido));
    }

    // ── plan ──
    #[test]
    fn control_entrada_propia_windows_clic_completo_en_conducir() {
        let evs = vec![
            en(TipoEvento::MouseMove, 959.5, 539.5),
            Evento { boton: Some(Boton::Right), clic: Some(1), ..en(TipoEvento::MouseDown, 959.5, 539.5) },
            Evento { boton: Some(Boton::Right), clic: Some(1), ..en(TipoEvento::MouseUp, 959.5, 539.5) },
        ];
        let p = planificar(&evs, Modo::Conducir, &ESC).unwrap();
        let abs = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK;
        assert_eq!(p[0], Paso::Raton(PulsoRaton { dx: 32_768, dy: 32_768, datos: 0, banderas: abs }));
        assert_eq!(p[1], Paso::Raton(PulsoRaton { dx: 32_768, dy: 32_768, datos: 0, banderas: abs | MOUSEEVENTF_RIGHTDOWN }));
        assert_eq!(p[2], Paso::Raton(PulsoRaton { dx: 32_768, dy: 32_768, datos: 0, banderas: abs | MOUSEEVENTF_RIGHTUP }));
        // Botón sin x/y (hold mouse): en el cursor, sin mover.
        let p2 = planificar(&[ev(TipoEvento::MouseDown)], Modo::Conducir, &ESC).unwrap();
        assert_eq!(p2, vec![Paso::Raton(PulsoRaton { dx: 0, dy: 0, datos: 0, banderas: MOUSEEVENTF_LEFTDOWN })]);
    }

    #[test]
    fn control_entrada_propia_windows_fondo_nunca_mueve_el_puntero() {
        for t in [TipoEvento::MouseMove, TipoEvento::MouseDown, TipoEvento::MouseUp, TipoEvento::MouseDrag] {
            assert_eq!(planificar(&[en(t, 10.0, 10.0)], Modo::Fondo, &ESC), Err(Rechazo::SinSoporte));
        }
        assert_eq!(planificar(&[en(TipoEvento::Scroll, 10.0, 10.0)], Modo::Fondo, &ESC), Err(Rechazo::SinSoporte));
        // (FF1221NR) La rueda sin x/y tampoco: iría donde está el puntero de la persona.
        assert_eq!(planificar(&[Evento { dy: Some(-2.0), ..ev(TipoEvento::Scroll) }], Modo::Fondo, &ESC), Err(Rechazo::SinSoporte));
        // Teclas y texto, sí.
        let ok = vec![
            tecla("control", TipoEvento::KeyDown),
            tecla("c", TipoEvento::KeyDown),
            tecla("c", TipoEvento::KeyUp),
            tecla("control", TipoEvento::KeyUp),
            Evento { texto: Some("hola".into()), ..ev(TipoEvento::Unicode) },
            Evento { ms: Some(10), ..ev(TipoEvento::Sleep) },
        ];
        let p = planificar(&ok, Modo::Fondo, &ESC).unwrap();
        assert!(p.iter().all(|x| !matches!(x, Paso::Raton(r) if r.banderas & MOUSEEVENTF_MOVE != 0)));
        // Si un evento falla, no se planifica ninguno (no se inyecta a medias).
        let mezcla = vec![tecla("a", TipoEvento::KeyDown), en(TipoEvento::MouseMove, 1.0, 1.0)];
        assert_eq!(planificar(&mezcla, Modo::Fondo, &ESC), Err(Rechazo::SinSoporte));
    }

    #[test]
    fn control_entrada_propia_windows_teclas_extendidas_y_pausas() {
        let p = planificar(
            &[tecla("cmd", TipoEvento::KeyDown), tecla("cmd", TipoEvento::KeyUp), Evento { ms: Some(99_999), ..ev(TipoEvento::Sleep) }],
            Modo::Conducir,
            &ESC,
        )
        .unwrap();
        assert_eq!(p[0], Paso::Tecla(PulsoTecla { vk: VK_LWIN, unidad: 0, banderas: KEYEVENTF_EXTENDEDKEY }));
        assert_eq!(p[1], Paso::Tecla(PulsoTecla { vk: VK_LWIN, unidad: 0, banderas: KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP }));
        assert_eq!(p[2], Paso::Dormir(MAX_SLEEP_MS), "la pausa se recorta al tope");
        assert!(planificar(&[Evento { ms: Some(0), ..ev(TipoEvento::Sleep) }], Modo::Conducir, &ESC).unwrap().is_empty());
    }

    #[test]
    fn control_entrada_propia_windows_soltar_todo_lo_mantenido() {
        let mut s = Sostenidas::default();
        assert!(s.soltar().is_empty(), "sin nada pulsado no se suelta nada");
        let p = planificar(
            &[tecla("shift", TipoEvento::KeyDown), tecla("left", TipoEvento::KeyDown), ev(TipoEvento::MouseDown)],
            Modo::Conducir,
            &ESC,
        )
        .unwrap();
        for x in &p {
            s.anotar(x);
        }
        // El texto unicode no cuenta como tecla mantenida.
        for x in pulsos_texto("x") {
            s.anotar(&Paso::Tecla(x));
        }
        let fuera = s.soltar();
        assert_eq!(fuera[0], Paso::Raton(PulsoRaton { dx: 0, dy: 0, datos: 0, banderas: MOUSEEVENTF_LEFTUP }));
        assert_eq!(fuera[1], Paso::Tecla(PulsoTecla { vk: VK_LEFT, unidad: 0, banderas: KEYEVENTF_KEYUP | KEYEVENTF_EXTENDEDKEY }));
        assert_eq!(fuera[2], Paso::Tecla(PulsoTecla { vk: VK_SHIFT, unidad: 0, banderas: KEYEVENTF_KEYUP }));
        assert!(s.vacias());
        // Lo que ya se soltó no se vuelve a soltar.
        s.anotar(&Paso::Tecla(PulsoTecla { vk: VK_SHIFT, unidad: 0, banderas: 0 }));
        s.anotar(&Paso::Tecla(PulsoTecla { vk: VK_SHIFT, unidad: 0, banderas: KEYEVENTF_KEYUP }));
        assert!(s.vacias());
    }

    // ── estado del sistema ──
    #[test]
    fn control_entrada_propia_windows_bloqueo_ante_la_duda() {
        assert_eq!(bloqueo(Some(false), Some(WTS_SESSIONSTATE_UNLOCK)), Some(false));
        assert_eq!(bloqueo(Some(false), None), Some(false), "el escritorio de entrada es nuestro: basta");
        assert_eq!(bloqueo(Some(true), Some(WTS_SESSIONSTATE_UNLOCK)), Some(true));
        assert_eq!(bloqueo(Some(false), Some(WTS_SESSIONSTATE_LOCK)), Some(true), "si WTS dice bloqueada, manda");
        assert_eq!(bloqueo(None, Some(-1)), None, "no se sabe");
        assert_eq!(bloqueo(None, None), None);
        assert_eq!(bloqueo(None, Some(WTS_SESSIONSTATE_UNLOCK)), Some(false));
    }

    #[test]
    fn control_entrada_propia_windows_contrasena_con_foco() {
        assert_eq!(foco_contrasena(Some(false), false), Some(false));
        assert_eq!(foco_contrasena(Some(true), false), Some(true));
        assert_eq!(foco_contrasena(Some(false), true), Some(true), "el Edit clásico con ES_PASSWORD confirma");
        assert_eq!(foco_contrasena(None, true), Some(true));
        assert_eq!(foco_contrasena(None, false), None, "UIA no contesta: no se sabe y el texto se niega");
    }

    #[test]
    fn control_entrada_propia_windows_uipi() {
        assert_eq!(permiso_uipi(Some(INTEGRIDAD_MEDIA), IntegridadPrimerPlano::Nivel(INTEGRIDAD_MEDIA)), Some(true));
        assert_eq!(permiso_uipi(Some(INTEGRIDAD_MEDIA), IntegridadPrimerPlano::Nivel(0x1000)), Some(true), "más baja: sí");
        assert_eq!(permiso_uipi(Some(INTEGRIDAD_MEDIA), IntegridadPrimerPlano::Nivel(INTEGRIDAD_ALTA)), Some(false), "administrador: no");
        assert_eq!(permiso_uipi(Some(INTEGRIDAD_ALTA), IntegridadPrimerPlano::Nivel(INTEGRIDAD_SISTEMA)), Some(false));
        assert_eq!(permiso_uipi(Some(INTEGRIDAD_MEDIA), IntegridadPrimerPlano::SinVentana), Some(true));
        assert_eq!(permiso_uipi(Some(INTEGRIDAD_MEDIA), IntegridadPrimerPlano::Desconocida), Some(false), "ante la duda, no");
        assert_eq!(permiso_uipi(None, IntegridadPrimerPlano::Nivel(INTEGRIDAD_MEDIA)), Some(false));
    }

    // ── tabla ──
    fn cand(tipo: i32, nombre: &str, x: i32, y: i32, fuente: Fuente) -> Candidato {
        Candidato {
            tipo,
            nombre: nombre.into(),
            id_automatizacion: String::new(),
            valor: None,
            x,
            y,
            w: 40,
            h: 20,
            habilitado: true,
            contrasena: Some(false),
            fuente,
        }
    }

    #[test]
    fn ff1221ni_la_tabla_de_uia_pasa_a_la_tabla_nativa_del_contrato() {
        use tipo_uia::*;
        let c = vec![
            Candidato { contrasena: Some(true), valor: Some("secreto".into()), ..cand(EDIT, "Contraseña", 10, 20, Fuente::Dialogo) },
            Candidato { valor: Some("maggie".into()), ..cand(EDIT, "Usuario", 10, 60, Fuente::Dialogo) },
            Candidato { nombre: String::new(), id_automatizacion: "btnCerrar".into(), habilitado: false, ..cand(BUTTON, "", 300, 5, Fuente::Ventana) },
        ];
        let (items, _, cortada) = numerar(&c, MAX_ELEMENTOS);
        let t = a_tabla_nativa(TablaElementosWin { table: "w7".into(), ventana: Some("Iniciar sesión".into()), items, truncated: cortada });
        assert_eq!(t.tabla, "w7", "el id se conserva: `Elemento.tabla` lo resuelve");
        assert_eq!(t.coordenadas, None, "píxeles físicos globales, como los eventos");
        assert_eq!(t.app, None, "el título de la ventana no es el nombre de la app");
        let pw = t.filas.iter().find(|f| f.nombre == "Contraseña").expect("contraseña");
        assert!(pw.seguro && pw.valor.is_none(), "una contraseña nunca lleva valor");
        assert_eq!(pw.capa.as_deref(), Some("dialog"));
        assert_eq!((pw.x, pw.y, pw.w, pw.h), (10.0, 20.0, 40.0, 20.0));
        let u = t.filas.iter().find(|f| f.nombre == "Usuario").expect("usuario");
        assert!(!u.seguro);
        assert_eq!(u.valor.as_deref(), Some("maggie"));
        let b = t.filas.iter().find(|f| f.rol == "AXButton").expect("botón");
        assert_eq!(b.nombre, "btnCerrar", "sin nombre, el id de automatización");
        assert!(!b.habilitado);
        assert!(t.filas.iter().all(|f| f.n >= 1));
    }

    #[test]
    fn control_entrada_propia_windows_tabla_menus_y_dialogos_primero() {
        use tipo_uia::*;
        let c = vec![
            cand(TEXT, "Etiqueta", 0, 0, Fuente::Ventana),
            Candidato { habilitado: false, ..cand(BUTTON, "Gris", 0, 0, Fuente::Ventana) },
            cand(BUTTON, "Aceptar", 100, 300, Fuente::Ventana),
            cand(BUTTON, "Abajo", 0, 400, Fuente::Ventana),
            cand(MENUITEM, "Copiar", 50, 50, Fuente::MenuEmergente),
            cand(PANE, "Panel", 0, 0, Fuente::Ventana),
            Candidato { w: 0, ..cand(BUTTON, "Invisible", 0, 0, Fuente::Ventana) },
            cand(BUTTON, "Izquierda", 10, 302, Fuente::Ventana),
        ];
        let (t, idx, cortada) = numerar(&c, MAX_ELEMENTOS);
        let nombres: Vec<_> = t.iter().map(|e| e.title.clone().unwrap()).collect();
        assert_eq!(nombres, vec!["Copiar", "Izquierda", "Aceptar", "Abajo", "Gris", "Etiqueta"]);
        assert_eq!(t[0].layer, Some("menu"));
        assert_eq!(t[0].n, 1);
        assert_eq!(t[4].enabled, Some(false));
        assert_eq!(t[1].enabled, None);
        assert_eq!(idx[0], 4);
        assert!(!cortada);
        let (t2, _, cortada2) = numerar(&c, 2);
        assert_eq!(t2.len(), 2);
        assert!(cortada2);
    }

    #[test]
    fn control_entrada_propia_windows_tabla_nunca_lleva_valor_de_contrasena() {
        use tipo_uia::*;
        let c = vec![
            Candidato { valor: Some("secreto".into()), contrasena: Some(true), ..cand(EDIT, "Clave", 0, 0, Fuente::Dialogo) },
            Candidato { valor: Some("quizá".into()), contrasena: None, ..cand(EDIT, "¿?", 0, 30, Fuente::Dialogo) },
            Candidato { valor: Some("hola".into()), contrasena: Some(false), ..cand(EDIT, "Usuario", 0, 60, Fuente::Dialogo) },
        ];
        let (t, _, _) = numerar(&c, MAX_ELEMENTOS);
        assert_eq!(t[0].value, None);
        assert!(t[0].secure);
        assert_eq!(t[1].value, None, "si no se sabe, tampoco");
        assert!(t[1].secure);
        assert_eq!(t[2].value.as_deref(), Some("hola"));
        assert!(!t[2].secure);
        assert_eq!(t[0].layer, Some("dialog"));
        let j = serde_json::to_string(&t[2]).unwrap();
        assert!(!j.contains("secure"), "secure solo aparece cuando es verdad: {j}");
        assert!(j.contains("\"role\":\"AXTextField\""));
    }

    #[test]
    fn control_entrada_propia_windows_recorta_nombres() {
        assert_eq!(recortar("  a\nb  ", 10), "a b");
        let largo = "x".repeat(200);
        let r = recortar(&largo, LIMITE_NOMBRE);
        assert_eq!(r.chars().count(), LIMITE_NOMBRE);
        assert!(r.ends_with('…'));
    }

    #[test]
    fn control_entrada_propia_windows_huella_encuentra_o_se_niega() {
        let h = Huella { tipo: 50000, nombre: "Aceptar".into(), id_automatizacion: "ok".into(), x: 10, y: 10, w: 80, h: 24 };
        let movido = Huella { x: 11, ..h.clone() };
        let otro = Huella { nombre: "Cancelar".into(), ..h.clone() };
        assert_eq!(buscar_por_huella(&h, &[otro.clone(), movido.clone()]), Some(1), "un píxel de tolerancia");
        assert_eq!(buscar_por_huella(&h, &[Huella { x: 30, ..h.clone() }]), None, "se movió: tabla vieja");
        assert_eq!(buscar_por_huella(&h, &[h.clone(), movido]), None, "ambiguo: no se actúa a ciegas");
        assert_eq!(buscar_por_huella(&h, &[]), None);
        assert_eq!(centro(&h), (50.0, 22.0));
    }

    #[test]
    fn control_entrada_propia_windows_plan_de_elemento() {
        let todo = Patrones { invocar: true, alternar: true, seleccionar: true, valor: true, valor_solo_lectura: false };
        let nada = Patrones::default();
        assert_eq!(plan_elemento(AccionElemento::Press, Modo::Fondo, todo, Some(false), None), Ok(AccionUia::Invocar));
        assert_eq!(plan_elemento(AccionElemento::Press, Modo::Fondo, Patrones { alternar: true, ..nada }, None, None), Ok(AccionUia::Alternar));
        assert_eq!(plan_elemento(AccionElemento::Press, Modo::Fondo, Patrones { seleccionar: true, ..nada }, None, None), Ok(AccionUia::Seleccionar));
        assert_eq!(plan_elemento(AccionElemento::Press, Modo::Fondo, nada, None, None), Err(Rechazo::SinSoporte));
        assert_eq!(plan_elemento(AccionElemento::Press, Modo::Conducir, nada, None, None), Ok(AccionUia::ClicCentro));
        assert_eq!(plan_elemento(AccionElemento::Focus, Modo::Fondo, nada, None, None), Ok(AccionUia::Foco));
        assert_eq!(plan_elemento(AccionElemento::Point, Modo::Fondo, nada, None, None), Err(Rechazo::SinSoporte));
        assert_eq!(plan_elemento(AccionElemento::Point, Modo::Conducir, nada, None, None), Ok(AccionUia::MoverCentro));
    }

    #[test]
    fn control_entrada_propia_windows_escribir_en_elemento_exige_saber_que_no_es_contrasena() {
        let v = Patrones { valor: true, ..Patrones::default() };
        assert_eq!(plan_elemento(AccionElemento::Type, Modo::Fondo, v, Some(false), Some("hola")), Ok(AccionUia::PonerValor("hola".into())));
        assert_eq!(plan_elemento(AccionElemento::Type, Modo::Fondo, v, Some(true), Some("hola")), Err(Rechazo::SecureField));
        assert_eq!(plan_elemento(AccionElemento::Type, Modo::Conducir, v, None, Some("hola")), Err(Rechazo::SecureField), "no se sabe: no");
        assert_eq!(plan_elemento(AccionElemento::Type, Modo::Fondo, v, Some(false), None), Err(Rechazo::SobreInvalido));
        let ro = Patrones { valor: true, valor_solo_lectura: true, ..Patrones::default() };
        assert_eq!(plan_elemento(AccionElemento::Type, Modo::Fondo, ro, Some(false), Some("x")), Err(Rechazo::SinSoporte));
        assert_eq!(plan_elemento(AccionElemento::Type, Modo::Conducir, ro, Some(false), Some("x")), Ok(AccionUia::FocoYTeclear("x".into())));
    }

    // ── abrir ──
    #[test]
    fn control_entrada_propia_windows_abrir_admite_apps_enlaces_y_rutas() {
        assert_eq!(validar_abrir("notepad"), Ok(Abrible::App("notepad".into())));
        assert_eq!(validar_abrir(" mspaint.exe "), Ok(Abrible::App("mspaint.exe".into())));
        assert_eq!(validar_abrir("https://example.com/a?b=c"), Ok(Abrible::Enlace("https://example.com/a?b=c".into())));
        assert_eq!(validar_abrir("ms-settings:display"), Err("esquema no permitido"), "FF1221NR: Ajustes, no");
        assert_eq!(validar_abrir("mailto:alguien@example.com"), Ok(Abrible::Enlace("mailto:alguien@example.com".into())));
        assert_eq!(validar_abrir(r"C:\Windows\Web"), Ok(Abrible::Ruta(r"C:\Windows\Web".into())));
        assert_eq!(validar_abrir(r"D:\Documentos\informe.pdf").map(|a| a.texto().to_string()), Ok(r"D:\Documentos\informe.pdf".into()));
    }

    #[test]
    fn ff1221nr_abrir_solo_carpetas_documentos_y_apps_registradas() {
        assert_eq!(validar_abrir(r"C:\Programas\juego.exe"), Err("solo carpetas y documentos"));
        assert_eq!(validar_abrir(r"C:\x\y.dll"), Err("solo carpetas y documentos"));
        assert!(validar_abrir(r"C:\Docs\informe.PDF").is_ok());
        assert!(validar_abrir(r"C:\Docs").is_ok(), "carpeta (el motor mira que lo sea)");
        let app_paths = |n: &str| match n {
            "notepad.exe" => Some(r#""C:\Windows\System32\notepad.exe""#.to_string()),
            "raro.exe" => Some(r"relativa\raro.exe".to_string()),
            _ => None,
        };
        let accesos = vec![("Calculadora".to_string(), r"C:\ProgramData\Microsoft\Windows\Start Menu\Programs\Calculadora.lnk".to_string())];
        assert_eq!(resolver_app("notepad", &app_paths, &accesos).as_deref(), Some(r"C:\Windows\System32\notepad.exe"));
        assert_eq!(resolver_app("notepad.exe", &app_paths, &accesos).as_deref(), Some(r"C:\Windows\System32\notepad.exe"));
        assert_eq!(resolver_app("calculadora", &app_paths, &accesos).as_deref(), Some(r"C:\ProgramData\Microsoft\Windows\Start Menu\Programs\Calculadora.lnk"));
        assert_eq!(resolver_app("raro", &app_paths, &accesos), None, "App Paths con ruta relativa: no");
        assert_eq!(resolver_app("malware", &app_paths, &accesos), None, "ni PATH ni carpeta actual");
        let motor = include_str!("control_entrada_propia_windows.rs");
        assert!(motor.contains("wl::resolver_app("), "el motor resuelve antes de ShellExecute");
        assert!(motor.contains("is_dir()"), "una ruta sin documento tiene que ser carpeta");
    }

    #[test]
    fn ff1221nr_el_motor_windows_reconoce_lo_propio_y_no_amontona_hilos() {
        let motor = include_str!("control_entrada_propia_windows.rs");
        // Lo propio: raíz de la ventana bajo el punto y ventana en primer plano, por pid.
        assert!(motor.contains("fn ventana_propia_en("));
        assert!(motor.contains("WindowFromPoint("));
        assert!(motor.contains("GA_ROOT"));
        assert!(motor.contains("fn propia_al_frente("));
        assert!(motor.contains("GetForegroundWindow("));
        // Hilos de UIA: tope de vivos; pasado el tope, «no se sabe».
        assert!(MAX_HILOS_UIA >= 1 && MAX_HILOS_UIA <= 8);
        assert!(motor.contains("HILOS_VIVOS.fetch_add(1"));
        assert!(motor.contains(">= wl::MAX_HILOS_UIA"));
        // Un sobre a la vez en eventos y elemento.
        assert_eq!(motor.matches("let _uno = uno_a_la_vez();").count(), 2);
    }

    #[test]
    fn control_entrada_propia_windows_abrir_niega_lo_peligroso() {
        for malo in [
            "",
            "   ",
            "cmd /c calc",
            "notepad & calc",
            "\"C:\\x.exe\"",
            "%COMSPEC%",
            r"\\servidor\recurso",
            "//servidor/recurso",
            r"..\algo",
            r"carpeta\app.exe",
            r"C:\temp\..\Windows\System32\cmd.exe",
            r"C:\temp\guion.ps1",
            r"C:\temp\instalar.MSI",
            r"C:\temp\acceso.lnk",
            r"C:\temp\a.txt:oculto",
            "lanzar.bat",
            "file:///C:/Windows",
            "search-ms:query=x",
            "ms-msdt:/id",
            "javascript:alert(1)",
            "http:example.com",
            "https://a b",
            "-opcion",
            "a\u{0}b",
        ] {
            assert!(validar_abrir(malo).is_err(), "debería negarse: {malo:?}");
        }
        assert!(validar_abrir(&"a".repeat(2_049)).is_err());
    }

    #[test]
    fn control_entrada_propia_windows_shell_execute_codigos() {
        assert!(shell_execute_ok(42));
        assert!(!shell_execute_ok(32));
        assert!(!shell_execute_ok(2), "ERROR_FILE_NOT_FOUND");
        assert!(!shell_execute_ok(0));
    }

    #[test]
    fn control_entrada_propia_windows_marca_propia_estable() {
        // El vigía de solo escucha compara con este valor: cambiarlo rompe la pausa por mano.
        assert_eq!(MARCA_PROPIA, 0x5353_4F53);
    }
}
