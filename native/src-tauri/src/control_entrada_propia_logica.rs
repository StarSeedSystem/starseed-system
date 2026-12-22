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
/// (FF1221NR) Tope de la SUMA de pausas `sleep` de un sobre: un sobre no puede tener la puerta ocupada más que esto.
pub const MAX_SLEEP_TOTAL_MS: u64 = 15_000;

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
    /// (FF1221NR) El sobre tocaría a StarSeed misma: un diálogo de consentimiento o confirmación de StarSeed abierto, un
    /// clic o una rueda sobre una ventana de StarSeed, o teclas con StarSeed al frente (o no se puede saber).
    VentanaPropia,
    /// (FF1221NR) No hay vigía de entrada física (Wayland, gancho que falló): sin él no se conduce (ni pausa ni Esc×2).
    SinVigia,
    /// (FF1221NR) Hay una sesión de control remoto viva en este aparato: la puerta propia no actúa a la vez.
    SesionRemota,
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
            Rechazo::VentanaPropia => "own_window",
            Rechazo::SinVigia => "sin_vigia",
            Rechazo::SesionRemota => "sesion_remota",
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
            // (FF1221NR) Pulsar una tecla exige su NOMBRE (lo que se decide sobre ella); soltarla basta con el código.
            TipoEvento::KeyDown => {
                if e.tecla.as_deref().map(str::trim).map(str::is_empty).unwrap_or(true) {
                    return Err("tecla pulsada sin nombre".into());
                }
            }
            TipoEvento::KeyUp => {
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
    let dormido: u64 = s.eventos.iter().filter(|e| e.tipo == TipoEvento::Sleep).map(|e| e.ms.unwrap_or(0)).sum();
    if dormido > MAX_SLEEP_TOTAL_MS {
        return Err("pausas del sobre demasiado largas en total".into());
    }
    if let Some(a) = &s.abrir {
        if a.trim().is_empty() || a.len() > 2_048 {
            return Err("abrir vacío o demasiado largo".into());
        }
    }
    Ok(())
}

/// ¿Escribe caracteres este sobre? (texto, `el_type` o teclas de carácter). Usa la regla por NOMBRE; el núcleo usa
/// `escribe_texto_con` con la tecla RESUELTA por el motor (`MotorEntradaPropia::tecla_escribe`).
#[cfg(test)]
pub fn escribe_texto(s: &Sobre) -> bool {
    escribe_texto_con(s, &es_tecla_de_caracter)
}

/// (FF1221NR) `escribe_texto` con el juicio de cada tecla que da el motor (tras su traducción de código o alias).
pub fn escribe_texto_con(s: &Sobre, tecla_escribe: &dyn Fn(&Evento) -> bool) -> bool {
    if let Some(el) = &s.elemento {
        if el.accion == AccionElemento::Type {
            return true;
        }
    }
    s.eventos.iter().any(|e| evento_escribe(e, tecla_escribe))
}

/// Un evento que pone contenido: texto `unicode` o una tecla pulsada que escribe.
pub fn evento_escribe(e: &Evento, tecla_escribe: &dyn Fn(&Evento) -> bool) -> bool {
    match e.tipo {
        TipoEvento::Unicode => true,
        TipoEvento::KeyDown => tecla_escribe(e),
        _ => false,
    }
}

/// (FF1221NR) Teclas con nombre que NO ponen un carácter (edición, navegación, función, modificadores). Todo lo que no
/// está aquí cuenta como carácter (ante la duda, escribe): letras, cifras, signos y sus alias (`period`, `minus`…),
/// `space`, el teclado numérico y cualquier nombre que no se conozca.
pub const TECLAS_SIN_CARACTER: &[&str] = &[
    "return", "enter", "ret", "tab", "delete", "backspace", "bksp", "escape", "esc", "forwarddelete", "del", "home", "end",
    "pageup", "pagedown", "pgup", "pgdn", "page_up", "page_down", "left", "right", "up", "down", "arrowleft", "arrowright",
    "arrowup", "arrowdown", "help", "capslock", "volumeup", "volumedown", "mute", "cmd", "command", "meta", "super", "win",
    "shift", "option", "alt", "opt", "control", "ctrl", "ctl", "fn", "rightcmd", "rightwin", "rightshift", "rightoption",
    "rightalt", "rightcontrol", "rightctrl",
];

