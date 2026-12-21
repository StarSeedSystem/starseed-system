/**
 * agrupar-por-aparato — las señales del radar, POR APARATO (RAD1129 · 2026-11-29).
 * ═══════════════════════════════════════════════════════════════════════════════════════
 * El radar recibe una señal por cada antena que oye algo: el mismo aparato (Maggabox por Wi-Fi y por
 * Bluetooth, su faro en el relé, su fila en el registro de la cuenta) salía como N filas y N marcas.
 * Aquí se juntan: UN grupo por aparato, con sus antenas dentro.
 *
 * Identidad (solo con campos que la señal trae de verdad, nunca por parecido de nombre):
 *   · `neurona:<id>` — `starseed.neuronId`, o `starseed.sourceId` de una fila del registro
 *                      (`neuron:<id>`, via «neuron-registry»), o el `<id>` de `remoto:<n>:neuron:<id>`;
 *   · `sync:<id>`    — `starseed.syncDeviceId` (el id del aparato en el motor de sync);
 *   · `ip:<dir>`     — la dirección de un faro de la red local (`lan:<dir>`);
 *   · `enlace:<id>`  — un enlace directo sin internet (`local:<id>` / `starseed.sourceId`);
 *   · `senal:<id>`   — lo que no declara cuenta StarSeed (BLE genérico, nodo LoRa, puerto serie, router):
 *                      cada uno es su propio aparato, y si otra neurona tuya oye el MISMO
 *                      (`remoto:<n>:<id>`) se junta con él.
 * Dos señales con UNA clave en común son el mismo aparato (unión transitiva).
 *
 * Excepciones a propósito:
 *   · Un aparato hermano (`aparato:<neurona>:<aparato>`) comparte TU neurona pero es otro aparato: su
 *     identidad es su `sync`, no la neurona (si no, se fundiría con «Tú»).
 *   · Una neurona StarSeed que no dice cuál es (faro de la red local o anuncio Bluetooth sin neurona,
 *     sin sync y sin nombre) no se puede atar a ningún aparato. Todas las de la misma clase de cuenta
 *     van a UN grupo «Aparato sin identificar» (nunca N filas iguales); se confirma al sincronizar.
 *   · Lo que es de ESTA neurona (`neurona:<miNeurona>`) es «Tú»: el centro del mapa, no otra marca.
 *
 * Puro: sin React, sin red. Lo mismo entra, lo mismo sale.
 */

import type { AntennaKind, DetectedSignal } from "@/ai/astraura/mesh/signals";
import type { Cuenta, EstadoAparato, VivoMapa } from "@/lib/senales/tipos-vivo";

/* ── Tipos ──────────────────────────────────────────────────────────────────── */

export type MedioAntena = "lan" | "router" | "ble" | "rele" | "lora" | "usb" | "cuenta" | "enlace";
export type PosicionAntena = "gps" | "rf" | "sin-posicion";

export const ETIQUETA_MEDIO: Record<MedioAntena, string> = {
  lan: "Wi-Fi / LAN (IP)",
  router: "Red IP (router)",
  ble: "Bluetooth LE",
  rele: "Relé StarSeed",
  lora: "LoRa",
  usb: "USB / serie",
  cuenta: "Registro de la cuenta",
  enlace: "Enlace directo",
};

export const ETIQUETA_POSICION: Record<PosicionAntena, string> = {
  gps: "GPS",
  rf: "estimada por RF",
  "sin-posicion": "sin posición",
};

export interface AntenaDeAparato {
  senal: DetectedSignal;
  medio: MedioAntena;
  /** Texto del medio («Bluetooth LE», «Wi-Fi / LAN (IP)»…); dice si la oye otra neurona. */
  etiqueta: string;
  calidad: number | null;
  distanciaM: number | null;
  posicion: PosicionAntena;
  /** La oye OTRA neurona tuya y la comparte (no esta). */
  oidaPorOtra: boolean;
}

export interface PerfilAparato {
  nombre: string;
  usuario: string | null;
  foto: string | null;
  /** De dónde sale: el perfil activo de tu cuenta, o lo que una cuenta pública decidió mostrar. */
  fuente: "tu-cuenta" | "publico";
}

