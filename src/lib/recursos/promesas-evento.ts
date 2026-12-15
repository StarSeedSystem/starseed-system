export interface Promesa {
  neuronaId: string;
  subidaKbps: number;
  hasta: number;
  fiable: number;
}

export function capacidadEfectiva(
  ps: readonly Promesa[],
  ahora: number,
): { totalKbps: number; promesasVigentes: number } {
  let totalKbps = 0;
  let promesasVigentes = 0;
  for (const p of ps) {
    if (p.hasta <= ahora) continue;
    const subida = p.subidaKbps;
    if (!Number.isFinite(subida) || subida <= 0) continue;
    const efectiva = Math.min(subida, 50_000) * p.fiable;
    totalKbps += efectiva;
    promesasVigentes += 1;
  }
  return { totalKbps, promesasVigentes };
}

export function oyentesCubiertos(
  totalKbps: number,
  bitrateKbps: number,
  margen = 0.7,
): number {
  if (bitrateKbps <= 0) return 0;
  const disponibles = totalKbps * margen;
  return Math.floor(disponibles / bitrateKbps);
}

export function veredictoEvento(
  ps: readonly Promesa[],
  ahora: number,
  esperados: number,
  bitrateKbps: number,
): { suficiente: boolean; cubiertos: number; faltan: number; mensaje: string } {
  const { totalKbps } = capacidadEfectiva(ps, ahora);
  const cubiertos = oyentesCubiertos(totalKbps, bitrateKbps);
  const suficiente = cubiertos >= esperados;
  const faltan = Math.max(0, esperados - cubiertos);
  const mensaje = suficiente
    ? "Alcanza."
    : `Alcanza para ${cubiertos} oyentes; faltan ${faltan}. Pide a más neuronas que prometan subida.`;
  return { suficiente, cubiertos, faltan, mensaje };
}

export function bitrateSugerido(
  ps: readonly Promesa[],
  ahora: number,
  esperados: number,
  opciones: number[] = [300, 800, 1500, 3000],
): number | null {
  const { totalKbps } = capacidadEfectiva(ps, ahora);
  for (let i = opciones.length - 1; i >= 0; i -= 1) {
    const bitrate = opciones[i];
    const cubiertos = oyentesCubiertos(totalKbps, bitrate);
    if (cubiertos >= esperados) return bitrate;
  }
  return null;
}

export function resumenPromesas(
  ps: readonly Promesa[],
  ahora: number,
): { neuronas: number; mayorKbps: number } {
  let neuronas = 0;
  let mayorKbps = 0;
  for (const p of ps) {
    if (p.hasta <= ahora) continue;
    const subida = p.subidaKbps;
    if (!Number.isFinite(subida) || subida <= 0) continue;
    neuronas += 1;
    if (subida > mayorKbps) mayorKbps = subida;
  }
  return { neuronas, mayorKbps };
}