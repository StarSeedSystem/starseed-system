//! FF1221NI · Vigías de entrada FÍSICA de la puerta propia en Linux (X11) y Windows: la parte pura.
//!
//! Regla 4 del encargo: una tecla, clic o movimiento FÍSICO de la persona pausa la puerta 3 s; Esc dos veces la para. Los
//! vigías de cada sistema (`control_entrada_propia_vigia_linux.rs` con XInput2, `control_entrada_propia_vigia_windows.rs`
//! con ganchos de bajo nivel) solo dicen «hubo una mano» o «hubo un Esc de la mano»; el tiempo (pausa, Esc doble) lo
//! lleva el núcleo (`Nucleo::entrada_local`, `DobleEsc`).
//!
//! Aquí: qué evento es nuestro (lo que inyecta el propio motor NO pausa), qué es un Esc nuevo (la repetición automática de
//! un Esc mantenido no cuenta como segundo Esc) y cada cuánto se avisa al núcleo de un movimiento (el ratón manda cientos).
//! Nunca se guarda QUÉ tecla se pulsó, salvo si era Esc.

/// Lo que el vigía le dice al núcleo.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Senal {
    /// Nada (evento propio, repetición o aviso demasiado seguido).
    Nada,
    /// Una mano: pausa (`nota_entrada_local`).
    Entrada,
    /// Un Esc nuevo de la mano (`nota_esc_fisico`, que también cuenta como entrada).
    Esc,
}

/// (FF1221NR) Relevos seguidos como mucho de un vigía que acabó limpio con la puerta aún en marcha (se volvió a encender
/// justo mientras se apagaba). Pasado el tope, la persona apaga y enciende para volver a tenerlo.
pub const MAX_RELEVOS: u32 = 5;
/// Primera espera de un relevo; se dobla en cada uno.
pub const RELEVO_BASE_MS: u64 = 250;

/// (FF1221NR) ¿Se arranca otro vigía al acabar este, y tras cuánto? Solo si acabó LIMPIO (la puerta dejó de estar en
/// marcha) y la puerta vuelve a estar en marcha, con espera creciente y tope. Un vigía que acabó con error (Wayland, sin
/// XInput2, gancho que no se puso, conexión perdida) NUNCA se relanza solo: sin vigía, el núcleo no conduce (`sin_vigia`).
pub fn relevo(acabo_limpio: bool, relevos_hechos: u32, en_marcha: bool) -> Option<u64> {
    if !acabo_limpio || !en_marcha || relevos_hechos >= MAX_RELEVOS {
        return None;
    }
    Some(RELEVO_BASE_MS << relevos_hechos.min(6))
}

/// Cada cuánto, como mucho, se avisa al núcleo de entrada que no es Esc (el ratón manda un evento por píxel).
pub const AVISO_MIN_MS: u64 = 50;

/// Estado de un vigía: si Esc está abajo (para no contar su repetición) y cuándo se avisó por última vez.
#[derive(Debug, Clone, Copy)]
pub struct Filtro {
    esc_abajo: bool,
    ultimo_aviso: Option<u64>,
}

impl Default for Filtro {
    fn default() -> Self {
        Filtro::nueva()
    }
}

impl Filtro {
    /// Sin nada visto (para un `static`).
    pub const fn nueva() -> Self {
        Filtro { esc_abajo: false, ultimo_aviso: None }
    }

    fn entrada(&mut self, t_ms: u64) -> Senal {
        if matches!(self.ultimo_aviso, Some(u) if t_ms.saturating_sub(u) < AVISO_MIN_MS) {
            return Senal::Nada;
        }
        self.ultimo_aviso = Some(t_ms);
        Senal::Entrada
    }

    /// Una tecla de la MANO (los eventos propios ya se quitaron). `abajo` = pulsar; `es_esc` = la tecla Escape.
    pub fn tecla(&mut self, es_esc: bool, abajo: bool, t_ms: u64) -> Senal {
        if es_esc {
            if !abajo {
                self.esc_abajo = false;
                return self.entrada(t_ms);
            }
            if self.esc_abajo {
                // Repetición automática de un Esc mantenido: es una mano, pero no un segundo Esc.
                return self.entrada(t_ms);
            }
            self.esc_abajo = true;
            self.ultimo_aviso = Some(t_ms);
            return Senal::Esc;
        }
        self.entrada(t_ms)
    }