export interface GrupoAparato {
  /** `grupo:<clave>` — no choca con ningún id de señal. */
  id: string;
  clave: string;
  /** Todas las claves de identidad que unieron sus señales. */
  claves: string[];
  esYo: boolean;
  /** Neurona StarSeed sin identidad comprobable (faros sin neurona ni nombre). */
  sinIdentificar: boolean;
  /** Comparte tu neurona pero es otro aparato (registro de aparatos de la neurona). */
  hermano: boolean;
  /** Nombre de la neurona (o del aparato, si no declara neurona). */
  nombre: string;
  /** Modelo / sistema declarado («macOS · portátil»); null si no se declara. */
  aparato: string | null;
  cuenta: Cuenta;
  perfil: PerfilAparato | null;
  /** La señal que da identidad (registro de la cuenta antes que un faro, un faro antes que BLE…). */
  representante: DetectedSignal | null;
  /** La antena con la mejor posición conocida (GPS > RF > sector; luego calidad). */
  posicionDe: DetectedSignal | null;
  /** Antenas, de mejor a peor calidad. */
  antenas: AntenaDeAparato[];
  mejorCalidad: number | null;
  estado: EstadoAparato | null;
  /** Epoch ms de lo último oído de cualquiera de sus antenas. */
  ultimaVez: number | null;
  familias: AntennaKind[];
  simulado: boolean;
}

export interface ContextoAgrupar {
  /** Neurona de ESTE medio («Tú»). */
  miNeuronaId?: string | null;
  vivo?: Pick<VivoMapa, "estados"> | null;
  /** Perfil activo de tu cuenta (nombre, @usuario, foto ya validada). */
  perfilPropio?: { nombre: string; usuario: string | null; foto: string | null } | null;
  /** Nombre de ESTA neurona para el grupo «Tú». */
  nombreYo?: string | null;
  /** Plataforma de ESTE aparato. */
  plataformaYo?: string | null;
  /** Reloj (epoch ms): un faro oído hace < 5 min reanima a un aparato que el registro da por desconectado. */
  ahora?: number;
}

/* ── Claves de identidad ────────────────────────────────────────────────────── */

const NOMBRES_GENERICOS = [
  /^neurona de tu cuenta/i,
  /^neurona starseed/i,
  /^neurona pública sin nombre/i,
  /^neurona de otra cuenta/i,
  /^dispositivo ble sin nombre/i,
  /^aparato vinculado$/i,
];

export function esNombreGenerico(nombre: string | null | undefined): boolean {
  const n = (nombre ?? "").trim();
  return !n || NOMBRES_GENERICOS.some((r) => r.test(n));
}

/** Id de la señal tal como la oye su fuente: `remoto:<neurona>:<id>` → `<id>`. */
export function idInterno(s: DetectedSignal): string {
  if (!s.id.startsWith("remoto:")) return s.id;
  const resto = s.id.slice("remoto:".length);
  const i = resto.indexOf(":");
  return i < 0 ? resto : resto.slice(i + 1);
}

function neuronaDe(s: DetectedSignal): string | null {
  const st = s.starseed;
  if (s.id.startsWith("aparato:")) return null; // hermano: su identidad es su aparato, no la neurona
  if (st?.neuronId) return st.neuronId;
  if (st?.via === "neuron-registry" && s.id.startsWith("neuron:")) return st.sourceId || s.id.slice("neuron:".length);
  const interno = idInterno(s);
  if (interno.startsWith("neuron:")) return interno.slice("neuron:".length) || null;
  return null;
}

/**
 * Claves de identidad de UNA señal. `sinIdentificar` = neurona StarSeed sin ninguna clave comprobable.
 * Exportada para las pruebas.
 */
