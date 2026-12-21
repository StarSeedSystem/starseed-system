//! FF1221N · FFS1221-09 (Linux) — Motor de la PUERTA PROPIA del control directo en Linux: Astraura actúa sobre ESTA neurona.
//!
//! El núcleo (`control_entrada_propia.rs`) llama a `estado()`, luego a `decidir` (la única decisión de seguridad,
//! `control_entrada_propia_logica.rs`) y SOLO si pasa, a `eventos` / `elemento` / `abrir`. Este motor nunca decide por su
//! cuenta si algo es seguro: solo cuenta la verdad del sistema y hace lo que puede de verdad (o dice `sin_soporte`).
//!
//! Vías:
//!   · X11: eventos crudos por XTEST con enigo, como las sesiones remotas (`control_entrada_linux.rs`: se reutilizan su
//!     detección de sesión gráfica, su sondeo de XTEST, su apertura de enigo y su troceo de texto).
//!   · Wayland: NADA de inyección silenciosa. Los eventos crudos devuelven `sin_soporte` con la explicación en
//!     `ultima_nota()` (por qué no el portal RemoteDesktop: ver `via_eventos` en la lógica). AT-SPI (#N) y `abrir` sí van.
//!   · AT-SPI por D-Bus (zbus): si el foco es una contraseña, la tabla de elementos de la ventana activa y las acciones
//!     `#N` en `fondo` (Action.DoAction, Component.GrabFocus, EditableText.SetTextContents) sin mover el puntero.
//!   · `abrir`: `xdg-open` (enlace o ruta) o `gtk-launch` (app por su .desktop), sin shell, tras validar la cadena.
//!
//! Para el núcleo (FORMA DOCUMENTADA):
//!   · `motor()` → el motor (`nombre() == "linux-xtest"`).
//!   · `tabla_elementos()` → `TablaElementos` serializable: `{ tabla: "l3", elementos: [InfoElemento…], cortada: bool,
//!     coordenadas: "pantalla"|"ventana", aviso?: string }`. `InfoElemento` usa los nombres de campo de `InfoElemento` de
//!     `tabla-elementos.ts`: `{ n, role, x, y, w, h, title?, help?, value?, enabled?: false, layer?: "menu"|"dialog" }`.
//!     Un campo de contraseña sale como `role: "securetextfield"` y nunca lleva `value`. `Elemento.tabla` = `tabla`.
//!   · `ultima_nota()` → por qué fue el último `sin_soporte` / `fallo_sistema` (una línea, sin contenido de pantalla),
//!     p. ej. `wayland: …`, `fondo-sin-puntero: …`, `stale_target: label changed`, `sin-atspi: …`. Para `observado`.
//! Nada se anota con contenido: ni texto escrito, ni nombres de elementos, ni coordenadas.


use crate::control_entrada_linux as cel;
use crate::control_entrada_macos_logica::ParteTexto;
use crate::control_entrada_propia_linux_logica::{self as l, AccionX, BotonX, TablaElementos};
use crate::control_entrada_propia_logica::{Elemento, EstadoSistema, Evento, Modo, MotorEntradaPropia, Observado, Rechazo, TablaNativa};
use crate::control_escritorio_linux_logica as ll;
use enigo::{Axis, Button, Coordinate, Direction, Enigo, Key, Keyboard, Mouse};
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant};

/// Lo que pide el núcleo.
pub fn motor() -> Box<dyn MotorEntradaPropia> {
    Box::new(MotorLinux)
}

/// La tabla de elementos AT-SPI de la ventana activa (máx. 150; menús y diálogos primero). Ver la forma arriba.
pub fn tabla_elementos() -> TablaElementos {
    atspi::tabla()
}

/// Por qué fue el último rechazo de sistema EN ESTE HILO (una línea; el núcleo la pide justo después de actuar, en el
/// mismo hilo, y así dos sobres a la vez nunca se cruzan las notas).
pub fn ultima_nota() -> Option<String> {
    NOTA.with(|n| n.borrow().clone())
}

thread_local! {
    static NOTA: std::cell::RefCell<Option<String>> = const { std::cell::RefCell::new(None) };
}

/// Guarda la nota y la deja en el registro (solo el código y el motivo, nunca contenido).
fn anotar(nota: impl Into<String>) {
    let n: String = nota.into();
    crate::ble::nota(None, "control-propio", &n);
    NOTA.with(|c| *c.borrow_mut() = Some(n));
}

/// Cada acción empieza sin nota: la de un rechazo anterior no explica el siguiente.
fn olvidar_nota() {
    NOTA.with(|c| *c.borrow_mut() = None);
}

fn rechazar(r: Rechazo, nota: impl Into<String>) -> Rechazo {
    anotar(nota);
    r
}

struct MotorLinux;

impl MotorEntradaPropia for MotorLinux {
    fn nombre(&self) -> &'static str {
        l::NOMBRE_MOTOR
    }

    fn estado(&self) -> EstadoSistema {
        let g = cel::grafica();
        EstadoSistema {
            pantalla_bloqueada: bloqueo(),
            foco_contrasena: if g == ll::Grafica::SinPantalla { None } else { l::foco_contrasena_de(&atspi::observar_foco()) },
            // En Linux no hay permisos que conceder (X11 es la propia sesión; AT-SPI no pide nada). Sin pantalla, no se sabe.
            permiso_sistema: if g == ll::Grafica::SinPantalla { None } else { Some(true) },
            cmd_es_super: true,
        }
    }

    fn eventos(&self, eventos: &[Evento], modo: Modo) -> Result<Observado, Rechazo> {
        olvidar_nota();
        x11_disponible()?;
        let plan = l::planificar(eventos, modo).map_err(|f| rechazar(Rechazo::SinSoporte, f.nota()))?;
        let n = ejecutar_x(&plan)?;
        Ok(vec![("motor".into(), l::NOMBRE_MOTOR.into()), ("acciones".into(), n.to_string())])
    }

    fn elemento(&self, el: &Elemento, modo: Modo) -> Result<Observado, Rechazo> {
        olvidar_nota();
        atspi::actuar(el, modo)
    }

    fn abrir(&self, que: &str) -> Result<Observado, Rechazo> {
        olvidar_nota();
        abrir(que)
    }

    fn tabla(&self) -> Result<TablaNativa, Rechazo> {
        olvidar_nota();
        let t = tabla_elementos();
        if let Some(a) = &t.aviso {
            anotar(a.clone());
        }
        l::a_tabla_nativa(t)
    }

    fn nota(&self) -> Option<String> {
        ultima_nota()
    }

    /// (FF1221NR) Sobre el keysym que de verdad se inyecta.
    fn tecla_escribe(&self, e: &Evento) -> bool {
        l::tecla_escribe(e)
    }

    /// (FF1221NR) AT-SPI SIN la caché de 250 ms de `estado()`: lo pide el núcleo antes de cada tramo que escribe.
    fn foco_contrasena_ahora(&self) -> Option<bool> {
        if cel::grafica() == ll::Grafica::SinPantalla {
            return None;
        }
        l::foco_contrasena_de(&atspi::observar_sin_cache())
    }

    fn propia_al_frente(&self) -> Option<bool> {
        if cel::grafica() != ll::Grafica::X11 {
            // Fuera de X11 no se inyecta nada (los eventos son `sin_soporte`): no hay nada propio que proteger aquí.
            return Some(false);
        }
        propia_x::al_frente()
    }

    fn ventana_propia_en(&self, punto: Option<(f64, f64)>) -> Option<bool> {
        if cel::grafica() != ll::Grafica::X11 {
            return Some(false);
        }
        propia_x::en(punto)
    }

    fn soltar_todo(&self) {
        let mut x = estado_x();
        let acciones = x.pulsado.soltar();
        if let Some(e) = x.enigo.as_mut() {
            for a in &acciones {
                let _ = aplicar(e, a);
            }
        }
    }
}

// ─────────────────────────── X11: XTest con enigo ───────────────────────────

/// `Ok` si hay X11 con XTEST; si no, `sin_soporte` con la explicación (Wayland incluido).
fn x11_disponible() -> Result<(), Rechazo> {
    let g = cel::grafica();
    let (conecta, xtest) = if g == ll::Grafica::X11 { cel::sondear_x11() } else { (false, false) };
    l::via_eventos(g, conecta, xtest).map_err(|f| rechazar(Rechazo::SinSoporte, l::explicacion_falta(f)))
}

fn es_x11() -> bool {
    x11_disponible().is_ok()
}

/// Enigo PROPIO de la puerta (no comparte el de las sesiones remotas: sus teclas pulsadas no se mezclan).
struct EstadoX {
    enigo: Option<Enigo>,
    pulsado: l::Pulsado,
}

