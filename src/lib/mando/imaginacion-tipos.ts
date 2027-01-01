// Imaginación · tipos y resumen puros para Genesis (sin red, sin disco, reloj por parámetro).
// Contrato: architecture/imaginacion-autodesarrollo.md §3, §4 y §6 (Ola 1021I) y el de la Ola 1024I
// (propuestas libres de los agentes imaginativos, reimaginar, lote y la aprobación automática).
// Espejo de autodesarrollo_logica.py. Lo importa el cliente: jamás `node:*` aquí.
export type FuentePropuesta = "diaria" | "profunda" | "astraura" | "directores" | "agentes";
export type ImportanciaPropuesta = "baja" | "media" | "alta" | "crítica";
export type EstadoPropuesta =
  | "nueva" | "autodesarrollo" | "esperando-aprobacion" | "pregunta"
  | "descartada" | "aprobada" | "rechazada" | "pospuesta" | "hecha"
  | "reimaginando" | "reimaginada"
  // IMG1024C: el director la convirtió en tarea de la flota (cola de imaginación). Conocida, NO decidible.
  | "encargada";
export type TipoPropuesta = "codigo" | "diseno" | "contenido" | "investigacion" | "otro";
export type AmbitoPropuesta = "metagenesis" | "personal" | `grupo:${string}` | `pagina:${string}`;
/** Quién decide: Alex con sus botones o la aprobación y reimaginación automática (§3). */
export type QuienDecide = "alex" | "automatica";
export interface ReferenciaPropuesta { titulo: string; url: string }
/**
 * Lo que se pidió al reimaginar: notas (≤ 2000), referencias https, cuándo y quién. El director
 * (IMG1024C, `autodesarrollo_reimaginar.py`) añade su rastro, todo opcional: el estado de `antes`,
 * la `tarea` de la flota con su `salida` (relativa al repo) y su `cola`, cuándo se `encolada`, cuándo
 * se `recibida` la `version_nueva` y cuándo se `devuelta` a la lista manual (tope de la automática).
 */
export interface Reimaginacion {
  notas: string; referencias: ReferenciaPropuesta[]; pedida: string; por: QuienDecide;
  antes?: EstadoPropuesta; tarea?: string; salida?: string; cola?: string;
  encolada?: string; recibida?: string; version_nueva?: string; devuelta?: string;
  /** (1106) «director»: Alex la pidió sin notas y el director las escribió (reimaginación automática activa). */
  notas_por?: "director";
}

export interface PropuestaImaginacion {
  id: string; fuente: FuentePropuesta; titulo: string; cuerpo: string; archivos: string[];
  utilidad: number; importancia: ImportanciaPropuesta; estado: EstadoPropuesta;
  motivo: string; tarea?: string; t: string; // t: instante ISO 8601
  // Ola 1024I: todo opcional al leer (una propuesta vieja sigue valiendo).
  agente?: string; tipo?: TipoPropuesta; ambito?: AmbitoPropuesta; referencias?: ReferenciaPropuesta[];
  version?: number; version_de?: string; reimaginacion?: Reimaginacion; decidida?: string; hasta?: string;
}
/** La que devuelve el servidor: los campos nuevos ya rellenados con su defecto. */
export type PropuestaNormalizada = PropuestaImaginacion & Required<Pick<PropuestaImaginacion, "tipo" | "ambito" | "referencias" | "version">>;

export interface FranjaHoraria { dias: number[]; desde: string; hasta: string }
/** Resumen del filtro de entrada de Astraura (Ola 1102 · IMG1102A): qué pasó con las propuestas de Astraura hoy. */
export interface FiltroAstraura {
  fecha: string;
  tope_dia: number;
  ventana_dias: number;
  vistas: number;
  entran: number;
  filtradas: { "familia repetida": number; "tipo de archivo": number; tope: number; credenciales?: number };
  autorizacion_inventada: number;
}

/**
 * (IMG1102Db) Línea compacta del medidor: «Filtradas de Astraura hoy: N (familia X · tipo Y · tope Z)».
 * Sale del resumen REAL que deja el director en `propuestas.json → filtro_astraura`, no de una cuenta
 * rehecha en el navegador. N son las descartadas (vistas − entran); los motivos vienen tal cual.
 * null si no hay resumen. PURA.
 */
