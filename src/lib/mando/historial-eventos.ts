export interface IndiceHistorial {
  partes: Array<{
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
    leidas: number;
    telemetria: number;
    conservadas: number;
  }>;
}

function formatearBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function resumirHistorial(indice: unknown, ahora: number): {
  partes: number;
  eventos: number;
  bytes: number;
  desde: string | null;
  hasta: string | null;
  ultimaPasada: string | null;
  texto: string;
  avisos: string[];
} {
  if (!indice || typeof indice !== "object" || Array.isArray(indice)) {
    return {
      partes: 0,
      eventos: 0,
      bytes: 0,
      desde: null,
      hasta: null,
      ultimaPasada: null,
      texto: "Aún no hay historial guardado.",
      avisos: [],
    };
  }

  const partesArray = (indice as { partes?: unknown }).partes;
  const partes = Array.isArray(partesArray) ? partesArray : [];

  let totalEventos = 0;
  let totalBytes = 0;
  let desde: string | null = null;
  let hasta: string | null = null;
  let ultimaPasada: string | null = null;
  let ultimaPasadaTs = 0;

  for (const parte of partes) {
    if (!parte || typeof parte !== "object") continue;

    const p = parte as {
      leidas?: number;
      telemetria?: number;
      conservadas?: number;
      bytes?: number;
      desde?: string;
      hasta?: string;
      creada?: string;
    };

    totalEventos += (p.leidas ?? 0) + (p.telemetria ?? 0) + (p.conservadas ?? 0);
    totalBytes += Number(p.bytes) ?? 0;

    const parteDesde = p.desde as string | undefined;
    const parteHasta = p.hasta as string | undefined;
    const parteCreada = p.creada as string | undefined;

    if (parteDesde) {
      if (desde === null || parteDesde < desde) {
        desde = parteDesde;
      }
    }
    if (parteHasta) {
      if (hasta === null || parteHasta > hasta) {
        hasta = parteHasta;
      }
    }
    if (parteCreada) {
      const ts = Date.parse(parteCreada);
      if (!isNaN(ts) && ts > ultimaPasadaTs) {
        ultimaPasadaTs = ts;
        ultimaPasada = parteCreada;
      }
    }
  }

  const bytesFormateado = formatearBytes(totalBytes);

  if (partes.length === 0) {
    desde = null;
    hasta = null;
    ultimaPasada = null;
  }

  const avisos: string[] = [];

  if (partes.length > 400) {
    avisos.push("Hay muchas partes; conviene podar las antiguas, con tu permiso.");
  }

  if (ultimaPasadaTs > 0) {
    const diffHoras = (ahora - ultimaPasadaTs) / 3600000;
    if (diffHoras > 48) {
      avisos.push("La última pasada del historial fue hace más de 2 días.");
    }
  }

  const totalEventosCount = totalEventos;
  const textoSinHistorial = "Aún no hay historial guardado.";
  let texto: string;

  if (partes.length === 0) {
    texto = textoSinHistorial;
  } else {
    texto = `${partes.length} parte(s), ${totalEventosCount} evento(s), ${bytesFormateado}`;
  }

  return {
    partes: partes.length,
    eventos: totalEventosCount,
    bytes: totalBytes,
    desde,
    hasta,
    ultimaPasada,
    texto,
    avisos,
  };
}