fn estado_x() -> MutexGuard<'static, EstadoX> {
    static X: OnceLock<Mutex<EstadoX>> = OnceLock::new();
    X.get_or_init(|| Mutex::new(EstadoX { enigo: None, pulsado: l::Pulsado::default() })).lock().unwrap_or_else(|e| e.into_inner())
}

fn boton(b: BotonX) -> Button {
    match b {
        BotonX::Izquierdo => Button::Left,
        BotonX::Derecho => Button::Right,
        BotonX::Central => Button::Middle,
    }
}

fn direccion(pulsar: bool) -> Direction {
    if pulsar {
        Direction::Press
    } else {
        Direction::Release
    }
}

fn aplicar(e: &mut Enigo, a: &AccionX) -> Result<(), enigo::InputError> {
    match a {
        AccionX::Mover(x, y) => e.move_mouse(*x, *y, Coordinate::Abs),
        AccionX::Boton(b, p) => e.button(boton(*b), direccion(*p)),
        AccionX::Rueda { v, h } => {
            if *v != 0 {
                e.scroll(*v, Axis::Vertical)?;
            }
            if *h != 0 {
                e.scroll(*h, Axis::Horizontal)?;
            }
            Ok(())
        }
        AccionX::Tecla(ks, p) => e.key(Key::Other(*ks), direccion(*p)),
        AccionX::Texto(ParteTexto::Texto(s)) => e.text(s),
        AccionX::Texto(ParteTexto::Intro) => e.key(Key::Return, Direction::Click),
        AccionX::Texto(ParteTexto::Tabulador) => e.key(Key::Tab, Direction::Click),
        AccionX::Texto(ParteTexto::Borrar) => e.key(Key::Backspace, Direction::Click),
        AccionX::Texto(ParteTexto::Escape) => e.key(Key::Escape, Direction::Click),
        AccionX::Pausa(ms) => {
            std::thread::sleep(Duration::from_millis(*ms));
            Ok(())
        }
    }
}

/// Ejecuta un plan ya validado. Si algo falla a medias, suelta lo pulsado y dice `fallo_sistema` (nunca «ejecutado»).
fn ejecutar_x(plan: &[AccionX]) -> Result<usize, Rechazo> {
    let mut x = estado_x();
    if x.enigo.is_none() {
        x.enigo = Some(cel::abrir_enigo().map_err(|_| rechazar(Rechazo::FalloSistema, "xtest: no se pudo abrir la conexión con el servidor X"))?);
    }
    let EstadoX { enigo, pulsado } = &mut *x;
    let e = enigo.as_mut().ok_or(Rechazo::FalloSistema)?;
    for a in plan {
        // La persona tocó algo o paró la puerta a mitad del sobre: no se sigue (y no queda nada pulsado).
        if let Err(r) = crate::control_entrada_propia::sin_interrupcion() {
            for s in pulsado.soltar() {
                let _ = aplicar(e, &s);
            }
            return Err(rechazar(r, "interrumpido: entrada física de la persona a mitad del sobre"));
        }
        if aplicar(e, a).is_err() {
            for s in pulsado.soltar() {
                let _ = aplicar(e, &s);
            }
            *enigo = None; // se reabre la próxima vez (conexión rota, teclado cambiado…)
            return Err(rechazar(Rechazo::FalloSistema, "xtest: el servidor X rechazó un evento"));
        }
        pulsado.anotar(a);
    }
    Ok(plan.len())
}

// ─────────────────────────── X11: ¿es de StarSeed? ───────────────────────────

/// (FF1221NR) ¿Es de StarSeed (este proceso) la ventana al frente o la que hay bajo un punto? Por `_NET_WM_PID` de la
/// ventana cliente (GTK y WebKitGTK lo ponen siempre en las suyas). Lo que no se puede leer es `None` (el núcleo niega).
pub(crate) mod propia_x {
    use x11rb::connection::Connection as _;
    use x11rb::protocol::xproto::{AtomEnum, ConnectionExt as _, Window};
    use x11rb::rust_connection::RustConnection;

    fn conectar() -> Option<(RustConnection, Window)> {
        let (c, n) = RustConnection::connect(None).ok()?;
        let raiz = c.setup().roots.get(n)?.root;
        Some((c, raiz))
    }

    fn atomo(c: &RustConnection, nombre: &[u8]) -> Option<u32> {
        let a = c.intern_atom(true, nombre).ok()?.reply().ok()?.atom;
        (a != 0).then_some(a)
    }

    fn cardinal(c: &RustConnection, v: Window, prop: u32, tipo: AtomEnum) -> Option<u32> {
        let r = c.get_property(false, v, prop, tipo, 0, 1).ok()?.reply().ok()?;
        let v = r.value32()?.next();
        v
    }

    /// El `_NET_WM_PID` de la ventana o de la primera ventana cliente bajo ella (los marcos del gestor de ventanas no lo
    /// llevan; el cliente está uno o dos niveles por debajo).
    fn pid_de(c: &RustConnection, v: Window, pid: u32) -> Option<u32> {
        let mut nivel = vec![v];
        for _ in 0..4 {
            let mut siguiente = Vec::new();
            for w in nivel {
                if let Some(p) = cardinal(c, w, pid, AtomEnum::CARDINAL) {
                    return Some(p);
                }
                if let Ok(Ok(t)) = c.query_tree(w).map(|q| q.reply()) {
                    siguiente.extend(t.children.into_iter().rev());
                }
                if siguiente.len() > 64 {
                    break;
                }
            }
            nivel = siguiente;
        }
        None
    }

    pub fn al_frente() -> Option<bool> {
        let (c, raiz) = conectar()?;
        let activa = atomo(&c, b"_NET_ACTIVE_WINDOW")?;
        let pid = atomo(&c, b"_NET_WM_PID")?;
        let v = cardinal(&c, raiz, activa, AtomEnum::WINDOW)?;
        if v == 0 {
            return None;
        }
        Some(pid_de(&c, v, pid)? == std::process::id())
    }

    pub fn en(punto: Option<(f64, f64)>) -> Option<bool> {
        let (c, raiz) = conectar()?;
        let (x, y) = match punto {
            Some((x, y)) => (x.round().clamp(i16::MIN as f64, i16::MAX as f64) as i16, y.round().clamp(i16::MIN as f64, i16::MAX as f64) as i16),
            None => {
                let p = c.query_pointer(raiz).ok()?.reply().ok()?;
                (p.root_x, p.root_y)
            }
        };
        let hijo = c.translate_coordinates(raiz, raiz, x, y).ok()?.reply().ok()?.child;
        if hijo == 0 {
            return Some(false); // el fondo del escritorio
        }
        let pid = atomo(&c, b"_NET_WM_PID")?;
        Some(pid_de(&c, hijo, pid)? == std::process::id())
    }
}

// ─────────────────────────── D-Bus (zbus) ───────────────────────────

mod bus {
    use serde::de::DeserializeOwned;
    use serde::Serialize;
    use std::sync::{Mutex, OnceLock};
    use std::time::Duration;
    use zbus::blocking::Connection;
    use zbus::zvariant::{DynamicType, OwnedValue};

    /// Tope por llamada: una app colgada no cuelga la puerta.
    pub const TIEMPO: Duration = Duration::from_millis(800);

    /// Conexión guardada; se olvida si el transporte se rompe.
    pub fn guardada(c: &'static OnceLock<Mutex<Option<Connection>>>, crear: impl FnOnce() -> Option<Connection>) -> Option<Connection> {
        let m = c.get_or_init(|| Mutex::new(None));
        let mut g = m.lock().unwrap_or_else(|e| e.into_inner());
        if g.is_none() {
            *g = crear();
        }
        g.clone()
    }

    pub fn olvidar(c: &'static OnceLock<Mutex<Option<Connection>>>) {
        if let Some(m) = c.get() {
            *m.lock().unwrap_or_else(|e| e.into_inner()) = None;
        }
    }

    pub fn sistema() -> Option<Connection> {
        static C: OnceLock<Mutex<Option<Connection>>> = OnceLock::new();
        guardada(&C, || zbus::blocking::connection::Builder::system().ok()?.method_timeout(TIEMPO).build().ok())
    }

    pub fn sesion() -> Option<Connection> {
        static C: OnceLock<Mutex<Option<Connection>>> = OnceLock::new();
        guardada(&C, || zbus::blocking::connection::Builder::session().ok()?.method_timeout(TIEMPO).build().ok())
    }

    pub fn llamar<B, R>(c: &Connection, destino: &str, ruta: &str, iface: &str, metodo: &str, cuerpo: &B) -> Option<R>
    where
        B: Serialize + DynamicType,
        R: DeserializeOwned + zbus::zvariant::Type,
    {
        let m = c.call_method(Some(destino), ruta, Some(iface), metodo, cuerpo).ok()?;
        m.body().deserialize::<R>().ok()
    }