export function clavesDeSenal(s: DetectedSignal): { claves: string[]; sinIdentificar: boolean } {
  const st = s.starseed;
  const claves: string[] = [];
  const neurona = neuronaDe(s);
  if (neurona) claves.push(`neurona:${neurona}`);
  // (SEN1220R) El MISMO aparato físico por huella de hardware o alias de fusión (nunca por el nombre).
  for (const otra of st?.mismoAparato ?? []) if (otra && otra !== neurona) claves.push(`neurona:${otra}`);
  if (st?.huellaAparato) claves.push(`huella:${st.huellaAparato}`);
  if (st?.syncDeviceId) claves.push(`sync:${st.syncDeviceId}`);
  if (s.id.startsWith("local:")) claves.push(`enlace:${st?.sourceId || s.id}`);
  else if (st?.via === "direct-link" && st.sourceId?.startsWith("local:")) claves.push(`enlace:${st.sourceId}`);
  if (claves.length > 0) return { claves, sinIdentificar: false };

  const interno = idInterno(s);
  // Una neurona StarSeed que no dice cuál es. Con nombre propio (vínculo recordado) sí se distingue.
  if (st && (s.id.startsWith("lan:") || s.id.startsWith("ble-directo:") || s.id.startsWith("beacon:"))) {
    const nombre = st.name ?? null;
    if (s.id.startsWith("beacon:") && !st.ownAccount) return { claves: [`faro:${st.sourceId || s.id}`], sinIdentificar: false };
    if (esNombreGenerico(nombre) && esNombreGenerico(s.label)) {
      const cuenta = st.ownAccount ? "propia" : "otra";
      return { claves: [`sin-identificar:${cuenta}`], sinIdentificar: true };
    }
  }
  if (interno.startsWith("lan:")) return { claves: [`ip:${interno.slice(4)}`], sinIdentificar: false };
  return { claves: [`senal:${interno}`], sinIdentificar: false };
}

/* ── Textos ─────────────────────────────────────────────────────────────────── */

export function medioDeSenal(s: DetectedSignal): MedioAntena {
  const id = idInterno(s);
  if (id.startsWith("lan:")) return "lan";
  if (id === "ip:external" || s.antenna === "ip") return id.startsWith("ip:") ? "router" : "lan";
  if (s.antenna === "ble") return "ble";
  if (s.antenna === "relay") return "rele";
  if (s.antenna === "lora") return "lora";
  if (s.antenna === "serial") return "usb";
  if (id.startsWith("local:")) return "enlace";
  return "cuenta";
}

const SISTEMAS: Record<string, string> = {
  macos: "macOS", mac: "macOS", darwin: "macOS", ios: "iOS", ipados: "iPadOS", android: "Android",
  windows: "Windows", win32: "Windows", linux: "Linux", chromeos: "ChromeOS", web: "Navegador",
};
const TIPOS: Record<string, string> = {
  mobile: "móvil", phone: "móvil", tablet: "tableta", laptop: "portátil", desktop: "sobremesa",
  server: "servidor", browser: "navegador", other: "otro aparato", native: "app nativa",
};

export function sistemaBonito(p: string | null | undefined): string | null {
  const t = (p ?? "").trim();
  if (!t) return null;
  return SISTEMAS[t.toLowerCase()] ?? t;
}

function tipoBonito(k: string | null | undefined): string | null {
  const t = (k ?? "").trim();
  if (!t) return null;
  return TIPOS[t.toLowerCase()] ?? t;
}

function metrica(s: DetectedSignal, etiqueta: string): string | null {
  return s.metrics.find((m) => m.label === etiqueta)?.value ?? null;
}

function aparatoDe(senales: readonly DetectedSignal[]): string | null {
  let sistema: string | null = null;
  let tipo: string | null = null;
  for (const s of senales) {
    sistema ??= sistemaBonito(s.starseed?.platform ?? metrica(s, "Plataforma"));
    tipo ??= tipoBonito(s.starseed?.deviceKind ?? s.starseed?.tipoAparato ?? metrica(s, "Tipo de aparato"));
  }
  const partes = [sistema, tipo].filter((x): x is string => !!x);
  // «macOS · macOS» no aporta: si el tipo repite el sistema, una sola vez.
  return partes.length ? Array.from(new Set(partes)).join(" · ") : null;
}

/* ── Prioridades ────────────────────────────────────────────────────────────── */

/** Qué señal da mejor la identidad de un aparato (menor = mejor). */
function rangoIdentidad(s: DetectedSignal): number {
  if (s.id.startsWith("remoto:")) return 9;
  if (s.id.startsWith("neuron:")) return 0;
  if (s.id.startsWith("local:")) return 1;
  if (s.id.startsWith("aparato:")) return 2;
  if (s.id.startsWith("federated:")) return 3;
  if (s.id.startsWith("beacon:")) return 4;
  if (s.id.startsWith("lan:")) return 5;
  if (s.id.startsWith("ble-directo:")) return 6;
  return 7;
}