    /// Ratón de la MANO (movimiento, botón o rueda).
    pub fn raton(&mut self, t_ms: u64) -> Senal {
        self.entrada(t_ms)
    }
}

// ─────────────────────────── Windows ───────────────────────────

#[cfg(any(target_os = "windows", test))]
pub mod win {
    use super::{Filtro, Senal};

    /// `LLKHF_INJECTED` de `KBDLLHOOKSTRUCT.flags`.
    pub const LLKHF_INJECTED: u32 = 0x10;
    /// `LLMHF_INJECTED` de `MSLLHOOKSTRUCT.flags`.
    pub const LLMHF_INJECTED: u32 = 0x01;
    /// `VK_ESCAPE`.
    pub const VK_ESCAPE: u32 = 0x1B;
    /// `WM_KEYDOWN`, `WM_KEYUP`, `WM_SYSKEYDOWN`, `WM_SYSKEYUP`.
    pub const WM_KEYDOWN: u32 = 0x0100;
    pub const WM_KEYUP: u32 = 0x0101;
    pub const WM_SYSKEYDOWN: u32 = 0x0104;
    pub const WM_SYSKEYUP: u32 = 0x0105;

    /// ¿Es nuestro este evento de un gancho de bajo nivel? Lo que inyecta el motor lleva `MARCA_PROPIA` en `dwExtraInfo`; y
    /// cualquier evento inyectado (bandera del sistema) tampoco es una mano: otro programa no es la persona.
    pub fn propio_windows(inyectado: bool, extra: usize) -> bool {
        inyectado || extra == crate::control_entrada_propia_windows_logica::MARCA_PROPIA
    }

    /// Un evento de teclado del gancho `WH_KEYBOARD_LL` → señal.
    pub fn teclado_windows(f: &mut Filtro, mensaje: u32, vk: u32, banderas: u32, extra: usize, t_ms: u64) -> Senal {
        if propio_windows(banderas & LLKHF_INJECTED != 0, extra) {
            return Senal::Nada;
        }
        let abajo = match mensaje {
            WM_KEYDOWN | WM_SYSKEYDOWN => true,
            WM_KEYUP | WM_SYSKEYUP => false,
            _ => return Senal::Nada,
        };
        f.tecla(vk == VK_ESCAPE, abajo, t_ms)
    }

    /// Un evento del gancho `WH_MOUSE_LL` → señal.
    pub fn raton_windows(f: &mut Filtro, banderas: u32, extra: usize, t_ms: u64) -> Senal {
        if propio_windows(banderas & LLMHF_INJECTED != 0, extra) {
            return Senal::Nada;
        }
        f.raton(t_ms)
    }
}

// ─────────────────────────── Linux (X11, XInput2) ───────────────────────────

#[cfg(any(target_os = "linux", test))]
pub mod x11 {
    use super::{Filtro, Senal};

    /// `XK_Escape`.
    pub const XK_ESCAPE: u32 = 0xff1b;

    /// Los keycodes que dan `keysym` en el mapa de teclado de X (`GetKeyboardMapping` desde `min_keycode`, `por_keycode`
    /// keysyms por keycode). Así se reconoce Esc sin suponer el keycode 9.
    pub fn keycodes_de(keysym: u32, min_keycode: u8, por_keycode: u8, keysyms: &[u32]) -> Vec<u32> {
        if por_keycode == 0 {
            return Vec::new();
        }
        keysyms.chunks(por_keycode as usize).enumerate().filter(|(_, g)| g.contains(&keysym)).map(|(i, _)| min_keycode as u32 + i as u32).collect()
    }

    /// Clase de un evento crudo de XInput2.
    #[derive(Debug, Clone, Copy, PartialEq, Eq)]
    pub enum Crudo {
        Tecla { keycode: u32, abajo: bool },
        Raton,
    }