export function etiquetaFiltradasAstraura(f: FiltroAstraura | null | undefined, hoy: string): string | null {
  if (!f || typeof f !== "object") return null;
  const n = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? Math.max(0, Math.trunc(x)) : 0);
  const fil = (f.filtradas ?? {}) as Record<string, unknown>;
  const familia = n(fil["familia repetida"]);
  const tipo = n(fil["tipo de archivo"]);
  const tope = n(fil["tope"]);
  const credenciales = n(fil["credenciales"]);
  const inventadas = n(f.autorizacion_inventada);
  const total = Math.max(0, n(f.vistas) - n(f.entran));
  const cuando = f.fecha === hoy ? "hoy" : `el ${String(f.fecha ?? "").slice(0, 10) || "último ciclo"}`;
  return `Filtradas de Astraura ${cuando}: ${total} (familia ${familia} · tipo ${tipo} · tope ${tope})` +
    (credenciales ? ` · ${credenciales} por credenciales` : "") +
    (inventadas ? ` · ${inventadas} con autorización inventada` : "");
}

/** El botón «Aprobación y reimaginación automática» (§3). Alta y crítica NUNCA se aprueban solas. */
export interface AjustesAuto { aprobar: boolean; reimaginar: boolean; umbral: number; max_reimaginaciones: number }
export interface AjustesAutodesarrollo {
  automatico: boolean; rango: { min: number; max: number };
  fuentes: Record<FuentePropuesta, boolean>;
  horario: { modo: "inteligente" | "franjas"; franjas: FranjaHoraria[]; repartir: boolean };
  profunda: { cada_dias: number };
  auto: AjustesAuto;
}
export const NOMBRE_FUENTE: Record<FuentePropuesta, string> = {
  diaria: "Imaginación diaria", profunda: "Imaginación profunda",
  astraura: "Procesos imaginativos de Astraura", directores: "Directores", agentes: "Agentes imaginativos",
};
export const NOMBRE_TIPO: Record<TipoPropuesta, string> = {
  codigo: "Código", diseno: "Diseño", contenido: "Contenido", investigacion: "Investigación", otro: "Otro",
};
export const NOMBRE_ESTADO: Record<EstadoPropuesta, string> = {
  nueva: "Nueva", autodesarrollo: "Autodesarrollo", "esperando-aprobacion": "Esperando tu aprobación", pregunta: "Pregunta",
  descartada: "Descartada", aprobada: "Integrada", rechazada: "Rechazada", pospuesta: "Pospuesta", hecha: "Hecha",
  reimaginando: "Reimaginando", reimaginada: "Reimaginada", encargada: "Encargada a la flota",
};
export const ESTADOS_PROPUESTA = Object.keys(NOMBRE_ESTADO) as EstadoPropuesta[];
export const TIPOS_PROPUESTA = Object.keys(NOMBRE_TIPO) as TipoPropuesta[];
export const IMPORTANCIAS_PROPUESTA: ImportanciaPropuesta[] = ["baja", "media", "alta", "crítica"];
/** Lo que Alex puede decidir con los botones (§2): «nueva» si el automático no le tocó y «descartada» para rescatarla. */
export const ESTADOS_DECIDIBLES: readonly EstadoPropuesta[] = ["esperando-aprobacion", "pregunta", "pospuesta", "nueva", "descartada"];
export const MAX_REFERENCIAS = 20;
export const MAX_LOTE = 500;
/** Como en Python (`autodesarrollo_logica.UMBRAL_MINIMO`): el umbral del automático nunca baja del suelo de §5.4. */
export const UMBRAL_MINIMO = 0.6;
export const MAX_REIMAGINACIONES = 10;
  /** «crítica» se escribe con acento; «critica» sin él (o en mayúsculas) es la misma, nunca «media». */
  export function normalizarImportancia(x: unknown): ImportanciaPropuesta {
    const t = typeof x === "string" ? x.trim().toLowerCase().normalize("NFC") : "";
    if (t === "critica" || t === "crítica") return "crítica";
    return (IMPORTANCIAS_PROPUESTA as string[]).includes(t) ? (t as ImportanciaPropuesta) : "media";
  }

/** Filtro de entrada de Astraura (Ola 1102A) aplicado antes de crear una propuesta. Aplica tres filtros en orden. */
export interface FiltrosAstraura {
  fecha: string;
  vistas: number;
  entran: number;
  filtradas: {
    tipoArchivo: { entrada: number; descartada: number };
    familiaRepetida: { entrada: number; descartada: number };
    tope: { entrada: number; descartada: number };
  };
  autorizacionInventada: boolean;
}

