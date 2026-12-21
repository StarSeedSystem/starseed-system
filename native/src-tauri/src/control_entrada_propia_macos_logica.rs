//! FF1221N1 · FFS1221-09 (mitad macOS) — la parte PURA del motor macOS de la puerta nativa propia.
//!
//! Lo que no toca el sistema y se prueba en todas las plataformas: qué tipo de `CGEvent` sale de cada `Evento`, qué no se
//! hace nunca en `fondo` (mover el puntero de la persona), el código de tecla fiable, los trozos de texto para
//! `CGEventKeyboardSetUnicodeString`, la rueda, cómo se lee el foco seguro, las capas y el orden de la tabla AX
//! (como `ElementContext.layer` y `ElementOrdering.numbered` de Freefall), la comprobación de que `#N` sigue siendo el
//! mismo elemento y qué se puede abrir.
//! Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): `AX.swift`, `Elements.swift`,
//! `ElementContext.swift`, `LiveSupport.swift` (`AXSearch.isSecure`).

#![cfg_attr(not(target_os = "macos"), allow(dead_code))]

use crate::control_entrada_propia_logica as l;

// ─────────────────────────── Eventos ───────────────────────────

/// `CGEventType` (los valores públicos de CoreGraphics).
pub mod tipo_cg {
    pub const IZQ_ABAJO: u32 = 1;
    pub const IZQ_ARRIBA: u32 = 2;
    pub const DER_ABAJO: u32 = 3;
    pub const DER_ARRIBA: u32 = 4;
    pub const MOVER: u32 = 5;
    pub const IZQ_ARRASTRE: u32 = 6;
    pub const DER_ARRASTRE: u32 = 7;
    pub const TECLA_ABAJO: u32 = 10;
    pub const TECLA_ARRIBA: u32 = 11;
    pub const RUEDA: u32 = 22;
    pub const OTRO_ABAJO: u32 = 25;
    pub const OTRO_ARRIBA: u32 = 26;
    pub const OTRO_ARRASTRE: u32 = 27;
}

/// `CGMouseButton`: izquierdo 0, derecho 1, central 2.
pub fn boton_cg(b: Option<l::Boton>) -> u32 {
    match b.unwrap_or(l::Boton::Left) {
        l::Boton::Left => 0,
        l::Boton::Right => 1,
        l::Boton::Middle => 2,
    }
}

/// El `CGEventType` de un evento de ratón (`None` si no es de ratón).
pub fn tipo_raton(t: l::TipoEvento, b: Option<l::Boton>) -> Option<u32> {
    use l::Boton::*;
    use l::TipoEvento::*;
    use tipo_cg::*;
    let b = b.unwrap_or(Left);
    Some(match (t, b) {
        (MouseMove, _) => MOVER,
        (MouseDown, Left) => IZQ_ABAJO,
        (MouseDown, Right) => DER_ABAJO,
        (MouseDown, Middle) => OTRO_ABAJO,
        (MouseUp, Left) => IZQ_ARRIBA,
        (MouseUp, Right) => DER_ARRIBA,
        (MouseUp, Middle) => OTRO_ARRIBA,
        (MouseDrag, Left) => IZQ_ARRASTRE,
        (MouseDrag, Right) => DER_ARRASTRE,
        (MouseDrag, Middle) => OTRO_ARRASTRE,
        _ => return None,
    })
}

pub fn es_de_puntero(t: l::TipoEvento) -> bool {
    use l::TipoEvento::*;
    matches!(t, MouseMove | MouseDown | MouseUp | MouseDrag | Scroll)
}

/// En `fondo` el puntero de la persona NUNCA se mueve ni se usa: un sobre con eventos de puntero (o de rueda, que va
/// donde está el puntero, no al objetivo) se niega ENTERO antes de inyectar nada. Las teclas y el texto van a la app con el
/// foco y no tocan el puntero: esos sí.
pub fn fondo_admite(eventos: &[l::Evento], modo: l::Modo) -> Result<(), l::Rechazo> {
    if modo == l::Modo::Fondo && eventos.iter().any(|e| es_de_puntero(e.tipo)) {
        return Err(l::Rechazo::SinSoporte);
    }
    Ok(())
}