const RANGO_POSICION: Record<DetectedSignal["placement"]["mode"], number> = { gps: 0, rf: 1, sector: 2 };

function q(s: DetectedSignal): number {
  return s.quality == null ? -1 : s.quality;
}

function porCalidad(a: DetectedSignal, b: DetectedSignal): number {
  return q(b) - q(a) || a.id.localeCompare(b.id);
}

/* ── Unión de claves ────────────────────────────────────────────────────────── */

class Union {
  private padre = new Map<string, string>();
  raiz(x: string): string {
    let r = x;
    while (this.padre.has(r) && this.padre.get(r) !== r) r = this.padre.get(r)!;
    let y = x;
    while (y !== r) {
      const p = this.padre.get(y) ?? r;
      this.padre.set(y, r);
      y = p;
    }
    if (!this.padre.has(r)) this.padre.set(r, r);
    return r;
  }
  unir(a: string, b: string): void {
    const ra = this.raiz(a), rb = this.raiz(b);
    if (ra === rb) return;
    // Raíz estable: la menor en orden alfabético (el id del grupo no baila entre renders).
    if (ra < rb) this.padre.set(rb, ra);
    else this.padre.set(ra, rb);
  }
}

/* ── Agrupar ────────────────────────────────────────────────────────────────── */

export const CLAVE_YO = "yo";
export const ID_GRUPO_YO = `grupo:${CLAVE_YO}`;

function cuentaDeSenal(s: DetectedSignal): Cuenta {
  if (!s.starseed) return "ninguna";
  return s.starseed.ownAccount ? "propia" : "otra";
}

function antenaDe(s: DetectedSignal): AntenaDeAparato {
  const medio = medioDeSenal(s);
  const oidaPorOtra = s.id.startsWith("remoto:");
  const posicion: PosicionAntena = s.placement.mode === "gps" ? "gps" : s.placement.mode === "rf" ? "rf" : "sin-posicion";
  return {
    senal: s,
    medio,
    etiqueta: oidaPorOtra ? `${ETIQUETA_MEDIO[medio]} · la oye otra neurona` : ETIQUETA_MEDIO[medio],
    calidad: s.quality,
    distanciaM: s.placement.distanceM,
    posicion,
    oidaPorOtra,
  };
}

function nombreDe(rep: DetectedSignal | null, senales: readonly DetectedSignal[], hermano: boolean): string {
  if (!rep) return "Aparato";
  if (hermano) {
    // «macos (@aparato-eb89)» → el nombre del aparato sin el id crudo, con la neurona que comparte.
    const neurona = metrica(rep, "Neurona (apellido)");
    const ap = rep.starseed?.aparatos?.[0];
    const crudo = (ap?.nombre ?? rep.starseed?.name ?? rep.label).replace(/\s*\(@[^)]*\)\s*$/, "").trim();
    const nombreAp = sistemaBonito(crudo) ?? crudo;
    return neurona ? `${neurona} · ${nombreAp}` : nombreAp;
  }
  const ordenadas = [rep, ...senales.filter((s) => s !== rep).sort((a, b) => rangoIdentidad(a) - rangoIdentidad(b))];
  for (const s of ordenadas) {
    if (s.id.startsWith("remoto:")) continue;
    const n = s.starseed?.name;
    if (n && !esNombreGenerico(n)) return n;
    if (!esNombreGenerico(s.label)) return s.label;
  }
  return rep.label;
}

/** Un faro (red local, Bluetooth, relé) oído hace menos de esto prueba que el aparato está encendido. */
export const FARO_VIVO_MS = 5 * 60_000;

/** ¿Alguna antena directa (no el registro, no lo que oye otra neurona) lo oyó hace poco? */
function oidoHacePoco(senales: readonly DetectedSignal[], ahora: number | undefined): boolean {
  if (ahora == null) return false;
  return senales.some((s) =>
    !!s.starseed && !s.id.startsWith("neuron:") && !s.id.startsWith("remoto:") && !s.id.startsWith("aparato:")
    && typeof s.lastHeard === "number" && ahora - s.lastHeard >= 0 && ahora - s.lastHeard < FARO_VIVO_MS);
}