/** Familia de un título sin «[AUTORIZADO]», emojis, símbolos, ni acentos. */
export function familiaAstraura(titulo: string): string {
  const limpio = titulo.toLowerCase()
    .replace(/⚡ \[AUTORIZADO\]|✅ Permiso Concedido|✨ Auto-Mejora Aplicada/gi, "")
    .replace(/[#*`_|_{}[\]()>+!~@#$%^&*:;,.]/g, "")
    .replace(/[áéíóúàèìòù]/g, (m) => ({ á: "a", é: "e", í: "i", ó: "o", ú: "u", à: "a", è: "e", ì: "i", ò: "o", ù: "u" }[m] || m))
    .replace(/para ([\w-]+)(?:\s*[\-:]+\s*[\w-]+)/g, "$1")
    .trim();
  const palabras = limpio.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .match(/[a-zñ]+/g) || [];
  return palabras.slice(0, 3).join(" ");
}

/** El tipo de archivo debe ser NEON o SIMD solo para C, C++, Rust, Zig o kernel, y nunca si apunta a .sh, .json, .md, Dockerfile o credenciales. */
export function filtrarPorTipoArchivo(archivos: string[]): { entrada: number; descartada: number } {
  const extensionesValidas = new Set([".c", ".cpp", ".cc", ".cxx", ".c++", ".h", ".hpp", ".hxx", ".h++", ".rs", ".zig", ".asm", ".s", ".kernel", ".cl", ".cu", ".proto"]);
  const permitidos = archivos.filter((f) => {
    const nombre = f.toLowerCase();
    if (!nombre.match(/^\w+(\.[a-zA-Z0-9]+)+$/)) return false;
    const ext = "." + nombre.split(".").pop();
    if (ext === ".sh" || ext === ".json" || ext === ".md" || ext === ".md" || nombre.includes("dockerfile") || nombre.match(/\.env|\.credential|\.key|\.pem|\.crt|\.p12|p12/)) return false;
    return extensionesValidas.has(ext);
  });
  const descartadas = archivos.length - permitidos.length;
  return { entrada: permitidos.length, descartada: descartadas };
}

/** Familia repetida: como mucho 1 por familia y día; si la familia ya salió en los últimos 7 días, descartada. */
export function filtrarPorFamiliaRepetida(propuestas: PropuestaImaginacion[], fecha: string): { entrada: number; descartada: number } {
  const hace7 = new Date(fecha);
  hace7.setDate(hace7.getDate() - 7);
  const recientes = propuestas.filter((p) => {
    const t = new Date(p.t);
    return t >= hace7 && t <= new Date(fecha);
  });
  const familias = recientes.map((p) => familiaAstraura(p.titulo)).filter(Boolean);
  const cont = new Map<string, number>();
  for (const f of familias) cont.set(f, (cont.get(f) || 0) + 1);
  const duplicadas = Object.values(cont).filter((c) => c > 1).length;
  const descartadas = duplicadas;
  const entrada = duplicadas > 0 ? propuestas.length - descartadas : propuestas.length;
  return { entrada, descartada: descartadas };
}

/** Tope: como mucho 3 propuestas por día. */
export function filtrarPorTope(propuestas: PropuestaImaginacion[], fecha: string): { entrada: number; descartada: number } {
  const hoy = new Date(fecha);
  hoy.setHours(0, 0, 0, 0);
  const finales = propuestas.filter((p) => {
    const t = new Date(p.t);
    return t >= hoy && t < new Date(hoy.getTime() + 24 * 60 * 60 * 1000);
  });
  const entrada = Math.min(finales.length, 3);
  const descartada = finales.length - entrada;
  return { entrada, descartada };
}

/** Autorización inventada: se detecta por prefijos como «[AUTORIZADO]» en el título o cuerpo. */
export function tieneAutorizacionInventada(propuesta: PropuestaImaginacion): boolean {
  const titulo = (propuesta.titulo || "").toLowerCase();
  const cuerpo = (propuesta.cuerpo || "").toLowerCase();
  return titulo.includes("[autorizado]") || titulo.includes("permiso concedido") || cuerpo.includes("[autorizado]") || cuerpo.includes("permiso concedido") || cuerpo.includes("autorizada por");
}

/** Aplica todos los filtros de Astraura a un conjunto de propuestas y devuelve un resumen del filtrado. */
export function filtroAstraura(propuestas: PropuestaImaginacion[], fecha: string): FiltrosAstraura {
  const tipoArchivo = filtrarPorTipoArchivo(propuestas.map((p) => p.titulo));
  const familiaRepetida = filtrarPorFamiliaRepetida(propuestas, fecha);
  const tope = filtrarPorTope(propuestas, fecha);
  const conAuth = propuestas.filter((p) => tieneAutorizacionInventada(p)).length;
  const totalSalen = propuestas.length - tipoArchivo.descartada - familiaRepetida.descartada - tope.descartada;
  return {
    fecha,
    vistas: propuestas.length,
    entran: totalSalen,
    filtradas: {
      tipoArchivo,
      familiaRepetida,
      tope,
    },
    autorizacionInventada: conAuth > 0,
  };
}

/** Muestra para el medidor: «Filtradas de Astraura hoy: N (familia X · tipo Y · tope Z)». */
export function etiquetaMedidorAstraura(filtro: FiltrosAstraura): string {
  const { entran, filtradas } = filtro;
  const topeDesc = filtradas.tope.descartada;
  const topeX = topeDesc > 0 ? 3 - topeDesc : 3;
  const familiaDesc = filtradas.familiaRepetida.descartada;
  const familiaX = familiaDesc > 0 ? "1" : "0";
  const tipoDesc = filtradas.tipoArchivo.descartada;
  const tipoY = tipoDesc > 0 ? "1" : "0";
  return `Filtradas de Astraura hoy: ${entran} (familia ${familiaX} · tipo ${tipoY} · tope ${topeX})`;
}

/** (1106 · AST1106G) La línea del medidor con el resumen REAL que deja el director en `propuestas.json → filtro_astraura`
 * (`autodesarrollo_fuentes.filtrar_astraura`), no una cuenta rehecha en el navegador. null si no hay resumen. PURA. */
export function etiquetaFiltroDelDia(f: FiltroAstraura | null | undefined, hoy: string): string | null {
  if (!f || typeof f !== "object") return null;
  const n = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? x : 0);
  const fl = (f.filtradas ?? {}) as Record<string, unknown>;
  const motivos = ["credenciales", "tipo de archivo", "familia repetida", "tope"].map((k) => `${k} ${n(fl[k])}`).join(" · ");
  const cuando = f.fecha === hoy ? "hoy" : `el ${String(f.fecha ?? "").slice(0, 10) || "último ciclo"}`;
  const inventada = n(f.autorizacion_inventada);
  return `Astraura ${cuando}: ${n(f.vistas)} vistas, ${n(f.entran)} entran · filtradas: ${motivos}` +
    (inventada ? ` · ${inventada} con autorización inventada` : "");
}

export const AJUSTES_POR_DEFECTO: AjustesAutodesarrollo = {
  automatico: true, rango: { min: 0, max: 10 },
  fuentes: { diaria: true, profunda: true, astraura: true, directores: true, agentes: true },
  horario: { modo: "inteligente", franjas: [{ dias: [0, 1, 2, 3, 4, 5, 6], desde: "02:00", hasta: "06:00" }], repartir: true },
  profunda: { cada_dias: 7 },
  auto: { aprobar: false, reimaginar: false, umbral: 0.75, max_reimaginaciones: 2 },
};
const FUENTES = Object.keys(AJUSTES_POR_DEFECTO.fuentes) as FuentePropuesta[];
const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;
const AMBITO = /^(metagenesis|personal|(grupo|pagina):[A-Za-z0-9_.-]{1,80})$/;
const esObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const entero = (v: unknown, def: number, lo: number, hi: number) =>
  typeof v === "number" && Number.isInteger(v) ? Math.max(lo, Math.min(hi, v)) : def;
const cadena = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function franja(f: unknown): FranjaHoraria | null {
  if (!esObj(f) || !Array.isArray(f.dias)) return null;
  const dias = Array.from(new Set(f.dias.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))).sort((a, b) => a - b);
  const { desde, hasta } = f;
  if (!dias.length || typeof desde !== "string" || typeof hasta !== "string") return null;
  if (!HORA.test(desde) || !HORA.test(hasta) || desde === hasta) return null;
  return { dias, desde, hasta };
}

