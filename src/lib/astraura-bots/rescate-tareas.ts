export type TipoAccionRescate = AccionRescate["accion"];
export interface TareaRescate {
  id: string;
  estado: "en-cola" | "en-arranque" | "en-curso" | "hecha" | "fallida";
  desde: number;
  intentos: number;
}

export interface AccionRescate {
  id: string;
  accion: "fallir-sin-reintento" | "recoger";
}

export interface TareaResultado {
  id: string;
  estado: "en-cola" | "en-arranque" | "en-curso" | "hecha" | "fallida";
  desde: number;
  intentos: number;
  motivo?: "arranque-atascado" | "sin-intentos";
}

export function clasificarAtascadas(
  tareas: TareaRescate[],
  ahora: number,
): AccionRescate[] {
  const resultado: AccionRescate[] = [];

  for (const tarea of tareas) {
    if (tarea.estado === "en-arranque" && ahora - tarea.desde >= 10 * 60 * 1000) {
      resultado.push({ id: tarea.id, accion: "fallir-sin-reintento" });
    } else if (
      tarea.estado === "en-cola" &&
      ahora - tarea.desde >= 60 * 1000 &&
      !resultado.some((r) => r.id === tarea.id)
    ) {
      resultado.push({ id: tarea.id, accion: "recoger" });
    }
  }

  return resultado;
}

export function aplicarRescate(
  tareas: TareaRescate[],
  acciones: AccionRescate[],
  ahora: number,
): TareaResultado[] {
  const resultado: TareaResultado[] = [];

  const accionesMap = new Map(
    acciones.map((a) => [a.id, a]),
  );

  for (const tarea of tareas) {
    const accion = accionesMap.get(tarea.id);

    if (!accion) {
      resultado.push({
        id: tarea.id,
        estado: tarea.estado,
        desde: tarea.desde,
        intentos: tarea.intentos,
      });
      continue;
    }

    if (tarea.estado === "hecha") {
      resultado.push({
        id: tarea.id,
        estado: "hecha",
        desde: tarea.desde,
        intentos: tarea.intentos,
      });
      continue;
    }

    if (accion.accion === "fallir-sin-reintento" && tarea.estado === "en-arranque") {
      resultado.push({
        id: tarea.id,
        estado: "fallida",
        desde: tarea.desde,
        intentos: tarea.intentos,
        motivo: "arranque-atascado",
      });
      continue;
    }

    if (accion.accion === "recoger" && tarea.estado === "en-cola") {
      if (tarea.intentos >= 3) {
        resultado.push({
          id: tarea.id,
          estado: "fallida",
          desde: ahora,
          intentos: tarea.intentos,
          motivo: "sin-intentos",
        });
      } else {
        const nuevosIntentos = tarea.intentos + 1;
        resultado.push({
          id: tarea.id,
          estado: "en-arranque",
          desde: ahora,
          intentos: nuevosIntentos,
        });
      }
      continue;
    }

    resultado.push({
      id: tarea.id,
      estado: tarea.estado,
      desde: tarea.desde,
      intentos: tarea.intentos,
    });
  }

  return resultado;
}