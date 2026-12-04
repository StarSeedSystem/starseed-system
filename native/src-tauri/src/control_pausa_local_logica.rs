//! (CTL1119G) Control entre mis neuronas · lógica pura de pausa local: decide si una entrada
//! del sistema es de una mano real o es propia/sintética, sin tocar AppKit/CoreGraphics.
//!
//! Reglas:
//!   · Eventos inyectados por el control se marcan con `MARCA_EVENTO` (kCGEventSourceUserData)
//!     y fuente propia: se descartan por esa marca, sea cual sea la app de delante.
//!   · Eventos sintéticos del sistema (Mission Control, cambio de Space) se ignoran: no pausan.
//!   · Solo pausa ante entrada física real sostenida (umbral configurable).
//!   · Cada pausa se registra con tipo de evento, origen y app de delante.

use crate::control_entrada_macos_logica as m;

/// Marca que ponemos en TODO evento inyectado (kCGEventSourceUserData = 0x5353_6374 = "SSct").
pub const MARCA_EVENTO: i64 = 0x5353_6374;

/// Tipos de evento CGEventType que son sintéticos del sistema y NO pausan.
/// kCGEventMouseMoved=5, kCGEventLeftMouseDown=1, kCGEventLeftMouseUp=2, etc.
/// Los de Mission Control / Space change son eventos de sistema sin tipo de entrada estándar.
/// Usamos una heurística: eventos con fuente nula o marcas de sistema conocidos.
pub const TIPOS_SINTETICOS: &[u32] = &[];

/// Umbral de «entrada física real sostenida» en ms: si la última entrada del sistema
/// es más reciente que esto Y no es propia/sintética, cuenta como mano.
pub const UMBRAL_MANO_REAL_MS: u64 = 150;

/// Cuánto tiempo atrás miramos para decidir si hubo entrada reciente (ms).
pub const VENTANA_MIRADA_MS: u64 = 500;

/// Resultado de la decisión de pausa.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DecisionPausa {
    /// No hay entrada reciente, o es propia/sintética: no pausar.
    NoPausar,
    /// Entrada física real detectada: pausar.
    Pausar { clase: m::Clase, origen: OrigenEntrada, app_frontal: Option<&'static str> },
}

/// Origen de la entrada detectada.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OrigenEntrada {
    /// Evento marcado con nuestra marca (inyectado por enigo).
    Propio,
    /// Evento sintético del sistema (Mission Control, Space change, etc.).
    Sintetico,
    /// Entrada física real de la persona.
    ManoReal,
    /// No se pudo determinar.
    Desconocido,
}

/// Estado que mantiene la lógica pura entre llamadas.
#[derive(Debug, Default, Clone)]
pub struct EstadoPausa {
    /// Último instante (ms monótonos) en que inyectamos algo por clase.
    ultima_inyeccion: [u64; 4],
    /// Si la última decisión fue pausar, para no repetir el log.
    ultima_pausa_ms: Option<u64>,
}

impl EstadoPausa {
    /// Marca que inyectamos un evento de esta clase en `ahora_ms`.
    pub fn marcar_inyeccion(&mut self, clase: m::Clase, ahora_ms: u64) {
        self.ultima_inyeccion[clase as usize] = ahora_ms;
    }

