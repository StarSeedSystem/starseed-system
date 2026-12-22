export interface Candidato {
  medio: "cable" | "lan" | "bluetooth" | "internet" | "rele";
  mbpsEfectivos: number;
  disponible: boolean;
  medido: boolean;
  costoDatos: boolean;
}

export interface Recomendacion {
  medio: Candidato["medio"];
  segundos: number;
  motivo: string;
  sugerirCable: boolean;
}

export function estimarSegundos(bytes: number, mbps: number): number {
  if (mbps <= 0) return Infinity;
  const segundos = (bytes * 8) / (mbps * 1e6);
  return Math.max(0.1, segundos);
}

const ORDEN_MEDIO: Array<Candidato["medio"]> = ["cable", "lan", "internet", "rele", "bluetooth"];

function formatearTiempo(segundos: number): string {
  if (segundos < 60) {
    return `~${Math.round(segundos)} s`;
  }
  const minutos = Math.round(segundos / 60);
  return `~${minutos} ${minutos === 1 ? "min" : "min"}`;
}

export function recomendarMedio(
  bytes: number,
  candidatos: readonly Candidato[],
  opciones?: { permitirDatosMoviles?: boolean }
): Recomendacion | null {
  const disponibles = candidatos.filter((c) => {
    if (!c.disponible) return false;
    if (c.costoDatos && !opciones?.permitirDatosMoviles) return false;
    return true;
  });

  if (disponibles.length === 0) return null;

  const conTiempo = disponibles.map((c) => {
    const segundos = estimarSegundos(bytes, c.mbpsEfectivos);
    return { ...c, segundos };
  });

  const ordenamiento = (a: (typeof conTiempo)[0], b: (typeof conTiempo)[0]): number => {
    if (a.segundos !== b.segundos) {
      return a.segundos - b.segundos;
    }
    if (a.medido !== b.medido) {
      return a.medido ? -1 : 1;
    }
    return ORDEN_MEDIO.indexOf(a.medio) - ORDEN_MEDIO.indexOf(b.medio);
  };

  const elegido = [...conTiempo].sort(ordenamiento)[0];
  const esCable = elegido.medio === "cable";
  const segundosConElegido = elegido.segundos;
  const segundosConCable =
    Math.min(...conTiempo.filter((c) => c.medio === "cable").map((c) => c.segundos)) || Infinity;
  const sugerirCable =
    !esCable && bytes >= 500 * 1024 * 1024 && segundosConElegido > 120;

  const motivoBase = esCable ? "cable" : elegido.medio;
  const textoMedio =
    motivoBase === "cable"
      ? "Por cable"
      : motivoBase === "lan"
        ? "Por la red local"
        : motivoBase === "internet"
          ? "Por internet"
          : motivoBase === "rele"
            ? "Por el relé"
            : "Por bluetooth";

  return {
    medio: elegido.medio,
    segundos: elegido.segundos,
    motivo: `${textoMedio}: ${formatearTiempo(elegido.segundos)}.`,
    sugerirCable,
  };
}

export function textoSugerirCable(r: Recomendacion): string | null {
  return r.sugerirCable
    ? "Conecta un cable USB o Ethernet entre ambos aparatos para ir más rápido."
    : null;
}