function estadoDe(rep: DetectedSignal | null, senales: readonly DetectedSignal[], ctx: ContextoAgrupar): EstadoAparato | null {
  let e: EstadoAparato | null = null;
  for (const s of rep ? [rep, ...senales] : senales) {
    e = ctx.vivo?.estados.get(s.id) ?? null;
    if (e) break;
  }
  if (!e) {
    const conCuenta = senales.filter((s) => s.starseed && typeof s.starseed.online === "boolean" && !s.id.startsWith("remoto:"));
    if (conCuenta.length === 0) return null;
    e = conCuenta.some((s) => s.starseed!.online) ? "en-linea" : "desconectada";
  }
  // El registro lo da por desconectado, pero su faro se acaba de oír (red local, Bluetooth): está encendido.
  if (e === "desconectada" && oidoHacePoco(senales, ctx.ahora)) return "en-linea";
  return e;
}

function perfilDe(cuenta: Cuenta, senales: readonly DetectedSignal[], ctx: ContextoAgrupar): PerfilAparato | null {
  if (cuenta === "propia") {
    return ctx.perfilPropio ? { ...ctx.perfilPropio, fuente: "tu-cuenta" } : null;
  }
  if (cuenta === "otra") {
    const pub = senales.find((s) => s.starseed?.publico && s.starseed.name);
    if (pub) return { nombre: pub.starseed!.name!, usuario: null, foto: pub.starseed!.avatarUrl ?? null, fuente: "publico" };
  }
  return null;
}

function construirGrupo(clave: string, senales: DetectedSignal[], ctx: ContextoAgrupar, claves: string[], sinIdentificar: boolean): GrupoAparato {
  const esYo = clave === CLAVE_YO;
  const ordenadas = [...senales].sort(porCalidad);
  const rep = [...senales].sort((a, b) => rangoIdentidad(a) - rangoIdentidad(b) || porCalidad(a, b))[0] ?? null;
  const posicionDe = [...senales]
    .filter((s) => !s.id.startsWith("remoto:"))
    .sort((a, b) => RANGO_POSICION[a.placement.mode] - RANGO_POSICION[b.placement.mode] || porCalidad(a, b))[0]
    ?? rep;
  const hermano = !esYo && !!rep?.id.startsWith("aparato:");
  const propias = senales.filter((s) => !s.id.startsWith("remoto:"));
  const cuentas = (propias.length ? propias : senales).map(cuentaDeSenal);
  const cuenta: Cuenta = esYo || cuentas.includes("propia") ? "propia" : cuentas.includes("otra") ? "otra" : "ninguna";
  const mejor = ordenadas.find((s) => s.quality != null)?.quality ?? null;
  const ultimas = senales.map((s) => s.lastHeard ?? s.starseed?.lastSeenMs ?? null).filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  const nombre = esYo
    ? (ctx.nombreYo?.trim() || "Tú · esta neurona")
    : sinIdentificar
      ? "Aparato sin identificar"
      : nombreDe(rep, senales, hermano);
  const aparato = esYo ? (sistemaBonito(ctx.plataformaYo) ?? aparatoDe(senales)) : aparatoDe(senales);
  return {
    id: `grupo:${clave}`,
    clave,
    claves,
    esYo,
    sinIdentificar,
    hermano,
    nombre,
    aparato,
    cuenta,
    perfil: esYo
      ? (ctx.perfilPropio ? { ...ctx.perfilPropio, fuente: "tu-cuenta" } : null)
      : sinIdentificar ? null : perfilDe(cuenta, senales, ctx),
    representante: rep,
    posicionDe: posicionDe ?? null,
    antenas: ordenadas.map(antenaDe),
    mejorCalidad: mejor,
    estado: esYo ? "activa" : estadoDe(rep, senales, ctx),
    ultimaVez: ultimas.length ? Math.max(...ultimas) : null,
    familias: Array.from(new Set(senales.map((s) => s.antenna))),
    simulado: senales.some((s) => s.simulated),
  };
}

