/** Historial resumido de la bitácora de eventos (HIS1214A).
 * ──────────────────────────────────────────────────────────────────────
 * QUÉ: resume el índice generado por scripts/puente/historial_eventos.py
 * en un texto consultable sin leer los archivos crudos.
 *
 * POR QUÉ: Maggasukha (2026-12-15): nada en src/ muestra el historial en Génesis;
 * se necesita un módulo puro que lea el índice.json y entregue
 * partes, eventos, bytes, rango y avisos en español.
 *
 * Puro (sin `node:*`): se puede probar con un objeto JSON falso y vitest.
 */

export interface IndiceHistorial {
  partes: readonly {
    archivo: string;
    sha256: string;
    bytes: number;
    desde: string | null;
    hasta: string | null;
    id_min: number | null;
    id_max: number | null;
    origen: string;
    creada: string;
    subida: boolean;
    reglas: number;
    conservadas: number;
    leidas: number;
    telemetria: number;
  }[];
}

export interface ResumenHistorial {
  partes: number;
  eventos: number;
  bytes: number;
  desde: string | null;
  hasta: string | null;
  ultimaPasada: string | null;
  texto: string;
  avisos: string[];
}

export function resumirHistorial(
  indice: unknown,
  ahora: number
): ResumenHistorial {
  const resultadoVacio: ResumenHistorial = {
    partes: 0,
    eventos: 0,
    bytes: 0,
    desde: null,
    hasta: null,
    ultimaPasada: null,
    texto: "Aún no hay historial guardado.",
    avisos: [],
  };

  if (indice == null || typeof indice !== "object") {
    return resultadoVacio;
  }

  const ind = indice as { partes: unknown };
  const partesArray =
    Array.isArray(ind.partes) ? ind.partes : (typeof ind === "object" && ind.partes
      ? [ind.partes]
      : []);

  if (partesArray.length === 0) {
    return {
      ...resultadoVacio,
      texto: "Aún no hay historial guardado.",
      avisos: [],
    };
  }

  const numPartes = partesArray.length;
  let totalEventos = 0;
  let totalBytes = 0;
  let desde: string | null = null;
  let hasta: string | null = null;
  let ultimaPasadaDate: Date | null = null;

  for (const parte of partesArray) {
    if (parte == null || typeof parte !== "object") continue;

    const p = parte as {
      conservadas?: unknown;
      bytes?: unknown;
      desde?: unknown;
      hasta?: unknown;
      creada?: unknown;
    };

    const conservadas = Number(p.conservadas ?? 0);
    const bytesVal = Number(p.bytes ?? 0);
    totalEventos += conservadas;
    totalBytes += bytesVal;

    const desdeStr = p.desde as string | null;
    const hastaStr = p.hasta as string | null;
    const creadaStr = p.creada as string | null;

    if (desdeStr != null) {
      const d = new Date(desdeStr);
      if (!isNaN(d.getTime())) {
        if (desde === null || desdeStr < String(desde)) {
          desde = desdeStr;
        }
      }
    }
    if (hastaStr != null) {
      const d = new Date(hastaStr);
      if (!isNaN(d.getTime())) {
        if (hasta === null || String(hastaStr) > String(hasta ?? "")) {
          hasta = hastaStr;
        }
      }
    }
    if (creadaStr != null) {
      const d = new Date(creadaStr);
      if (!isNaN(d.getTime())) {
        if (!ultimaPasadaDate || d > ultimaPasadaDate) {
          ultimaPasadaDate = d;
        }
      }
    }
  }

  const bytesFormateado = formatearBytes(totalBytes);

  const avisos: string[] = [];
  if (numPartes > 400) {
    avisos.push("Hay muchas partes; conviene podar las antiguas, con tu permiso.");
  }
  if (ultimaPasadaDate != null) {
    const diffHoras = (ahora - ultimaPasadaDate.getTime()) / 3600000;
    if (diffHoras > 48) {
      avisos.push("La última pasada del historial fue hace más de 2 días.");
    }
  }

  const ultimaPasadaStr =
    ultimaPasadaDate != null
      ? `${ultimaPasadaDate.getFullYear()}-${String(ultimaPasadaDate.getMonth() + 1).padStart(2, "0")}-${String(ultimaPasadaDate.getDate()).padStart(2, "0")}`
      : null;

  const texto = `${numPartes} partes · ${bytesFormateado} · ${totalEventos} eventos`;

  return {
    partes: numPartes,
    eventos: totalEventos,
    bytes: totalBytes,
    desde,
    hasta,
    ultimaPasada: ultimaPasadaStr,
    texto,
    avisos,
  };
}

function formatearBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(1).replace(".", ",")} KB`;
  }
  const mb = kb / 1024;
  return `${mb.toFixed(1).replace(".", ",")} MB`;
}