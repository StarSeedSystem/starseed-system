import type { ArchivoDirectivas, DirectivaCapa } from "./directivas";

export const DIRECTIVAS_KEY = "starseed.capas.directivas.v1";

export const DIRECTIVAS_EVENT = "starseed:capas-directivas";

export const CLAVE_DIRECTIVAS = DIRECTIVAS_KEY;
export const EVENTO_DIRECTIVAS = DIRECTIVAS_EVENT;

export type MapaDirectivas = Record<string, ArchivoDirectivas>;

export type RegistroDirectivas = MapaDirectivas;

const ESTADOS = ["activa", "propuesta", "anterior", "retirada"] as const;

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function normalizarDirectiva(v: unknown): DirectivaCapa | null {
  if (!esObjeto(v)) return null;
  const num = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? x : 0);
  if (
    typeof v.version !== "number" || !Number.isFinite(v.version) ||
    typeof v.texto !== "string" || typeof v.fecha !== "string" || typeof v.origen !== "string" ||
    !ESTADOS.includes(v.estado as (typeof ESTADOS)[number])
  ) return null;
  const d: DirectivaCapa = {
    capa: typeof v.capa === "string" ? v.capa : "",
    version: v.version,
    texto: v.texto,
    sha256: typeof v.sha256 === "string" ? v.sha256 : "",
    acierto: num(v.acierto),
    base: num(v.base),
    n: num(v.n),
    fecha: v.fecha,
    origen: v.origen,
    estado: v.estado as DirectivaCapa["estado"],
  };
  if (typeof v.motivo === "string") d.motivo = v.motivo;
  return d;
}

export function normalizarArchivoDirectivas(valor: unknown): ArchivoDirectivas | null {
  if (!esObjeto(valor) || valor.v !== 1 || typeof valor.capa !== "string" || !valor.capa) return null;
  const historial = (Array.isArray(valor.historial) ? valor.historial : [])
    .map(normalizarDirectiva)
    .filter((d): d is DirectivaCapa => d !== null);
  return {
    v: 1, capa: valor.capa, historial,
    activa: typeof valor.activa === "number" && Number.isFinite(valor.activa) ? valor.activa : null,
  };
}

export function normalizarRegistroDirectivas(valor: unknown): MapaDirectivas {
  if (!esObjeto(valor)) return {};
  const registro: MapaDirectivas = {};
  for (const [capa, archivo] of Object.entries(valor)) {
    const saneado = normalizarArchivoDirectivas(archivo);
    if (saneado) registro[capa] = saneado;
  }
  return registro;
}

const conAlmacen = <T>(si: (ls: Storage) => T, sino: T): T => {
  try {
    return typeof window !== "undefined" && window.localStorage
      ? si(window.localStorage)
      : sino;
  } catch {
    return sino;
  }
};

const mapaCompleto = (): MapaDirectivas =>
  conAlmacen((ls) => {
    const mapa: MapaDirectivas = {};
    try {
      const raw = ls.getItem(DIRECTIVAS_KEY);
      if (!raw) return mapa;
      const parsed: unknown = JSON.parse(raw);
      return normalizarRegistroDirectivas(parsed);
    } catch {
    }
    return mapa;
  }, {});

export function leerDirectivas(): MapaDirectivas;
export function leerDirectivas(capa: string): ArchivoDirectivas | null;
export function leerDirectivas(capa?: string): MapaDirectivas | ArchivoDirectivas | null {
  const mapa = mapaCompleto();
  return capa === undefined ? mapa : mapa[capa] ?? null;
}

export function debeGuardarDirectivas(
  actual: ArchivoDirectivas | undefined,
  nuevo: ArchivoDirectivas | null,
): boolean {
  if (!nuevo) return false;
  if (!actual) return true;
  const activaMasNueva =
    nuevo.activa !== null && (actual.activa === null || nuevo.activa > actual.activa);
  return activaMasNueva || JSON.stringify(actual.historial) !== JSON.stringify(nuevo.historial);
}

export const debeGuardarDirectiva = debeGuardarDirectivas;

export async function guardarDirectivas(
  capa: string,
  archivo: ArchivoDirectivas,
): Promise<boolean> {
  try {
    if (typeof window === "undefined" || !capa) return false;
    const registro = leerDirectivas();
    const saneado = normalizarArchivoDirectivas(archivo);
    if (!saneado || !debeGuardarDirectivas(registro[capa], saneado)) return false;
    registro[capa] = saneado;
    window.localStorage.setItem(DIRECTIVAS_KEY, JSON.stringify(registro));
    window.dispatchEvent(new Event(DIRECTIVAS_EVENT));
    return true;
  } catch {
    return false;
  }
}

export function directivaActiva(capa: string): DirectivaCapa | undefined {
  const archivo = leerDirectivas(capa);
  if (!archivo || archivo.activa === null) return undefined;
  return archivo.historial.find(
    (d) => d.version === archivo.activa && d.estado === "activa",
  );
}