/// Código virtual de tecla fiable. `mapeo.ts` pone `codigo: 0` a una tecla que no conoce, y 0 es la «a» (kVK_ANSI_A): un 0
/// solo vale si la tecla es de verdad la «a». Sin código, no se adivina.
pub fn codigo_tecla(e: &l::Evento) -> Option<u16> {
    let c = e.codigo?;
    if c > 0x7f {
        return None;
    }
    if c == 0 && !matches!(e.tecla.as_deref().map(str::to_ascii_lowercase).as_deref(), Some("a") | None) {
        return None;
    }
    Some(c as u16)
}

/// kVK_Escape.
pub const TECLA_ESC: u16 = 0x35;

/// `kCGEventSourceUserData`: marca de los eventos propios («SSpp»). La pone `publicar` en cada evento inyectado.
pub const MARCA_PROPIA: i64 = 0x5353_7070;

/// (FF1221NR) Tipos de CGEvent que el tap de escucha del vigía mira: ratón (mover, botones, arrastres), teclas,
/// modificadores y rueda.
pub const TIPOS_VIGIA: &[u32] = &[1, 2, 3, 4, 5, 6, 7, 10, 12, 22, 25, 26, 27];

/// La máscara de `CGEventTapCreate` para `TIPOS_VIGIA`.
pub fn mascara_vigia() -> u64 {
    TIPOS_VIGIA.iter().fold(0u64, |m, t| m | (1u64 << t))
}

/// Lo que el tap vio. `None` = no cuenta (un evento PROPIO, con la marca, o un tipo que no se mira); `Some(es_esc)` =
/// entrada física de la persona (y si fue Esc pulsado). Así, lo que la persona hace MIENTRAS se inyecta se ve.
pub fn tap_cuenta(tipo: u32, marca: i64, tecla: i64) -> Option<bool> {
    if marca == MARCA_PROPIA || !TIPOS_VIGIA.contains(&tipo) {
        return None;
    }
    Some(tipo == tipo_cg::TECLA_ABAJO && tecla == TECLA_ESC as i64)
}

/// `kCGEventTapDisabledByTimeout` y `kCGEventTapDisabledByUserInput`: el sistema apagó el tap; se vuelve a encender.
pub fn tap_apagado(tipo: u32) -> bool {
    tipo == 0xFFFF_FFFE || tipo == 0xFFFF_FFFF
}

/// (FF1221NR) Códigos virtuales de macOS que NO ponen carácter: Return, Tab, Borrar, Esc, navegación, F1–F20, volumen,
/// modificadores, Intro y Borrar del teclado numérico. Todo lo demás (letras, cifras, signos, espacio, numérico) sí.
pub const CODIGOS_SIN_CARACTER: &[u16] = &[
    36, 48, 51, 53, 117, 115, 119, 116, 121, 123, 124, 125, 126, 114, 57, 122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103,
    111, 105, 107, 113, 106, 64, 79, 80, 90, 72, 73, 74, 55, 56, 58, 59, 63, 54, 60, 61, 62, 76, 71,
];

/// (FF1221NR) `MotorEntradaPropia::tecla_escribe` en macOS: sobre el CÓDIGO que se inyecta (`codigo_tecla`), no sobre el
/// nombre (un sobre con `tecla: "return"` y `codigo: 0` escribe una «a»). Sin código válido escribe (ante la duda).
/// Cmd+V pega; Option+letra pone caracteres (å, ∑…).
pub fn tecla_escribe(e: &l::Evento) -> bool {
    match codigo_tecla(e) {
        None => true,
        Some(c) => l::escribe_con_banderas(e.banderas.unwrap_or(0), !CODIGOS_SIN_CARACTER.contains(&c), c == 9),
    }
}

/// Unidades UTF-16 por evento (`CGEventKeyboardSetUnicodeString` corta hacia 20). Nunca parte un par sustituto.
pub const UTF16_POR_EVENTO: usize = 20;

pub fn trozos_utf16(texto: &str) -> Vec<Vec<u16>> {
    let mut salida: Vec<Vec<u16>> = Vec::new();
    let mut actual: Vec<u16> = Vec::new();
    for ch in texto.chars() {
        let mut buf = [0u16; 2];
        let u = ch.encode_utf16(&mut buf);
        if actual.len() + u.len() > UTF16_POR_EVENTO {
            salida.push(std::mem::take(&mut actual));
        }
        actual.extend_from_slice(u);
    }
    if !actual.is_empty() {
        salida.push(actual);
    }
    salida
}

