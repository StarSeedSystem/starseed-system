/**
 * Lista de neuronas a las que se puede llamar y el mejor medio para hacerlo (LLA1214B).
 * Módulo puro: no lee red ni estado global; el llamador construye la entrada.
 */

export interface NeuronaLlamable {
  id: string;
  nombre: string;
  enLinea: boolean;
  esEsteAparato: boolean;
  ultimaVez?: string;
  medios: { enlaceLocal: boolean; bluetooth: boolean; internet: boolean };
}

export interface FilaLlamable {
  id: string;
  nombre: string;
  puedeLlamar: boolean;
  motivo: string;
  mejorMedio: "enlace-local" | "bluetooth" | "internet" | null;
  tipos: ("audio" | "video" | "pantalla")[];
}

const colador = new Intl.Collator("es");

function mejorMedioDe(medios: NeuronaLlamable["medios"]): FilaLlamable["mejorMedio"] {
  if (medios.enlaceLocal) return "enlace-local";
  if (medios.bluetooth) return "bluetooth";
  if (medios.internet) return "internet";
  return null;
}

function tiposPara(mejor: FilaLlamable["mejorMedio"]): FilaLlamable["tipos"] {
  if (mejor === "bluetooth") return ["audio", "video"];
  if (mejor === "enlace-local" || mejor === "internet") return ["audio", "video", "pantalla"];
  return [];
}

function motivoDe(n: NeuronaLlamable, mejor: FilaLlamable["mejorMedio"]): string {
  if (mejor !== null && n.enLinea) return "";
  if (!n.enLinea) {
    const visto = n.ultimaVez?.trim();
    return visto ? `Desconectada · visto ${visto}` : "Desconectada";
  }
  return "Sin enlace con esa neurona";
}

export function filasLlamables(neuronas: readonly NeuronaLlamable[]): FilaLlamable[] {
  const filas: FilaLlamable[] = [];
  for (const n of neuronas) {
    if (n.esEsteAparato) continue;
    const mejor = mejorMedioDe(n.medios);
    const puedeLlamar = n.enLinea && mejor !== null;
    filas.push({
      id: n.id,
      nombre: n.nombre,
      puedeLlamar,
      motivo: puedeLlamar ? "" : motivoDe(n, mejor),
      mejorMedio: mejor,
      tipos: puedeLlamar ? tiposPara(mejor) : [],
    });
  }

  return filas.sort((a, b) => {
    if (a.puedeLlamar !== b.puedeLlamar) return a.puedeLlamar ? -1 : 1;
    return colador.compare(a.nombre, b.nombre);
  });
}
