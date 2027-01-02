/**
 * Qué dice la Bienvenida sobre el micrófono de Aurora. Regla pura: solo se
 * afirma «activos» si el permiso se concedió de verdad y sigue concedido.
 */
import type { SenseTestResult } from "@/lib/senses/senses";

type EstadoMicrofono = SenseTestResult["state"];

export interface EntradaReflejoMicrofono {
  /** Estado conocido del permiso; sin dato todavía si es `undefined`. */
  estado: EstadoMicrofono | undefined;
  /** El sentido quedó concedido y guardado con el botón de Aurora. */
  activado: boolean;
  /** La persona ya pulsó el botón de Aurora en esta ventana. */
  intentado: boolean;
  /** Nombre del visor embebido que bloquea permisos, o cadena vacía. */
  visor: string;
}

export interface ReflejoMicrofono {
  activo: boolean;
  boton: string;
  aviso: string;
  tono: "ok" | "aviso" | "error" | "neutro";
}

const EMPEZAR = "Empezar con los sentidos de Aurora";
const REINTENTAR = "Reintentar los sentidos de Aurora";
const INVITACION =
  "Activa el micrófono para que Aurora escuche tus comandos de voz. Podrás ajustar cada sentido cuando quieras.";

/**
 * Estado que queda tras un aviso en vivo del permiso (p. ej. una revocación).
 * «No disponible» solo dice que el navegador no deja consultar: no pisa un dato.
 */
export function estadoEnVivo(
  previo: EstadoMicrofono | undefined,
  nuevo: EstadoMicrofono,
): EstadoMicrofono {
  return nuevo === "unsupported" ? (previo ?? nuevo) : nuevo;
}

export function reflejoMicrofono({
  estado,
  activado,
  intentado,
  visor,
}: EntradaReflejoMicrofono): ReflejoMicrofono {
  const fallo = (aviso: string, tono: ReflejoMicrofono["tono"]): ReflejoMicrofono => ({
    activo: false,
    boton: intentado ? REINTENTAR : EMPEZAR,
    aviso,
    tono,
  });

  if (estado === "granted") {
    if (activado) {
      return {
        activo: true,
        boton: "Sentidos de Aurora activos",
        aviso: "Micrófono concedido. Aurora puede escuchar tus comandos de voz.",
        tono: "ok",
      };
    }
    return { activo: false, boton: EMPEZAR, aviso: "El micrófono ya está concedido en este navegador.", tono: "ok" };
  }
  if (estado === "denied") {
    if (visor) {
      const nombre = visor.charAt(0).toUpperCase() + visor.slice(1);
      return fallo(`${nombre} bloquea el micrófono. Abre este enlace en Chrome o Safari.`, "aviso");
    }
    return fallo("Micrófono denegado. Permítelo en los ajustes del sitio de tu navegador y reintenta.", "error");
  }
  // Antes de pulsar, «no disponible» puede ser solo que el navegador no deja consultar.
  if (!intentado) return fallo(INVITACION, "neutro");
  if (estado === "unsupported") return fallo("Este navegador no permite usar el micrófono aquí.", "neutro");
  if (estado === "error") return fallo("No se pudo comprobar el micrófono. Puedes reintentarlo.", "error");
  return fallo("No concediste el micrófono. Puedes reintentarlo.", "aviso");
}
