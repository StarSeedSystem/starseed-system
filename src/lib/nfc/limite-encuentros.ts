export const VENTANA_MS = 60_000;
export const MAX_POR_MINUTO = 6;
export const MAX_POR_NEURONA_POR_MINUTO = 2;

export interface EstadoLimite {
  global: number[];
  porNeurona: Record<string, number[]>;
}

export function estadoLimiteVacio(): EstadoLimite {
  return Object.freeze({ global: [], porNeurona: {} });
}

function marcaVivas(e: EstadoLimite, ahora: number): number[] {
  return e.global.filter((m) => ahora - m < VENTANA_MS);
}

function congelarEstado(e: EstadoLimite): EstadoLimite {
  return Object.freeze({
    global: Object.freeze([...e.global]),
    porNeurona: Object.freeze(
      Object.fromEntries(Object.keys(e.porNeurona).map((k) => [k, Object.freeze([...e.porNeurona[k]])]))
    ),
  });
}

export function evaluarEncuentro(
  e: EstadoLimite,
  neuronaId: string,
  ahora: number
): {
  permitido: boolean;
  motivo?: "global" | "neurona";
  reintentarEnMs?: number;
  estado: EstadoLimite;
} {
  const globalesVivas = marcaVivas(e, ahora);
  const porNeuronaVivas = (e.porNeurona[neuronaId] || []).filter((m) => ahora - m < VENTANA_MS);

  if (neuronaId === "" || neuronaId === undefined) {
    return { permitido: false, motivo: "neurona", estado: estadoLimiteVacio() };
  }

  const cupoNeurona = porNeuronaVivas.length + 1;

  if (cupoNeurona > MAX_POR_NEURONA_POR_MINUTO) {
    if (porNeuronaVivas.length > 0) {
      const ultimo = porNeuronaVivas[porNeuronaVivas.length - 1];
      const msHastaProxima = VENTANA_MS - (ahora - ultimo);
      const nuevoEstado: EstadoLimite = {
        global: [...globalesVivas],
        porNeurona: { ...e.porNeurona },
      };
      return {
        permitido: false,
        motivo: "neurona",
        reintentarEnMs: Math.max(1, msHastaProxima),
        estado: congelarEstado(nuevoEstado),
      };
    }
  }

  if (globalesVivas.length >= MAX_POR_MINUTO) {
    if (globalesVivas.length > 0) {
      const ultimo = globalesVivas[globalesVivas.length - 1];
      const msHastaProxima = VENTANA_MS - (ahora - ultimo);
      const nuevoEstado: EstadoLimite = {
        global: [...globalesVivas],
        porNeurona: { ...e.porNeurona },
      };
      return {
        permitido: false,
        motivo: "global",
        reintentarEnMs: Math.max(1, msHastaProxima),
        estado: congelarEstado(nuevoEstado),
      };
    }
  }

  const nuevoEstado: EstadoLimite = {
    global: [...globalesVivas, ahora],
    porNeurona: {
      ...e.porNeurona,
      [neuronaId]: [...porNeuronaVivas, ahora],
    },
  };

  return { permitido: true, estado: congelarEstado(nuevoEstado) };
}

export function textoLimite(
  motivo: "global" | "neurona",
  reintentarEnMs: number
): string {
  const segundos = Math.ceil(reintentarEnMs / 1000);
  return `Demasiados encuentros seguidos; espera ${segundos} s.`;
}

export function depurarLimite(e: EstadoLimite, ahora: number): EstadoLimite {
  const globalesVivas = e.global.filter((m) => ahora - m < VENTANA_MS);

  let porNeuronaFiltrado: Record<string, number[]> = {};
  const keys = Object.keys(e.porNeurona).filter((k) => e.porNeurona[k].some((m) => ahora - m < VENTANA_MS));

  for (const k of keys) {
    porNeuronaFiltrado[k] = e.porNeurona[k].filter((m) => ahora - m < VENTANA_MS);
  }

  if (Object.keys(porNeuronaFiltrado).length > 200) {
    const ordenados = Object.entries(porNeuronaFiltrado)
      .sort((a, b) =>
        Math.max(...b[1]) - Math.max(...a[1])
      )
      .slice(0, 200);
    porNeuronaFiltrado = Object.fromEntries(ordenados);
  }

  return { global: globalesVivas, porNeurona: porNeuronaFiltrado };
}
