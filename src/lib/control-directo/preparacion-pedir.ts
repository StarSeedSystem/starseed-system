/**
 * Comprobación de requisitos previos antes de iniciar una petición de control directo.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `app/Sources/FreefallApp/AppState.swift` (comprobación previa),
 * `app/Tests/FreefallAppTests/InputReadinessAppTests.swift`.
 */

import type { EstadoPreparacion } from "./preparacion";
import { leerEstadoPuertaPropia, type EstadoPuertaPropia } from "./puerta-propia";
import { invocadorTauri } from "./puerta-propia";

export type ModoCompuerta = "ensayo" | "guia" | "fondo" | "conducir";
export type DestinoEjecucion = "os" | "neurona-propia" | "neurona-cuenta" | "nodo-publico" | "nodo-privado" | "servidor-publico" | "servidor-privado";

export interface ComprobacionPrevia {
  ok: boolean;
  /** Mensaje en español claro para la interfaz. */
  mensaje?: string;
  /** Si hay un botón «Revisar» que abre el diagnóstico. */
  botonRevisar?: boolean;
  /** Qué falta exactamente (para tests y diagnóstico). */
  queFalta?: "puerta-nativa" | "permiso-sistema" | "microfono" | "pantalla-bloqueada" | "puerta-parada" | "sin-soporte";
}

/**
 * Obtiene el estado de preparación nativo (puerta propia, permisos, micrófono).
 * En entorno web (sin Tauri) devuelve null.
 */
export async function obtenerEstadoPreparacionNativo(): Promise<EstadoPreparacion | null> {
  const invocar = invocadorTauri();
  if (!invocar) return null;

  try {
    const estadoPuerta = await leerEstadoPuertaPropia(invocar);
    // Los permisos de micrófono y grabación no los tenemos aquí;
    // en la app nativa se podrían leer de forma similar.
    return {
      plataforma: "macos",
      permisos: {
        accesibilidad: estadoPuerta.permisoSistema === true ? "si" : estadoPuerta.permisoSistema === false ? "no" : "desconocido",
        grabacion: "desconocido",
        microfono: "desconocido",
      },
      puertaPropia: estadoPuerta.concedida && estadoPuerta.soporte,
      ultimoCuadroMs: 0,
      atajoRegistrado: false,
    };
  } catch {
    return null;
  }
}

/**
 * Comprueba si se puede iniciar una petición.
 *
 * - En `ensayo` y `guia` nunca bloquea.
 * - En destino `os` nunca comprueba permisos nativos.
 * - En `neurona-propia` con modo que actúa (`conducir`, `fondo`): comprueba puerta nativa y permisos.
 * - Si `porVoz`: comprueba micrófono.
 */
export async function comprobarPreparacionPedir(
  params: {
    modo: ModoCompuerta;
    destino: DestinoEjecucion;
    porVoz: boolean;
    estadoPreparacion?: EstadoPreparacion | null;
  }
): Promise<ComprobacionPrevia> {
  const { modo, destino, porVoz, estadoPreparacion } = params;

  // Ensayo y guía nunca bloquean
  if (modo === "ensayo" || modo === "guia") {
    return { ok: true };
  }

  // Destino OS: no hay comprobaciones nativas
  if (destino === "os") {
    if (porVoz) {
      const microfono = estadoPreparacion?.permisos.microfono ?? "no-aplica";
      if (microfono === "no") {
        return {
          ok: false,
          mensaje: "El micrófono está denegado. Concédele permiso en Ajustes del sistema → Privacidad y seguridad → Micrófono.",
          botonRevisar: true,
          queFalta: "microfono",
        };
      }
    }
    return { ok: true };
  }

  // Neurona propia u otros destinos nativos: comprobar puerta y permisos
  if (destino === "neurona-propia") {
    const prep = estadoPreparacion ?? (await obtenerEstadoPreparacionNativo());

    if (!prep) {
      return {
        ok: false,
        mensaje: "No se puede acceder a la puerta nativa propia. Asegúrate de estar en la app nativa de StarSeed.",
        botonRevisar: true,
        queFalta: "puerta-nativa",
      };
    }

    // Puerta no concedida o sin soporte
    if (!prep.puertaPropia) {
      const motor = prep.permisos.accesibilidad === "no" ? "permiso-sistema" : "puerta-nativa";
      const mensajeBase =
        motor === "permiso-sistema"
          ? "Falta el permiso de Accesibilidad para StarSeed en este aparato."
          : "La puerta nativa propia está apagada en este aparato.";

      return {
        ok: false,
        mensaje: `${mensajeBase} Enciéndela en Ajustes → Astraura → Control directo → Puerta nativa propia.`,
        botonRevisar: true,
        queFalta: motor,
      };
    }

    // Permiso del sistema denegado
    if (prep.permisos.accesibilidad === "no") {
      return {
        ok: false,
        mensaje: "Falta el permiso de Accesibilidad para StarSeed en este aparato. Concédele permiso en Ajustes del sistema → Privacidad y seguridad → Accesibilidad.",
        botonRevisar: true,
        queFalta: "permiso-sistema",
      };
    }

    // Pantalla bloqueada (heurística: sin cuadro reciente en macOS)
    if (prep.ultimoCuadroMs === 0 && prep.plataforma === "macos") {
      // No bloqueamos aquí, el ejecutor lo manejará
    }

    // Micrófono si es petición por voz
    if (porVoz && prep.permisos.microfono === "no") {
      return {
        ok: false,
        mensaje: "El micrófono está denegado. Concédele permiso en Ajustes del sistema → Privacidad y seguridad → Micrófono.",
        botonRevisar: true,
        queFalta: "microfono",
      };
    }

    return { ok: true };
  }

  // Otros destinos remotos: no bloqueamos aquí (tienen su propia negociación)
  return { ok: true };
}