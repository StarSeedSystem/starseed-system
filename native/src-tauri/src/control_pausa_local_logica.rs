//! (CTL1119G) Control entre mis neuronas · la lógica pura de pausa local por entrada física real.
//!
//! Decide si un evento del sistema debe pausar el control. NO se pausa por:
//!   · Eventos inyectados por el propio control (marcados con kCGEventSourceUserData = 0x5353_6374 "SSct").
//!   · Eventos sintéticos del sistema (Mission Control, cambio de Space, Exposé, Dashboard).
//! SOLO se pausa por entrada física real sostenida (umbral de tiempo y tipo).

use crate::control_entrada_macos_logica::{Clase, CLASES, MARGEN_ANTES_MS, MARGEN_DESPUES_MS, RECIENTE_MS, tipos_de};
use crate::control_entrada_logica::PAUSA_LOCAL_MS;

/// Marca que enigo pone en TODO evento que inyecta: «SSct» (0x5353_6374).
pub const MARCA_EVENTO_PROPIO: i64 = 0x5353_6374;

/// Tipos de CGEvent que son sintéticos del sistema y NO pausan (Mission Control, Spaces, Exposé, Dashboard).
/// Valores de CGEventType: kCGEventTapAddedBySystem = 0xFFFFFFF0 aprox, pero usamos los que sabemos.
/// kCGEventMouseMoved = 5, etc. Los sintéticos son los de "system-defined" (14) con subtipos específicos.
/// En la práctica, los eventos de Mission Control/Spaces vienen como NSEventType.systemDefined con subtype específico.
/// Aquí listamos los tipos CGEvent que sabemos que son del sistema y no de una mano.
const TIPOS_SINTETICOS_SISTEMA: &[u32] = &[
    14, // NSSystemDefined (Mission Control, Spaces, media keys, etc.)
];

/// Umbral de tiempo (ms) que debe llevar una entrada física para considerarse "sostenida" y pausar.
/// Evita pausar por un toque accidental o un evento espurio.
pub const UMBRAL_SOSTENIDA_MS: u64 = 150;

/// Resultado de la decisión de pausa.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DecisionPausa {
    /// Pausar: fue una mano real con entrada sostenida.
    Pausar { clase: Clase, instante_ms: u64, app_frontal: Option<String> },
    /// No pausar: era un evento propio inyectado por el control.
    EventoPropio,
    /// No pausar: era un evento sintético del sistema (Mission Control, Spaces, etc.).
    EventoSintetico,
    /// No pausar: evento viejo o sin información suficiente.
    Ignorar,
}

/// Información de un evento del sistema para la decisión.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EventoSistema {
    /// Clase del evento (ratón, botón, rueda, tecla).
    pub clase: Clase,
    /// Tipo CGEventType concreto.
    pub tipo: u32,
    /// Hace cuántos ms ocurrió (0 = ahora).
    pub hace_ms: u64,
    /// Valor de kCGEventSourceUserData (0 si no se pudo leer).
    pub user_data: i64,
    /// ID de la fuente del evento (0 = desconocido).
    pub source_id: u64,
    /// App que estaba al frente cuando ocurrió.
    pub app_frontal: Option<String>,
}

/// ¿Este evento del sistema debe pausar el control?
///
/// Reglas:
/// 1. Si `user_data == MARCA_EVENTO_PROPIO` → EventoPropio (lo inyectamos nosotros).
/// 2. Si `tipo` está en `TIPOS_SINTETICOS_SISTEMA` → EventoSintetico (Mission Control, Spaces).
/// 3. Si `hace_ms > RECIENTE_MS` → Ignorar (muy viejo).
/// 4. Si la entrada es "sostenida" (mismo tipo repetido en ventana de tiempo) → Pausar.
/// 5. Si no → Ignorar (evento espurio aislado).
pub fn decidir_pausa(
    evento: &EventoSistema,
    eventos_recientes: &[EventoSistema],
    ahora_ms: u64,
) -> DecisionPausa {
    // 1. Evento propio inyectado por enigo (marcado con SSct).
    if evento.user_data == MARCA_EVENTO_PROPIO {
        return DecisionPausa::EventoPropio;
    }

    // 2. Evento sintético del sistema (Mission Control, cambio de Space, etc.).
    if TIPOS_SINTETICOS_SISTEMA.contains(&evento.tipo) {
        return DecisionPausa::EventoSintetico;
    }

    // 3. Evento demasiado viejo.
    if evento.hace_ms > RECIENTE_MS {
        return DecisionPausa::Ignorar;
    }

    // 4. Buscar entrada sostenida: mismo tipo de evento repetido en los últimos UMBRAL_SOSTENIDA_MS.
    let instante = ahora_ms.saturating_sub(evento.hace_ms);
    let mut count = 0u32;
    for e in eventos_recientes {
        if e.tipo == evento.tipo && e.clase == evento.clase {
            let t_e = ahora_ms.saturating_sub(e.hace_ms);
            if instante.saturating_sub(t_e) <= UMBRAL_SOSTENIDA_MS {
                count += 1;
            }
        }
    }

    // Si hay al menos 2 eventos del mismo tipo en la ventana (el actual + al menos 1 anterior),
    // consideramos que es entrada sostenida de una mano real.
    if count >= 2 {
        DecisionPausa::Pausar {
            clase: evento.clase,
            instante_ms: instante,
            app_frontal: evento.app_frontal.clone(),
        }
    } else {
        DecisionPausa::Ignorar
    }
}

/// Filtra los eventos del sistema quitando los propios (inyectados) y los sintéticos.
/// Devuelve solo los que son candidatos a pausa real.
pub fn filtrar_eventos_reales(eventos: &[EventoSistema]) -> Vec<EventoSistema> {
    eventos
        .iter()
        .filter(|e| {
            e.user_data != MARCA_EVENTO_PROPIO && !TIPOS_SINTETICOS_SISTEMA.contains(&e.tipo)
        })
        .copied()
        .collect()
}