/**
 * Agrupa las señales por aparato. Devuelve SIEMPRE el grupo «Tú» primero (aunque no tenga antenas en la
 * lista: es el centro), luego los aparatos de mejor a peor calidad, y al final los «sin identificar».
 */
export function agruparPorAparato(senales: readonly DetectedSignal[], ctx: ContextoAgrupar = {}): GrupoAparato[] {
  const uf = new Union();
  const clavesPorSenal = new Map<string, { claves: string[]; sinIdentificar: boolean }>();
  const miNeurona = ctx.miNeuronaId ? `neurona:${ctx.miNeuronaId}` : null;

  for (const s of senales) {
    const c = clavesDeSenal(s);
    clavesPorSenal.set(s.id, c);
    const [primera, ...resto] = c.claves;
    uf.raiz(primera);
    for (const k of resto) uf.unir(primera, k);
  }
  if (miNeurona) uf.raiz(miNeurona);

  const porRaiz = new Map<string, { senales: DetectedSignal[]; claves: Set<string>; sinIdentificar: boolean }>();
  for (const s of senales) {
    const c = clavesPorSenal.get(s.id)!;
    const raiz = uf.raiz(c.claves[0]);
    const g = porRaiz.get(raiz) ?? { senales: [], claves: new Set<string>(), sinIdentificar: true };
    g.senales.push(s);
    c.claves.forEach((k) => g.claves.add(k));
    g.sinIdentificar = g.sinIdentificar && c.sinIdentificar;
    porRaiz.set(raiz, g);
  }

  const raizYo = miNeurona ? uf.raiz(miNeurona) : null;
  const yoDatos = raizYo ? porRaiz.get(raizYo) : undefined;
  if (raizYo) porRaiz.delete(raizYo);
  const yo = construirGrupo(CLAVE_YO, yoDatos?.senales ?? [], ctx, yoDatos ? Array.from(yoDatos.claves) : miNeurona ? [miNeurona] : [], false);

  const otros = Array.from(porRaiz.entries()).map(([raiz, g]) => construirGrupo(raiz, g.senales, ctx, Array.from(g.claves).sort(), g.sinIdentificar));
  otros.sort((a, b) =>
    Number(a.sinIdentificar) - Number(b.sinIdentificar)
    || Number(b.hermano) - Number(a.hermano)
    || (b.mejorCalidad ?? -1) - (a.mejorCalidad ?? -1)
    || a.nombre.localeCompare(b.nombre, "es")
    || a.id.localeCompare(b.id));
  return [yo, ...otros];
}

/** Índice señal → grupo (para que pulsar una antena o una marca encuentre su aparato). */
export function grupoPorSenal(grupos: readonly GrupoAparato[]): Map<string, GrupoAparato> {
  const m = new Map<string, GrupoAparato>();
  for (const g of grupos) for (const a of g.antenas) m.set(a.senal.id, g);
  return m;
}

/** Recuentos coherentes para la cabecera: «5 aparatos · 15 antenas». «Tú» no cuenta como aparato oído. */
export function recuentoAparatos(grupos: readonly GrupoAparato[]): { aparatos: number; sinIdentificar: number; antenas: number } {
  let aparatos = 0, sinIdentificar = 0, antenas = 0;
  for (const g of grupos) {
    antenas += g.antenas.length;
    if (g.esYo) continue;
    if (g.sinIdentificar) sinIdentificar++;
    else aparatos++;
  }
  return { aparatos, sinIdentificar, antenas };
}

/* ── Una marca por aparato ──────────────────────────────────────────────────── */

/** Lo mínimo de una marca del mapa que hace falta para fundirlas (`MarcadorEscena`). */
export interface MarcaMin {
  id: string;
  senal: DetectedSignal;
  x: number;
  z: number;
  radioHalo: number;
  avatarUrl: string | null;
}

export type MarcaDeAparato<M extends MarcaMin> = M & {
  /** Grupo al que representa. */
  grupoId: string;
  /** Cuántas antenas tiene el aparato (en el filtro actual). */
  nAntenas: number;
  /** Familias de esas antenas (para el distintivo). */
  familias: AntennaKind[];
  /** Nombre del aparato (neurona), el que se rotula. */
  nombre: string;
};

