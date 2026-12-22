//! FF1221NI · Vigía de entrada FÍSICA de la puerta propia en Linux (X11).
//!
//! Eventos CRUDOS de XInput2 (`RawKeyPress`/`RawKeyRelease`, `RawButtonPress`, `RawMotion`) de los dispositivos maestros,
//! como el vigía de las sesiones remotas (`control_vigia_linux.rs`, del que se reutiliza la lista de dispositivos). Cada
//! evento trae el `sourceid` del dispositivo que lo causó: lo que inyecta el motor (enigo por XTEST) sale del dispositivo
//! «Virtual core XTEST …» y NO es una mano; cualquier otro (o uno desconocido) sí. Esc se reconoce por el mapa de teclado.
//! Solo se sabe que hubo un evento (y si era Esc), nunca qué se tecleó ni dónde.
//!
//! Lo arranca el núcleo (`arrancar_vigia`) al encender la puerta o al abrir la app con ella encendida; se apaga solo cuando
//! la puerta deja de estar en marcha (`en_marcha()`). Wayland: no hay vigía (X11 no ve la entrada de otras apps y no se
//! finge): `vigia_presente` nunca se llama y la página lo dice (`vigia: false`).

use crate::control_entrada_propia as nucleo;
use crate::control_entrada_propia_vigia_logica::{relevo, x11 as vx, Filtro, Senal};
use crate::control_escritorio_linux_logica as ll;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use x11rb::connection::Connection;
use x11rb::protocol::xinput::{self, ConnectionExt as _, XIEventMask};
use x11rb::protocol::xproto::ConnectionExt as _;
use x11rb::protocol::Event;
use x11rb::rust_connection::RustConnection;

static EN_MARCHA: AtomicBool = AtomicBool::new(false);

/// Cada cuánto se mira si la puerta sigue en marcha cuando no llegan eventos.
const ESPERA: Duration = Duration::from_millis(20);

/// Relevos seguidos hechos (los pone a cero cada arranque pedido por el núcleo).
static RELEVOS: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);

/// Arranca (una sola vez a la vez) el vigía mientras la puerta esté encendida y sin parar.
pub fn arrancar() {
    RELEVOS.store(0, Ordering::SeqCst);
    lanzar();
}

/// (FF1221NR) El hilo del vigía. Al acabar, `relevo` decide si hay otro: solo tras un final limpio, con espera y tope;
/// nunca tras un error (Wayland, sin XInput2, gancho que no se puso), que dejaría un bucle de hilos.
fn lanzar() {
    if EN_MARCHA.swap(true, Ordering::SeqCst) {
        return;
    }
    let r = std::thread::Builder::new().name("vigia-puerta-propia-x11".into()).spawn(|| {
        let r = mirar(&nucleo::en_marcha, &mut |s, t| match s {
            Senal::Entrada => nucleo::nota_entrada_local(t),
            Senal::Esc => nucleo::nota_esc_fisico(t),
            Senal::Nada => {}
        }, &|| nucleo::vigia_presente());
        nucleo::vigia_ausente();
        if let Err(m) = r {
            crate::ble::nota(None, "control-propio", &format!("vigia-x11: {m}"));
        }
        EN_MARCHA.store(false, Ordering::SeqCst);
        // Se volvió a encender justo mientras este vigía se apagaba: otro relevo (solo si acabó limpio).
        if let Some(ms) = relevo(r.is_ok(), RELEVOS.fetch_add(1, Ordering::SeqCst), nucleo::en_marcha()) {
            std::thread::sleep(std::time::Duration::from_millis(ms));
            if nucleo::en_marcha() {
                lanzar();
            }
        }
    });
    if r.is_err() {
        EN_MARCHA.store(false, Ordering::SeqCst);
    }
}

/// Los keycodes de Esc en el mapa de teclado de este servidor.
fn keycodes_esc(con: &RustConnection) -> Vec<u32> {
    let s = con.setup();
    let (min, max) = (s.min_keycode, s.max_keycode);
    con.get_keyboard_mapping(min, max - min + 1)
        .ok()
        .and_then(|c| c.reply().ok())
        .map(|m| vx::keycodes_de(vx::XK_ESCAPE, min, m.keysyms_per_keycode, &m.keysyms))
        .unwrap_or_default()
}

