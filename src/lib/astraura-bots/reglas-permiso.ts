/**
 * Reglas de permiso en tres niveles (BOT1214A · BKL1214).
 * Módulo PURO: sin red, sin disco, sin reloj.
 *
 * Niveles de especificidad (el más específico gana):
 * 1. herramienta → 2. conector → 3. categoría
 * En el mismo nivel, 'denegar' gana a 'permitir'.
 * Sin regla → 'preguntar'.
 * Acción crítica (critica: true) → siempre 'preguntar'.
 * Tope: 200 reglas por cuenta.
 */

export type NivelRegla = "herramienta" | "conector" | "categoria";
export type TipoRegla = "permitir" | "denegar";
export type Resolucion = "permitir" | "denegar" | "preguntar";

export interface Regla {
  cuenta: string;
  bot: string;
  tipo: TipoRegla;
  nivel: NivelRegla;
  objetivo: string;
}

export interface ContextoResolucion {
  cuenta: string;
  bot: string;
  herramienta?: string;
  conector?: string;
  categoria?: string;
  critica?: boolean;
}

const NIVEL_ORDEN: Record<NivelRegla, number> = {
  herramienta: 3,
  conector: 2,
  categoria: 1,
};

function coincide(regla: Regla, ctx: ContextoResolucion): boolean {
  if (regla.cuenta !== ctx.cuenta || regla.bot !== ctx.bot) return false;
  switch (regla.nivel) {
    case "herramienta":
      return ctx.herramienta === regla.objetivo;
    case "conector":
      return ctx.conector === regla.objetivo;
    case "categoria":
      return ctx.categoria === regla.objetivo;
  }
}

export function resolverRegla(reglas: readonly Regla[], ctx: ContextoResolucion): Resolucion {
  if (ctx.critica) return "preguntar";

  const aplicables = reglas.filter((r) => coincide(r, ctx));
  if (aplicables.length === 0) return "preguntar";

  aplicables.sort((a, b) => NIVEL_ORDEN[b.nivel] - NIVEL_ORDEN[a.nivel]);

  const maxNivel = NIVEL_ORDEN[aplicables[0].nivel];
  const delMaxNivel = aplicables.filter((r) => NIVEL_ORDEN[r.nivel] === maxNivel);

  const denegar = delMaxNivel.some((r) => r.tipo === "denegar");
  if (denegar) return "denegar";

  const permitir = delMaxNivel.some((r) => r.tipo === "permitir");
  if (permitir) return "permitir";

  return "preguntar";
}

function claveRegla(r: Regla): string {
  return `${r.cuenta}|${r.bot}|${r.nivel}|${r.objetivo}`;
}

function contarPorCuenta(reglas: readonly Regla[], cuenta: string): number {
  return reglas.filter((r) => r.cuenta === cuenta).length;
}

export function agregarRegla(reglas: readonly Regla[], nueva: Regla): Regla[] {
  const clave = claveRegla(nueva);
  const existe = reglas.some((r) => claveRegla(r) === clave);
  if (existe) return [...reglas];

  const cuentaCount = contarPorCuenta(reglas, nueva.cuenta);
  if (cuentaCount >= 200) return [...reglas];

  return [...reglas, nueva];
}

export function quitarRegla(reglas: readonly Regla[], objetivo: Regla): Regla[] {
  const clave = claveRegla(objetivo);
  return reglas.filter((r) => claveRegla(r) !== clave);
}