    pub fn propiedad<T: TryFrom<OwnedValue>>(c: &Connection, destino: &str, ruta: &str, iface: &str, nombre: &str) -> Option<T> {
        let v: OwnedValue = llamar(c, destino, ruta, "org.freedesktop.DBus.Properties", "Get", &(iface, nombre))?;
        T::try_from(v).ok()
    }
}

// ─────────────────────────── Bloqueo de pantalla ───────────────────────────

/// logind `LockedHint` de esta sesión (por zbus, sin `loginctl`).
fn bloqueo_logind() -> Option<bool> {
    let c = bus::sistema()?;
    const D: &str = "org.freedesktop.login1";
    const S: &str = "org.freedesktop.login1.Session";
    if let Some(b) = bus::propiedad::<bool>(&c, D, "/org/freedesktop/login1/session/auto", S, "LockedHint") {
        return Some(b);
    }
    // systemd antiguo sin `session/auto`: la sesión de este proceso.
    let ruta: zbus::zvariant::OwnedObjectPath = bus::llamar(&c, D, "/org/freedesktop/login1", "org.freedesktop.login1.Manager", "GetSessionByPID", &(std::process::id(),))?;
    bus::propiedad::<bool>(&c, D, ruta.as_str(), S, "LockedHint")
}

/// Salvapantallas por D-Bus (GNOME, KDE, Cinnamon…): activo cuenta como bloqueado.
fn bloqueo_salvapantallas_dbus() -> Option<bool> {
    let c = bus::sesion()?;
    let f = bus::llamar::<_, bool>(&c, "org.freedesktop.ScreenSaver", "/org/freedesktop/ScreenSaver", "org.freedesktop.ScreenSaver", "GetActive", &());
    let g = bus::llamar::<_, bool>(&c, "org.gnome.ScreenSaver", "/org/gnome/ScreenSaver", "org.gnome.ScreenSaver", "GetActive", &());
    match (f, g) {
        (Some(true), _) | (_, Some(true)) => Some(true),
        (Some(false), _) | (_, Some(false)) => Some(false),
        _ => None,
    }
}

/// (FF1221NR) Tope de una orden del salvapantallas: una que se cuelga no cuelga `estado()` (cuenta como «no se sabe»).
const TOPE_ORDEN: Duration = Duration::from_millis(700);

/// Como `control_entrada_linux::ejecutar_texto`, pero con tope: pasado `tope`, se mata y no se sabe (`None`).
fn ejecutar_con_tope(prog: &str, args: &[&str], tope: Duration) -> Option<String> {
    use std::io::Read;
    let mut cmd = std::process::Command::new(prog);
    crate::entorno_hijos::aplicar_a_comando(&mut cmd);
    let mut hijo = cmd.args(args).stdin(std::process::Stdio::null()).stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::null()).spawn().ok()?;
    let limite = Instant::now() + tope;
    loop {
        match hijo.try_wait() {
            Ok(Some(estado)) => {
                let mut salida = String::new();
                hijo.stdout.take()?.read_to_string(&mut salida).ok()?;
                return estado.success().then_some(salida);
            }
            Ok(None) if Instant::now() < limite => std::thread::sleep(Duration::from_millis(15)),
            _ => {
                let _ = hijo.kill();
                let _ = hijo.wait();
                return None;
            }
        }
    }
}

/// ¿Pantalla bloqueada? Con TRES valores (a diferencia de `control_entrada_linux::bloqueada`, que cuenta «no se sabe» como
/// libre): aquí «no se sabe» es `None` y `decidir` lo niega. Se vuelve a mirar como mucho cada segundo.
fn bloqueo() -> Option<bool> {
    static CACHE: OnceLock<Mutex<Option<(Instant, Option<bool>)>>> = OnceLock::new();
    let c = CACHE.get_or_init(|| Mutex::new(None));
    if let Some((t, v)) = *c.lock().unwrap_or_else(|e| e.into_inner()) {
        if t.elapsed() < Duration::from_secs(1) {
            return v;
        }
    }
    let xfce = ejecutar_con_tope("xfce4-screensaver-command", &["--query"], TOPE_ORDEN).and_then(|s| ll::bloqueo_de_salvapantallas(&s));
    let xscr = ejecutar_con_tope("xscreensaver-command", &["-time"], TOPE_ORDEN).and_then(|s| ll::bloqueo_de_salvapantallas(&s));
    let v = l::bloqueo_de_fuentes(&[bloqueo_logind(), bloqueo_salvapantallas_dbus(), xfce, xscr]);
    *c.lock().unwrap_or_else(|e| e.into_inner()) = Some((Instant::now(), v));
    v
}

// ─────────────────────────── AT-SPI ───────────────────────────

mod atspi {
    use super::{anotar, bus, ejecutar_x, es_x11, rechazar};
    use crate::control_entrada_propia_linux_logica::{self as l, estado, rol, AccionX, BotonX, Candidato, Foto, Interfaces, ObservacionFoco, PlanElemento, TablaElementos};
    use crate::control_entrada_propia_logica::{Elemento, Modo, Observado, Rechazo, MAX_TEXTO};
    use std::collections::HashMap;
    use std::sync::{Mutex, MutexGuard, OnceLock};
    use std::time::{Duration, Instant};
    use zbus::blocking::Connection;
    use zbus::zvariant::OwnedObjectPath;

    const ACC: &str = "org.a11y.atspi.Accessible";
    const REGISTRO: &str = "org.a11y.atspi.Registry";
    const RAIZ: &str = "/org/a11y/atspi/accessible/root";
    /// Tope de nodos al buscar el foco a mano y al listar la tabla, y de tiempo total (una app lenta no cuelga nada).
    const MAX_NODOS_FOCO: usize = 800;
    const MAX_NODOS_TABLA: usize = 3_000;
    const PRESUPUESTO_FOCO: Duration = Duration::from_millis(1_500);
    const PRESUPUESTO_TABLA: Duration = Duration::from_secs(4);

    /// Un objeto accesible: nombre en el bus de accesibilidad y ruta.
    #[derive(Debug, Clone, PartialEq, Eq)]
    pub struct Ref {
        pub bus: String,
        pub ruta: String,
    }

