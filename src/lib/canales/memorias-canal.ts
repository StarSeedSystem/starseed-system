/**
 * Memorias y recuerdos por niveles de prioridad de cada canal (modelo PURO, sin node).
 * Contrato: `architecture/canales-espacios-de-trabajo-1212.md` (pieza «Memorias por prioridad»).
 *
 * Hasta hoy no existía ningún nivel de prioridad en las memorias (solo «capas» por origen y un «importante»
 * sí/no). Aquí se DERIVA uno, de señales reales y en un orden fijo, y el dueño puede corregirlo:
 *   1. corrección del dueño («fijada por ti») → manda sobre todo;
 *   2. marca en el propio archivo: `prioridad: N` en su cabecera, o «regla permanente» en su título → nivel N / 1;
 *   3. tipo de origen: reglas permanentes → 1, contratos → 2, memorias de trabajo → 3, recuerdos recientes → 4;
 *   4. «importante» en la cabecera: sube un nivel (nunca por encima del 2: el 1 es de las reglas permanentes);
 *   5. antigüedad: lo no tocado en más de 90 días baja al 5, salvo los niveles 1 y 2. Sin fecha, no se baja.
 * Lo que sale aquí lo calcula el servidor con archivos reales; este módulo no lee nada.
 */
import type { IdCanalEspacio } from "@/lib/canales/espacio-canal";

export type NivelPrioridad = 1 | 2 | 3 | 4 | 5;
export type OrigenMemoria = "regla" | "contrato" | "trabajo" | "recuerdo" | "catalogo";

export const NIVELES: readonly { nivel: NivelPrioridad; nombre: string; ayuda: string }[] = [
    { nivel: 1, nombre: "Regla permanente", ayuda: "Lo que Maggasukha dejó dicho como regla fija del proyecto." },
    { nivel: 2, nombre: "Contrato del canal", ayuda: "Lo que el canal se comprometió a construir y cómo." },
    { nivel: 3, nombre: "Memoria de trabajo", ayuda: "Notas y definiciones vivas de los directores y agentes." },
    { nivel: 4, nombre: "Recuerdo reciente", ayuda: "Lo último que se decidió o informó en el hilo del canal." },
    { nivel: 5, nombre: "Archivo", ayuda: "Lo que lleva mucho sin tocarse: se guarda, pero ya no manda." },
];

export const TOPE_POR_NIVEL = 60;
export const TOPE_RECUERDOS = 30;
export const DIAS_PARA_ARCHIVO = 90;
export const LARGO_RESUMEN = 240;

const MS_DIA = 86_400_000;

export function esNivel(v: unknown): v is NivelPrioridad {
    return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5;
}

export function nombreDeNivel(n: NivelPrioridad): string {
    return NIVELES[n - 1].nombre;
}

/* ───────────────────────────── Integrantes ───────────────────────────── */

export interface IntegranteCanal {
    id: string;
    nombre: string;
    tipo: "director" | "agente";
    servicio?: string;
    /** Por qué está en este canal (regla o campo del registro). */
    motivo?: string;
}

/** Una entrada de `scripts/puente/directores.json` (solo lo que se usa). */
export interface EntradaRegistro {
    nombre?: unknown;
    guion?: unknown;
    servicio?: unknown;
    canal?: unknown;
    area?: unknown;
}

/** Un agente de `.claude/agents/*.md` (el nombre del archivo sin `.md` es su id). */
export interface EntradaAgente {
    id: string;
    nombre?: string;
    descripcion?: string;
    canal?: string;
}

export const CANALES_VALIDOS: readonly IdCanalEspacio[] = ["principal", "general", "audiovisual", "contactos"];

function plano(v: unknown): string {
    return typeof v === "string" ? v : "";
}

