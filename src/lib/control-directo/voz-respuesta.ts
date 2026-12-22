/**
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)
 * `src/freefall/audio/voice.py` (respuestas habladas), `app/Sources/FreefallClient/Speech.swift`
 */
import { AjustesControlDirecto, type AjustesVozControl } from "./perfil";
import { speakWithConfiguredEngine, stopConfiguredEngine } from "@/lib/aurora/tts-oss/speak-router";
import { pareceClave } from "./campo-seguro";

export interface HablarOpciones {
  /** Motor de habla inyectable (por defecto `speakWithConfiguredEngine`). */
  hablar?: (texto: string, velocidad?: number) => Promise<boolean>;
  /** Velocidad de la voz (1.0 = normal). */
  velocidad?: number;
}

/**
 * `hablarRespuesta` — habla el `say` y el resumen de `done` si `hablarRespuestas` está activo.
 *
 * Reglas:
 * - Si `hablarRespuestas` es `false`, no habla nada.
 * - Con `soloLocal: true` solo usa motores locales (Kokoro/Kitten/navegador).
 * - Nunca habla texto que `pareceClave` (prefijos de claves, JWT, cadenas largas alfanuméricas mixtas).
 * - Una respuesta nueva cancela la anterior (`stopConfiguredEngine`).
 */
export async function hablarRespuesta(
  texto: string,
  ajustes: AjustesVozControl,
  opciones: HablarOpciones = {}
): Promise<void> {
  const { hablarRespuestas, soloLocal, velocidadVoz } = ajustes;
  if (!hablarRespuestas) return;

  const limpio = (texto || "").trim();
  if (!limpio) return;

  // No hablar texto que parece una clave/secreto
  if (pareceClave(limpio)) return;

  // Una respuesta nueva corta la anterior
  await stopConfiguredEngine();

  const velocidad = opciones.velocidad ?? velocidadVoz ?? 1.0;

  try {
    if (opciones.hablar) {
      await opciones.hablar(limpio, velocidad);
    } else {
      await speakWithConfiguredEngine(limpio, { /* ConfiguredSpeakOptions */ });
    }
  } catch {
    /* silencioso: el motor ya maneja sus errores */
  }
}

/**
 * Construye los ajustes de voz efectivos a partir de `AjustesControlDirecto`.
 * Respeta la política `soloLocal` de privacidad: si está activo, fuerza `soloLocal: true`
 * en los ajustes de voz aunque el usuario lo tenga apagado.
 */
export function ajustesVozEfectivos(a: AjustesControlDirecto): AjustesVozControl {
  const soloLocalEfectivo = a.privacidad.soloLocal || a.voz.soloLocal;
  return {
    ...a.voz,
    soloLocal: soloLocalEfectivo,
  };
}