    fn conexion_guardada() -> &'static OnceLock<Mutex<Option<Connection>>> {
        static C: OnceLock<Mutex<Option<Connection>>> = OnceLock::new();
        &C
    }

    /// El bus de accesibilidad (`org.a11y.Bus.GetAddress` en el bus de sesión, o `AT_SPI_BUS_ADDRESS`). No se enciende
    /// la accesibilidad del escritorio (`org.a11y.Status.IsEnabled`): eso lo decide la persona; sin ella, «no se sabe».
    fn conexion() -> Option<Connection> {
        bus::guardada(conexion_guardada(), || {
            let dir = match std::env::var("AT_SPI_BUS_ADDRESS") {
                Ok(d) if !d.trim().is_empty() => d,
                _ => {
                    let s = bus::sesion()?;
                    bus::llamar::<_, String>(&s, "org.a11y.Bus", "/org/a11y/bus", "org.a11y.Bus", "GetAddress", &())?
                }
            };
            zbus::blocking::connection::Builder::address(dir.as_str()).ok()?.method_timeout(bus::TIEMPO).build().ok()
        })
    }

    fn llamar<B, R>(c: &Connection, r: &Ref, iface: &str, metodo: &str, cuerpo: &B) -> Option<R>
    where
        B: serde::Serialize + zbus::zvariant::DynamicType,
        R: serde::de::DeserializeOwned + zbus::zvariant::Type,
    {
        bus::llamar(c, &r.bus, &r.ruta, iface, metodo, cuerpo)
    }

    fn refs(v: Vec<(String, OwnedObjectPath)>) -> Vec<Ref> {
        v.into_iter().map(|(b, p)| Ref { bus: b, ruta: p.as_str().to_string() }).filter(|r| !r.bus.is_empty() && r.ruta != "/org/a11y/atspi/null").collect()
    }

    fn hijos(c: &Connection, r: &Ref) -> Vec<Ref> {
        llamar::<_, Vec<(String, OwnedObjectPath)>>(c, r, ACC, "GetChildren", &()).map(refs).unwrap_or_default()
    }
    fn rol_de(c: &Connection, r: &Ref) -> Option<u32> {
        llamar(c, r, ACC, "GetRole", &())
    }
    fn nombre_rol(c: &Connection, r: &Ref) -> String {
        llamar(c, r, ACC, "GetRoleName", &()).unwrap_or_default()
    }
    fn estados(c: &Connection, r: &Ref) -> Vec<u32> {
        llamar(c, r, ACC, "GetState", &()).unwrap_or_default()
    }
    fn texto_prop(c: &Connection, r: &Ref, p: &str) -> String {
        bus::propiedad::<String>(c, &r.bus, &r.ruta, ACC, p).unwrap_or_default()
    }
    fn interfaces(c: &Connection, r: &Ref) -> Interfaces {
        Interfaces::de(&llamar::<_, Vec<String>>(c, r, ACC, "GetInterfaces", &()).unwrap_or_default())
    }
    /// Marco en coordenadas de PANTALLA (`ATSPI_COORD_TYPE_SCREEN` = 0). En Wayland, GTK da coordenadas de ventana.
    fn marco(c: &Connection, r: &Ref) -> Option<(i32, i32, i32, i32)> {
        llamar(c, r, "org.a11y.atspi.Component", "GetExtents", &(0u32,))
    }
    /// Solo la prueba con un AT-SPI falso (servido desde este mismo proceso) lista la ventana «propia».
    #[cfg(test)]
    pub static PERMITIR_PROPIO: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    fn permitir_propio() -> bool {
        #[cfg(test)]
        return PERMITIR_PROPIO.load(std::sync::atomic::Ordering::SeqCst);
        #[cfg(not(test))]
        false
    }
    fn pid(c: &Connection, bus_app: &str) -> Option<u32> {
        bus::llamar(c, "org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "GetConnectionUnixProcessID", &(bus_app,))
    }

    /// La ventana con el estado ACTIVE (y su app, y sus otras ventanas a la vista: menús emergentes).
    struct Activa {
        ventana: Ref,
        rol_ventana: u32,
        otras: Vec<(Ref, u32)>,
    }

    fn ventana_activa(c: &Connection, limite: Instant) -> Option<Activa> {
        let raiz = Ref { bus: REGISTRO.into(), ruta: RAIZ.into() };
        for app in hijos(c, &raiz) {
            if Instant::now() > limite {
                return None;
            }
            let ventanas = hijos(c, &app);
            let mut activa = None;
            let mut otras = Vec::new();
            for v in ventanas {
                let st = estados(c, &v);
                let r = rol_de(c, &v).unwrap_or(0);
                if activa.is_none() && l::tiene_estado(&st, estado::ACTIVE) {
                    activa = Some((v, r));
                } else if l::tiene_estado(&st, estado::SHOWING) && matches!(r, rol::WINDOW | rol::POPUP_MENU | rol::MENU) {
                    otras.push((v, r));
                }
            }
            if let Some((ventana, rol_ventana)) = activa {
                return Some(Activa { ventana, rol_ventana, otras });
            }
        }
        None
    }

    /// El elemento con FOCUSED dentro de la ventana: primero `Collection.GetMatches` (GTK, Firefox, Chromium), si no a mano.
    fn foco_en(c: &Connection, ventana: &Ref, limite: Instant) -> Option<Ref> {
        type Regla = (Vec<i32>, i32, HashMap<String, String>, i32, Vec<i32>, i32, Vec<String>, i32, bool);
        const TODOS: i32 = 1; // ATSPI_Collection_MATCH_ALL
        let regla: Regla = (vec![1 << estado::FOCUSED, 0], TODOS, HashMap::new(), TODOS, vec![], TODOS, vec![], TODOS, false);
        if let Some(v) = llamar::<_, Vec<(String, OwnedObjectPath)>>(c, ventana, "org.a11y.atspi.Collection", "GetMatches", &(regla, 1u32, 1i32, true)) {
            if let Some(r) = refs(v).into_iter().next() {
                return Some(r);
            }
        }
        let mut cola = std::collections::VecDeque::from([ventana.clone()]);
        let mut vistos = 0usize;
        while let Some(r) = cola.pop_front() {
            vistos += 1;
            if vistos > MAX_NODOS_FOCO || Instant::now() > limite {
                return None;
            }
            let st = estados(c, &r);
            if &r != ventana && l::tiene_estado(&st, estado::FOCUSED) {
                return Some(r);
            }
            if &r == ventana || l::tiene_estado(&st, estado::SHOWING) {
                cola.extend(hijos(c, &r));
            }
        }
        None
    }

    /// Lo que AT-SPI dice del foco ahora (se guarda 250 ms: `estado()` se pide en cada sobre).
    pub fn observar_foco() -> ObservacionFoco {
        static CACHE: OnceLock<Mutex<Option<(Instant, ObservacionFoco)>>> = OnceLock::new();
        let cache = CACHE.get_or_init(|| Mutex::new(None));
        if let Some((t, o)) = cache.lock().unwrap_or_else(|e| e.into_inner()).clone() {
            if t.elapsed() < Duration::from_millis(250) {
                return o;
            }
        }
        let o = observar_sin_cache();
        *cache.lock().unwrap_or_else(|e| e.into_inner()) = Some((Instant::now(), o.clone()));
        o
    }

    pub fn observar_sin_cache() -> ObservacionFoco {
        let nada = ObservacionFoco { atspi: false, ventana_activa: false, foco: None };
        let Some(c) = conexion() else { return nada };
        let limite = Instant::now() + PRESUPUESTO_FOCO;
        // ¿Responde el registro? Si no, se olvida la conexión (se reintenta la próxima vez).
        let raiz = Ref { bus: REGISTRO.into(), ruta: RAIZ.into() };
        if rol_de(&c, &raiz).is_none() {
            bus::olvidar(conexion_guardada());
            return nada;
        }
        let Some(a) = ventana_activa(&c, limite) else { return ObservacionFoco { atspi: true, ..nada } };
        let foco = foco_en(&c, &a.ventana, limite).and_then(|f| Some((rol_de(&c, &f)?, nombre_rol(&c, &f))));
        ObservacionFoco { atspi: true, ventana_activa: true, foco }
    }

    // ── Tabla ──

    fn almacen() -> MutexGuard<'static, l::Almacen<Ref>> {
        static A: OnceLock<Mutex<l::Almacen<Ref>>> = OnceLock::new();
        A.get_or_init(|| Mutex::new(l::Almacen::default())).lock().unwrap_or_else(|e| e.into_inner())
    }

    fn foto(c: &Connection, r: &Ref) -> Option<(Foto, Vec<u32>)> {
        let rol_n = rol_de(c, r)?;
        let st = estados(c, r);
        let habilitado = l::tiene_estado(&st, estado::ENABLED) || l::tiene_estado(&st, estado::SENSITIVE);
        let f = Foto { rol: rol_n, nombre: texto_prop(c, r, "Name"), marco: marco(c, r).unwrap_or((0, 0, 0, 0)), habilitado, origen: r.bus.clone() };
        Some((f, st))
    }

    fn recorrer(c: &Connection, raiz: &Ref, antepasados: &mut Vec<u32>, fuera: &mut Vec<Candidato<Ref>>, nodos: &mut usize, limite: Instant) {
        if *nodos >= MAX_NODOS_TABLA || Instant::now() > limite {
            return;
        }
        for h in hijos(c, raiz) {
            *nodos += 1;
            if *nodos >= MAX_NODOS_TABLA || Instant::now() > limite {
                return;
            }
            let Some(rol_n) = rol_de(c, &h) else { continue };
            let st = estados(c, &h);
            if !l::tiene_estado(&st, estado::SHOWING) {
                continue; // menús cerrados, pestañas ocultas: ni se listan ni se recorren
            }
            if l::es_accionable(rol_n) || l::es_texto_visible(rol_n) {
                let nombre = texto_prop(c, &h, "Name");
                let m = marco(c, &h).unwrap_or((0, 0, 0, 0));
                if l::se_lista(rol_n, &st, m, &nombre) {
                    let nr = if l::es_texto_editable(rol_n) { nombre_rol(c, &h) } else { String::new() };
                    // El valor SOLO de campos de texto que no son contraseña: el de una contraseña nunca se pide.
                    let valor = if l::es_texto_editable(rol_n) && !l::es_contrasena(rol_n, &nr) {
                        llamar::<_, String>(c, &h, "org.a11y.atspi.Text", "GetText", &(0i32, (l::LIMITE_VALOR + 1) as i32))
                    } else {
                        None
                    };
                    let descripcion = if nombre.trim().is_empty() { texto_prop(c, &h, "Description") } else { String::new() };
                    let habilitado = l::tiene_estado(&st, estado::ENABLED) || l::tiene_estado(&st, estado::SENSITIVE);
                    fuera.push(Candidato {
                        foto: Foto { rol: rol_n, nombre, marco: m, habilitado, origen: h.bus.clone() },
                        nombre_rol_atspi: nr,
                        descripcion,
                        valor,
                        capa: l::capa_de(antepasados),
                        referencia: h.clone(),
                    });
                }
            }
            antepasados.push(rol_n);
            recorrer(c, &h, antepasados, fuera, nodos, limite);
            antepasados.pop();
        }
    }

    pub fn tabla() -> TablaElementos {
        let coords = if es_x11() { "pantalla" } else { "ventana" };
        let Some(c) = conexion() else { return TablaElementos::vacia(coords, "sin-atspi: el bus de accesibilidad no responde") };
        let limite = Instant::now() + PRESUPUESTO_TABLA;
        let Some(a) = ventana_activa(&c, limite) else {
            return TablaElementos::vacia(coords, "sin-ventana-accesible: la ventana al frente no expone accesibilidad");
        };
        if pid(&c, &a.ventana.bus) == Some(std::process::id()) && !permitir_propio() {
            return TablaElementos::vacia(coords, "ventana-propia: StarSeed no se lista a sí misma");
        }
        let mut fuera = Vec::new();
        let mut nodos = 0usize;
        let mut antepasados = vec![a.rol_ventana];
        recorrer(&c, &a.ventana, &mut antepasados, &mut fuera, &mut nodos, limite);
        for (v, r) in &a.otras {
            if v.bus == a.ventana.bus {
                let mut ant = vec![*r];
                recorrer(&c, v, &mut ant, &mut fuera, &mut nodos, limite);
            }
        }
        let incompleta = nodos >= MAX_NODOS_TABLA || Instant::now() > limite;
        let (numerados, cortada) = l::numerar(fuera, l::MAX_ELEMENTOS);
        let elementos = numerados.iter().enumerate().map(|(i, cand)| l::info_de(i as u32 + 1, cand)).collect();
        let id = almacen().agregar(numerados);
        TablaElementos {
            tabla: id,
            elementos,
            cortada: cortada || incompleta,
            coordenadas: coords,
            aviso: incompleta.then(|| "incompleta: árbol de accesibilidad demasiado grande o lento".to_string()),
        }
    }

    // ── Acciones #N ──

    pub fn actuar(el: &Elemento, modo: Modo) -> Result<Observado, Rechazo> {
        let c = conexion().ok_or_else(|| rechazar(Rechazo::SinSoporte, "sin-atspi: el bus de accesibilidad no responde"))?;
        let cand = almacen().buscar(el.tabla.as_deref(), el.n).cloned().ok_or_else(|| rechazar(Rechazo::ElementoObsoleto, "stale_target: tabla o número desconocido"))?;
        let r = cand.referencia.clone();
        let ahora = foto(&c, &r).map(|(f, _)| f);
        if let Some(por_que) = l::cambio_elemento(&cand.foto, ahora.as_ref()) {
            return Err(rechazar(Rechazo::ElementoObsoleto, format!("stale_target: {por_que}")));
        }
        let ahora = ahora.ok_or_else(|| rechazar(Rechazo::ElementoObsoleto, "stale_target: gone"))?;
        let contrasena = l::es_contrasena(ahora.rol, &nombre_rol(&c, &r));
        let x11 = es_x11();
        let plan = l::plan_elemento(el.accion, modo, x11, interfaces(&c, &r), contrasena).map_err(|e| {
            if e == Rechazo::SinSoporte {
                anotar(if modo == Modo::Fondo { "elemento-sin-soporte: sin la interfaz de AT-SPI para hacerlo sin puntero" } else { "elemento-sin-soporte: ni AT-SPI ni puntero X11" });
            }
            e
        })?;
        let texto = || -> Result<String, Rechazo> {
            let t = el.texto.clone().ok_or(Rechazo::SobreInvalido)?;
            if t.chars().count() > MAX_TEXTO {
                return Err(Rechazo::SobreInvalido);
            }
            Ok(t)
        };
        let ok = |via: &str| -> Result<Observado, Rechazo> { Ok(vec![("motor".into(), l::NOMBRE_MOTOR.into()), ("via".into(), via.into())]) };
        let si = |b: Option<bool>, que: &str| -> Result<(), Rechazo> {
            if b == Some(true) {
                Ok(())
            } else {
                Err(rechazar(Rechazo::FalloSistema, format!("atspi: {que} no tuvo efecto")))
            }
        };
        match plan {
            PlanElemento::HacerAccion => {
                const ACCION: &str = "org.a11y.atspi.Action";
                let nombres: Vec<String> = match llamar::<_, Vec<(String, String, String)>>(&c, &r, ACCION, "GetActions", &()) {
                    Some(v) => v.into_iter().map(|(n, _, _)| n).collect(),
                    None => {
                        let n = bus::propiedad::<i32>(&c, &r.bus, &r.ruta, ACCION, "NActions").unwrap_or(0).clamp(0, 16);
                        (0..n).map(|i| llamar::<_, String>(&c, &r, ACCION, "GetName", &(i,)).unwrap_or_default()).collect()
                    }
                };
                let i = l::accion_preferida(&nombres).ok_or_else(|| rechazar(Rechazo::SinSoporte, "elemento-sin-soporte: sin acciones"))?;
                si(llamar(&c, &r, ACCION, "DoAction", &(i as i32,)), "DoAction")?;
                ok("atspi-accion")
            }
            PlanElemento::Foco => {
                si(llamar(&c, &r, "org.a11y.atspi.Component", "GrabFocus", &()), "GrabFocus")?;
                ok("atspi-foco")
            }
            PlanElemento::FijarTexto => {
                let t = texto()?;
                let _: Option<bool> = llamar(&c, &r, "org.a11y.atspi.Component", "GrabFocus", &());
                si(llamar(&c, &r, "org.a11y.atspi.EditableText", "SetTextContents", &(t.as_str(),)), "SetTextContents")?;
                ok("atspi-texto")
            }
            PlanElemento::ClicConPuntero => {
                let (x, y) = l::centro(ahora.marco);
                ejecutar_x(&[AccionX::Mover(x, y), AccionX::Boton(BotonX::Izquierdo, true), AccionX::Boton(BotonX::Izquierdo, false)])?;
                ok("xtest-clic")
            }
            PlanElemento::MoverPuntero => {
                let (x, y) = l::centro(ahora.marco);
                ejecutar_x(&[AccionX::Mover(x, y)])?;
                ok("xtest-puntero")
            }
            PlanElemento::FocoYTeclear => {
                let t = texto()?;
                si(llamar(&c, &r, "org.a11y.atspi.Component", "GrabFocus", &()), "GrabFocus")?;
                // Tras mover el foco se vuelve a mirar: solo se teclea si el foco es legible y NO es una contraseña.
                std::thread::sleep(Duration::from_millis(60));
                if l::foco_contrasena_de(&observar_sin_cache()) != Some(false) {
                    return Err(Rechazo::SecureField);
                }
                let plan: Vec<AccionX> = crate::control_entrada_macos_logica::partir_texto(&t).into_iter().map(AccionX::Texto).collect();
                ejecutar_x(&plan)?;
                ok("xtest-texto")
            }
        }
    }
}

