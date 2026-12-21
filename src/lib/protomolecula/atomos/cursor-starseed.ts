/**
 * Protomolécula · Átomo «Cursor StarSeed» (CUR1221C). Abre los ajustes del cursor de la cuenta
 * (tamaño, aura, mirada, estados, parpadeo ocioso, agitar) como molécula, se transforman con los
 * controles de la Protomolécula (panel, voz, mandos, vínculos) y vuelven a la capa de la cuenta
 * de `starseed.cursor.ajustes.v1`. La molécula solo guarda valores; la vuelta pasa por
 * `sanearAjustes`, así que nada fuera de rango llega al cursor.
 */
import type { DefinicionAtomo, Parametro } from "@/lib/protomolecula/registro-atomos";
import type { EstadoValores, Molecula } from "@/lib/protomolecula/tipos";
import { acotar, claveDe, valorActual, valorPorDefecto } from "@/lib/protomolecula/parametros";
import { AJUSTES_CURSOR_FABRICA, AURAS_SUGERIDAS, TAMANO_MAX, TAMANO_MIN, type AjustesCursor } from "@/lib/desktop/cursor-ajustes";
import { sanearAjustes } from "@/lib/desktop/cursores/propios";

export const ID_HERRAMIENTA_CURSOR = "cursor-starseed";
export const ID_VISTA_CURSOR = "cursor-starseed";
export const TIPO_REFERENCIA_CURSOR = "cursor-starseed";
/** Una molécula por cuenta: estable, para que reabrirla no cree otra. */
export const ID_MOLECULA_CURSOR = "cursor-starseed-cuenta";

const F = AJUSTES_CURSOR_FABRICA;
const bool = (id: string, nombre: string, defecto: boolean, sinonimos: string[]): Parametro => ({ id, nombre, tipo: "booleano", defecto, sinonimos });

export const CURSOR_STARSEED: DefinicionAtomo = {
  herramientaId: ID_HERRAMIENTA_CURSOR,
  nombre: "Cursor StarSeed",
  categoria: "imagen",
  integracion: "libreria-js",
  control: "total",
  parametros: [
    { id: "tamano", nombre: "Tamaño del cursor", tipo: "entero", min: TAMANO_MIN, max: TAMANO_MAX, paso: 1, defecto: F.tamano, sinonimos: ["tamaño", "alto", "cursor"] },
    { id: "aura", nombre: "Color del aura", tipo: "opcion", opciones: [...AURAS_SUGERIDAS], defecto: F.aura, sinonimos: ["color", "aura", "brillo"] },
    bool("mirada", "El ojo mira hacia donde vas", F.mirada, ["mirada", "mirar", "iris"]),
    bool("estados", "Cambia con lo que hay debajo", F.estados, ["estados", "formas"]),
    bool("parpadeo-ocioso", "Parpadea en reposo", F.parpadeoOcioso, ["parpadeo", "parpadear"]),
    bool("agitar", "Agitar para encontrarlo", F.agitar, ["agitar", "sacudir", "encontrar"]),
  ],
  entradas: ["json"],
  salidas: ["json"],
  vista: { tipo: "componente", id: ID_VISTA_CURSOR },
  ficha: { licencia: "MIT" },
};

const parametro = (id: string): Parametro => {
  const p = CURSOR_STARSEED.parametros.find((q) => q.id === id);
  if (!p) throw new Error(`Parámetro desconocido del cursor: ${id}`);
  return p;
};

const CLAVES: ReadonlyArray<[string, keyof AjustesCursor]> = [
  ["tamano", "tamano"], ["aura", "aura"], ["mirada", "mirada"], ["estados", "estados"], ["parpadeo-ocioso", "parpadeoOcioso"], ["agitar", "agitar"],
];

/** Crea la molécula del cursor con los ajustes actuales de la cuenta. Pura. */
export function moleculaDesdeCursor(a: AjustesCursor, ahora: number): Molecula {
  const id = ID_MOLECULA_CURSOR;
  const atomoId = `${id}-atomo`;
  const capaId = `${id}-capa`;
  const valores: EstadoValores = {};
  for (const [param, campo] of CLAVES) valores[claveDe({ atomoId, parametroId: param })] = a[campo] as number | boolean | string;
  return {
    id,
    titulo: "Cursor StarSeed",
    ambito: "perfil",
    capas: [{
      id: capaId, tipo: "lienzo2d", titulo: "Cursor StarSeed", formato: "starseed-cursor+json",
      referencia: { tipo: TIPO_REFERENCIA_CURSOR, id: "cuenta", version: "1" },
      orden: 0, visible: true, bloqueada: false,
    }],
    atomos: [{ id: atomoId, herramientaId: ID_HERRAMIENTA_CURSOR, capaId, titulo: "Cursor StarSeed", ejecutaEn: "navegador", estado: "activo" }],
    valores,
    version: 1,
    creadaEn: ahora,
    actualizadaEn: ahora,
  };
}

/** Los ajustes que salen de unos valores (de la molécula o del panel de la vista). */
export function ajustesDeValores(estado: Record<string, unknown> | undefined, atomoId: string): Partial<AjustesCursor> {
  const crudo: Record<string, unknown> = {};
  for (const [param, campo] of CLAVES) {
    const p = parametro(param);
    const v = estado?.[claveDe({ atomoId, parametroId: param })] ?? estado?.[param];
    const actual = v === undefined ? valorActual({}, { atomoId, parametroId: param }, p) : v;
    crudo[campo] = typeof actual === "number" ? acotar(p, actual).valor : actual ?? valorPorDefecto(p);
  }
  return sanearAjustes(crudo);
}

/** Vuelta: los ajustes de la cuenta que pide la molécula, o `null` si la molécula es ajena. */
export function ajustesDesdeMolecula(m: Pick<Molecula, "atomos" | "valores" | "capas">): Partial<AjustesCursor> | null {
  const atomo = m.atomos.find((x) => x.herramientaId === ID_HERRAMIENTA_CURSOR);
  const capa = m.capas.find((c) => c.referencia?.tipo === TIPO_REFERENCIA_CURSOR);
  if (!atomo || !capa) return null;
  return ajustesDeValores(m.valores, atomo.id);
}
