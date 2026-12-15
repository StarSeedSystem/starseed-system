export const CLAVE_LIMITE_ENCUENTROS = "starseed.nfc.limite.v1" as const;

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
    global: [...e.global],
    porNeurona: Object.fromEntries(Object.keys(e.porNeurona).map((k) => [k, [...e.porNeurona[k]]])),
  }) as unknown as EstadoLimite;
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

const listaMarca = (x: unknown): number[] => (Array.isArray(x) ? (x as number[]).filter((m) => typeof m === "number") : []);

export function parsearEstadoLimite(raw: string | null): EstadoLimite {
  try {
    const x: unknown = JSON.parse(raw ?? "{}");
    if (!x || typeof x !== "object" || Array.isArray(x)) return estadoLimiteVacio();
    const o = x as { global?: unknown; porNeurona?: unknown };
    const global = listaMarca(o.global);
    const porNeurona: Record<string, number[]> = {};
    if (o.porNeurona && typeof o.porNeurona === "object" && !Array.isArray(o.porNeurona)) {
      for (const [k, v] of Object.entries(o.porNeurona)) {
        if (typeof k === "string") {
          porNeurona[k] = listaMarca(v);
        }
      }
    }
    return { global: Object.freeze(global) as unknown as number[], porNeurona: Object.freeze(porNeurona) as unknown as Record<string, number[]> } as EstadoLimite;
  } catch {
    return estadoLimiteVacio();
  }
}