// ─────────────────────────── abrir ───────────────────────────

/// Directorios de .desktop (XDG).
fn dirs_aplicaciones() -> Vec<std::path::PathBuf> {
    let mut v = Vec::new();
    match std::env::var("XDG_DATA_HOME") {
        Ok(d) if !d.is_empty() => v.push(std::path::PathBuf::from(d)),
        _ => {
            if let Ok(h) = std::env::var("HOME") {
                v.push(std::path::Path::new(&h).join(".local/share"));
            }
        }
    }
    let datos = std::env::var("XDG_DATA_DIRS").ok().filter(|d| !d.is_empty()).unwrap_or_else(|| "/usr/local/share:/usr/share".into());
    v.extend(datos.split(':').filter(|d| d.starts_with('/')).map(std::path::PathBuf::from));
    v.into_iter().map(|d| d.join("applications")).collect()
}

/// El id del .desktop de la app pedida: primero por id exacto, luego por `Name=`.
fn buscar_desktop(pedida: &str) -> Option<String> {
    let mut por_nombre = None;
    for d in dirs_aplicaciones() {
        let Ok(rd) = std::fs::read_dir(&d) else { continue };
        for e in rd.flatten() {
            let p = e.path();
            let Some(id) = p.file_name().and_then(|f| f.to_str()).and_then(|f| f.strip_suffix(".desktop")).map(str::to_string) else { continue };
            if id.starts_with('-') {
                continue;
            }
            let contenido = match std::fs::metadata(&p) {
                Ok(m) if m.len() <= 256 * 1024 => std::fs::read_to_string(&p).unwrap_or_default(),
                _ => continue,
            };
            let Some(nombre) = l::nombre_de_desktop(&contenido) else { continue };
            if id.eq_ignore_ascii_case(pedida) {
                return Some(id);
            }
            if por_nombre.is_none() && l::coincide_app(pedida, &id, Some(&nombre)) {
                por_nombre = Some(id);
            }
        }
    }
    por_nombre
}