    /// Un evento crudo de XInput2 → señal. Lo que sale del dispositivo XTEST (lo que inyecta enigo) no es una mano;
    /// un dispositivo desconocido sí (ante la duda, pausa: `control_escritorio_linux_logica::evento_pausa`).
    pub fn crudo_x11(f: &mut Filtro, ev: Crudo, sourceid: u16, propios: &[u16], conocidos: &[u16], esc: &[u32], t_ms: u64) -> Senal {
        if !crate::control_escritorio_linux_logica::evento_pausa(sourceid, propios, conocidos) {
            return Senal::Nada;
        }
        match ev {
            Crudo::Tecla { keycode, abajo } => f.tecla(esc.contains(&keycode), abajo, t_ms),
            Crudo::Raton => f.raton(t_ms),
        }
    }
}

#[cfg(test)]
mod pruebas {
    #[test]
    fn ff1221nr_un_vigia_con_error_no_se_relanza_y_los_relevos_tienen_espera_y_tope() {
        use super::relevo;
        assert_eq!(relevo(false, 0, true), None, "error (Wayland, sin XInput2): nunca en bucle");
        assert_eq!(relevo(true, 0, false), None, "puerta apagada: nada");
        assert_eq!(relevo(true, 0, true), Some(250));
        assert_eq!(relevo(true, 1, true), Some(500));
        assert_eq!(relevo(true, 4, true), Some(4_000));
        assert_eq!(relevo(true, super::MAX_RELEVOS, true), None, "tope");
        // Los dos vigías usan la regla (y no se relanzan por su cuenta).
        for fuente in [include_str!("control_entrada_propia_vigia_linux.rs"), include_str!("control_entrada_propia_vigia_windows.rs")] {
            let real = &fuente[..fuente.find(concat!("mod ", "pruebas")).unwrap_or(fuente.len())];
            assert!(real.contains("relevo(r.is_ok(), "), "usa la regla de relevo");
            assert!(!real.contains("if nucleo::en_marcha() {\n            arrancar();"), "sin relanzar en bucle");
        }
    }
    use super::win::*;
    use super::x11::*;
    use super::*;
    use crate::control_entrada_propia_windows_logica::MARCA_PROPIA;

    #[test]
    fn un_esc_mantenido_no_es_un_segundo_esc() {
        let mut f = Filtro::default();
        assert_eq!(f.tecla(true, true, 1_000), Senal::Esc);
        // Repeticiones automáticas: mano (pausa), nunca otro Esc.
        assert_eq!(f.tecla(true, true, 1_100), Senal::Entrada);
        assert_eq!(f.tecla(true, true, 1_130), Senal::Nada, "avisos demasiado seguidos");
        assert_eq!(f.tecla(true, true, 1_200), Senal::Entrada);
        assert_eq!(f.tecla(true, false, 1_300), Senal::Entrada, "soltar también es una mano");
        assert_eq!(f.tecla(true, true, 1_400), Senal::Esc, "soltar y volver a pulsar: Esc nuevo");
    }

    #[test]
    fn el_raton_avisa_como_mucho_cada_50_ms() {
        let mut f = Filtro::default();
        assert_eq!(f.raton(0), Senal::Entrada);
        assert_eq!(f.raton(10), Senal::Nada);
        assert_eq!(f.raton(49), Senal::Nada);
        assert_eq!(f.raton(50), Senal::Entrada);
        // Un Esc nunca se pierde por el límite.
        assert_eq!(f.tecla(true, true, 51), Senal::Esc);
        assert_eq!(f.tecla(false, true, 60), Senal::Nada);
        assert_eq!(f.tecla(false, true, 120), Senal::Entrada);
    }

