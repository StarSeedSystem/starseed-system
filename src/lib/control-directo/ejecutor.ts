/**
 * Control Directo Astraura (Freefall) - Ejecutor puro (CDA1217D)
 * Gramática de órdenes, compuerta de seguridad y enrutamiento a destinos.
 */

export type AccionGramatica = 
  | { tipo: "click"; x?: number; y?: number; selector?: string; etiqueta?: string }
  | { tipo: "type"; texto: string; selector?: string }
  | { tipo: "press"; tecla: string }
  | { tipo: "scroll"; dx: number; dy: number }
  | { tipo: "open"; url: string }
  | { tipo: "say"; texto: string }
  | { tipo: "done" };

export type DestinoControl = "dom" | "nativo" | "remoto";

export interface OpcionEjecutor {
  destino: DestinoControl;
  deviceId?: string;
  modo?: "ensayo" | "guia" | "segundo-plano" | "conducir";
  nivel?: "nada" | "proponer" | "aplicar-bajo" | "aplicar";
  esRiesgoso?: boolean;
}

export interface ResultadoEjecucion {
  ok: boolean;
  accion: AccionGramatica;
  destino: DestinoControl;
  mensaje?: string;
  requiereConfirmacion?: boolean;
}

/**
 * Parsea una línea de texto de la gramática de Freefall a un objeto AccionGramatica.
 */
export function parsearOrdenFreefall(linea: string): AccionGramatica | null {
  const trimmed = linea.trim();
  if (!trimmed || trimmed.startsWith("#")) return null;

  const parts = trimmed.split(/\s+/);
  const cmd = parts[0]?.toLowerCase();

  if (cmd === "click") {
    const selectorOrCoord = parts[1] || "";
    if (selectorOrCoord.includes(",")) {
      const [xStr, yStr] = selectorOrCoord.split(",");
      return { tipo: "click", x: Number(xStr), y: Number(yStr), etiqueta: parts.slice(2).join(" ") };
    }
    return { tipo: "click", selector: selectorOrCoord, etiqueta: parts.slice(2).join(" ") };
  }

  if (cmd === "type") {
    const texto = parts.slice(1).join(" ");
    return { tipo: "type", texto };
  }

  if (cmd === "press") {
    return { tipo: "press", tecla: parts[1] || "" };
  }

  if (cmd === "scroll") {
    return { tipo: "scroll", dx: Number(parts[1] || 0), dy: Number(parts[2] || 0) };
  }

  if (cmd === "open") {
    return { tipo: "open", url: parts[1] || "" };
  }

  if (cmd === "say") {
    return { tipo: "say", texto: parts.slice(1).join(" ") };
  }

  if (cmd === "done") {
    return { tipo: "done" };
  }

  return null;
}

/**
 * Comprueba si la orden es riesgosa y requiere confirmación.
 */
export function esOrdenRiesgosa(accion: AccionGramatica): boolean {
  if (accion.tipo === "open") return true;
  if (accion.tipo === "type" && (accion.texto.toLowerCase().includes("password") || accion.texto.toLowerCase().includes("clave"))) {
    return true;
  }
  return false;
}

/**
 * Ejecuta una acción de gramática según el destino configurado, con dobles inyectables.
 */
export async function ejecutarOrdenControl(
  accion: AccionGramatica,
  opciones: OpcionEjecutor,
  deps?: {
    domHandler?: (a: AccionGramatica) => Promise<boolean>;
    nativoHandler?: (a: AccionGramatica) => Promise<boolean>;
    remotoHandler?: (a: AccionGramatica, deviceId?: string) => Promise<boolean>;
  }
): Promise<ResultadoEjecucion> {
  const riesgosa = esOrdenRiesgosa(accion);
  if (riesgosa && opciones.modo === "conducir" && opciones.nivel !== "aplicar") {
    return {
      ok: false,
      accion,
      destino: opciones.destino,
      mensaje: "Acción riesgosa requiere confirmación",
      requiereConfirmacion: true,
    };
  }

  if (opciones.modo === "ensayo" || opciones.modo === "guia") {
    return {
      ok: true,
      accion,
      destino: opciones.destino,
      mensaje: `Modo ${opciones.modo}: simulado con éxito`,
    };
  }

  try {
    if (opciones.destino === "dom") {
      if (deps?.domHandler) {
        const ok = await deps.domHandler(accion);
        return { ok, accion, destino: "dom" };
      }
      return { ok: true, accion, destino: "dom" };
    }

    if (opciones.destino === "nativo") {
      if (deps?.nativoHandler) {
        const ok = await deps.nativoHandler(accion);
        return { ok, accion, destino: "nativo" };
      }
      return { ok: true, accion, destino: "nativo", mensaje: "capacidad no disponible" };
    }

    if (opciones.destino === "remoto") {
      if (deps?.remotoHandler) {
        const ok = await deps.remotoHandler(accion, opciones.deviceId);
        return { ok, accion, destino: "remoto" };
      }
      return { ok: true, accion, destino: "remoto" };
    }

    return { ok: false, accion, destino: opciones.destino, mensaje: "destino desconocido" };
  } catch (err) {
    return { ok: false, accion, destino: opciones.destino, mensaje: String(err) };
  }
}
