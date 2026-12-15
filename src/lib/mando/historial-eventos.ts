export interface FichaParte {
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
}

export interface IndiceHistorial {
  reglas: number;
  partes: FichaParte[];
}

export function resumirHistorial(indice: unknown, ahora: number): { 
  partes: number; 
  eventos: number; 
  bytes: number; 
  desde: string | null; 
  hasta: string | null; 
  ultimaPasada: string | null; 
  texto: string; 
  avisos: string[] 
} {
  const ind = (indice && typeof indice === 'object' && 'partes' in indice && Array.isArray(indice.partes)) 
    ? (indice as IndiceHistorial) 
    : { partes: [] as FichaParte[] };

  let totalEventos = 0;
  let totalBytes = 0;
  let minDesde: string | null = null;
  let maxHasta: string | null = null;
  let ultimaCreada: string | null = null;

  for (const p of ind.partes) {
    totalEventos += Number(p.conservadas || 0);
    totalBytes += Number(p.bytes || 0);
    if (p.desde && (!minDesde || p.desde < minDesde)) minDesde = p.desde;
    if (p.hasta && (!maxHasta || p.hasta > maxHasta)) maxHasta = p.hasta;
    if (p.creada && (!ultimaCreada || p.creada > ultimaCreada)) ultimaCreada = p.creada;
  }

  const partesCount = ind.partes.length;
  const avisos: string[] = [];

  if (partesCount > 400) {
    avisos.push("Hay muchas partes; conviene podar las antiguas, con tu permiso.");
  }

  if (ultimaCreada) {
    const hace = ahora - new Date(ultimaCreada).getTime();
    if (hace > 48 * 3600 * 1000) {
      avisos.push("La última pasada del historial fue hace más de 2 días.");
    }
  }

  const formatoBytes = (b: number) => {
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1).replace('.', ',')} KB`;
    return `${(b / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
  };

  const texto = partesCount > 0 
    ? `Historial con ${partesCount} partes, ${totalEventos} eventos (${formatoBytes(totalBytes)}).`
    : "Aún no hay historial guardado.";

  return {
    partes: partesCount,
    eventos: totalEventos,
    bytes: totalBytes,
    desde: minDesde,
    hasta: maxHasta,
    ultimaPasada: ultimaCreada,
    texto,
    avisos
  };
}