/// Lanza sin shell. Espera hasta 5 s a que el lanzador termine (xdg-open y gtk-launch vuelven enseguida); si sigue vivo,
/// cuenta como lanzado y se recoge en segundo plano.
fn lanzar(programa: &str, arg: &str) -> Result<(), Rechazo> {
    let mut cmd = std::process::Command::new(programa);
    crate::entorno_hijos::aplicar_a_comando(&mut cmd);
    let mut hijo = cmd
        .arg(arg)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|_| rechazar(Rechazo::SinSoporte, format!("abrir: falta {programa}")))?;
    let limite = Instant::now() + Duration::from_secs(5);
    loop {
        match hijo.try_wait() {
            Ok(Some(s)) if s.success() => return Ok(()),
            Ok(Some(_)) => return Err(rechazar(Rechazo::FalloSistema, format!("abrir: {programa} terminó con error"))),
            Ok(None) if Instant::now() < limite => std::thread::sleep(Duration::from_millis(50)),
            Ok(None) => {
                std::thread::spawn(move || {
                    let _ = hijo.wait();
                });
                return Ok(());
            }
            Err(_) => return Err(rechazar(Rechazo::FalloSistema, format!("abrir: {programa} no respondió"))),
        }
    }
}

fn abrir(que: &str) -> Result<Observado, Rechazo> {
    let a = l::clasificar_abrir(que).map_err(|m| rechazar(Rechazo::SobreInvalido, format!("abrir-rechazado: {m}")))?;
    let tipo = match a {
        l::Abrir::Enlace(u) => {
            lanzar("xdg-open", &u)?;
            "enlace"
        }
        l::Abrir::Ruta(r) => {
            let m = std::fs::metadata(&r).map_err(|_| rechazar(Rechazo::FalloSistema, "abrir: la ruta no existe"))?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                if m.is_file() && m.permissions().mode() & 0o111 != 0 {
                    return Err(rechazar(Rechazo::SobreInvalido, "abrir-rechazado: es un ejecutable"));
                }
            }
            lanzar("xdg-open", &r)?;
            if m.is_dir() {
                "carpeta"
            } else {
                "archivo"
            }
        }
        l::Abrir::App(n) => {
            let id = buscar_desktop(&n).ok_or_else(|| rechazar(Rechazo::FalloSistema, "abrir: no hay ninguna app instalada con ese nombre"))?;
            lanzar("gtk-launch", &id)?;
            "app"
        }
    };
    Ok(vec![("motor".into(), l::NOMBRE_MOTOR.into()), ("abierto".into(), tipo.into())])
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::control_entrada_propia_logica::{decidir, AccionElemento, EstadoPuerta, Sobre, TipoEvento};
    use x11rb::connection::Connection as _;
    use x11rb::protocol::xproto::ConnectionExt as _;

    fn ev(tipo: TipoEvento) -> Evento {
        Evento { tipo, x: None, y: None, boton: None, clic: None, codigo: None, tecla: None, banderas: None, texto: None, dx: None, dy: None, ms: None }
    }

    #[test]
    fn el_motor_se_llama_linux_xtest_y_cmd_es_super() {
        let m = motor();
        assert_eq!(m.nombre(), "linux-xtest");
        assert!(m.estado().cmd_es_super);
    }

    #[test]
    fn sin_atspi_no_se_sabe_y_el_texto_se_niega() {
        // En el contenedor de pruebas no hay bus de accesibilidad: el foco no se sabe y `decidir` niega el texto.
        let o = atspi::observar_foco();
        if o.atspi {
            return; // equipo con AT-SPI: esta prueba no aplica
        }
        assert_eq!(l::foco_contrasena_de(&o), None);
        let sis = EstadoSistema { pantalla_bloqueada: Some(false), foco_contrasena: l::foco_contrasena_de(&o), permiso_sistema: Some(true), cmd_es_super: true };
        let s = Sobre {
            v: 1,
            origen: "control-directo".into(),
            modo: Modo::Conducir,
            linea: "type hola".into(),
            pantalla: None,
            eventos: vec![Evento { texto: Some("hola".into()), ..ev(TipoEvento::Unicode) }],
            elemento: None,
            abrir: None,
        };
        let puerta = EstadoPuerta { concedida: true, parada: false, desde_entrada_local_ms: None };
        assert_eq!(decidir(&s, &puerta, &sis), Err(Rechazo::SecureField));
        let t = tabla_elementos();
        assert!(t.elementos.is_empty() && t.tabla.is_empty() && t.aviso.is_some());
        // La tabla del contrato: sin bus no se inventa, y la nota dice por qué.
        assert_eq!(motor().tabla(), Err(Rechazo::SinSoporte));
        assert!(motor().nota().is_some_and(|n| n.starts_with("sin-atspi")), "{:?}", motor().nota());
        // Una acción #N sin bus: sin soporte, nunca «ejecutado».
        let el = Elemento { tabla: None, n: 1, accion: AccionElemento::Press, texto: None };
        assert!(motor().elemento(&el, Modo::Fondo).is_err());
    }

    #[test]
    fn ff1221nr_una_orden_del_salvapantallas_que_se_cuelga_no_cuelga_el_estado() {
        let t = Instant::now();
        assert_eq!(ejecutar_con_tope("sleep", &["5"], Duration::from_millis(100)), None);
        assert!(t.elapsed() < Duration::from_secs(2), "se mató a tiempo");
        assert_eq!(ejecutar_con_tope("echo", &["hola"], Duration::from_secs(2)).as_deref(), Some("hola\n"));
        assert_eq!(ejecutar_con_tope("no-existe-esta-orden-1221", &[], Duration::from_millis(100)), None);
    }

    #[test]
    fn abrir_rechaza_antes_de_lanzar_nada() {
        let m = motor();
        assert_eq!(m.abrir("--version"), Err(Rechazo::SobreInvalido));
        assert_eq!(m.abrir("firefox; reboot"), Err(Rechazo::SobreInvalido));
        assert_eq!(m.abrir("/no/existe/de/ninguna/manera"), Err(Rechazo::FalloSistema));
        assert_eq!(m.abrir("/bin/sh"), Err(Rechazo::SobreInvalido), "un ejecutable no se abre");
        assert_eq!(m.abrir("app-que-no-esta-instalada-ff1221"), Err(Rechazo::FalloSistema));
        assert!(ultima_nota().is_some());
    }

    #[test]
    fn wayland_o_sin_pantalla_dicen_sin_soporte_sin_tocar_nada() {
        if cel::grafica() == ll::Grafica::X11 {
            return; // con DISPLAY lo cubre la prueba de humo
        }
        let r = motor().eventos(&[Evento { x: Some(1.0), y: Some(1.0), ..ev(TipoEvento::MouseMove) }], Modo::Conducir);
        assert_eq!(r, Err(Rechazo::SinSoporte));
        let nota = ultima_nota().unwrap_or_default();
        assert!(nota.starts_with("wayland") || nota.starts_with("sin-pantalla"), "{nota}");
    }

    /// Prueba de humo REAL bajo Xvfb: `Xvfb :99 -screen 0 1024x768x24 &` y
    /// `DISPLAY=:99 cargo test --lib control_entrada_propia_linux::pruebas::humo -- --ignored --test-threads=1`.
    /// El puntero llega donde se pidió, el clic y la rueda pasan, Shift+tecla y texto no fallan, `fondo` con puntero se niega.
    #[test]
    #[ignore = "necesita un servidor X (Xvfb) en DISPLAY"]
    fn humo_xvfb_eventos_de_la_puerta_propia() {
        assert_eq!(cel::grafica(), ll::Grafica::X11, "falta DISPLAY (o hay WAYLAND_DISPLAY)");
        // (FF1221NR) Entre evento y evento el motor mira la puerta del núcleo: encendida, como tras el diálogo.
        crate::control_entrada_propia::encender_para_pruebas();
        let m = motor();
        let mover = |x: f64, y: f64| Evento { x: Some(x), y: Some(y), ..ev(TipoEvento::MouseMove) };
        let r = m.eventos(&[mover(123.0, 45.0)], Modo::Conducir).expect("mover");
        assert_eq!(r[0], ("motor".to_string(), "linux-xtest".to_string()));
        let (con, n) = x11rb::rust_connection::RustConnection::connect(None).unwrap();
        let raiz = con.setup().roots[n].root;
        let p = con.query_pointer(raiz).unwrap().reply().unwrap();
        assert_eq!((p.root_x, p.root_y), (123, 45));
        // (FF1221NR) ¿Es de StarSeed? Una ventana con el pid de este proceso en (600,400)-(700,500) y otra ajena.
        {
            use x11rb::connection::Connection as _;
            use x11rb::protocol::xproto::{AtomEnum, ConnectionExt as _, CreateWindowAux, PropMode, WindowClass};
            use x11rb::wrapper::ConnectionExt as _;
            let pid = con.intern_atom(false, b"_NET_WM_PID").unwrap().reply().unwrap().atom;
            let activa = con.intern_atom(false, b"_NET_ACTIVE_WINDOW").unwrap().reply().unwrap().atom;
            let crear = |x: i16, pid_v: u32| {
                let v = con.generate_id().unwrap();
                con.create_window(0, v, raiz, x, 400, 100, 100, 0, WindowClass::INPUT_OUTPUT, 0, &CreateWindowAux::new()).unwrap();
                con.change_property32(PropMode::REPLACE, v, pid, AtomEnum::CARDINAL, &[pid_v]).unwrap();
                con.map_window(v).unwrap();
                v
            };
            let propia = crear(600, std::process::id());
            let ajena = crear(800, 1);
            con.flush().unwrap();
            con.sync().unwrap();
            assert_eq!(m.ventana_propia_en(Some((650.0, 450.0))), Some(true), "sobre la ventana propia");
            assert_eq!(m.ventana_propia_en(Some((850.0, 450.0))), Some(false), "sobre la ajena");
            assert_eq!(m.ventana_propia_en(Some((5.0, 5.0))), Some(false), "sobre el fondo");
            con.change_property32(PropMode::REPLACE, raiz, activa, AtomEnum::WINDOW, &[propia]).unwrap();
            con.sync().unwrap();
            assert_eq!(m.propia_al_frente(), Some(true));
            con.change_property32(PropMode::REPLACE, raiz, activa, AtomEnum::WINDOW, &[ajena]).unwrap();
            con.sync().unwrap();
            assert_eq!(m.propia_al_frente(), Some(false));
            con.destroy_window(propia).unwrap();
            con.destroy_window(ajena).unwrap();
            con.delete_property(raiz, activa).unwrap();
            con.sync().unwrap();
            assert_eq!(m.propia_al_frente(), None, "sin ventana activa conocida: no se sabe");
        }
        // Clic doble, arrastre y rueda.
        let abajo = Evento { boton: Some(crate::control_entrada_propia_logica::Boton::Left), clic: Some(1), ..mover(200.0, 200.0) };
        let evs = vec![
            Evento { tipo: TipoEvento::MouseDown, ..abajo.clone() },
            Evento { tipo: TipoEvento::MouseUp, ..abajo.clone() },
            Evento { tipo: TipoEvento::MouseDown, clic: Some(2), ..abajo.clone() },
            Evento { tipo: TipoEvento::MouseUp, clic: Some(2), ..abajo.clone() },
            Evento { tipo: TipoEvento::MouseDown, ..abajo.clone() },
            Evento { tipo: TipoEvento::MouseDrag, ..mover(300.0, 260.0) },
            Evento { tipo: TipoEvento::MouseUp, ..mover(300.0, 260.0) },
            Evento { dy: Some(-2.0), ..mover(310.0, 270.0) }.with_tipo(TipoEvento::Scroll),
        ];
        assert!(m.eventos(&evs, Modo::Conducir).is_ok());
        let p = con.query_pointer(raiz).unwrap().reply().unwrap();
        assert_eq!((p.root_x, p.root_y), (310, 270));
        assert_eq!(u16::from(p.mask) & u16::from(x11rb::protocol::xproto::KeyButMask::BUTTON1), 0, "ningún botón queda pulsado");
        // Teclas y texto (no hay ventana con foco: solo se comprueba que XTEST las acepta).
        let t = |tipo, n: &str| Evento { tecla: Some(n.into()), ..ev(tipo) };
        assert!(m.eventos(&[t(TipoEvento::KeyDown, "shift"), t(TipoEvento::KeyDown, "a"), t(TipoEvento::KeyUp, "a"), t(TipoEvento::KeyUp, "shift")], Modo::Fondo).is_ok());
        assert!(m.eventos(&[Evento { texto: Some("ñandú €\n".into()), ..ev(TipoEvento::Unicode) }], Modo::Fondo).is_ok());
        // Una tecla mantenida se suelta con soltar_todo.
        assert!(m.eventos(&[t(TipoEvento::KeyDown, "shift")], Modo::Fondo).is_ok());
        m.soltar_todo();
        let k = con.query_pointer(raiz).unwrap().reply().unwrap();
        assert_eq!(u16::from(k.mask) & u16::from(x11rb::protocol::xproto::KeyButMask::SHIFT), 0, "Shift suelto");
        // Fondo con puntero: sin soporte, y el puntero no se movió.
        assert_eq!(m.eventos(&[mover(1.0, 1.0)], Modo::Fondo), Err(Rechazo::SinSoporte));
        let p = con.query_pointer(raiz).unwrap().reply().unwrap();
        assert_eq!((p.root_x, p.root_y), (310, 270));
        assert!(ultima_nota().unwrap().starts_with("fondo-sin-puntero"));
        // Tecla que X11 no tiene: nada del sobre se hace.
        assert_eq!(m.eventos(&[mover(5.0, 5.0), t(TipoEvento::KeyDown, "fn")], Modo::Conducir), Err(Rechazo::SinSoporte));
        let p = con.query_pointer(raiz).unwrap().reply().unwrap();
        assert_eq!((p.root_x, p.root_y), (310, 270), "medio sobre nunca");
    }

    // ── AT-SPI falso por D-Bus: comprueba las firmas reales (a(so), au, (iiii), a(sss)…) sin escritorio ──

    mod falso {
        use std::sync::atomic::{AtomicBool, AtomicI32, Ordering};
        use std::sync::Arc;
        use zbus::zvariant::OwnedObjectPath;

        #[derive(Default)]
        pub struct Marcas {
            pub foco_en_contrasena: AtomicBool,
            pub leyo_contrasena: AtomicBool,
            pub accion: AtomicI32,
            pub texto_fijado: std::sync::Mutex<Option<String>>,
            pub nombre_boton: std::sync::Mutex<String>,
        }

        pub struct Nodo {
            pub bus: String,
            pub ruta: &'static str,
            pub rol: u32,
            pub hijos: Vec<&'static str>,
            pub ifs: Vec<&'static str>,
            pub m: Arc<Marcas>,
        }

        const ACTIVE: u32 = 1 << 1;
        const ENABLED: u32 = 1 << 8;
        const FOCUSED: u32 = 1 << 12;
        const SHOWING: u32 = 1 << 25;
        const VISIBLE: u32 = 1 << 30;

        #[zbus::interface(name = "org.a11y.atspi.Accessible")]
        impl Nodo {
            fn get_children(&self) -> Vec<(String, OwnedObjectPath)> {
                self.hijos.iter().map(|h| (self.bus.clone(), OwnedObjectPath::try_from(*h).unwrap())).collect()
            }
            fn get_role(&self) -> u32 {
                self.rol
            }
            fn get_role_name(&self) -> String {
                match self.rol {
                    40 => "password text".into(),
                    79 => "entry".into(),
                    _ => "otro".into(),
                }
            }
            fn get_state(&self) -> Vec<u32> {
                let foco_pw = self.m.foco_en_contrasena.load(Ordering::SeqCst);
                let base = SHOWING | VISIBLE | ENABLED;
                let st = match self.ruta {
                    "/win" => base | ACTIVE,
                    "/pw" if foco_pw => base | FOCUSED,
                    "/txt" if !foco_pw => base | FOCUSED,
                    "/oculto" => VISIBLE,
                    _ => base,
                };
                vec![st, 0]
            }
            fn get_interfaces(&self) -> Vec<String> {
                self.ifs.iter().map(|s| s.to_string()).collect()
            }
            #[zbus(property)]
            fn name(&self) -> String {
                match self.ruta {
                    "/btn" => self.m.nombre_boton.lock().unwrap().clone(),
                    "/pw" => "Contraseña".into(),
                    "/txt" => "Usuario".into(),
                    "/oculto" => "Oculto".into(),
                    _ => String::new(),
                }
            }
            #[zbus(property)]
            fn description(&self) -> String {
                String::new()
            }
        }

        pub struct Comp(pub (i32, i32, i32, i32));
        #[zbus::interface(name = "org.a11y.atspi.Component")]
        impl Comp {
            fn get_extents(&self, _coord: u32) -> (i32, i32, i32, i32) {
                self.0
            }
            fn grab_focus(&self) -> bool {
                true
            }
        }

        pub struct Accion(pub Arc<Marcas>);
        #[zbus::interface(name = "org.a11y.atspi.Action")]
        impl Accion {
            fn get_actions(&self) -> Vec<(String, String, String)> {
                vec![("menu".into(), String::new(), String::new()), ("click".into(), String::new(), String::new())]
            }
            fn do_action(&self, i: i32) -> bool {
                self.0.accion.store(i, Ordering::SeqCst);
                true
            }
        }

        pub struct Texto(pub Arc<Marcas>, pub bool);
        #[zbus::interface(name = "org.a11y.atspi.Text")]
        impl Texto {
            fn get_text(&self, _a: i32, _b: i32) -> String {
                if self.1 {
                    self.0.leyo_contrasena.store(true, Ordering::SeqCst);
                    return "secreto".into();
                }
                "maggie".into()
            }
        }
        pub struct Editable(pub Arc<Marcas>);
        #[zbus::interface(name = "org.a11y.atspi.EditableText")]
        impl Editable {
            fn set_text_contents(&self, t: String) -> bool {
                *self.0.texto_fijado.lock().unwrap() = Some(t);
                true
            }
        }
    }

    /// AT-SPI de verdad por D-Bus, con un registro falso en un `dbus-daemon` privado:
    /// `cargo test --lib control_entrada_propia_linux::pruebas::atspi_falso -- --ignored --test-threads=1`.
    #[test]
    #[ignore = "necesita dbus-daemon y cambia AT_SPI_BUS_ADDRESS del proceso"]
    fn atspi_falso_foco_tabla_y_acciones() {
        use falso::*;
        use std::sync::atomic::Ordering;
        use std::sync::Arc;
        let mut demonio = std::process::Command::new("dbus-daemon")
            .args(["--session", "--nofork", "--print-address"])
            .stdout(std::process::Stdio::piped())
            .spawn()
            .expect("dbus-daemon");
        struct Matar(std::process::Child);
        impl Drop for Matar {
            fn drop(&mut self) {
                let _ = self.0.kill();
                let _ = self.0.wait();
            }
        }
        let salida = demonio.stdout.take().unwrap();
        let _demonio = Matar(demonio);
        let mut linea = String::new();
        std::io::BufRead::read_line(&mut std::io::BufReader::new(salida), &mut linea).unwrap();
        let dir = linea.trim().to_string();
        let m = Arc::new(Marcas::default());
        *m.nombre_boton.lock().unwrap() = "Aceptar".into();
        m.foco_en_contrasena.store(true, Ordering::SeqCst);
        let mut b = zbus::blocking::connection::Builder::address(dir.as_str()).unwrap().name("org.a11y.atspi.Registry").unwrap();
        let bus = "org.a11y.atspi.Registry".to_string();
        let acc = |ruta: &'static str, rol: u32, hijos: Vec<&'static str>, ifs: Vec<&'static str>| Nodo { bus: bus.clone(), ruta, rol, hijos, ifs, m: m.clone() };
        let comunes = vec!["org.a11y.atspi.Accessible", "org.a11y.atspi.Component"];
        b = b.serve_at("/org/a11y/atspi/accessible/root", acc("/root", 14, vec!["/app"], vec![])).unwrap();
        b = b.serve_at("/app", acc("/app", 75, vec!["/win"], vec![])).unwrap();
        b = b.serve_at("/win", acc("/win", 23, vec!["/btn", "/pw", "/txt", "/oculto"], vec![])).unwrap();
        b = b.serve_at("/btn", acc("/btn", 43, vec![], [comunes.clone(), vec!["org.a11y.atspi.Action"]].concat())).unwrap();
        b = b.serve_at("/btn", Comp((10, 10, 80, 30))).unwrap();
        b = b.serve_at("/btn", Accion(m.clone())).unwrap();
        b = b.serve_at("/pw", acc("/pw", 40, vec![], [comunes.clone(), vec!["org.a11y.atspi.Text", "org.a11y.atspi.EditableText"]].concat())).unwrap();
        b = b.serve_at("/pw", Comp((10, 50, 200, 24))).unwrap();
        b = b.serve_at("/pw", Texto(m.clone(), true)).unwrap();
        b = b.serve_at("/pw", Editable(m.clone())).unwrap();
        b = b.serve_at("/txt", acc("/txt", 79, vec![], [comunes.clone(), vec!["org.a11y.atspi.Text", "org.a11y.atspi.EditableText"]].concat())).unwrap();
        b = b.serve_at("/txt", Comp((10, 90, 200, 24))).unwrap();
        b = b.serve_at("/txt", Texto(m.clone(), false)).unwrap();
        b = b.serve_at("/txt", Editable(m.clone())).unwrap();
        b = b.serve_at("/oculto", acc("/oculto", 43, vec![], comunes.clone())).unwrap();
        b = b.serve_at("/oculto", Comp((0, 0, 5, 5))).unwrap();
        let _servidor = b.build().unwrap();
        std::env::set_var("AT_SPI_BUS_ADDRESS", &dir);
        atspi::PERMITIR_PROPIO.store(true, Ordering::SeqCst);

        // Foco en la contraseña → Some(true): el texto se niega.
        let o = atspi::observar_foco();
        assert!(o.atspi && o.ventana_activa, "{o:?}");
        assert_eq!(l::foco_contrasena_de(&o), Some(true));
        // Foco en un campo normal → Some(false).
        m.foco_en_contrasena.store(false, Ordering::SeqCst);
        std::thread::sleep(Duration::from_millis(300)); // caché de 250 ms
        assert_eq!(l::foco_contrasena_de(&atspi::observar_foco()), Some(false));

        // Tabla: la contraseña sale sin valor y su texto NUNCA se pide; lo oculto no sale.
        let t = tabla_elementos();
        assert!(!t.tabla.is_empty(), "{:?}", t.aviso);
        // La misma tabla por el contrato: id conservado, contraseña segura y sin valor.
        let tn = motor().tabla().expect("tabla nativa");
        assert!(tn.tabla.starts_with('l') && tn.tabla != t.tabla, "otra tabla nueva: {}", tn.tabla);
        assert!(tn.filas.iter().any(|f| f.seguro && f.valor.is_none()));
        let j = serde_json::to_value(&t).unwrap();
        let roles: Vec<&str> = t.elementos.iter().map(|e| e.role.as_str()).collect();
        assert_eq!(roles, vec!["button", "securetextfield", "textfield"], "{j}");
        assert_eq!(t.elementos[1].value, None);
        assert_eq!(t.elementos[2].value.as_deref(), Some("maggie"));
        assert!(!m.leyo_contrasena.load(Ordering::SeqCst), "nunca se lee una contraseña");

        // #1 press en fondo → Action.DoAction con la acción «click» (índice 1).
        let pulsar = Elemento { tabla: Some(t.tabla.clone()), n: 1, accion: AccionElemento::Press, texto: None };
        let r = motor().elemento(&pulsar, Modo::Fondo).expect("press");
        assert!(r.contains(&("via".to_string(), "atspi-accion".to_string())));
        assert_eq!(m.accion.load(Ordering::SeqCst), 1);
        // #2 type en la contraseña → secure_field, aunque el foco esté en otro sitio.
        let escribir_pw = Elemento { tabla: None, n: 2, accion: AccionElemento::Type, texto: Some("x".into()) };
        assert_eq!(motor().elemento(&escribir_pw, Modo::Fondo), Err(Rechazo::SecureField));
        assert_eq!(m.texto_fijado.lock().unwrap().clone(), None);
        // #3 type en el campo normal → SetTextContents.
        let escribir = Elemento { tabla: None, n: 3, accion: AccionElemento::Type, texto: Some("hola".into()) };
        motor().elemento(&escribir, Modo::Fondo).expect("type");
        assert_eq!(m.texto_fijado.lock().unwrap().clone().as_deref(), Some("hola"));
        // #1 point en fondo → sin soporte (no se mueve el puntero).
        let apuntar = Elemento { tabla: None, n: 1, accion: AccionElemento::Point, texto: None };
        assert_eq!(motor().elemento(&apuntar, Modo::Fondo), Err(Rechazo::SinSoporte));
        // El botón cambió de nombre → stale_target, sin pulsar nada.
        m.accion.store(-1, Ordering::SeqCst);
        *m.nombre_boton.lock().unwrap() = "Borrar todo".into();
        assert_eq!(motor().elemento(&pulsar, Modo::Fondo), Err(Rechazo::ElementoObsoleto));
        assert_eq!(motor().nota().as_deref(), Some("stale_target: label changed"));
        assert_eq!(m.accion.load(Ordering::SeqCst), -1);
    }

    trait ConTipo {
        fn with_tipo(self, t: TipoEvento) -> Self;
    }
    impl ConTipo for Evento {
        fn with_tipo(mut self, t: TipoEvento) -> Self {
            self.tipo = t;
            self
        }
    }
}