/** Ajustes completos y válidos; lo inválido vuelve al defecto (igual que Python). */
export function validarAjustes(d: unknown): AjustesAutodesarrollo {
  const r: AjustesAutodesarrollo = structuredClone(AJUSTES_POR_DEFECTO);
  if (!esObj(d)) return r;
  if (typeof d.automatico === "boolean") r.automatico = d.automatico;
  const rg = esObj(d.rango) ? d.rango : {};
  const mx = entero(rg.max, r.rango.max, 0, 10);
  r.rango = { min: Math.min(entero(rg.min, r.rango.min, 0, 10), mx), max: mx };
  const fu = esObj(d.fuentes) ? d.fuentes : {};
  for (const k of FUENTES) if (typeof fu[k] === "boolean") r.fuentes[k] = fu[k] as boolean;
  const h = esObj(d.horario) ? d.horario : {};
  if (h.modo === "inteligente" || h.modo === "franjas") r.horario.modo = h.modo;
  if (typeof h.repartir === "boolean") r.horario.repartir = h.repartir;
  if (Array.isArray(h.franjas)) {
    const validas = h.franjas.map(franja).filter((x): x is FranjaHoraria => x !== null);
    if (validas.length || h.franjas.length === 0) r.horario.franjas = validas;
  }
  r.profunda.cada_dias = entero(esObj(d.profunda) ? d.profunda.cada_dias : undefined, 7, 0, 365);
  const a = esObj(d.auto) ? d.auto : {};
  if (typeof a.aprobar === "boolean") r.auto.aprobar = a.aprobar;
  if (typeof a.reimaginar === "boolean") r.auto.reimaginar = a.reimaginar;
  // Igual que Python: [0,6; 1] redondeado a dos decimales; el tope, entero de 0 a 10.
  if (typeof a.umbral === "number" && Number.isFinite(a.umbral)) r.auto.umbral = Math.round(Math.min(1, Math.max(UMBRAL_MINIMO, a.umbral)) * 100) / 100;
  r.auto.max_reimaginaciones = entero(a.max_reimaginaciones, r.auto.max_reimaginaciones, 0, MAX_REIMAGINACIONES);
  return r;
}