/// Líneas de rueda (eje vertical, horizontal) acotadas a ±50 por evento, como `CGEventCreateScrollWheelEvent2`.
pub fn lineas_rueda(dx: Option<f64>, dy: Option<f64>) -> (i32, i32) {
    let c = |v: Option<f64>| v.filter(|x| x.is_finite()).unwrap_or(0.0).round().clamp(-50.0, 50.0) as i32;
    (c(dy), c(dx))
}

// ─────────────────────────── Foco seguro ───────────────────────────

/// Lo que dijo AX del elemento con el foco del sistema.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FocoAx {
    Seguro,
    NoSeguro,
    /// No hay elemento con el foco (`kAXErrorNoValue`).
    SinFoco,
    /// AX no contestó (sin permiso, app colgada…).
    NoSeSabe,
}

/// NSSecureTextField: rol AXTextField con subrol AXSecureTextField (o el rol directamente).
pub fn es_seguro(rol: &str, subrol: &str) -> bool {
    rol == "AXSecureTextField" || subrol == "AXSecureTextField"
}

/// ¿Contraseña con el foco? La entrada segura del sistema (`IsSecureEventInputEnabled`) manda: con ella, sí. Si AX no
/// sabe, `None` (y `decidir` niega el texto).
pub fn foco_contrasena(entrada_segura: bool, ax: FocoAx) -> Option<bool> {
    if entrada_segura {
        return Some(true);
    }
    match ax {
        FocoAx::Seguro => Some(true),
        FocoAx::NoSeguro | FocoAx::SinFoco => Some(false),
        FocoAx::NoSeSabe => None,
    }
}

// ─────────────────────────── Tabla AX ───────────────────────────

pub const ROLES_TEXTO: [&str; 4] = ["AXTextField", "AXTextArea", "AXSearchField", "AXComboBox"];
pub const ROLES_PULSAR: [&str; 10] =
    ["AXButton", "AXCheckBox", "AXRadioButton", "AXMenuItem", "AXMenuButton", "AXPopUpButton", "AXLink", "AXDisclosureTriangle", "AXMenuBarItem", "AXTab"];
/// Además de los accionables, lo que se lista para leer (`AXSearch.roles`).
pub const ROLES_LECTURA: [&str; 4] = ["AXStaticText", "AXCell", "AXRow", "AXImage"];

pub fn es_accionable(rol: &str) -> bool {
    ROLES_TEXTO.contains(&rol) || ROLES_PULSAR.contains(&rol) || rol == "AXCell" || rol == "AXRow"
}

pub fn se_lista(rol: &str) -> bool {
    es_accionable(rol) || ROLES_LECTURA.contains(&rol)
}

pub fn es_rol_texto(rol: &str) -> bool {
    ROLES_TEXTO.contains(&rol)
}

/// La capa abierta en la que vive (`ElementContext.layer`): la barra de menús siempre está, no es capa.
pub fn capa(rol: &str, subrol: &str) -> Option<&'static str> {
    match rol {
        "AXMenu" => Some("menu"),
        "AXPopover" => Some("popover"),
        "AXSheet" => Some("sheet"),
        "AXDialog" => Some("dialog"),
        _ if matches!(subrol, "AXDialog" | "AXSystemDialog" | "AXApplicationDialog" | "AXApplicationAlertDialog") => Some("dialog"),
        _ => None,
    }
}

/// Lo que se recuerda de un elemento al listarlo y se vuelve a leer antes de actuar (`ElementSnapshot`).
#[derive(Debug, Clone, PartialEq)]
pub struct Foto {
    pub rol: String,
    /// Título, etiqueta, marcador e identificador (su valor no cuenta: escribir no lo vuelve obsoleto).
    pub nombre: String,
    pub marco: [f64; 4],
    pub habilitado: bool,
    pub pid: i32,
}

/// Tolerancia del marco en puntos (como `TOLERANCIA_MARCO` de tabla-elementos.ts).
pub const TOLERANCIA_MARCO: f64 = 1.0;

/// `None` si sigue siendo el mismo elemento; si no, por qué.
pub fn cambio(antes: &Foto, ahora: Option<&Foto>) -> Option<&'static str> {
    let Some(a) = ahora else { return Some("element gone") };
    if a.pid != antes.pid {
        return Some("element in another process");
    }
    if a.rol != antes.rol {
        return Some("role changed");
    }
    if a.nombre != antes.nombre {
        return Some("label changed");
    }
    if (0..4).any(|i| (a.marco[i] - antes.marco[i]).abs() > TOLERANCIA_MARCO) {
        return Some("frame changed");
    }
    None
}