    /// Decide si hay que pausar basándose en los últimos eventos del sistema.
    /// `hace_ms_por_clase`: cuánto hace (ms) del último evento del sistema por clase.
    /// `app_frontal`: bundle identifier de la app al frente (None si no se sabe).
    /// Devuelve la decisión y actualiza el estado interno.
    pub fn decidir(
        &mut self,
        ahora_ms: u64,
        hace_ms_por_clase: [Option<u64>; 4],
        app_frontal: Option<String>,
    ) -> DecisionPausa {
        let mut mas_reciente: Option<(m::Clase, u64, OrigenEntrada)> = None;

        for c in m::CLASES {
            let Some(h) = hace_ms_por_clase[c as usize] else { continue };
            if h > VENTANA_MIRADA_MS {
                continue;
            }
            let evento_ms = ahora_ms.saturating_sub(h);

            // 1. ¿Es un evento nuestro (inyectado)?
            let ultima_ini = self.ultima_inyeccion[c as usize];
            if ultima_ini != 0 && evento_ms + m::MARGEN_ANTES_MS >= ultima_ini && evento_ms <= ultima_ini + m::MARGEN_DESPUES_MS {
                // Está dentro de la ventana de nuestra inyección: es propio.
                continue;
            }

            // 2. ¿Es un evento sintético del sistema?
            // Heurística: si la app frontal es el Dock, WindowServer, o loginwindow,
            // o si el evento coincide con patrones de Mission Control/Space change.
            if let Some(ref app) = app_frontal {
                if es_app_sistema(app) {
                    // Evento de Mission Control, cambio de Space, etc.
                    continue;
                }
            }

            // 3. Es entrada física real candidata.
            if mas_reciente.is_none() || evento_ms > mas_reciente.unwrap().1 {
                mas_reciente = Some((c, evento_ms, OrigenEntrada::ManoReal));
            }
        }

        if let Some((clase, evento_ms, origen)) = mas_reciente {
            // Solo pausar si la entrada es reciente y sostenida (umbral).
            if ahora_ms.saturating_sub(evento_ms) <= UMBRAL_MANO_REAL_MS {
                // Evitar log duplicado si la pausa ya está activa y es la misma clase.
                let ya_pausada = self.ultima_pausa_ms.is_some_and(|t| ahora_ms.saturating_sub(t) < 1000);
                if !ya_pausada {
                    self.ultima_pausa_ms = Some(ahora_ms);
                }
                return DecisionPausa::Pausar {
                    clase,
                    origen,
                    app_frontal: app_frontal.as_deref(),
                };
            }
        }

        DecisionPausa::NoPausar
    }

    /// Resetea el estado (al terminar sesión).
    pub fn resetear(&mut self) {
        self.ultima_inyeccion = [0; 4];
        self.ultima_pausa_ms = None;
    }
}

/// ¿Es esta app una app del sistema que genera eventos sintéticos?
fn es_app_sistema(bundle: &str) -> bool {
    matches!(
        bundle,
        "com.apple.dock"
            | "com.apple.WindowServer"
            | "com.apple.loginwindow"
            | "com.apple.systemuiserver"
            | "com.apple.MissionControl"
            | "com.apple.spacesd"
    ) || bundle.starts_with("com.apple.CoreServices")
}

/// Texto legible de la clase para el log.
pub fn nombre_clase(c: m::Clase) -> &'static str {
    match c {
        m::Clase::Raton => "ratón",
        m::Clase::Boton => "botón",
        m::Clase::Rueda => "rueda",
        m::Clase::Tecla => "tecla",
    }
}

