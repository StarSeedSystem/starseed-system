// Índice de la capa personal «Producción StarSeed» resuelto local-primero
// (PRO1130E-d3). La neurona del dueño publica `capa.json` por la malla; si no
// responde, la Biblioteca solo puede ofrecer los enlaces de Drive. El resumen
// que sale de aquí no lleva rutas, hashes ni propietario: nada privado.

import {
  CATEGORIAS,
  ETAPAS,
  type CapaJson,
  type CasoIndice,
  type CategoriaProduccion,
  type EtapaProduccion,
  type EstadoProduccion,
  type FaseProduccion,
} from "./tipos";

export type OrigenIndice = "neurona" | "drive";

export type EnlacesCaso = {
  drive?: string;
  ficha?: string;
  guion?: string;
};

/** Un caso ya limpio: lo único que la Biblioteca puede mostrar. */
export type ResumenCaso = {
  id: string;
  nombre: string;
  categoria: CategoriaProduccion;
  etapaActual: EtapaProduccion | null;
  estado: EstadoProduccion;
  fase: FaseProduccion;
  hay: boolean;
  avance: number;
  falta: string[];
  enlaces: EnlacesCaso;
};

export type IndiceCapa = {
  origen: OrigenIndice;
  casos: ResumenCaso[];
  porCategoria: Record<CategoriaProduccion, ResumenCaso[]>;
  actualizado: string | null;
  enlacesDrive: Partial<Record<CategoriaProduccion, string>>;
  aviso: string | null;
};

export type FuentesIndice = {
  leerNeurona: () => Promise<CapaJson | null>;
  enlacesDrive?: Partial<Record<CategoriaProduccion, string>>;
  ahora?: () => Date;
};

export const AVISO_SIN_NEURONA =
  "La neurona no responde; se muestran solo los enlaces de Drive.";

export function etapaActual(caso: Pick<CasoIndice, "etapas">): EtapaProduccion | null {
  const validas = etapasValidas(caso.etapas);
  return validas.length > 0 ? validas[validas.length - 1] : null;
}

export function avance(caso: Pick<CasoIndice, "etapas">): number {
  const total = etapasValidas(caso.etapas).length / ETAPAS.length;
  return total > 1 ? 1 : total;
}

export function limpiarCaso(caso: CasoIndice): ResumenCaso {
  const etapa = etapaActual(caso);
  return {
    id: caso.id,
    nombre: caso.nombre,
    categoria: categoriaValida(caso.categoria),
    etapaActual: etapa,
    estado: estadoValido(caso.estado),
    fase: faseValida(caso.fase),
    hay: caso.hay === true,
    avance: avance(caso),
    falta: textoLista(caso.falta),
    enlaces: {
      drive: texto(caso.driveLink),
      ficha: texto(caso.ficha),
      guion: texto(caso.guion),
    },
  };
}

export function agruparPorCategoria(
  casos: ResumenCaso[],
): Record<CategoriaProduccion, ResumenCaso[]> {
  const grupos = vacioPorCategoria();
  for (const caso of casos) grupos[caso.categoria].push(caso);
  return grupos;
}

export function vacioPorCategoria(): Record<CategoriaProduccion, ResumenCaso[]> {
  const grupos = {} as Record<CategoriaProduccion, ResumenCaso[]>;
  for (const categoria of CATEGORIAS) grupos[categoria] = [];
  return grupos;
}

export async function resolverIndiceCapa(fuentes: FuentesIndice): Promise<IndiceCapa> {
  const enlacesDrive = fuentes.enlacesDrive ?? {};
  let datos: CapaJson | null = null;
  try {
    datos = await fuentes.leerNeurona();
  } catch {
    datos = null;
  }

  const casos = normalizarCasos(datos?.casos);
  if (casos.length === 0) {
    return {
      origen: "drive",
      casos: [],
      porCategoria: vacioPorCategoria(),
      actualizado: null,
      enlacesDrive,
      aviso: AVISO_SIN_NEURONA,
    };
  }

  const resumenes = casos.map(limpiarCaso);
  return {
    origen: "neurona",
    casos: resumenes,
    porCategoria: agruparPorCategoria(resumenes),
    actualizado: texto(datos?.actualizado) ?? (fuentes.ahora?.() ?? new Date()).toISOString(),
    enlacesDrive,
    aviso: null,
  };
}

// ── Normalización tolerante de datos de la neurona ──────────────────────────

function normalizarCasos(crudos: unknown): CasoIndice[] {
  if (!Array.isArray(crudos)) return [];
  return crudos.filter(esCaso).map((crudo) => crudo as CasoIndice);
}

function esCaso(valor: unknown): boolean {
  if (!valor || typeof valor !== "object") return false;
  const fila = valor as Record<string, unknown>;
  return typeof fila.id === "string" && typeof fila.nombre === "string";
}

function etapasValidas(valor: unknown): EtapaProduccion[] {
  if (!Array.isArray(valor)) return [];
  return valor.filter((etapa): etapa is EtapaProduccion =>
    typeof etapa === "string" && (ETAPAS as string[]).includes(etapa),
  );
}

function categoriaValida(valor: unknown): CategoriaProduccion {
  return typeof valor === "string" && (CATEGORIAS as string[]).includes(valor)
    ? (valor as CategoriaProduccion)
    : "banco-ideas";
}

function estadoValido(valor: unknown): EstadoProduccion {
  return valor === "listo" || valor === "en-trabajo" || valor === "en-espera"
    || valor === "pausa" || valor === "descartado"
    ? valor
    : "en-espera";
}

function faseValida(valor: unknown): FaseProduccion {
  const numero = Number(valor);
  return numero === 0 || numero === 1 || numero === 2 || numero === 3
    || numero === 4 || numero === 5
    ? numero
    : 0;
}

function texto(valor: unknown): string | undefined {
  return typeof valor === "string" && valor.trim() !== "" ? valor : undefined;
}

function textoLista(valor: unknown): string[] {
  if (!Array.isArray(valor)) return [];
  return valor.filter((item): item is string => typeof item === "string");
}