/// ¿Es este NOMBRE de tecla uno que no pone carácter? (F1…F24 incluidas).
pub fn nombre_sin_caracter(nombre: &str) -> bool {
    let n = nombre.trim().to_ascii_lowercase();
    if TECLAS_SIN_CARACTER.contains(&n.as_str()) {
        return true;
    }
    matches!(n.strip_prefix('f').and_then(|r| r.parse::<u8>().ok()), Some(1..=24))
}

/// (FF1221NR) ¿Escribe una tecla pulsada con estas banderas? `es_caracter` y `es_pegar` los decide el motor sobre la
/// tecla RESUELTA. Cmd/Ctrl+V (pegar) escribe; Cmd y Ctrl solos son atajos; Option/Alt y Ctrl+Alt (AltGr) con una tecla
/// de carácter ponen caracteres (å, @, €…), y Mayúsculas también.
pub fn escribe_con_banderas(banderas: u64, es_caracter: bool, es_pegar: bool) -> bool {
    let cmd = banderas & MASCARA_CMD != 0;
    let ctrl = banderas & MASCARA_CTRL != 0;
    let alt = banderas & MASCARA_ALT != 0;
    if (cmd || ctrl) && es_pegar {
        return true;
    }
    if cmd || (ctrl && !alt) {
        return false;
    }
    es_caracter
}

/// Tecla que pone contenido, decidida por su NOMBRE (la regla por defecto de los motores). Sin nombre: escribe (ante
/// la duda, sí). Las de edición (Return, Tab, flechas, Borrar) no escriben contenido nuevo; Freefall las deja pasar en
/// un campo seguro solo para salir de él.
pub fn es_tecla_de_caracter(e: &Evento) -> bool {
    let Some(t) = e.tecla.as_deref().map(str::trim).filter(|t| !t.is_empty()) else { return true };
    escribe_con_banderas(e.banderas.unwrap_or(0), !nombre_sin_caracter(t), t.eq_ignore_ascii_case("v"))
}

/// (FF1221NR) ¿Es un modificador solo (Cmd, Mayúsculas, Ctrl, Option, Fn)? No mueve el foco ni escribe.
pub fn es_modificador(nombre: &str) -> bool {
    matches!(
        nombre.trim().to_ascii_lowercase().as_str(),
        "cmd" | "command" | "meta" | "super" | "win" | "shift" | "option" | "alt" | "opt" | "control" | "ctrl" | "ctl" | "fn" | "rightcmd" | "rightwin" | "rightshift" | "rightoption" | "rightalt" | "rightcontrol" | "rightctrl"
    )
}

/// (FF1221NR) ¿Puede este evento llevar el foco a otro sitio? Un clic, y toda tecla pulsada que no escribe y no es un
/// modificador solo: Tab, Return, flechas, Esc, y atajos como Cmd+L o Ctrl+F (llevan el foco a un campo).
pub fn mueve_foco(e: &Evento, tecla_escribe: &dyn Fn(&Evento) -> bool) -> bool {
    match e.tipo {
        TipoEvento::MouseDown => true,
        TipoEvento::KeyDown => !tecla_escribe(e) && !es_modificador(e.tecla.as_deref().unwrap_or("")),
        _ => false,
    }
}

fn tecla_sintetica(tipo: TipoEvento, nombre: &str, codigo: u32) -> Evento {
    Evento { tipo, x: None, y: None, boton: None, clic: None, codigo: Some(codigo), tecla: Some(nombre.into()), banderas: Some(0), texto: None, dx: None, dy: None, ms: None }
}