/// Un candidato a fila antes de numerar.
#[derive(Debug, Clone, PartialEq)]
pub struct Candidato {
    pub fila: l::FilaElemento,
    pub accionable: bool,
}

/// `ElementOrdering.numbered`: primero lo que vive en una capa abierta (menú, popover, hoja, diálogo); dentro de cada
/// grupo, accionables habilitados, deshabilitados y luego texto; en orden de lectura (franjas de 8 puntos, luego x).
/// Recorta a `limite`, numera desde 1 y devuelve también las posiciones originales (para guardar las referencias AX).
pub fn numerar(items: &[Candidato], limite: usize) -> (Vec<(usize, l::FilaElemento)>, bool) {
    let grupo = |c: &Candidato| (if c.fila.capa.is_none() { 3 } else { 0 }) + if c.accionable { if c.fila.habilitado { 0 } else { 1 } } else { 2 };
    let mut idx: Vec<usize> = (0..items.len()).collect();
    idx.sort_by(|&a, &b| {
        let (ca, cb) = (&items[a], &items[b]);
        let ka = (grupo(ca), (ca.fila.y / 8.0).floor() as i64, ca.fila.x as i64, a);
        let kb = (grupo(cb), (cb.fila.y / 8.0).floor() as i64, cb.fila.x as i64, b);
        ka.cmp(&kb)
    });
    let fuera: Vec<(usize, l::FilaElemento)> = idx
        .into_iter()
        .take(limite)
        .enumerate()
        .map(|(i, j)| {
            let mut f = items[j].fila.clone();
            f.n = (i + 1) as u32;
            (j, f)
        })
        .collect();
    let cortada = items.len() > fuera.len();
    (fuera, cortada)
}

/// El nombre de un elemento: título, etiqueta (AXDescription), marcador, ayuda (`ElementContext.name`).
pub fn nombre_de(titulo: &str, etiqueta: &str, marcador: &str, ayuda: &str) -> String {
    [titulo, etiqueta, marcador, ayuda].iter().find(|s| !s.trim().is_empty()).map(|s| s.chars().take(l::MAX_NOMBRE).collect()).unwrap_or_default()
}

/// Las últimas tablas (`ElementTableStore`): «p1», «p2»… con capacidad fija. `R` es la referencia del sistema.
pub struct AlmacenTablas<R> {
    capacidad: usize,
    contador: u64,
    tablas: Vec<(String, Vec<(u32, Foto, R)>)>,
}

pub const CAPACIDAD_ALMACEN: usize = 8;

impl<R> AlmacenTablas<R> {
    pub fn new(capacidad: usize) -> Self {
        AlmacenTablas { capacidad: capacidad.max(1), contador: 0, tablas: Vec::new() }
    }

    /// Guarda una tabla y devuelve su id y lo que se cayó del almacén (para soltar sus referencias).
    pub fn agregar(&mut self, filas: Vec<(u32, Foto, R)>) -> (String, Vec<(u32, Foto, R)>) {
        self.contador += 1;
        let id = format!("p{}", self.contador);
        self.tablas.push((id.clone(), filas));
        let mut caidas = Vec::new();
        while self.tablas.len() > self.capacidad {
            caidas.extend(self.tablas.remove(0).1);
        }
        (id, caidas)
    }

    /// `#N` de la tabla nombrada, o de la última si no se nombra. Una tabla que ya no está: `None` (obsoleta).
    pub fn buscar(&self, tabla: Option<&str>, n: u32) -> Option<&(u32, Foto, R)> {
        let t = match tabla {
            Some(id) => self.tablas.iter().find(|(i, _)| i == id)?,
            None => self.tablas.last()?,
        };
        t.1.iter().find(|(m, _, _)| *m == n)
    }

    pub fn vaciar(&mut self) -> Vec<(u32, Foto, R)> {
        self.tablas.drain(..).flat_map(|(_, f)| f).collect()
    }
}

// ─────────────────────────── Abrir ───────────────────────────

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Destino {
    /// `http(s)://` o `mailto:`.
    Enlace(String),
    /// Nombre de una app (`open -a`).
    App(String),
    /// Ruta absoluta (o `~/…`): solo se abre si es una CARPETA (se comprueba al abrir).
    Carpeta(String),
}