function normalizar(texto: string): string {
    return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function canalDeclarado(v: unknown): IdCanalEspacio | null {
    const c = normalizar(plano(v)).trim();
    return (CANALES_VALIDOS as readonly string[]).includes(c) ? (c as IdCanalEspacio) : null;
}

/**
 * Reglas EXPLÍCITAS para un director del registro que no declara canal (`canal` o `area`). Se mira el nombre, el
 * guion y el servicio, sin acentos ni mayúsculas, y gana la primera que case:
 *   1. «contactos», «alcance» o «difusion»                          → contactos
 *   2. «audiovisual», «diseno», «hyperframes», «imagenes», «chatterbox» o «voz-rt» → audiovisual
 *   3. «presidente», «cartero» o la palabra «direccion»             → principal
 *   4. todo lo demás (vigilantes, medidores, respaldos, túneles…)    → general
 */
export function canalDeDirector(e: EntradaRegistro): { canal: IdCanalEspacio; motivo: string } {
    const declarado = canalDeclarado(e.canal) ?? canalDeclarado(e.area);
    if (declarado) return { canal: declarado, motivo: "lo declara el registro" };
    const t = normalizar(`${plano(e.nombre)} ${plano(e.guion)} ${plano(e.servicio)}`);
    if (/contactos|alcance|difusion/.test(t)) return { canal: "contactos", motivo: "trata de contactos o difusión" };
    if (/audiovisual|diseno|hyperframes|imagenes|chatterbox|voz[-_]rt/.test(t)) {
        return { canal: "audiovisual", motivo: "trata de diseño, imagen, voz o audiovisual" };
    }
    if (/presidente|cartero|\bdireccion\b/.test(t)) return { canal: "principal", motivo: "es de la dirección" };
    return { canal: "general", motivo: "es un servicio general de MetaGenesis" };
}

/**
 * Canales de un agente de `.claude/agents`. Declara `canal` o, si no: `direccion-difusion` → contactos (el contrato
 * del canal de contactos lo trae como su agente); el resto es del equipo de producción audiovisual.
 * Además, el canal principal los lista a todos: su carpeta «Directores y agentes» es `.claude/agents` entera.
 */
export function canalesDeAgente(a: EntradaAgente): IdCanalEspacio[] {
    const declarado = canalDeclarado(a.canal);
    const propio: IdCanalEspacio = declarado ?? (a.id.startsWith("direccion-difusion") ? "contactos" : "audiovisual");
    return propio === "principal" ? ["principal"] : [propio, "principal"];
}

/** Los directores y agentes de un canal, sacados SOLO de lo que hay en el registro y en `.claude/agents`. */
export function integrantesDe(
    canal: IdCanalEspacio,
    registro: readonly EntradaRegistro[],
    agentes: readonly EntradaAgente[],
): IntegranteCanal[] {
    const salida: IntegranteCanal[] = [];
    const vistos = new Set<string>();
    for (const e of Array.isArray(registro) ? registro : []) {
        const nombre = plano(e?.nombre).trim();
        if (!nombre) continue;
        const dec = canalDeDirector(e);
        if (dec.canal !== canal) continue;
        const id = `director:${normalizar(nombre).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
        if (vistos.has(id)) continue;
        vistos.add(id);
        const servicio = plano(e.servicio).trim();
        salida.push({ id, nombre, tipo: "director", ...(servicio ? { servicio } : {}), motivo: dec.motivo });
    }
    for (const a of Array.isArray(agentes) ? agentes : []) {
        if (!a || typeof a.id !== "string" || !a.id) continue;
        if (!canalesDeAgente(a).includes(canal)) continue;
        const id = `agente:${a.id}`;
        if (vistos.has(id)) continue;
        vistos.add(id);
        salida.push({
            id,
            nombre: (a.nombre ?? a.id).trim() || a.id,
            tipo: "agente",
            motivo: canal === "principal" ? "su definición está en la carpeta de agentes" : "equipo de producción",
        });
    }
    return salida;
}

/* ───────────────────────────── Lectura de cabeceras y títulos ───────────────────────────── */

export interface CabeceraMemoria {
    prioridad?: NivelPrioridad;
    importante?: boolean;
    nombre?: string;
    descripcion?: string;
    canal?: string;
}

/** Lee la cabecera `---` de un markdown: `prioridad: N`, `importante`/`important`, `name`, `description`. PURA. */
export function leerCabecera(texto: string): CabeceraMemoria {
    const m = /^﻿?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(texto ?? "");
    if (!m) return {};
    const salida: CabeceraMemoria = {};
    for (const linea of m[1].split(/\r?\n/)) {
        const i = linea.indexOf(":");
        if (i <= 0) continue;
        const clave = normalizar(linea.slice(0, i).trim());
        const valor = linea.slice(i + 1).trim().replace(/^["']|["']$/g, "");
        if (clave === "prioridad") {
            const n = Number(valor);
            if (esNivel(n)) salida.prioridad = n;
        } else if (clave === "importante" || clave === "important") {
            salida.importante = /^(true|si|sí|yes)$/i.test(valor);
        } else if (clave === "name" || clave === "nombre") {
            salida.nombre = valor;
        } else if (clave === "canal") {
            salida.canal = valor;
        } else if (clave === "description" || clave === "descripcion") {
            salida.descripcion = valor;
        }
    }
    return salida;
}

/** Primer encabezado `#` del cuerpo, o `null`. PURA. */
export function primerTitulo(texto: string): string | null {
    const sinCabecera = (texto ?? "").replace(/^﻿?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "");
    for (const linea of sinCabecera.split(/\r?\n/).slice(0, 80)) {
        const m = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(linea);
        if (m) return m[1].replace(/[*_`]/g, "").trim();
    }
    return null;
}

/** Primeras líneas con contenido del cuerpo (sin cabecera ni encabezados), recortadas. PURA. */
export function primerResumen(texto: string, largo = LARGO_RESUMEN): string {
    const sinCabecera = (texto ?? "").replace(/^﻿?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "");
    const lineas: string[] = [];
    for (const l of sinCabecera.split(/\r?\n/).slice(0, 120)) {
        const t = l.trim();
        if (!t || /^#{1,6}\s/.test(t) || /^```/.test(t) || /^[-=*_]{3,}$/.test(t)) continue;
        lineas.push(t.replace(/^[>*\-+]\s+/, ""));
        if (lineas.join(" ").length >= largo) break;
    }
    return recortar(lineas.join(" "), largo);
}

export function recortar(texto: string, largo: number): string {
    const t = (texto ?? "").replace(/\s+/g, " ").trim();
    return t.length <= largo ? t : `${t.slice(0, Math.max(0, largo - 1)).trimEnd()}…`;
}

export interface ReglaPermanente {
    titulo: string;
    /** Número de línea (desde 1) del encabezado. */
    linea: number;
}

const RE_REGLA = /regla\s+permanente/i;

/** Encabezados de sección (`#`…`######`) cuyo título dice «regla permanente», con su línea. SOLO títulos. PURA. */
export function reglasPermanentes(lineas: readonly string[]): ReglaPermanente[] {
    const salida: ReglaPermanente[] = [];
    lineas.forEach((l, i) => {
        const m = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(l);
        if (m && RE_REGLA.test(m[1])) salida.push({ titulo: m[1].replace(/\*\*/g, "").trim(), linea: i + 1 });
    });
    return salida;
}

/* ───────────────────────────── Recuerdos del hilo ───────────────────────────── */

export interface MensajeHilo {
    id?: unknown;
    t?: unknown;
    de?: unknown;
    rol?: unknown;
    tipo?: unknown;
    texto?: unknown;
    sintesis?: unknown;
}

export interface RecuerdoHilo {
    id: string;
    titulo: string;
    texto: string;
    autor: string;
    /** ISO 8601 o `undefined` si el mensaje no trae fecha válida. */
    fecha?: string;
}

function aIso(t: unknown): string | undefined {
    const ms = typeof t === "number" ? t : typeof t === "string" && t.trim() !== "" ? (/^\d+(\.\d+)?$/.test(t.trim()) ? Number(t) : Date.parse(t)) : NaN;
    if (!Number.isFinite(ms)) return undefined;
    const real = ms < 1e11 ? ms * 1000 : ms; // epoch en segundos
    const d = new Date(real);
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

/** Mezcla simple y estable para ids de mensajes sin id propio. */
function huella(texto: string): string {
    let h = 5381;
    for (let i = 0; i < texto.length; i++) h = ((h << 5) + h + texto.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
}

/** ¿Es una decisión o un informe? tipo `informe`/`decision`/`decisión`, o una síntesis marcada. PURA. */
export function esDecisionOInforme(m: MensajeHilo): boolean {
    const tipo = normalizar(plano(m.tipo));
    return tipo === "informe" || tipo === "decision" || m.sintesis === true;
}

/** Los ÚLTIMOS recuerdos (decisiones e informes) de una lista de mensajes en orden de archivo. PURA. */
export function recuerdosDelHilo(mensajes: readonly MensajeHilo[], tope = TOPE_RECUERDOS): RecuerdoHilo[] {
    const salida: RecuerdoHilo[] = [];
    for (let i = mensajes.length - 1; i >= 0 && salida.length < Math.min(tope, TOPE_RECUERDOS); i--) {
        const m = mensajes[i];
        if (!m || !esDecisionOInforme(m)) continue;
        const texto = plano(m.texto).trim();
        if (!texto) continue;
        const primera = texto.split(/\r?\n/).find((l) => l.trim()) ?? texto;
        const fecha = aIso(m.t);
        const id = typeof m.id === "string" && m.id ? m.id : `h${huella(`${fecha ?? ""}|${texto.slice(0, 120)}`)}`;
        salida.push({
            id,
            titulo: recortar(primera.replace(/^#+\s*/, "").replace(/[*_`]/g, ""), 90),
            texto,
            autor: plano(m.de).trim() || "sin dato",
            ...(fecha ? { fecha } : {}),
        });
    }
    return salida;
}

/* ───────────────────────────── Prioridad ───────────────────────────── */

export interface SenalesMemoria {
    origen: OrigenMemoria;
    titulo: string;
    /** Marca `prioridad: N` de la cabecera del propio archivo. */
    marca?: NivelPrioridad;
    importante?: boolean;
    /** Fecha de modificación (ISO). Sin ella no se aplica la antigüedad. */
    modificado?: string;
    /** Capa de `/api/mando/memorias`, solo para origen «catalogo». */
    capa?: string;
}

export interface ResultadoNivel {
    nivel: NivelPrioridad;
    porque: string;
    fijada: boolean;
}

function nivelBase(s: SenalesMemoria): { nivel: NivelPrioridad; texto: string } {
    switch (s.origen) {
        case "regla": return { nivel: 1, texto: "es una regla permanente de la memoria principal" };
        case "contrato": return { nivel: 2, texto: "es un contrato del canal" };
        case "trabajo": return { nivel: 3, texto: "es una memoria de trabajo del canal" };
        case "recuerdo": return { nivel: 4, texto: "es un recuerdo reciente del hilo del canal" };
        case "catalogo":
            return s.capa === "nucleo" || s.capa === "proyecto"
                ? { nivel: 3, texto: "es memoria viva del proyecto" }
                : { nivel: 4, texto: "es un relevo o aprendizaje del enjambre" };
    }
}

/**
 * Calcula el nivel de una memoria. PURA y determinista: mismas señales (y mismo `ahoraMs`) → mismo resultado.
 * `correccion` es lo que fijó el dueño; si existe, manda.
 */
export function calcularNivel(s: SenalesMemoria, ahoraMs: number, correccion?: NivelPrioridad | null): ResultadoNivel {
    if (esNivel(correccion)) {
        return { nivel: correccion, porque: `Fijada por ti en «${nombreDeNivel(correccion)}».`, fijada: true };
    }
    if (s.marca && esNivel(s.marca)) {
        return { nivel: s.marca, porque: `Su cabecera dice «prioridad: ${s.marca}».`, fijada: false };
    }
    if (RE_REGLA.test(s.titulo)) {
        return { nivel: 1, porque: "Su título dice «regla permanente».", fijada: false };
    }
    const base = nivelBase(s);
    let nivel = base.nivel;
    let porque = `Nivel ${nivel} porque ${base.texto}`;
    if (s.importante && nivel > 2) {
        nivel = Math.max(2, nivel - 1) as NivelPrioridad;
        porque = `Nivel ${nivel}: ${base.texto} y está marcada como importante.`;
    } else {
        porque += ".";
    }
    if (nivel >= 3 && s.modificado) {
        const ms = Date.parse(s.modificado);
        if (Number.isFinite(ms) && ahoraMs - ms > DIAS_PARA_ARCHIVO * MS_DIA) {
            const dias = Math.floor((ahoraMs - ms) / MS_DIA);
            return { nivel: 5, porque: `Archivo: ${base.texto}, pero lleva ${dias} días sin tocarse.`, fijada: false };
        }
    }
    return { nivel, porque, fijada: false };
}

/* ───────────────────────────── Elementos y niveles ───────────────────────────── */

export interface ElementoMemoria {
    id: string;
    titulo: string;
    origen: OrigenMemoria;
    ruta?: string;
    linea?: number;
    /** `true` si la ruta es de un archivo versionado en el repo (hay enlace a GitHub). */
    enRepo?: boolean;
    de?: { id: string; nombre: string };
    /** Autor del mensaje, solo en recuerdos (no siempre es un integrante del canal). */
    autor?: string;
    modificado?: string;
    porque: string;
    fijada?: boolean;
    resumen: string;
}

export interface NivelConElementos {
    nivel: NivelPrioridad;
    nombre: string;
    ayuda: string;
    elementos: ElementoMemoria[];
}

/** Candidato antes de calcular el nivel. */
export interface CandidatoMemoria extends Omit<ElementoMemoria, "porque" | "fijada"> {
    senales: Omit<SenalesMemoria, "origen" | "titulo" | "modificado">;
}

/** `{ [id]: nivel }` guardado por el dueño para un canal. */
export type CorreccionesCanal = Record<string, NivelPrioridad>;

/** Reparte los candidatos en los cinco niveles (siempre los cinco), con tope y orden estable. PURA. */
export function construirNiveles(
    candidatos: readonly CandidatoMemoria[],
    correcciones: CorreccionesCanal,
    ahoraMs: number,
): NivelConElementos[] {
    const niveles: NivelConElementos[] = NIVELES.map((n) => ({ ...n, elementos: [] }));
    const vistos = new Set<string>();
    for (const c of candidatos) {
        if (vistos.has(c.id)) continue;
        vistos.add(c.id);
        const { senales, ...resto } = c;
        const r = calcularNivel(
            { ...senales, origen: c.origen, titulo: c.titulo, modificado: c.modificado },
            ahoraMs,
            correcciones[c.id] ?? null,
        );
        niveles[r.nivel - 1].elementos.push({
            ...resto,
            resumen: recortar(c.resumen, LARGO_RESUMEN),
            porque: r.porque,
            ...(r.fijada ? { fijada: true } : {}),
        });
    }
    for (const n of niveles) {
        n.elementos.sort((a, b) => {
            if (!!a.fijada !== !!b.fijada) return a.fijada ? -1 : 1;
            const fa = a.modificado ? Date.parse(a.modificado) : 0;
            const fb = b.modificado ? Date.parse(b.modificado) : 0;
            if (fa !== fb) return fb - fa;
            return a.titulo.localeCompare(b.titulo, "es");
        });
        n.elementos = n.elementos.slice(0, TOPE_POR_NIVEL);
    }
    return niveles;
}

/* ───────────────────────────── Validación de la corrección ───────────────────────────── */

const RE_ID = /^(regla|contrato|trabajo|recuerdo|catalogo):[^\u0000-\u001f]{1,280}$/;

/** Un id de elemento válido: `origen:ruta[:linea]` o `recuerdo:<id>`; sin control, sin `..`, ≤ 300 caracteres. PURA. */
export function idValido(id: unknown): id is string {
    return typeof id === "string" && RE_ID.test(id) && !id.includes("..") && !id.includes("\\");
}

export type PeticionCorreccion =
    | { ok: true; canal: IdCanalEspacio; id: string; nivel: NivelPrioridad | null }
    | { ok: false; error: string };

/** Valida el cuerpo de `POST /api/mando/canales/memorias`. PURA. */
export function validarCorreccion(cuerpo: unknown): PeticionCorreccion {
    if (!cuerpo || typeof cuerpo !== "object") return { ok: false, error: "Falta el cuerpo de la petición." };
    const c = cuerpo as Record<string, unknown>;
    const canal = canalDeclarado(c.canal);
    if (!canal || c.canal !== canal) return { ok: false, error: "Canal desconocido." };
    if (!idValido(c.id)) return { ok: false, error: "La memoria que quieres fijar no es válida." };
    if (c.nivel !== null && !esNivel(c.nivel)) return { ok: false, error: "El nivel debe ser un número del 1 al 5, o nada para quitar la fijación." };
    return { ok: true, canal, id: c.id, nivel: (c.nivel as NivelPrioridad | null) ?? null };
}
