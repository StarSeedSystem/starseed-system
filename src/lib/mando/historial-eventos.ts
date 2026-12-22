export interface ParteHistorial {
  archivo: string;
  sha256: string;
  bytes: number;
  desde: string;
  hasta: string;
  id_min: number;
  id_max: number;
  origen: string;
  creada: string;
  subida: boolean;
  leidas: number;
  telemetria: number;
  conservadas: number;
}

export interface IndiceHistorial {
  reglas: number;
  partes: ParteHistorial[];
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

function formatearBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace(".", ",")} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1).replace(".", ",")} GB`;
}

function aNumeroSeguro(valor: unknown): number {
  if (typeof valor === "number" && Number.isFinite(valor)) return valor;
  if (typeof valor === "string") {
    const n = Number(valor);
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

export function resumirHistorial(indice: unknown, ahora: number): ResumenHistorial {
  const vacio: ResumenHistorial = {
    partes: 0,
    eventos: 0,
    bytes: 0,
    desde: null,
    hasta: null,
    ultimaPasada: null,
    texto: "Aún no hay historial guardado.",
    avisos: [],
  };

  if (!indice || typeof indice !== "object") return vacio;
  const idx = indice as Record<string, unknown>;
  if (!Array.isArray(idx.partes) || idx.partes.length === 0) return vacio;

  let totalBytes = 0;
  let totalEventos = 0;
  let desde: string | null = null;
  let hasta: string | null = null;
  let ultimaCreada: string | null = null;

  for (const parte of idx.partes) {
    if (!parte || typeof parte !== "object") continue;
    const p = parte as Record<string, unknown>;

    totalBytes += aNumeroSeguro(p.bytes);
    totalEventos += aNumeroSeguro(p.conservadas);

    const d = p.desde as string | undefined;
    const h = p.hasta as string | undefined;
    const c = p.creada as string | undefined;

    if (d && (desde === null || d < desde)) desde = d;
    if (h && (hasta === null || h > hasta)) hasta = h;
    if (c && (ultimaCreada === null || c > ultimaCreada)) ultimaCreada = c;
  }

  const partes = idx.partes.length;
  const texto = `${partes} parte${partes !== 1 ? "s" : ""}, ${totalEventos} evento${totalEventos !== 1 ? "s" : ""}, ${formatearBytes(totalBytes)}`;

  const avisos: string[] = [];
  if (partes > 400) {
    avisos.push("Hay muchas partes; conviene podar las antiguas, con tu permiso.");
  }
  if (ultimaCreada) {
    const diffHoras = (ahora - new Date(ultimaCreada).getTime()) / (1000 * 60 * 60);
    if (diffHoras > 48) {
      avisos.push("La última pasada del historial fue hace más de 2 días.");
    }
  }

  return {
    partes,
    eventos: totalEventos,
    bytes: totalBytes,
    desde,
    hasta,
    ultimaPasada: ultimaCreada,
    texto,
    avisos,
  };
}