const urlSegura = (s: string): URL | null => {
  if (s.length > 2000 || !/^https:\/\//i.test(s)) return null;
  try {
    const u = new URL(s);
    return u.protocol === "https:" && u.hostname && !u.username && !u.password ? u : null; // sin credenciales en la URL
  } catch {
    return null;
  }
};
/** Referencias `[{titulo, url}]` (o URLs sueltas): solo `https://`, sin repetir, como mucho 20, título ≤ 200 (si falta, el dominio). */
export function normalizarReferencias(x: unknown): ReferenciaPropuesta[] {
  if (!Array.isArray(x)) return [];
  const vistas = new Set<string>();
  const r: ReferenciaPropuesta[] = [];
  for (const it of x) {
    if (r.length >= MAX_REFERENCIAS) break;
    const crudo = typeof it === "string" ? { url: it } : esObj(it) ? it : null;
    const u = crudo && typeof crudo.url === "string" ? urlSegura(crudo.url.trim()) : null;
    if (!u || vistas.has(u.href)) continue;
    vistas.add(u.href);
    r.push({ titulo: cadena(crudo?.titulo, 200) || u.hostname, url: u.href });
  }
  return r;
}
/** Ruta relativa al repo y sin escapes (ni absoluta, ni `..`, ni `~`, ni unidad): si no, se descarta. */
const rutaRelativa = (v: unknown): string => {
  const s = cadena(v, 200);
  return s && !/^([a-z]:|[\\/~])|(^|[\\/])\.\.([\\/]|$)/i.test(s) ? s : "";
};
/** La reimaginación pedida, acotada (con el rastro opcional del director); undefined si no es un objeto. */
export function normalizarReimaginacion(x: unknown): Reimaginacion | undefined {
  if (!esObj(x)) return undefined;
  const r: Reimaginacion = { notas: cadena(x.notas, 2000), referencias: normalizarReferencias(x.referencias), pedida: cadena(x.pedida, 40), por: x.por === "automatica" ? "automatica" : "alex" };
  if (typeof x.antes === "string" && (ESTADOS_PROPUESTA as string[]).includes(x.antes)) r.antes = x.antes as EstadoPropuesta;
  const extra: [keyof Reimaginacion, string][] = [["tarea", cadena(x.tarea, 80)], ["salida", rutaRelativa(x.salida)], ["cola", rutaRelativa(x.cola)],
    ["encolada", cadena(x.encolada, 40)], ["recibida", cadena(x.recibida, 40)], ["version_nueva", cadena(x.version_nueva, 120)], ["devuelta", cadena(x.devuelta, 40)]];
  for (const [k, v] of extra) if (v) (r as unknown as Record<string, string>)[k] = v;
  if (x.notas_por === "director") r.notas_por = "director";
  return r;
}

export const esAmbito = (x: unknown): x is AmbitoPropuesta => typeof x === "string" && AMBITO.test(x);
export const normalizarAmbito = (x: unknown): AmbitoPropuesta => (esAmbito(x) ? x : "metagenesis");

/** Normaliza una propuesta rellenando campos opcionales con sus valores por defecto. */
export function normalizarPropuesta(p: PropuestaImaginacion): PropuestaNormalizada {
  return {
    ...p,
    tipo: p.tipo ?? "codigo",
    ambito: p.ambito ?? "metagenesis",
    referencias: p.referencias ?? [],
    version: p.version ?? 1,
  };
}
/** `?ambito=` de la consulta: vacío o «todos» → «todos»; un ámbito válido → él; lo demás → null (petición mala). */
export function leerAmbito(x: unknown): AmbitoPropuesta | "todos" | null {
  if (x === undefined || x === null || x === "" || x === "todos") return "todos";
  return esAmbito(x) ? x : null;
}
/**
 * El ámbito del pulso según la URL de la vista (`?ambito=`), IMG1024B: sin él, con «todos» o con uno
 * que no es de este contrato (p. ej. un id viejo de `mando_ambitos`), el pulso es el de MetaGenesis.
 */
export function ambitoDeLaUrl(busqueda: string): AmbitoPropuesta {
  const a = leerAmbito(new URLSearchParams(busqueda).get("ambito"));
  return a === null || a === "todos" ? "metagenesis" : a;
}
/** Las propuestas de un ámbito (sin ámbito guardado = «metagenesis»); «todos» o nada → todas. */
export function filtrarPorAmbito<T extends PropuestaImaginacion>(propuestas: T[], ambito?: AmbitoPropuesta | "todos"): T[] {
  if (!ambito || ambito === "todos") return [...propuestas];
  return propuestas.filter((p) => (p.ambito ?? "metagenesis") === ambito);
}
export const esDecidible = (estado: EstadoPropuesta) => ESTADOS_DECIDIBLES.includes(estado);
/** Lo que espera una decisión de Alex (§2): lo que la lista manual deja aprobar, reimaginar, rechazar o posponer. */
export const decidibles = <T extends PropuestaImaginacion>(propuestas: T[]): T[] => propuestas.filter((p) => esDecidible(p.estado));
/** Ola 1028A: la misma lista que cuenta la pastilla — esperando aprobación o pregunta, y NADA más. */
export const esperaAAlex = (estado: EstadoPropuesta) => ESPERAN.includes(estado);
/** Alta y crítica: siempre con el visto bueno de Alex (regla fija, ningún interruptor la salta). */
export const exigeVistoBueno = (importancia: ImportanciaPropuesta) => importancia === "alta" || importancia === "crítica";
/** Reimaginaciones que le quedan a la automática: el máximo menos las ya hechas (versión − 1). */
export const reimaginacionesLibres = (p: PropuestaImaginacion, ajustes: AjustesAutodesarrollo) =>
  Math.max(0, ajustes.auto.max_reimaginaciones - (Math.max(1, p.version ?? 1) - 1));

export type HacerDecision = "integrar" | "reimaginar" | "rechazar" | "posponer";
export type HacerLote = Exclude<HacerDecision, "posponer">;
/** REP0101: propuesta de la revisión diaria de repositorios (`scripts/puente/repos_nuevos.py`), también si es una versión reimaginada. */
export const esDeReposNuevos = (p: Pick<PropuestaImaginacion, "id" | "version_de">) => `${p.id} ${p.version_de ?? ""}`.includes("repos-nuevos-");
/**
 * Por qué no se puede tomar esta decisión sobre la propuesta, o null si se puede. Alex decide todo lo decidible;
 * la automática solo integra lo bajo/medio con utilidad ≥ umbral (con su interruptor encendido) y solo reimagina
 * con reimaginaciones libres: nunca rechaza, nunca pospone y NUNCA integra alta ni crítica.
 */
export function vetoDecision(p: PropuestaImaginacion, hacer: HacerDecision, por: QuienDecide, ajustes: AjustesAutodesarrollo): string | null {
  if (!esDecidible(p.estado)) return `Esa propuesta está «${p.estado}»: no espera tu decisión.`;
  if (por !== "automatica") return null;
  if (esDeReposNuevos(p)) return "Un repositorio nuevo siempre espera tu decisión: la automática no lo toca.";
  if (hacer === "integrar") {
    if (exigeVistoBueno(p.importancia)) return `Importancia ${p.importancia}: la automática nunca la integra, espera tu visto bueno.`;
    if (!ajustes.auto.aprobar) return "La aprobación automática está apagada.";
    if (p.utilidad < ajustes.auto.umbral) return `Utilidad ${p.utilidad.toFixed(2)} por debajo del umbral ${ajustes.auto.umbral.toFixed(2)}: no se integra sola.`;
    return null;
  }
  if (hacer === "reimaginar") {
    if (!ajustes.auto.reimaginar) return "La reimaginación automática está apagada.";
    if (reimaginacionesLibres(p, ajustes) <= 0) return `Sin reimaginaciones libres (máximo ${ajustes.auto.max_reimaginaciones}): queda para tu revisión.`;
    return null;
  }
  return "La automática no rechaza ni pospone: eso lo decides tú.";
}

const ESPERAN: EstadoPropuesta[] = ["esperando-aprobacion", "pregunta"]; // guarda de `esperaAAlex` (Ola 1028A)
const INTEGRADAS: EstadoPropuesta[] = ["aprobada", "autodesarrollo", "encargada", "hecha"];
const PESO_IMPORTANCIA: Record<ImportanciaPropuesta, number> = { crítica: 3, alta: 2, media: 1, baja: 0 };
const mismoDia = (iso: string, hoy: Date) => {
  const f = new Date(iso);
  return !Number.isNaN(f.getTime()) && f.toDateString() === hoy.toDateString();
};

export interface ResumenPastilla { texto: string; tono: "ok" | "atencion" | "aviso"; porDecidir: number; reimaginando: number; integradasHoy: number }
/**
 * «N por decidir · R reimaginando · I integradas hoy». Por decidir: lo que espera a Alex (esperando aprobación o
 * pregunta); integradas hoy: aprobadas, autodesarrolladas, encargadas o hechas con la decisión (o la fecha) de hoy.
 * Tono: aviso si espera algo alto o crítico; atención si espera algo; ok si nada.
 */
export function resumenPastilla(propuestas: PropuestaImaginacion[], hoy: Date): ResumenPastilla {
  const espera = propuestas.filter((p) => esperaAAlex(p.estado));
  const reimaginando = propuestas.filter((p) => p.estado === "reimaginando").length;
  const integradasHoy = propuestas.filter((p) => INTEGRADAS.includes(p.estado) && mismoDia(p.decidida ?? p.t, hoy)).length;
  const tono = espera.some((p) => exigeVistoBueno(p.importancia)) ? "aviso" : espera.length ? "atencion" : "ok";
  return { texto: `${espera.length} por decidir · ${reimaginando} reimaginando · ${integradasHoy} integradas hoy`, tono, porDecidir: espera.length, reimaginando, integradasHoy };
}

/** «aprobar» se conserva por compatibilidad (la API lo acepta); las filas ofrecen «integrar», que es lo mismo. */
export type AccionPropuesta = "integrar" | "aprobar" | "reimaginar" | "rechazar" | "posponer" | "ver-origen";
export interface FilaMedidor {
  id: string; titulo: string; fuente: string; agente?: string; tipo: TipoPropuesta; ambito: AmbitoPropuesta;
  utilidad: number; importancia: ImportanciaPropuesta; estado: EstadoPropuesta; tarea?: string; version: number;
  referencias: ReferenciaPropuesta[]; esperaAlex: boolean; decidible: boolean; acciones: AccionPropuesta[];
}
const ACCIONES_DECIDIBLE: AccionPropuesta[] = ["integrar", "reimaginar", "rechazar", "posponer", "ver-origen"];
/** Filas: primero lo que espera a Alex, luego lo demás decidible, y dentro por importancia y utilidad. */
export function filasMedidor(propuestas: PropuestaImaginacion[]): FilaMedidor[] {
  return propuestas.map((p): FilaMedidor => {
    const decidible = esDecidible(p.estado);
    const fila: FilaMedidor = {
      id: p.id, titulo: p.titulo, fuente: NOMBRE_FUENTE[p.fuente], tipo: p.tipo ?? "codigo", ambito: p.ambito ?? "metagenesis",
      utilidad: p.utilidad, importancia: p.importancia, estado: p.estado, tarea: p.tarea, version: p.version ?? 1,
      referencias: p.referencias ?? [], esperaAlex: esperaAAlex(p.estado), decidible,
      acciones: decidible ? [...ACCIONES_DECIDIBLE] : ["ver-origen"],
    };
    if (p.agente) fila.agente = p.agente;
    return fila;
  }).sort((a, b) => Number(b.esperaAlex) - Number(a.esperaAlex) || Number(b.decidible) - Number(a.decidible)
    || PESO_IMPORTANCIA[b.importancia] - PESO_IMPORTANCIA[a.importancia] || b.utilidad - a.utilidad || a.id.localeCompare(b.id));
}

/** Cuerpo de POST /api/mando/imaginacion ya interpretado (§4). Las notas y referencias las valida el servidor. */
export type PeticionImaginacion =
  | { accion: "integrar"; id: string; por: QuienDecide }
  | { accion: "reimaginar"; id: string; notas: string; referencias: unknown; por: QuienDecide }
  | { accion: "rechazar"; id: string; motivo: string }
  | { accion: "posponer"; id: string; horas: number }
  | { accion: "lote"; ids: string[] | "pendientes"; hacer: HacerLote; notas: string; referencias: unknown; motivo: string; ambito: AmbitoPropuesta | "todos"; por: QuienDecide }
  | { accion: "ajustes"; ajustes: unknown };
/**
 * (1106) Reimaginar va con o sin comentarios: sin notas ni referencias, el director las escribe si la reimaginación
 * automática está activa (si no, la flota la mejora a su criterio). Las referencias que no son https se descartan
 * al normalizar. Se queda como función para que las demás puertas sigan pasando por aquí.
 */
export const vetoReimaginar = (_notas: unknown, _referencias: unknown): string | null => null;

/** Interpreta el cuerpo del POST: la petición tipada o el error para un 400. «aprobar» = «integrar». */
export function interpretarPeticion(cuerpo: unknown): PeticionImaginacion | { error: string } {
  if (!esObj(cuerpo)) return { error: "Cuerpo JSON inválido." };
  const accion = typeof cuerpo.accion === "string" ? cuerpo.accion : "";
  const id = cadena(cuerpo.id, 120);
  const por: QuienDecide = cuerpo.por === "automatica" ? "automatica" : "alex";
  const notas = typeof cuerpo.notas === "string" ? cuerpo.notas : "";
  const motivo = typeof cuerpo.motivo === "string" ? cuerpo.motivo : "";
  if (accion === "ajustes") return { accion, ajustes: cuerpo.ajustes };
  if (accion === "lote") {
    const hacer = cuerpo.hacer === "aprobar" ? "integrar" : cuerpo.hacer;
    if (hacer !== "integrar" && hacer !== "reimaginar" && hacer !== "rechazar") return { error: "En un lote se puede integrar, reimaginar o rechazar." };
    let ids: string[] | "pendientes";
    if (cuerpo.ids === "pendientes") ids = "pendientes";
    else if (Array.isArray(cuerpo.ids) && cuerpo.ids.every((x) => typeof x === "string")) {
      ids = Array.from(new Set((cuerpo.ids as string[]).map((x) => x.trim()).filter(Boolean)));
      if (!ids.length) return { error: "El lote no trae ids." };
      if (ids.length > MAX_LOTE) return { error: `Como mucho ${MAX_LOTE} propuestas por lote.` };
    } else return { error: "«ids» es una lista de ids o «pendientes»." };
    const ambito = leerAmbito(cuerpo.ambito);
    if (ambito === null) return { error: "Ámbito desconocido: usa metagenesis, personal, grupo:<id> o pagina:<id>." };
    if (hacer === "reimaginar") {
      const veto = vetoReimaginar(notas, cuerpo.referencias);
      if (veto) return { error: veto };
    }
    return { accion, ids, hacer, notas, referencias: cuerpo.referencias, motivo, ambito, por };
  }
  if (!["integrar", "aprobar", "reimaginar", "rechazar", "posponer"].includes(accion)) {
    return { error: "Acción desconocida: usa integrar, reimaginar, rechazar, posponer, lote o ajustes." };
  }
  if (!id) return { error: "Falta el id de la propuesta." };
  if (accion === "integrar" || accion === "aprobar") return { accion: "integrar", id, por };
  if (accion === "rechazar") return { accion, id, motivo };
  if (accion === "posponer") {
    const horas = typeof cuerpo.horas === "number" ? cuerpo.horas : Number(cuerpo.horas);
    if (!Number.isFinite(horas) || horas < 1 || horas > 720) return { error: "Se pospone de 1 a 720 horas." };
    return { accion, id, horas };
  }
  const veto = vetoReimaginar(notas, cuerpo.referencias);
  return veto ? { error: veto } : { accion: "reimaginar", id, notas, referencias: cuerpo.referencias, por };
}