/// Registra una decisión de pausa para el log (tipo, origen, app frontal).
pub fn registrar_pausa(decision: &DecisionPausa) -> String {
    match decision {
        DecisionPausa::Pausar { clase, instante_ms, app_frontal } => {
            let app = app_frontal.clone().unwrap_or_else(|| "desconocida".into());
            format!(
                "pausa tipo={} origen=mano-real instante={} app={}",
                clase_codigo(*clase),
                instante_ms,
                app
            )
        }
        DecisionPausa::EventoPropio => "pausa tipo=inyectado origen=propio".into(),
        DecisionPausa::EventoSintetico => "pausa tipo=sintetico origen=sistema".into(),
        DecisionPausa::Ignorar => "pausa tipo=ignorado origen=espurio".into(),
    }
}

fn clase_codigo(c: Clase) -> &'static str {
    match c {
        Clase::Raton => "raton",
        Clase::Boton => "boton",
        Clase::Rueda => "rueda",
        Clase::Tecla => "tecla",
    }
}

/// Versión pública para logging desde otros módulos.
pub fn clase_codigo_pub(c: Clase) -> &'static str {
    clase_codigo(c)
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn evento_base(clase: Clase, tipo: u32, hace_ms: u64, user_data: i64) -> EventoSistema {
        EventoSistema {
            clase,
            tipo,
            hace_ms,
            user_data,
            source_id: 0,
            app_frontal: Some("com.apple.finder".into()),
        }
    }

    #[test]
    fn evento_con_marca_propia_no_pausa() {
        let e = evento_base(Clase::Raton, 5, 10, MARCA_EVENTO_PROPIO);
        assert_eq!(decidir_pausa(&e, &[], 1000), DecisionPausa::EventoPropio);
    }

    #[test]
    fn evento_sintetico_mission_control_no_pausa() {
        let e = evento_base(Clase::Tecla, 14, 10, 0); // NSSystemDefined
        assert_eq!(decidir_pausa(&e, &[], 1000), DecisionPausa::EventoSintetico);
    }

    #[test]
    fn evento_viejo_se_ignora() {
        let e = evento_base(Clase::Raton, 5, RECIENTE_MS + 1, 0);
        assert_eq!(decidir_pausa(&e, &[], 1000), DecisionPausa::Ignorar);
    }

    #[test]
    fn evento_aislado_no_pausa() {
        let e = evento_base(Clase::Raton, 5, 10, 0);
        assert_eq!(decidir_pausa(&e, &[], 1000), DecisionPausa::Ignorar);
    }

    #[test]
    fn entrada_sostenida_mismo_tipo_pausa() {
        let ahora = 1000;
        let recientes = vec![
            evento_base(Clase::Raton, 5, 20, 0), // hace 20ms
            evento_base(Clase::Raton, 5, 50, 0), // hace 50ms
        ];
        let e = evento_base(Clase::Raton, 5, 10, 0); // actual: hace 10ms
        let decision = decidir_pausa(&e, &recientes, ahora);
        assert!(matches!(decision, DecisionPausa::Pausar { .. }), "{decision:?}");
    }

    #[test]
    fn entrada_sostenida_diferente_tipo_no_pausa() {
        let ahora = 1000;
        let recientes = vec![
            evento_base(Clase::Raton, 5, 20, 0), // ratón
        ];
        let e = evento_base(Clase::Boton, 1, 10, 0); // botón (distinto tipo)
        assert_eq!(decidir_pausa(&e, &recientes, ahora), DecisionPausa::Ignorar);
    }

    #[test]
    fn entrada_sostenida_fuera_de_ventana_no_pausa() {
        let ahora = 1000;
        let recientes = vec![
            evento_base(Clase::Raton, 5, UMBRAL_SOSTENIDA_MS + 10, 0), // demasiado viejo
        ];
        let e = evento_base(Clase::Raton, 5, 10, 0);
        assert_eq!(decidir_pausa(&e, &recientes, ahora), DecisionPausa::Ignorar);
    }

    #[test]
    fn filtra_eventos_propios_y_sinteticos() {
        let eventos = vec![
            evento_base(Clase::Raton, 5, 10, MARCA_EVENTO_PROPIO), // propio
            evento_base(Clase::Tecla, 14, 10, 0),                  // sintético
            evento_base(Clase::Raton, 5, 10, 0),                   // real
        ];
        let reales = filtrar_eventos_reales(&eventos);
        assert_eq!(reales.len(), 1);
        assert_eq!(reales[0].user_data, 0);
        assert_ne!(reales[0].tipo, 14);
    }

    #[test]
    fn registro_incluye_tipo_origen_app() {
        let decision = DecisionPausa::Pausar {
            clase: Clase::Boton,
            instante_ms: 12345,
            app_frontal: Some("com.apple.Safari".into()),
        };
        let linea = registrar_pausa(&decision);
        assert!(linea.contains("tipo=boton"));
        assert!(linea.contains("origen=mano-real"));
        assert!(linea.contains("instante=12345"));
        assert!(linea.contains("app=com.apple.Safari"));
    }

    #[test]
    fn registro_evento_propio() {
        let linea = registrar_pausa(&DecisionPausa::EventoPropio);
        assert!(linea.contains("origen=propio"));
        assert!(linea.contains("tipo=inyectado"));
    }

    #[test]
    fn registro_evento_sintetico() {
        let linea = registrar_pausa(&DecisionPausa::EventoSintetico);
        assert!(linea.contains("origen=sistema"));
        assert!(linea.contains("tipo=sintetico"));
    }
}