    #[test]
    fn windows_lo_marcado_o_inyectado_no_es_una_mano() {
        let mut f = Filtro::default();
        assert_eq!(teclado_windows(&mut f, WM_KEYDOWN, VK_ESCAPE, 0, MARCA_PROPIA, 0), Senal::Nada, "nuestro SendInput");
        assert_eq!(teclado_windows(&mut f, WM_KEYDOWN, VK_ESCAPE, LLKHF_INJECTED, 0, 0), Senal::Nada, "otro programa inyectó");
        assert_eq!(raton_windows(&mut f, 0, MARCA_PROPIA, 0), Senal::Nada);
        assert_eq!(raton_windows(&mut f, LLMHF_INJECTED, 0, 0), Senal::Nada);
        // La mano.
        assert_eq!(teclado_windows(&mut f, WM_KEYDOWN, VK_ESCAPE, 0, 0, 100), Senal::Esc);
        assert_eq!(teclado_windows(&mut f, WM_KEYUP, VK_ESCAPE, 0, 0, 200), Senal::Entrada);
        assert_eq!(teclado_windows(&mut f, WM_SYSKEYDOWN, 0x41, 0, 0, 300), Senal::Entrada);
        assert_eq!(raton_windows(&mut f, 0, 0, 400), Senal::Entrada);
        assert_eq!(teclado_windows(&mut f, 0x0999, 0x41, 0, 0, 500), Senal::Nada, "mensaje desconocido");
    }

    #[test]
    fn windows_dos_esc_de_la_mano_paran_el_nucleo() {
        let mut f = Filtro::default();
        let mut n = crate::control_entrada_propia::Nucleo::default();
        n.encender();
        for (msg, t) in [(WM_KEYDOWN, 1_000), (WM_KEYUP, 1_050), (WM_KEYDOWN, 1_300)] {
            if teclado_windows(&mut f, msg, VK_ESCAPE, 0, 0, t) == Senal::Esc {
                n.esc_fisico(t);
            }
        }
        assert!(n.puerta.parada, "Esc, soltar, Esc en 300 ms: parada");
        // Dos Esc NUESTROS seguidos no paran nada.
        let mut f = Filtro::default();
        let mut n = crate::control_entrada_propia::Nucleo::default();
        n.encender();
        for t in [1_000, 1_100] {
            if teclado_windows(&mut f, WM_KEYDOWN, VK_ESCAPE, 0, MARCA_PROPIA, t) == Senal::Esc {
                n.esc_fisico(t);
            }
        }
        assert!(!n.puerta.parada);
    }

    #[test]
    fn x11_esc_por_el_mapa_de_teclado() {
        // min 8, 2 keysyms por keycode: keycode 8 = a/A, 9 = Escape, 10 = b/B, 11 = Escape (otro teclado).
        let mapa = [0x61, 0x41, XK_ESCAPE, 0, 0x62, 0x42, XK_ESCAPE, 0];
        assert_eq!(keycodes_de(XK_ESCAPE, 8, 2, &mapa), vec![9, 11]);
        assert_eq!(keycodes_de(XK_ESCAPE, 8, 0, &mapa), Vec::<u32>::new());
        assert_eq!(keycodes_de(0xffff, 8, 2, &mapa), Vec::<u32>::new());
    }

    #[test]
    fn x11_lo_que_viene_de_xtest_no_es_una_mano_y_lo_desconocido_si() {
        let (propios, conocidos, esc) = ([4u16, 5], [2u16, 3, 4, 5, 9], [9u32]);
        let mut f = Filtro::default();
        assert_eq!(crudo_x11(&mut f, Crudo::Tecla { keycode: 9, abajo: true }, 5, &propios, &conocidos, &esc, 0), Senal::Nada, "XTEST: nuestro");
        assert_eq!(crudo_x11(&mut f, Crudo::Raton, 4, &propios, &conocidos, &esc, 0), Senal::Nada);
        assert_eq!(crudo_x11(&mut f, Crudo::Tecla { keycode: 9, abajo: true }, 9, &propios, &conocidos, &esc, 100), Senal::Esc);
        assert_eq!(crudo_x11(&mut f, Crudo::Raton, 42, &propios, &conocidos, &esc, 200), Senal::Entrada, "desconocido: ante la duda, mano");
        assert_eq!(crudo_x11(&mut f, Crudo::Tecla { keycode: 38, abajo: true }, 9, &propios, &conocidos, &esc, 300), Senal::Entrada);
    }
}