/// (FF1221NR) Parte el texto de los `unicode` en `\t`, `\n` y `\r`: trozos de texto sin saltos y, entre ellos, la tecla
/// que el salto es (Tab, Return; `\r\n` es UN Return) como `key_down` + `key_up`. Así ningún motor mueve el foco DENTRO
/// de un texto y el núcleo puede volver a mirar la contraseña tras cada salto. Los códigos son los de macOS (como
/// `CODIGOS_TECLA` de gramatica-teclas.ts); los demás sistemas traducen por el nombre.
pub fn partir_saltos(eventos: &[Evento]) -> Vec<Evento> {
    let mut fuera = Vec::with_capacity(eventos.len());
    for e in eventos {
        let texto = match (e.tipo, e.texto.as_deref()) {
            (TipoEvento::Unicode, Some(t)) if t.contains(['\t', '\n', '\r']) => t,
            _ => {
                fuera.push(e.clone());
                continue;
            }
        };
        let mut trozo = String::new();
        let mut cs = texto.chars().peekable();
        while let Some(c) = cs.next() {
            let tecla = match c {
                '\t' => Some(("tab", 48)),
                '\r' => {
                    if cs.peek() == Some(&'\n') {
                        cs.next();
                    }
                    Some(("return", 36))
                }
                '\n' => Some(("return", 36)),
                _ => None,
            };
            match tecla {
                Some((nombre, codigo)) => {
                    if !trozo.is_empty() {
                        fuera.push(Evento { texto: Some(std::mem::take(&mut trozo)), ..e.clone() });
                    }
                    fuera.push(tecla_sintetica(TipoEvento::KeyDown, nombre, codigo));
                    fuera.push(tecla_sintetica(TipoEvento::KeyUp, nombre, codigo));
                }
                None => trozo.push(c),
            }
        }
        if !trozo.is_empty() {
            fuera.push(Evento { texto: Some(trozo), ..e.clone() });
        }
    }
    fuera
}

/// (FF1221NR) Corta los eventos en TRAMOS: cada tramo acaba justo después de un evento que puede mover el foco (con el
/// `key_up` de esa misma tecla si viene detrás). El núcleo vuelve a mirar, SIN caché, si el foco es una contraseña antes
/// de cada tramo que escribe: un Tab o un clic a mitad de un `type` no deja escribir en el campo siguiente sin mirar.
pub fn tramos(eventos: &[Evento], tecla_escribe: &dyn Fn(&Evento) -> bool) -> Vec<Vec<Evento>> {
    let mut fuera: Vec<Vec<Evento>> = Vec::new();
    let mut actual: Vec<Evento> = Vec::new();
    let mut i = 0;
    while i < eventos.len() {
        let e = &eventos[i];
        actual.push(e.clone());
        if mueve_foco(e, tecla_escribe) {
            if e.tipo == TipoEvento::KeyDown {
                if let Some(sig) = eventos.get(i + 1) {
                    if sig.tipo == TipoEvento::KeyUp && sig.tecla == e.tecla {
                        actual.push(sig.clone());
                        i += 1;
                    }
                }
            }
            fuera.push(std::mem::take(&mut actual));
        }
        i += 1;
    }
    if !actual.is_empty() {
        fuera.push(actual);
    }
    fuera
}

/// ¿Escribe algo este tramo?
pub fn tramo_escribe(tramo: &[Evento], tecla_escribe: &dyn Fn(&Evento) -> bool) -> bool {
    tramo.iter().any(|e| evento_escribe(e, tecla_escribe))
}

/// (FF1221NR) ¿Lleva este tramo teclas o texto? (lo que va a la app al frente).
pub fn tramo_teclea(tramo: &[Evento]) -> bool {
    tramo.iter().any(|e| matches!(e.tipo, TipoEvento::KeyDown | TipoEvento::Unicode))
}

/// (FF1221NR) Los puntos donde el tramo hace algo con el puntero (pulsar, soltar, arrastrar, rueda): el del evento, o
/// el último al que se movió en este tramo, o `None` = donde esté el puntero ahora. Mover solo no cuenta.
pub fn puntos_de_accion(tramo: &[Evento]) -> Vec<Option<(f64, f64)>> {
    let mut ultimo: Option<(f64, f64)> = None;
    let mut fuera = Vec::new();
    for e in tramo {
        let aqui = match (e.x, e.y) {
            (Some(x), Some(y)) => Some((x, y)),
            _ => ultimo,
        };
        match e.tipo {
            TipoEvento::MouseMove => ultimo = aqui,
            TipoEvento::MouseDown | TipoEvento::MouseUp | TipoEvento::MouseDrag | TipoEvento::Scroll => {
                fuera.push(aqui);
                ultimo = aqui;
            }
            _ => {}
        }
    }
    fuera
}