/// Qué es `que` y si se puede abrir. Otros esquemas (`file:`, `javascript:`, `x-apple…`, apps con `-` delante) no.
/// (FF1221NR) Extensiones de paquetes que `open` EJECUTA o INSTALA aunque sean carpetas: apps, instaladores, flujos de
/// Automator, paneles de ajustes, acciones y paquetes cargables.
pub const PAQUETES_EJECUTABLES: &[&str] = &["app", "pkg", "mpkg", "workflow", "prefpane", "action", "bundle", "appex", "kext", "plugin", "saver", "service", "qlgenerator", "mdimporter"];

/// ¿Es la última parte de la ruta un paquete ejecutable? (el motor mira además si dentro hay `Contents/Info.plist`).
pub fn es_paquete_ejecutable(ruta: &str) -> bool {
    let ultima = ruta.trim_end_matches('/').rsplit('/').next().unwrap_or("");
    match ultima.rsplit_once('.') {
        Some((_, ext)) => PAQUETES_EJECUTABLES.contains(&ext.to_ascii_lowercase().as_str()),
        None => false,
    }
}

pub fn destino_abrir(que: &str) -> Result<Destino, l::Rechazo> {
    let t = que.trim();
    if t.is_empty() || t.len() > 2_048 || t.chars().any(char::is_control) {
        return Err(l::Rechazo::SobreInvalido);
    }
    let minus = t.to_ascii_lowercase();
    if minus.starts_with("https://") || minus.starts_with("http://") || minus.starts_with("mailto:") {
        return Ok(Destino::Enlace(t.to_string()));
    }
    if t.starts_with('/') || t.starts_with("~/") {
        if t.split('/').any(|p| p == "..") {
            return Err(l::Rechazo::SobreInvalido);
        }
        if es_paquete_ejecutable(t) {
            return Err(l::Rechazo::SinSoporte);
        }
        return Ok(Destino::Carpeta(t.to_string()));
    }
    // Un esquema que no es de los de arriba: no.
    if let Some(i) = t.find(':') {
        if t[..i].chars().all(|c| c.is_ascii_alphanumeric() || "+-.".contains(c)) {
            return Err(l::Rechazo::SinSoporte);
        }
    }
    if t.len() <= 100 && !t.starts_with('-') && t.chars().all(|c| c.is_alphanumeric() || " .-_'&+()".contains(c)) {
        return Ok(Destino::App(t.to_string()));
    }
    Err(l::Rechazo::SobreInvalido)
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use l::{Boton, Evento, Modo, TipoEvento};

    #[test]
    fn ff1221nr_el_motor_dice_que_es_de_starseed_y_no_teclea_en_ella() {
        let motor = include_str!("control_entrada_propia_macos.rs");
        let real = &motor[..motor.find(concat!("mod ", "pruebas")).unwrap_or(motor.len())];
        assert!(real.contains("CGWindowListCopyWindowInfo(VENTANAS_EN_PANTALLA"), "ventana bajo el punto por su dueño");
        assert!(real.contains("fn propia_al_frente(&self)") && real.contains("fn ventana_propia_en(&self"));
        assert!(real.contains("fn reactivar_objetivo(&self) -> bool"), "FF-SEG-33 lo pide el núcleo antes de teclear");
        // El motor ya no reactiva por su cuenta: si StarSeed sigue al frente, own_window.
        let asegurar = &real[real.find("fn asegurar_objetivo_teclado").unwrap()..];
        assert!(asegurar[..400].contains("VentanaPropia") && !asegurar[..400].contains("reactivar("));
        assert!(real.contains("m::tecla_escribe(e) && foco_contrasena()"), "la tecla se juzga por su código");
    }

    #[test]
    fn ff1221nr_abrir_nunca_ejecuta_un_paquete() {
        for r in ["/Applications/Calculator.app", "/tmp/x.pkg", "~/Descargas/Instalar.mpkg/", "/Users/x/a.workflow", "/Library/PreferencePanes/X.prefPane", "/x/y.action", "/x/y.bundle", "/x/Y.APP"] {
            assert_eq!(destino_abrir(r), Err(l::Rechazo::SinSoporte), "{r}");
        }
        assert!(matches!(destino_abrir("/Applications"), Ok(Destino::Carpeta(_))));
        assert!(matches!(destino_abrir("~/Documentos"), Ok(Destino::Carpeta(_))));
        assert!(matches!(destino_abrir("Safari"), Ok(Destino::App(_))), "por nombre lo resuelve open -a");
        let motor = include_str!("control_entrada_propia_macos.rs");
        assert!(motor.contains(r#"join("Contents").join("Info.plist").exists()"#), "una carpeta con Info.plist tampoco");
    }

    #[test]
    fn ff1221nr_el_tap_del_vigia_ve_a_la_persona_y_no_lo_propio() {
        assert_eq!(tap_cuenta(tipo_cg::MOVER, 0, 0), Some(false), "la persona mueve el ratón");
        assert_eq!(tap_cuenta(tipo_cg::MOVER, MARCA_PROPIA, 0), None, "lo inyectado lleva la marca");
        assert_eq!(tap_cuenta(tipo_cg::TECLA_ABAJO, 0, TECLA_ESC as i64), Some(true), "Esc físico");
        assert_eq!(tap_cuenta(tipo_cg::TECLA_ABAJO, MARCA_PROPIA, TECLA_ESC as i64), None, "Esc propio no para");
        assert_eq!(tap_cuenta(tipo_cg::TECLA_ARRIBA, 0, TECLA_ESC as i64), None, "soltar no cuenta");
        assert_eq!(tap_cuenta(tipo_cg::RUEDA, 0, 0), Some(false));
        assert!(mascara_vigia() & (1 << tipo_cg::IZQ_ABAJO) != 0 && mascara_vigia() & (1 << tipo_cg::TECLA_ARRIBA) == 0);
        assert!(tap_apagado(0xFFFF_FFFE) && !tap_apagado(tipo_cg::MOVER));
        // El motor publica con esta misma marca y el vigía la descuenta.
        let motor = include_str!("control_entrada_propia_macos.rs");
        assert!(motor.contains("CGEventSetIntegerValueField(ev.0, CAMPO_USUARIO, m::MARCA_PROPIA)"));
        assert!(motor.contains("m::tap_cuenta("));
        assert!(motor.contains("CGEventTapCreate(") && motor.contains("OPCION_SOLO_ESCUCHA"));
    }

    #[test]
    fn ff1221nr_la_tecla_se_juzga_por_el_codigo_que_se_inyecta() {
        let t = |n: &str, c: u32, b: u64| Evento { tipo: TipoEvento::KeyDown, x: None, y: None, boton: None, clic: None, codigo: Some(c), tecla: Some(n.into()), banderas: Some(b), texto: None, dx: None, dy: None, ms: None };
        assert!(tecla_escribe(&t("a", 0, 0)) && tecla_escribe(&t("space", 49, 0)) && tecla_escribe(&t(".", 47, 0)));
        assert!(!tecla_escribe(&t("return", 36, 0)) && !tecla_escribe(&t("tab", 48, 0)) && !tecla_escribe(&t("left", 123, 0)));
        // El nombre miente, el código manda: «return» con el código de la «s».
        assert!(tecla_escribe(&t("return", 1, 0)));
        assert!(tecla_escribe(&t("a", 0, l::MASCARA_ALT)), "Option+a = å");
        assert!(tecla_escribe(&t("v", 9, l::MASCARA_CMD)), "Cmd+V pega");
        assert!(!tecla_escribe(&t("c", 8, l::MASCARA_CMD)));
        assert!(tecla_escribe(&t("x", 0x90, 0)), "código fuera de rango: ante la duda, escribe");
    }

    fn ev(tipo: TipoEvento) -> Evento {
        Evento { tipo, x: None, y: None, boton: None, clic: None, codigo: None, tecla: None, banderas: None, texto: None, dx: None, dy: None, ms: None }
    }

    #[test]
    fn cada_evento_de_raton_tiene_su_tipo_cgevent() {
        assert_eq!(tipo_raton(TipoEvento::MouseDown, Some(Boton::Left)), Some(tipo_cg::IZQ_ABAJO));
        assert_eq!(tipo_raton(TipoEvento::MouseUp, Some(Boton::Right)), Some(tipo_cg::DER_ARRIBA));
        assert_eq!(tipo_raton(TipoEvento::MouseDrag, Some(Boton::Middle)), Some(tipo_cg::OTRO_ARRASTRE));
        assert_eq!(tipo_raton(TipoEvento::MouseDown, None), Some(tipo_cg::IZQ_ABAJO), "sin botón: izquierdo");
        assert_eq!(tipo_raton(TipoEvento::KeyDown, None), None);
        assert_eq!(boton_cg(Some(Boton::Middle)), 2);
    }

    #[test]
    fn en_fondo_nunca_se_mueve_el_puntero_de_la_persona() {
        let teclas = vec![ev(TipoEvento::KeyDown), ev(TipoEvento::Unicode)];
        assert_eq!(fondo_admite(&teclas, Modo::Fondo), Ok(()));
        let clic = vec![ev(TipoEvento::KeyDown), ev(TipoEvento::MouseMove)];
        assert_eq!(fondo_admite(&clic, Modo::Fondo), Err(l::Rechazo::SinSoporte));
        assert_eq!(fondo_admite(&[ev(TipoEvento::Scroll)], Modo::Fondo), Err(l::Rechazo::SinSoporte));
        assert_eq!(fondo_admite(&clic, Modo::Conducir), Ok(()));
    }

    #[test]
    fn el_codigo_0_solo_vale_para_la_a() {
        let t = |codigo: Option<u32>, tecla: Option<&str>| Evento { codigo, tecla: tecla.map(Into::into), ..ev(TipoEvento::KeyDown) };
        assert_eq!(codigo_tecla(&t(Some(0x24), Some("return"))), Some(0x24));
        assert_eq!(codigo_tecla(&t(Some(0), Some("a"))), Some(0));
        assert_eq!(codigo_tecla(&t(Some(0), Some("f19"))), None, "tecla desconocida en mapeo.ts: no se pulsa la «a»");
        assert_eq!(codigo_tecla(&t(None, Some("return"))), None, "sin código no se adivina");
        assert_eq!(codigo_tecla(&t(Some(0x200), None)), None);
    }

    #[test]
    fn el_texto_se_trocea_sin_partir_emojis() {
        assert!(trozos_utf16("").is_empty());
        assert_eq!(trozos_utf16("hola"), vec!["hola".encode_utf16().collect::<Vec<_>>()]);
        let largo = "a".repeat(45);
        assert_eq!(trozos_utf16(&largo).iter().map(Vec::len).collect::<Vec<_>>(), vec![20, 20, 5]);
        let emojis = format!("{}{}", "a".repeat(19), "😀");
        let t = trozos_utf16(&emojis);
        assert_eq!(t.len(), 2, "el par sustituto no se parte");
        assert_eq!(String::from_utf16(&t[1]).unwrap(), "😀");
        let junto: Vec<u16> = t.concat();
        assert_eq!(String::from_utf16(&junto).unwrap(), emojis);
    }

    #[test]
    fn la_rueda_se_acota() {
        assert_eq!(lineas_rueda(Some(2.4), Some(-3.0)), (-3, 2));
        assert_eq!(lineas_rueda(None, Some(900.0)), (50, 0));
        assert_eq!(lineas_rueda(Some(f64::NAN), None), (0, 0));
    }

    #[test]
    fn foco_seguro_ante_la_duda_none() {
        assert_eq!(foco_contrasena(true, FocoAx::NoSeguro), Some(true), "la entrada segura del sistema manda");
        assert_eq!(foco_contrasena(false, FocoAx::Seguro), Some(true));
        assert_eq!(foco_contrasena(false, FocoAx::NoSeguro), Some(false));
        assert_eq!(foco_contrasena(false, FocoAx::SinFoco), Some(false));
        assert_eq!(foco_contrasena(false, FocoAx::NoSeSabe), None);
        assert!(es_seguro("AXTextField", "AXSecureTextField"));
        assert!(es_seguro("AXSecureTextField", ""));
        assert!(!es_seguro("AXTextField", ""));
    }

    #[test]
    fn capas_como_freefall() {
        assert_eq!(capa("AXMenu", ""), Some("menu"));
        assert_eq!(capa("AXWindow", "AXSystemDialog"), Some("dialog"));
        assert_eq!(capa("AXMenuBar", ""), None, "la barra de menús siempre está");
        assert_eq!(capa("AXWindow", "AXStandardWindow"), None);
    }

    fn cand(n: &str, y: f64, x: f64, capa: Option<&str>, accionable: bool, habilitado: bool) -> Candidato {
        Candidato { fila: l::FilaElemento { n: 0, rol: "AXButton".into(), nombre: n.into(), x, y, w: 10.0, h: 10.0, habilitado, capa: capa.map(Into::into), seguro: false, valor: None }, accionable }
    }

    #[test]
    fn numerar_pone_primero_las_capas_luego_habilitados_deshabilitados_y_texto() {
        let items = vec![
            cand("texto", 0.0, 0.0, None, false, true),
            cand("abajo", 100.0, 0.0, None, true, true),
            cand("arriba", 0.0, 50.0, None, true, true),
            cand("gris", 0.0, 0.0, None, true, false),
            cand("menu", 300.0, 0.0, Some("menu"), true, true),
        ];
        let (filas, cortada) = numerar(&items, 150);
        let nombres: Vec<&str> = filas.iter().map(|(_, f)| f.nombre.as_str()).collect();
        assert_eq!(nombres, vec!["menu", "arriba", "abajo", "gris", "texto"]);
        assert_eq!(filas.iter().map(|(_, f)| f.n).collect::<Vec<_>>(), vec![1, 2, 3, 4, 5]);
        assert_eq!(filas[0].0, 4, "guarda la posición original");
        assert!(!cortada);
        let (pocas, cortada) = numerar(&items, 2);
        assert_eq!(pocas.len(), 2);
        assert!(cortada);
    }

    fn foto(nombre: &str, x: f64) -> Foto {
        Foto { rol: "AXButton".into(), nombre: nombre.into(), marco: [x, 0.0, 10.0, 10.0], habilitado: true, pid: 7 }
    }

    #[test]
    fn un_elemento_que_cambio_es_obsoleto() {
        assert_eq!(cambio(&foto("OK", 0.0), Some(&foto("OK", 0.5))), None);
        assert_eq!(cambio(&foto("OK", 0.0), Some(&foto("OK", 3.0))), Some("frame changed"));
        assert_eq!(cambio(&foto("OK", 0.0), Some(&foto("Borrar", 0.0))), Some("label changed"));
        assert_eq!(cambio(&foto("OK", 0.0), None), Some("element gone"));
        let mut otro = foto("OK", 0.0);
        otro.pid = 8;
        assert_eq!(cambio(&foto("OK", 0.0), Some(&otro)), Some("element in another process"));
    }

    #[test]
    fn el_almacen_guarda_las_ultimas_tablas() {
        let mut a: AlmacenTablas<u8> = AlmacenTablas::new(2);
        let (p1, _) = a.agregar(vec![(1, foto("uno", 0.0), 1)]);
        let (p2, _) = a.agregar(vec![(1, foto("dos", 0.0), 2)]);
        assert_eq!((p1.as_str(), p2.as_str()), ("p1", "p2"));
        assert_eq!(a.buscar(None, 1).map(|e| e.2), Some(2), "sin tabla: la última");
        assert_eq!(a.buscar(Some("p1"), 1).map(|e| e.2), Some(1));
        let (_, caidas) = a.agregar(vec![]);
        assert_eq!(caidas.len(), 1, "la p1 se cae y devuelve su referencia");
        assert!(a.buscar(Some("p1"), 1).is_none(), "tabla caducada: obsoleta, nunca otro elemento");
        assert!(a.buscar(Some("p2"), 9).is_none());
        assert_eq!(a.vaciar().len(), 1);
    }

    #[test]
    fn que_se_puede_abrir() {
        assert_eq!(destino_abrir("https://example.org/x"), Ok(Destino::Enlace("https://example.org/x".into())));
        assert_eq!(destino_abrir("Safari"), Ok(Destino::App("Safari".into())));
        assert_eq!(destino_abrir("Visual Studio Code"), Ok(Destino::App("Visual Studio Code".into())));
        assert_eq!(destino_abrir("~/Documentos"), Ok(Destino::Carpeta("~/Documentos".into())));
        assert_eq!(destino_abrir("file:///etc/passwd"), Err(l::Rechazo::SinSoporte));
        assert_eq!(destino_abrir("javascript:alert(1)"), Err(l::Rechazo::SinSoporte));
        assert_eq!(destino_abrir("-n Safari"), Err(l::Rechazo::SobreInvalido));
        assert_eq!(destino_abrir("/Users/../etc"), Err(l::Rechazo::SobreInvalido));
        assert_eq!(destino_abrir("a\nb"), Err(l::Rechazo::SobreInvalido));
        assert_eq!(destino_abrir("  "), Err(l::Rechazo::SobreInvalido));
    }
}
