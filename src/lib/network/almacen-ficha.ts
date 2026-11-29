/**
 * almacen-ficha.ts — Almacén en la ficha de capacidades (ALM1118).
 * Añade libreMb, prestaMb y ámbitos a la ficha sin pasar de 200 bytes;
 * no incluye rutas, discos ni ids de dueño.
 */

export type AmbitoFicha = "propio" | "cuenta" | "publico";

export interface FichaAlmacenBase { nodoId: string; medio: string; }

export interface FichaAlmacen extends FichaAlmacenBase {
  libreMb: number; prestaMb: number; ambitos: AmbitoFicha[];
}

export interface PoliticaAlmacen { permiteCuenta: boolean; permitePublico: boolean; }

const AMBITO_CODIGO: Record<AmbitoFicha, string> = { propio: "p", cuenta: "c", publico: "u" };
const FICHA_ALMACEN_MAX_BYTES = 200;

function bytesDe(s: string): number { return new TextEncoder().encode(s).length; }

/** Añade información de almacenamiento a la ficha base. Sin rutas, discos ni ids de dueño. */
export function almacenEnFicha(
  base: FichaAlmacenBase,
  opciones: { libreMb: number; prestaMb: number; ambitos?: AmbitoFicha[] }
): FichaAlmacen {
  return {
    ...base,
    libreMb: Math.max(0, Math.floor(opciones.libreMb)),
    prestaMb: Math.max(0, Math.floor(opciones.prestaMb)),
    ambitos: opciones.ambitos ?? ["propio"],
  };
}

/** Serializa la ficha de almacenamiento a una línea compacta ASCII ≤ 200 bytes. */
export function fichaAlmacenCompacta(f: FichaAlmacen): string {
  const ambitosCod = f.ambitos.map((a) => AMBITO_CODIGO[a]).join("");
  const base = ["v1", f.nodoId.slice(0, 8), f.medio.slice(0, 3), `l${Math.round(f.libreMb)}`, `p${Math.round(f.prestaMb)}`, `a${ambitosCod}`].join("|");
  if (bytesDe(base) <= FICHA_ALMACEN_MAX_BYTES) return base;
  let ambitosRecortados = [...f.ambitos];
  while (ambitosRecortados.length > 0) {
    const ambitosCodRecortado = ambitosRecortados.map((a) => AMBITO_CODIGO[a]).join("");
    const intento = ["v1", f.nodoId.slice(0, 8), f.medio.slice(0, 3), `l${Math.round(f.libreMb)}`, `p${Math.round(f.prestaMb)}`, `a${ambitosCodRecortado}`].join("|");
    if (bytesDe(intento) <= FICHA_ALMACEN_MAX_BYTES) return intento;
    ambitosRecortados.pop();
  }
  return ["v1", f.nodoId.slice(0, 8), f.medio.slice(0, 3), `l${Math.round(f.libreMb)}`, `p${Math.round(f.prestaMb)}`, "a"].join("|");
}

/** Cruza consentimiento del dueño, ámbito pedido y política. Devuelve ámbitos permitidos. */
export function ambitosPermitidos(
  consentimiento: AmbitoFicha[],
  pedido: AmbitoFicha,
  politica: PoliticaAlmacen
): AmbitoFicha[] {
  if (!consentimiento.includes(pedido)) return [];
  if (pedido === "propio") return ["propio"];
  const permitidos: AmbitoFicha[] = [];
  if (pedido === "cuenta" && politica.permiteCuenta) permitidos.push("cuenta");
  if (pedido === "publico" && politica.permitePublico) permitidos.push("publico");
  return permitidos;
}