/// Texto legible del origen para el log.
pub fn nombre_origen(o: OrigenEntrada) -> &'static str {
    match o {
        OrigenEntrada::Propio => "propio",
        OrigenEntrada::Sintetico => "sintético",
        OrigenEntrada::ManoReal => "mano-real",
        OrigenEntrada::Desconocido => "desconocido",
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn estado() -> EstadoPausa {
        EstadoPausa::default()
    }

    fn hace(h: u64) -> Option<u64> {
        Some(h)
    }

    #[test]
    fn evento_propio_no_pausa() {
        let mut e = estado();
        let ahora = 1000;
        // Inyectamos ratón en t=1000
        e.marcar_inyeccion(m::Clase::Raton, ahora);
        // El sistema dice que hubo ratón hace 5 ms (es nuestro)
        let decision = e.decidir(ahora + 10, [hace(5), None, None, None], Some("com.apple.Safari".into()));
        assert_eq!(decision, DecisionPausa::NoPausar);
    }

    #[test]
    fn evento_propio_con_margen_no_pausa() {
        let mut e = estado();
        let ahora = 1000;
        e.marcar_inyeccion(m::Clase::Raton, ahora);
        // Margen antes: evento en 990, inyección en 1000 (margen 12 ms)
        let decision = e.decidir(ahora + 5, [hace(15), None, None, None], Some("com.apple.Safari".into()));
        assert_eq!(decision, DecisionPausa::NoPausar);
    }

    #[test]
    fn evento_despues_de_rafaga_propia_pausa() {
        let mut e = estado();
        let ahora = 1000;
        e.marcar_inyeccion(m::Clase::Raton, ahora);
        // Evento 200 ms después, fuera de margen (40 ms)
        let decision = e.decidir(ahora + 200, [hace(10), None, None, None], Some("com.apple.Safari".into()));
        assert!(matches!(decision, DecisionPausa::Pausar { clase: m::Clase::Raton, origen: OrigenEntrada::ManoReal, .. }));
    }

    #[test]
    fn evento_viejo_no_pausa() {
        let mut e = estado();
        let decision = e.decidir(5000, [hace(2000), None, None, None], Some("com.apple.Safari".into()));
        assert_eq!(decision, DecisionPausa::NoPausar);
    }

    #[test]
    fn evento_sintetico_mission_control_no_pausa() {
        let mut e = estado();
        let ahora = 1000;
        // App frontal es Dock (Mission Control) - evento sintético
        let decision = e.decidir(ahora, [hace(10), None, None, None], Some("com.apple.dock".into()));
        assert_eq!(decision, DecisionPausa::NoPausar);
    }

    #[test]
    fn evento_sintetico_windowserver_no_pausa() {
        let mut e = estado();
        let decision = e.decidir(1000, [hace(5), None, None, None], Some("com.apple.WindowServer".into()));
        assert_eq!(decision, DecisionPausa::NoPausar);
    }

    #[test]
    fn evento_sintetico_loginwindow_no_pausa() {
        let mut e = estado();
        let decision = e.decidir(1000, [hace(5), None, None, None], Some("com.apple.loginwindow".into()));
        assert_eq!(decision, DecisionPausa::NoPausar);
    }

    #[test]
    fn tecla_real_pausa() {
        let mut e = estado();
        let decision = e.decidir(1000, [None, None, None, hace(20)], Some("com.apple.Safari".into()));
        assert!(matches!(decision, DecisionPausa::Pausar { clase: m::Clase::Tecla, origen: OrigenEntrada::ManoReal, .. }));
    }

    #[test]
    fn boton_real_pausa() {
        let mut e = estado();
        let decision = e.decidir(1000, [None, hace(30), None, None], Some("com.apple.Safari".into()));
        assert!(matches!(decision, DecisionPausa::Pausar { clase: m::Clase::Boton, origen: OrigenEntrada::ManoReal, .. }));
    }

    #[test]
    fn rueda_real_pausa() {
        let mut e = estado();
        let decision = e.decidir(1000, [None, None, hace(10), None], Some("com.apple.Safari".into()));
        assert!(matches!(decision, DecisionPausa::Pausar { clase: m::Clase::Rueda, origen: OrigenEntrada::ManoReal, .. }));
    }

    #[test]
    fn solo_pausa_si_reciente_y_sostenida() {
        let mut e = estado();
        // Evento hace 200 ms: dentro del umbral de 150 ms? No, 200 > 150
        let decision = e.decidir(1000, [hace(200), None, None, None], Some("com.apple.Safari".into()));
        assert_eq!(decision, DecisionPausa::NoPausar);
    }

    #[test]
    fn app_desconocida_no_es_sintetica() {
        let mut e = estado();
        let decision = e.decidir(1000, [hace(50), None, None, None], Some("com.desconocida.app".into()));
        assert!(matches!(decision, DecisionPausa::Pausar { origen: OrigenEntrada::ManoReal, .. }));
    }

    #[test]
    fn resetear_limpia_estado() {
        let mut e = estado();
        e.marcar_inyeccion(m::Clase::Raton, 1000);
        e.decidir(1200, [hace(10), None, None, None], Some("com.apple.Safari".into()));
        e.resetear();
        // Tras reset, la inyección antigua no cuenta
        let decision = e.decidir(2000, [hace(10), None, None, None], Some("com.apple.Safari".into()));
        assert!(matches!(decision, DecisionPausa::Pausar { origen: OrigenEntrada::ManoReal, .. }));
    }

    #[test]
    fn nombres_legibles() {
        assert_eq!(nombre_clase(m::Clase::Raton), "ratón");
        assert_eq!(nombre_clase(m::Clase::Boton), "botón");
        assert_eq!(nombre_clase(m::Clase::Rueda), "rueda");
        assert_eq!(nombre_clase(m::Clase::Tecla), "tecla");
        assert_eq!(nombre_origen(OrigenEntrada::Propio), "propio");
        assert_eq!(nombre_origen(OrigenEntrada::Sintetico), "sintético");
        assert_eq!(nombre_origen(OrigenEntrada::ManoReal), "mano-real");
        assert_eq!(nombre_origen(OrigenEntrada::Desconocido), "desconocido");
    }
}