/**
 * UNA marca por aparato. Conserva el id de la marca de su señal representante (así su línea de enlace y
 * sus medios abiertos siguen colgando de ella) pero se coloca donde está su mejor antena conocida y se
 * rotula con el nombre de la neurona. Lo de «Tú» no se pinta: «Tú» es el centro.
 */
export function marcasPorAparato<M extends MarcaMin>(marcas: readonly M[], grupos: readonly GrupoAparato[]): MarcaDeAparato<M>[] {
  const porId = new Map(marcas.map((m) => [m.id, m]));
  const out: MarcaDeAparato<M>[] = [];
  for (const g of grupos) {
    if (g.esYo) continue;
    const propias = g.antenas.map((a) => porId.get(a.senal.id)).filter((m): m is M => !!m);
    if (propias.length === 0) continue;
    const base = (g.representante && porId.get(g.representante.id)) || propias[0];
    const pos = (g.posicionDe && porId.get(g.posicionDe.id)) || base;
    out.push({
      ...base,
      x: pos.x,
      z: pos.z,
      radioHalo: pos.radioHalo,
      // La foto de TU perfil ya está en el centro: repetida sobre cada aparato tuyo solo amontona caras.
      // Se queda la de una cuenta ajena que decidió mostrarse.
      avatarUrl: g.cuenta === "propia" ? null : base.avatarUrl ?? propias.find((m) => m.avatarUrl)?.avatarUrl ?? null,
      senal: { ...base.senal, label: g.nombre, placement: pos.senal.placement },
      grupoId: g.id,
      nAntenas: g.antenas.length,
      familias: g.familias,
      nombre: g.nombre,
    });
  }
  return out;
}

/* ── Que las marcas no se encimen ───────────────────────────────────────────── */

/**
 * Separa las marcas que se tapan entre sí o tapan a «Tú». Solo mueve lo que NO tiene rumbo medido
 * (posición estimada por RF o solo sector: el ángulo es convención, no dato) y solo en ÁNGULO: la distancia
 * al centro —lo medido— se conserva, salvo el mínimo para no quedar debajo de «Tú». Lo que tiene GPS no se
 * toca. Determinista (sin azar). Coordenadas de escena (radio del mapa = 10).
 */
export function separarMarcas<M extends { id: string; x: number; z: number; senal: DetectedSignal }>(
  marcas: readonly M[],
  opciones: { distancia?: number; radioCentro?: number; vueltas?: number } = {},
): M[] {
  const minimo = opciones.distancia ?? 2.1;
  const radioCentro = opciones.radioCentro ?? 2;
  const vueltas = opciones.vueltas ?? 60;
  const p = marcas.map((m) => {
    const libre = m.senal.placement.mode !== "gps";
    const r0 = Math.hypot(m.x, m.z);
    return { m, libre, r: libre ? Math.max(radioCentro, r0) : r0, a: Math.atan2(m.z, m.x) };
  });
  const xy = (q: { r: number; a: number }) => [Math.cos(q.a) * q.r, Math.sin(q.a) * q.r] as const;
  for (let v = 0; v < vueltas; v++) {
    let movio = false;
    for (let i = 0; i < p.length; i++) {
      for (let j = i + 1; j < p.length; j++) {
        const A = p[i], B = p[j];
        if (!A.libre && !B.libre) continue;
        const [ax, az] = xy(A), [bx, bz] = xy(B);
        const d = Math.hypot(ax - bx, az - bz);
        if (d >= minimo) continue;
        movio = true;
        // Empuje angular: lo que falta, repartido entre las libres, en el sentido que ya las separa.
        let sentido = Math.sign(Math.atan2(Math.sin(B.a - A.a), Math.cos(B.a - A.a)));
        if (sentido === 0) sentido = A.m.id < B.m.id ? 1 : -1;
        const falta = (minimo - d) * 0.55;
        const libres = Number(A.libre) + Number(B.libre);
        if (A.libre) A.a -= (sentido * falta) / (A.r * libres);
        if (B.libre) B.a += (sentido * falta) / (B.r * libres);
      }
    }
    if (!movio) break;
  }
  return p.map((q) => {
    if (!q.libre) return q.m;
    const [x, z] = xy(q);
    return { ...q.m, x, z };
  });
}
