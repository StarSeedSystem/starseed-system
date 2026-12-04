//! (CTL1119G) Detección pura de entrada física real vs. eventos inyectados o sintéticos del sistema.
//!
//! La pausa local solo se activa ante entrada física sostenida de la persona. Los eventos que
//! inyecta el propio control (enigo con `event_source_user_data = 0x5353_6374`) y los eventos
//! sintéticos del sistema (Mission Control, cambio de Space, Exposé) NO pausan.
//!
//! La decisión es pura (sin E/S, sin reloj real): recibe la marca del evento, su clase, si es
//! sintético del sistema y el umbral de "sostenido". Así se prueba en cualquier plataforma.

use crate::control_entrada_macos_logica::{Clase, RECIENTE_MS};

/// Marca que enigo pone en TODO evento que inyecta (`kCGEventSourceUserData` = "SSct").
pub const MARCA_PROPIA: i64 = 0x5353_6374;

/// Tipos de `CGEventType` que el sistema genera de forma sintética y que NO son entrada de la persona.
/// kCGEventMouseMoved = 5, kCGEventLeftMouseDown = 1, kCGEventLeftMouseUp = 2, kCGEventRightMouseDown = 3,
/// kCGEventRightMouseUp = 4, kCGEventScrollWheel = 22, kCGEventKeyDown = 10, kCGEventKeyUp = 11,
/// kCGEventFlagsChanged = 12, kCGEventTabletPoint = 23, kCGEventTabletProximity = 24.
/// Los de Mission Control / Spaces / Exposé no tienen un tipo público único; se detectan por
/// `kCGEventSourceUnified` o por venir de `WindowServer` sin usuario. Aquí listamos los que
/// sabemos que son del sistema al cambiar de escritorio (se añaden según observación real).
pub const TIPOS_SINTETICOS_SISTEMA: &[u32] = &[
    // Mission Control / Exposé / Spaces suelen inyectar movimientos y flags sin usuario real
    5,  // kCGEventMouseMoved (cuando el sistema mueve el puntero al cambiar Space)
    12, // kCGEventFlagsChanged (cambio de modificadoras por atajos de sistema)
];

/// Umbral de "entrada sostenida" en ms: una ráfaga de eventos físicos durante al menos este
/// tiempo confirma que es una persona usando el Mac, no un toque accidental.
pub const UMBRAL_SOSTENIDA_MS: u64 = 150;

/// Resultado de la decisión de pausa.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DecisionPausa {
    /// Evento propio (inyectado por enigo con nuestra marca): nunca pausa.
    Propio,
    /// Evento sintético del sistema (Mission Control, cambio de Space, etc.): nunca pausa.
    Sintetico,
    /// Evento físico reciente pero no sostenido aún: no pausa, pero cuenta para el umbral.
    FisicoReciente,
    /// Entrada física sostenida: SÍ pausa.
    FisicaSostenida,
}

/// Entrada del sistema para la decisión pura.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EventoSistema {
    /// Marca `kCGEventSourceUserData` del evento (0 si no tiene / no se pudo leer).
    pub marca: i64,
    /// Clase del evento (ratón, botón, rueda, tecla).
    pub clase: Clase,
    /// Tipo `CGEventType` crudo.
    pub tipo: u32,
    /// `true` si el evento viene de una fuente sintética conocida del sistema (WindowServer, atajos globales).
    pub es_sintetico_sistema: bool,
    /// `true` si hay sesión de control activa y el evento ocurrió después de la última reanudación.
    pub despues_de_reanudacion: bool,
    /// Ms desde el primer evento físico de la ráfaga actual (0 = primer evento).
    pub ms_desde_inicio_rafaga: u64,
}

/// Decide si un evento del sistema debe pausar el control.
///
/// Reglas (en orden):
/// 1. Si el evento tiene nuestra marca (`MARCA_PROPIA`) → `Propio` (no pausa).
/// 2. Si es sintético del sistema (Mission Control, Spaces, etc.) → `Sintetico` (no pausa).
/// 3. Si ocurrió antes de la última reanudación (gracia) → `FisicoReciente` (no pausa).
/// 4. Si es el primer evento físico de una ráfaga → `FisicoReciente` (no pausa aún).
/// 5. Si la ráfaga lleva ≥ `UMBRAL_SOSTENIDA_MS` → `FisicaSostenida` (SÍ pausa).
/// 6. Si el evento es más viejo que `RECIENTE_MS` → no cuenta (ventana deslizante).
pub fn decidir_pausa(e: EventoSistema) -> DecisionPausa {
    // 1. Evento nuestro (inyectado por enigo)
    if e.marca == MARCA_PROPIA {
        return DecisionPausa::Propio;
    }

    // 2. Evento sintético del sistema (Mission Control, cambio de Space, Exposé)
    if e.es_sintetico_sistema || TIPOS_SINTETICOS_SISTEMA.contains(&e.tipo) {
        return DecisionPausa::Sintetico;
    }

    // 3. Dentro de la gracia tras reanudar (el propio clic de "Reanudar" no vuelve a pausar)
    if !e.despues_de_reanudacion {
        return DecisionPausa::FisicoReciente;
    }

    // 4. Ventana deslizante: eventos viejos no cuentan
    if e.ms_desde_inicio_rafaga > RECIENTE_MS {
        return DecisionPausa::FisicoReciente;
    }

    // 5. Umbral de sostenida
    if e.ms_desde_inicio_rafaga >= UMBRAL_SOSTENIDA_MS {
        DecisionPausa::FisicaSostenida
    } else {
        DecisionPausa::FisicoReciente
    }
}