/// El bucle del vigía. `sigue` dice si la puerta sigue en marcha; `ver` recibe la señal de cada evento crudo (también
/// `Nada`: lo propio o lo repetido) con su hora (`ahora_ms` del
/// núcleo); `listo` se llama cuando ya se está mirando de verdad. Devuelve `Err` (con el motivo) si no se puede mirar.
pub(crate) fn mirar(sigue: &dyn Fn() -> bool, ver: &mut dyn FnMut(Senal, u64), listo: &dyn Fn()) -> Result<(), &'static str> {
    if crate::control_entrada_linux::grafica() != ll::Grafica::X11 {
        return Err("sin-x11: en Wayland no hay vigía de entrada física");
    }
    let (con, n) = RustConnection::connect(None).map_err(|_| "sin-conexion con el servidor X")?;
    let raiz = con.setup().roots.get(n).map(|s| s.root).ok_or("sin-pantalla")?;
    let xi2 = con.xinput_xi_query_version(2, 0).ok().and_then(|c| c.reply().ok()).is_some_and(|v| v.major_version >= 2);
    if !xi2 {
        return Err("sin-xi2: el servidor X no tiene XInput2");
    }
    let mascara = XIEventMask::RAW_KEY_PRESS | XIEventMask::RAW_KEY_RELEASE | XIEventMask::RAW_BUTTON_PRESS | XIEventMask::RAW_MOTION;
    // deviceid 1 = XIAllMasterDevices.
    con.xinput_xi_select_events(raiz, &[xinput::EventMask { deviceid: 1, mask: vec![mascara] }])
        .ok()
        .and_then(|c| c.check().ok())
        .ok_or("xi2: no se pudieron pedir los eventos crudos")?;
    let esc = keycodes_esc(&con);
    let (mut propios, mut conocidos) = crate::control_vigia_linux::propios_y_conocidos(&con).unwrap_or_default();
    let mut f = Filtro::default();
    listo();
    while sigue() {
        let ev = match con.poll_for_event() {
            Ok(Some(ev)) => ev,
            Ok(None) => {
                std::thread::sleep(ESPERA);
                continue;
            }
            Err(_) => return Err("conexion perdida con el servidor X"),
        };
        let (crudo, src) = match ev {
            Event::XinputRawKeyPress(e) => (vx::Crudo::Tecla { keycode: e.detail, abajo: true }, e.sourceid),
            Event::XinputRawKeyRelease(e) => (vx::Crudo::Tecla { keycode: e.detail, abajo: false }, e.sourceid),
            Event::XinputRawButtonPress(e) => (vx::Crudo::Raton, e.sourceid),
            Event::XinputRawMotion(e) => (vx::Crudo::Raton, e.sourceid),
            _ => continue,
        };
        if !conocidos.contains(&src) {
            // Un dispositivo recién enchufado: se refresca la lista (si no, cuenta como mano: ante la duda, pausa).
            if let Some((p, c)) = crate::control_vigia_linux::propios_y_conocidos(&con) {
                propios = p;
                conocidos = c;
            }
        }
        let t = nucleo::ahora_ms();
        ver(vx::crudo_x11(&mut f, crudo, src, &propios, &conocidos, &esc, t), t);
    }
    Ok(())
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use std::sync::atomic::AtomicUsize;
    use std::sync::{Arc, Mutex};

    /// Humo REAL con Xvfb: `DISPLAY=:99 cargo test --lib -- --ignored control_entrada_propia_vigia_linux`.
    /// En Xvfb no hay teclado ni ratón físicos: lo único que llega es lo que inyectamos por XTEST, y eso NUNCA debe pausar
    /// ni parar la puerta (dos Esc nuestros seguidos no son el Esc doble de la persona). Y el vigía se apaga solo.
    #[test]
    #[ignore = "necesita un servidor X (Xvfb) en DISPLAY"]
    fn humo_xvfb_lo_que_inyectamos_por_xtest_no_es_una_mano_y_el_vigia_se_apaga_solo() {
        assert_eq!(crate::control_entrada_linux::grafica(), ll::Grafica::X11, "falta DISPLAY");
        let seguir = Arc::new(AtomicBool::new(true));
        let listo = Arc::new(AtomicBool::new(false));
        let vistas: Arc<Mutex<Vec<Senal>>> = Arc::new(Mutex::new(Vec::new()));
        let vueltas = Arc::new(AtomicUsize::new(0));
        let (s2, l2, v2, n2) = (seguir.clone(), listo.clone(), vistas.clone(), vueltas.clone());
        let hilo = std::thread::spawn(move || {
            let sigue = move || {
                n2.fetch_add(1, Ordering::SeqCst);
                s2.load(Ordering::SeqCst)
            };
            mirar(&sigue, &mut |s, _| v2.lock().unwrap().push(s), &|| l2.store(true, Ordering::SeqCst))
        });
        for _ in 0..100 {
            if listo.load(Ordering::SeqCst) {
                break;
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        assert!(listo.load(Ordering::SeqCst), "el vigía no llegó a mirar");
        // Esc dos veces, letras y ratón, todo por XTEST (el mismo camino que el motor).
        use enigo::{Coordinate, Direction, Key, Keyboard, Mouse};
        let mut e = crate::control_entrada_linux::abrir_enigo().expect("enigo");
        e.key(Key::Escape, Direction::Click).unwrap();
        e.key(Key::Escape, Direction::Click).unwrap();
        e.key(Key::Unicode('a'), Direction::Click).unwrap();
        e.move_mouse(321, 123, Coordinate::Abs).unwrap();
        e.button(enigo::Button::Left, Direction::Click).unwrap();
        std::thread::sleep(Duration::from_millis(400));
        let v = vistas.lock().unwrap().clone();
        assert!(v.len() >= 5, "los eventos crudos de XTEST llegan al vigía: {v:?}");
        assert!(v.iter().all(|s| *s == Senal::Nada), "lo inyectado por XTEST no es una mano: {v:?}");
        // La puerta deja de estar en marcha: el vigía termina solo.
        seguir.store(false, Ordering::SeqCst);
        let r = hilo.join().unwrap();
        assert_eq!(r, Ok(()));
        assert!(vueltas.load(Ordering::SeqCst) > 1);
    }
}