/// (FF1221NR) ¿Tocaría este tramo a StarSeed misma? Sí si pulsa, suelta, arrastra o desplaza sobre una ventana de
/// StarSeed (o no se sabe), o si teclea con StarSeed al frente (o no se sabe). Mover el puntero por encima no cuenta.
pub fn toca_lo_propio(tramo: &[Evento], propia_al_frente: Option<bool>, ventana_propia_en: &dyn Fn(Option<(f64, f64)>) -> Option<bool>) -> bool {
    if tramo_teclea(tramo) && propia_al_frente != Some(false) {
        return true;
    }
    puntos_de_accion(tramo).into_iter().any(|p| ventana_propia_en(p) != Some(false))
}

/// (FF1221NR) ¿Solo suelta cosas? (`key_up` y `mouse_up`). Soltar siempre es seguro: el núcleo lo deja pasar aunque la
/// puerta esté en pausa, parada o apagada, y entonces suelta TODO lo que el motor tenga pulsado.
pub fn solo_suelta(s: &Sobre) -> bool {
    !s.eventos.is_empty() && s.eventos.iter().all(|e| matches!(e.tipo, TipoEvento::KeyUp | TipoEvento::MouseUp))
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

/// LA decisión de seguridad de la capa nativa con la regla de teclas por nombre (las pruebas; el núcleo usa `decidir_con`
/// con la tecla resuelta por el motor).
#[cfg(test)]
pub fn decidir(s: &Sobre, puerta: &EstadoPuerta, sis: &EstadoSistema) -> Result<(), Rechazo> {
    decidir_con(s, puerta, sis, &es_tecla_de_caracter)
}

/// LA decisión de seguridad de la capa nativa. La comparten todos los motores; ninguno decide por su cuenta.
/// (FF1221NR) Con el juicio de cada tecla RESUELTA por el motor (`MotorEntradaPropia::tecla_escribe`).
pub fn decidir_con(s: &Sobre, puerta: &EstadoPuerta, sis: &EstadoSistema, tecla_escribe: &dyn Fn(&Evento) -> bool) -> Result<(), Rechazo> {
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
    if escribe_texto_con(s, tecla_escribe) && sis.foco_contrasena != Some(false) {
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
    /// (FF1221NR) ¿Escribe esta tecla pulsada TAL COMO EL MOTOR LA INYECTA (tras traducir su código o su alias)? Por
    /// defecto, la regla por nombre; cada motor la decide sobre la tecla resuelta (macOS por `codigo`, Windows por VK,
    /// Linux por keysym) con `escribe_con_banderas`.
    fn tecla_escribe(&self, e: &Evento) -> bool {
        es_tecla_de_caracter(e)
    }
    /// (FF1221NR) ¿Es una contraseña el foco AHORA? Sin caché: el núcleo lo pregunta antes de cada tramo que escribe.
    fn foco_contrasena_ahora(&self) -> Option<bool> {
        self.estado().foco_contrasena
    }
    /// (FF1221NR) ¿Está StarSeed misma al frente? `None` = no se sabe (y el núcleo niega teclas y texto).
    fn propia_al_frente(&self) -> Option<bool> {
        None
    }
    /// (FF1221NR) ¿Hay una ventana de StarSeed en este punto global (`None` = donde esté el puntero ahora)? `None` = no se
    /// sabe (y el núcleo niega el clic, la rueda o el arrastre).
    fn ventana_propia_en(&self, _punto: Option<(f64, f64)>) -> Option<bool> {
        None
    }
    /// (FF1221NR) FF-SEG-33: con StarSeed al frente, vuelve a poner al frente la app de la última tabla `#N` y espera a
    /// que lo esté. `true` solo si lo logró (el núcleo vuelve a mirar `propia_al_frente` después).
    fn reactivar_objetivo(&self) -> bool {
        false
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

    #[test]
    fn ff1221nr_las_teclas_se_juzgan_con_sus_modificadores_y_sus_alias() {
        // Option/Alt y AltGr (Ctrl+Alt) con una tecla de carácter ponen caracteres (å, @, €).
        assert!(es_tecla_de_caracter(&tecla("a", MASCARA_ALT)));
        assert!(es_tecla_de_caracter(&tecla("e", MASCARA_CTRL | MASCARA_ALT)));
        // Pegar escribe.
        assert!(es_tecla_de_caracter(&tecla("v", MASCARA_CMD)));
        assert!(es_tecla_de_caracter(&tecla("V", MASCARA_CTRL)));
        // Los alias de signos (Windows y Linux) son caracteres; un nombre desconocido también (ante la duda).
        for n in ["period", "minus", "comma", "slash", "semicolon", "quote", "backslash", "equal", "grave", "kp1", "rara"] {
            assert!(es_tecla_de_caracter(&tecla(n, 0)), "{n}");
        }
        // Atajos y edición no escriben.
        assert!(!es_tecla_de_caracter(&tecla("c", MASCARA_CMD)));
        assert!(!es_tecla_de_caracter(&tecla("c", MASCARA_CTRL)));
        assert!(!es_tecla_de_caracter(&tecla("tab", MASCARA_ALT)));
        assert!(!es_tecla_de_caracter(&tecla("enter", 0)));
        assert!(!es_tecla_de_caracter(&tecla("F12", 0)));
        // Sin nombre: escribe (y `validar` la niega).
        let sin_nombre = Evento { tecla: None, codigo: Some(0), x: None, y: None, ..ev(TipoEvento::KeyDown) };
        assert!(es_tecla_de_caracter(&sin_nombre));
        assert!(validar(&sobre(vec![sin_nombre])).is_err(), "key_down sin tecla se niega");
        let suelta = Evento { tecla: None, codigo: Some(0), x: None, y: None, ..ev(TipoEvento::KeyUp) };
        assert!(validar(&sobre(vec![suelta])).is_ok(), "soltar por código sí");
        // Con una contraseña con el foco, Alt+a y Cmd+V se niegan.
        let campo = EstadoSistema { foco_contrasena: Some(true), ..LIBRE };
        assert_eq!(decidir(&sobre(vec![tecla("a", MASCARA_ALT)]), &ABIERTA, &campo), Err(Rechazo::SecureField));
        assert_eq!(decidir(&sobre(vec![tecla("v", MASCARA_CMD)]), &ABIERTA, &campo), Err(Rechazo::SecureField));
        // `decidir_con` usa el juicio del motor (la tecla resuelta), no el nombre.
        let todo_escribe = |_: &Evento| true;
        assert_eq!(decidir_con(&sobre(vec![tecla("return", 0)]), &ABIERTA, &campo, &todo_escribe), Err(Rechazo::SecureField));
    }

    #[test]
    fn ff1221nr_las_pausas_de_un_sobre_tienen_tope_total() {
        let p = |ms| Evento { ms: Some(ms), x: None, y: None, ..ev(TipoEvento::Sleep) };
        assert!(validar(&sobre(vec![p(5_000), p(5_000), p(5_000)])).is_ok());
        assert!(validar(&sobre(vec![p(5_000), p(5_000), p(5_000), p(1)])).is_err());
    }

    #[test]
    fn ff1221nr_un_tab_dentro_de_type_parte_el_texto_y_corta_el_tramo() {
        let evs = partir_saltos(&[texto("usuario\tclave\r\nfin\n")]);
        let tipos: Vec<(TipoEvento, Option<String>, Option<String>)> = evs.iter().map(|e| (e.tipo, e.tecla.clone(), e.texto.clone())).collect();
        assert_eq!(
            tipos,
            vec![
                (TipoEvento::Unicode, None, Some("usuario".into())),
                (TipoEvento::KeyDown, Some("tab".into()), None),
                (TipoEvento::KeyUp, Some("tab".into()), None),
                (TipoEvento::Unicode, None, Some("clave".into())),
                (TipoEvento::KeyDown, Some("return".into()), None),
                (TipoEvento::KeyUp, Some("return".into()), None),
                (TipoEvento::Unicode, None, Some("fin".into())),
                (TipoEvento::KeyDown, Some("return".into()), None),
                (TipoEvento::KeyUp, Some("return".into()), None),
            ]
        );
        assert_eq!(evs[1].codigo, Some(48));
        assert_eq!(evs[4].codigo, Some(36));
        assert!(evs.iter().all(|e| !e.texto.as_deref().unwrap_or("").contains(['\t', '\n', '\r'])));
        let t = tramos(&evs, &es_tecla_de_caracter);
        assert_eq!(t.len(), 3, "{t:?}");
        assert!(tramo_escribe(&t[0], &es_tecla_de_caracter) && tramo_escribe(&t[1], &es_tecla_de_caracter));
        assert_eq!(t[0].last().map(|e| e.tipo), Some(TipoEvento::KeyUp), "el tramo acaba tras soltar el Tab");
        // Un clic también corta (puede poner el foco en una contraseña).
        let t2 = tramos(&[ev(TipoEvento::MouseDown), ev(TipoEvento::MouseUp), texto("x")], &es_tecla_de_caracter);
        assert_eq!(t2.len(), 2);
        // Las letras y los modificadores no cortan.
        assert_eq!(tramos(&[tecla("shift", 0), tecla("a", MASCARA_SHIFT), texto("b")], &es_tecla_de_caracter).len(), 1);
        // Sin saltos, el texto queda igual.
        assert_eq!(partir_saltos(&[texto("hola")]), vec![texto("hola")]);
    }

    #[test]
    fn ff1221nr_lo_propio_se_niega_y_lo_que_no_se_sabe_tambien() {
        let fuera = |_: Option<(f64, f64)>| Some(false);
        let dentro = |_: Option<(f64, f64)>| Some(true);
        let no_se = |_: Option<(f64, f64)>| None;
        let clic = vec![ev(TipoEvento::MouseMove), ev(TipoEvento::MouseDown), ev(TipoEvento::MouseUp)];
        assert!(!toca_lo_propio(&clic, Some(false), &fuera));
        assert!(toca_lo_propio(&clic, Some(false), &dentro));
        assert!(toca_lo_propio(&clic, Some(false), &no_se));
        // Mover por encima no cuenta.
        assert!(!toca_lo_propio(&[ev(TipoEvento::MouseMove)], Some(false), &no_se));
        // Teclas: StarSeed al frente o no se sabe, no.
        assert!(toca_lo_propio(&[texto("a")], Some(true), &fuera));
        assert!(toca_lo_propio(&[tecla("return", 0)], None, &fuera));
        assert!(!toca_lo_propio(&[texto("a")], Some(false), &no_se));
        // El punto de un clic sin x/y es el último al que se movió; sin ninguno, el puntero (None).
        let sin_xy = Evento { x: None, y: None, ..ev(TipoEvento::MouseDown) };
        assert_eq!(puntos_de_accion(&[ev(TipoEvento::MouseMove), sin_xy.clone()]), vec![Some((10.0, 10.0))]);
        assert_eq!(puntos_de_accion(&[sin_xy]), vec![None]);
        assert_eq!(Rechazo::VentanaPropia.codigo(), "own_window");
        assert_eq!(Rechazo::SinVigia.codigo(), "sin_vigia");
        assert_eq!(Rechazo::SesionRemota.codigo(), "sesion_remota");
    }

    #[test]
    fn ff1221nr_soltar_solo_es_un_sobre_de_sueltas() {
        assert!(solo_suelta(&sobre(vec![Evento { tecla: Some("a".into()), ..ev(TipoEvento::KeyUp) }, ev(TipoEvento::MouseUp)])));
        assert!(!solo_suelta(&sobre(vec![ev(TipoEvento::MouseUp), ev(TipoEvento::MouseDown)])));
        assert!(!solo_suelta(&sobre(vec![])));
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