/// Información para registrar una pausa (para el log).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct InfoPausa {
    pub clase: Clase,
    pub tipo: u32,
    pub app_al_frente: u64, // hash del bundle identifier, 0 si no se sabe
    pub motivo: &'static str,
}

/// Genera la línea de log para una pausa local.
pub fn linea_pausa(info: InfoPausa) -> String {
    let clase_str = match info.clase {
        Clase::Raton => "raton",
        Clase::Boton => "boton",
        Clase::Rueda => "rueda",
        Clase::Tecla => "tecla",
    };
    let app = if info.app_al_frente == 0 {
        "desconocida".to_string()
    } else {
        format!("app={:x}", info.app_al_frente)
    };
    format!(
        "pausa-local clase={} tipo={} {} motivo={}",
        clase_str, info.tipo, app, info.motivo
    )
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn evt(marca: i64, clase: Clase, tipo: u32, sintetico: bool, despues_rean: bool, ms_rafaga: u64) -> EventoSistema {
        EventoSistema {
            marca,
            clase,
            tipo,
            es_sintetico_sistema: sintetico,
            despues_de_reanudacion: despues_rean,
            ms_desde_inicio_rafaga: ms_rafaga,
        }
    }

    #[test]
    fn evento_con_marca_propia_nunca_pausa() {
        for c in [Clase::Raton, Clase::Boton, Clase::Rueda, Clase::Tecla] {
            assert_eq!(decidir_pausa(evt(MARCA_PROPIA, c, 1, false, true, 1000)), DecisionPausa::Propio);
        }
    }

    #[test]
    fn evento_sintetico_del_sistema_nunca_pausa() {
        // Mission Control / Spaces / Exposé
        for t in TIPOS_SINTETICOS_SISTEMA {
            assert_eq!(decidir_pausa(evt(0, Clase::Raton, *t, true, true, 1000)), DecisionPausa::Sintetico);
        }
        // También por flag explícito
        assert_eq!(decidir_pausa(evt(0, Clase::Tecla, 99, true, true, 1000)), DecisionPausa::Sintetico);
    }

    #[test]
    fn evento_antes_de_reanudacion_no_pausa_gracia() {
        assert_eq!(decidir_pausa(evt(0, Clase::Boton, 1, false, false, 100)), DecisionPausa::FisicoReciente);
    }

    #[test]
    fn primer_evento_fisico_no_pausa_aun() {
        assert_eq!(decidir_pausa(evt(0, Clase::Raton, 5, false, true, 0)), DecisionPausa::FisicoReciente);
        assert_eq!(decidir_pausa(evt(0, Clase::Tecla, 10, false, true, 50)), DecisionPausa::FisicoReciente);
    }

    #[test]
    fn rafaga_sostenida_pausa() {
        assert_eq!(decidir_pausa(evt(0, Clase::Raton, 6, false, true, UMBRAL_SOSTENIDA_MS)), DecisionPausa::FisicaSostenida);
        assert_eq!(decidir_pausa(evt(0, Clase::Boton, 1, false, true, UMBRAL_SOSTENIDA_MS + 10)), DecisionPausa::FisicaSostenida);
    }

    #[test]
    fn evento_viejo_fuera_de_ventana_no_cuenta() {
        assert_eq!(decidir_pausa(evt(0, Clase::Raton, 5, false, true, RECIENTE_MS + 1)), DecisionPausa::FisicoReciente);
    }

    #[test]
    fn linea_de_pausa_tiene_formato_correcto() {
        let info = InfoPausa { clase: Clase::Boton, tipo: 1, app_al_frente: 0x616263, motivo: "mano-fisica" };
        let linea = linea_pausa(info);
        assert!(linea.starts_with("pausa-local clase=boton tipo=1 app=616263 motivo=mano-fisica"));
    }
}
