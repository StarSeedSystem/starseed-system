/**
 * posiciones-radar — dónde va cada aparato en el radar 2D de Señales (SEN1220R · 2026-12-21).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Dos pasos, los dos puros (sin React, sin DOM, sin `node:*`, sin azar):
 *
 * 1 · `estimarPosicion`: de las MEDIDAS reales de un aparato a una distancia y un ángulo, diciendo de qué
 *     fuente salen y con qué incertidumbre. Orden de preferencia:
 *       · «gps»      — coordenadas de los dos extremos (la tuya y la suya): distancia y rumbo verdaderos.
 *       · «rssi»     — potencia recibida con el modelo log-distancia de su tipo de antena (tabla
 *                      `MODELO_RSSI`, abajo): metros con su incertidumbre; el RUMBO no se sabe.
 *       · «red local» — hay un enlace directo ABIERTO por Bluetooth o por la misma red local: está a tu alrededor. La
 *                      distancia es el alcance típico de ese medio, no una medida, y se dice.
 *       · «rtt»      — ida y vuelta medida del enlace: dice lo «cerca» que está por la red, NO metros (la
 *                      ida y vuelta la dominan el procesado y los saltos de red, no la luz).
 *       · «saltos»   — solo se sabe cuántos saltos hay hasta él (malla LoRa, relevo de otra neurona): anillo
 *                      exterior.
 *       · «sin medir» — nada medido: el borde, y se dice así.
 *     El GPS solo da distancia y rumbo cuando los dos puntos se separan más que su precisión; por debajo de eso se
 *     prefiere la potencia o el enlace directo, y si no los hay se avisa de que el rumbo no es fiable. Y una
 *     coordenada vieja que contradice a un enlace directo abierto ahora mismo pierde (el aparato se movió).
 *     Sin rumbo medido, el ángulo es ESTABLE (derivado del id): el aparato no baila entre lecturas.
 *
 * 2 · `colocarEnRadar`: lleva esas posiciones a un lienzo de cualquier proporción (centrado, radio = lado
 *     corto) y hace una pasada de separación para que ninguna marca ni etiqueta se encime, ni tape a «Tú».
 *     Primero mueve en ÁNGULO (el radio, que es lo medido, no cambia); si no cabe, empuja hacia fuera pero
 *     CONSERVANDO EL ORDEN RADIAL (nadie más lejano acaba dentro de uno más cercano). Cada posición dice
 *     cuánto se acomodó (`desplazadoRad`, `desplazadoRadio`).
 *
 * Escala radial (fracción del radio del radar), por zonas que no se mezclan:
 *   metros (gps/rssi/red local) [0,16 … 0,68], log de 1 m a 10 km · red (rtt) [0,71 … 0,80], log de 1 a 1000 ms ·
 *   saltos [0,84 … 0,92] · sin medir 0,96.
 */

export type FuentePosicion = "gps" | "rssi" | "red local" | "rtt" | "saltos" | "sin medir";
export type TipoRadio = "ble" | "wifi" | "lora" | "otro";

export interface Coordenada {
  lat: number;
  lon: number;
  /** Precisión declarada (m), si se sabe. */
  precisionM?: number | null;
}

/**
 * Modelo log-distancia: RSSI(d) = RSSI(1 m) − 10·n·log10(d). σ es el desvanecimiento típico (dB) con el que se
 * calcula la incertidumbre: d·10^(σ/(10n)) por arriba.
 *   · BLE: −59 dBm a 1 m es la «potencia medida» de referencia de iBeacon/Eddystone con 0 dBm de emisión;
 *     n = 2 (interior despejado) y σ = 6 dB (cuerpos, paredes).
 *   · Wi-Fi 2,4 GHz: −40 dBm a 1 m (punto de acceso doméstico, ~20 dBm de emisión); n = 3 (interior con
 *     paredes) y σ = 7 dB.
 *   · LoRa 868/915 MHz: 14 dBm de emisión (tope EU868 de Meshtastic) − 31 dB de pérdida en espacio libre a 1 m
 *     = −17 dBm; n = 2,7 (exterior con obstáculos) y σ = 8 dB.
 *   · Otro: valores conservadores (−45 dBm, n = 3, σ = 9 dB).
 */
export const MODELO_RSSI: Record<TipoRadio, { rssi1m: number; n: number; sigmaDb: number; fuente: string }> = {
  ble: { rssi1m: -59, n: 2, sigmaDb: 6, fuente: "referencia iBeacon/Eddystone (0 dBm), interior despejado" },
  wifi: { rssi1m: -40, n: 3, sigmaDb: 7, fuente: "punto de acceso doméstico a 2,4 GHz, interior con paredes" },
  lora: { rssi1m: -17, n: 2.7, sigmaDb: 8, fuente: "14 dBm de emisión y 31 dB de pérdida a 1 m, exterior con obstáculos" },
  otro: { rssi1m: -45, n: 3, sigmaDb: 9, fuente: "valores conservadores" },
};

/**
 * Alcance típico de un enlace directo abierto (m): dónde se dibuja y con qué margen. No es una medida: Bluetooth
 * alcanza unos 10 m con paredes y la red local cubre una casa u oficina.
 */
export const ALCANCE_LOCAL = {
  ble: { distanciaM: 5, incertidumbreM: 10, texto: "Bluetooth" },
  wifi: { distanciaM: 15, incertidumbreM: 35, texto: "la misma red local" },
} as const;
export type EnlaceLocalMedio = keyof typeof ALCANCE_LOCAL;

/** Una coordenada medida hace más que esto ya no sirve para colocar a nadie. */
export const COORDENADA_CADUCA_MS = 24 * 60 * 60_000;
/** Pasado esto, la posición se rotula como «última conocida». */
export const COORDENADA_VIVA_MS = 3 * 60_000;
/** Más lejos que esto no hay enlace Bluetooth ni de red local doméstica: la coordenada vieja miente. */
const MAX_LOCAL_M = 300;

/** Zonas radiales (fracción del radio). */
export const ZONAS = {
  metros: { desde: 0.16, hasta: 0.68 },
  red: { desde: 0.71, hasta: 0.8 },
  saltos: { desde: 0.84, hasta: 0.92 },
  sinMedir: { desde: 0.96, hasta: 0.96 },
} as const;

const DOS_PI = Math.PI * 2;

function limitar(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

function finito(x: unknown): x is number {
  return typeof x === "number" && Number.isFinite(x);
}

/** Distancia (m) e incertidumbre (m) por RSSI con el modelo de su antena. */
export function distanciaPorRssi(rssiDbm: number, tipo: TipoRadio): { distanciaM: number; incertidumbreM: number } {
  const m = MODELO_RSSI[tipo] ?? MODELO_RSSI.otro;
  const d = Math.max(0.1, 10 ** ((m.rssi1m - rssiDbm) / (10 * m.n)));
  const factor = 10 ** (m.sigmaDb / (10 * m.n));
  return { distanciaM: d, incertidumbreM: d * (factor - 1) };
}

/**
 * Distancia (m, haversine) y ángulo de PANTALLA de `b` visto desde `a`: 0 = este (derecha), −π/2 = norte
 * (arriba), porque la y del SVG crece hacia abajo.
 */
export function distanciaGps(a: Coordenada, b: Coordenada): { distanciaM: number; angulo: number } {
  const R = 6_371_000;
  const rad = Math.PI / 180;
  const f1 = a.lat * rad, f2 = b.lat * rad;
  const df = (b.lat - a.lat) * rad, dl = (b.lon - a.lon) * rad;
  const h = Math.sin(df / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2;
  const distanciaM = 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  // Rumbo inicial (0 = norte, horario) → ángulo de pantalla.
  const y = Math.sin(dl) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  const rumbo = Math.atan2(y, x);
  return { distanciaM, angulo: normalizarAngulo(rumbo - Math.PI / 2, true) };
}

function normalizarAngulo(a: number, centrado = false): number {
  let r = a % DOS_PI;
  if (r < 0) r += DOS_PI;
  if (centrado && r > Math.PI) r -= DOS_PI;
  return r;
}

/** Ángulo estable en [0, 2π) derivado del id (FNV-1a): sin rumbo medido, el aparato no baila. */
export function anguloEstable(id: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h = (h ^ (h >>> 15)) >>> 0;
  return ((h % 3600) / 3600) * DOS_PI;
}

export interface MedidasAparato {
  id: string;
  tipoRadio?: TipoRadio;
  rssiDbm?: number | null;
  /** Distancia RF ya estimada por su fuente (p. ej. SNR del radio LoRa) cuando no hay RSSI. */
  distanciaRfM?: number | null;
  incertidumbreRfM?: number | null;
  rttMs?: number | null;
  saltos?: number | null;
  gps?: Coordenada | null;
  /** Hace cuánto se midió la más vieja de las dos coordenadas (ms); null = no se sabe. */
  gpsEdadMs?: number | null;
  /** Enlace directo abierto ahora mismo con él (el más corto): por eso está cerca. */
  enlaceLocal?: EnlaceLocalMedio | null;
  /** Distancia y ángulo GPS ya calculados por su fuente (los dos extremos con GPS). */
  gpsCalculado?: { distanciaM: number; angulo: number; precisionM: number | null } | null;
}

export interface PosicionEstimada {
  id: string;
  fuente: FuentePosicion;
  distanciaM: number | null;
  incertidumbreM: number | null;
  rttMs: number | null;
  saltos: number | null;
  /** Ángulo de pantalla (rad). */
  angulo: number;
  /** El ángulo es un rumbo medido (GPS) y no una convención. */
  anguloMedido: boolean;
  /** Fracción del radio del radar (0..1). */
  radio: number;
  /** Explicación honesta, para el texto accesible y la ficha. */
  detalle: string;
}

function log01(x: number, lo: number, hi: number): number {
  return limitar((Math.log10(limitar(x, lo, hi)) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)), 0, 1);
}

/** Fracción del radio para una fuente y su medida. */
export function radioDe(p: Pick<PosicionEstimada, "fuente" | "distanciaM" | "rttMs" | "saltos">): number {
  switch (p.fuente) {
    case "gps":
    case "rssi":
    case "red local":
      return ZONAS.metros.desde + (ZONAS.metros.hasta - ZONAS.metros.desde) * log01(p.distanciaM ?? 1, 1, 10_000);
    case "rtt":
      return ZONAS.red.desde + (ZONAS.red.hasta - ZONAS.red.desde) * log01(p.rttMs ?? 1, 1, 1000);
    case "saltos":
      return Math.min(ZONAS.saltos.hasta, ZONAS.saltos.desde + 0.04 * Math.max(0, Math.min(2, (p.saltos ?? 1) - 1)));
    default:
      return ZONAS.sinMedir.desde;
  }
}

function metros(m: number): string {
  if (m >= 1000) return `${(m / 1000).toFixed(m >= 10_000 ? 0 : 1)} km`;
  if (m >= 10) return `${Math.round(m)} m`;
  return `${m.toFixed(1)} m`;
}

function hace(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${min} min`;
  return `${Math.round(min / 60)} h`;
}

/** De las medidas a una posición, con su fuente. `yo.gps`: tus coordenadas (sin ellas, el GPS ajeno no sirve). */
export function estimarPosicion(m: MedidasAparato, yo: { gps?: Coordenada | null }): PosicionEstimada {
  const base = { id: m.id, rttMs: finito(m.rttMs) ? m.rttMs : null, saltos: finito(m.saltos) ? m.saltos : null };
  const conRadio = (p: Omit<PosicionEstimada, "radio">): PosicionEstimada => ({ ...p, radio: radioDe(p) });

  if (m.gpsCalculado && finito(m.gpsCalculado.distanciaM) && finito(m.gpsCalculado.angulo)) {
    const g = m.gpsCalculado;
    return conRadio({
      ...base, fuente: "gps", distanciaM: g.distanciaM, incertidumbreM: g.precisionM, angulo: g.angulo, anguloMedido: true,
      detalle: `GPS de los dos extremos: a ${metros(g.distanciaM)}${g.precisionM != null ? ` (±${metros(g.precisionM)})` : ""}, rumbo real.`,
    });
  }
  const local = m.enlaceLocal ? ALCANCE_LOCAL[m.enlaceLocal] : null;
  const hayRf = finito(m.rssiDbm) || (finito(m.distanciaRfM) && m.distanciaRfM > 0);
  if (m.gps && yo.gps && finito(m.gps.lat) && finito(m.gps.lon) && finito(yo.gps.lat) && finito(yo.gps.lon)) {
    const g = distanciaGps(yo.gps, m.gps);
    const prec = (m.gps.precisionM ?? 0) + (yo.gps.precisionM ?? 0);
    const edad = finito(m.gpsEdadMs) ? m.gpsEdadMs : 0;
    const vieja = edad > COORDENADA_VIVA_MS;
    // Los dos puntos caben en su margen de error: el GPS solo dice «aquí al lado», no hacia dónde.
    const dentroDelMargen = g.distanciaM <= prec;
    const contradicha = vieja && local != null && g.distanciaM - prec > MAX_LOCAL_M;
    if (edad <= COORDENADA_CADUCA_MS && !contradicha && !(dentroDelMargen && (hayRf || local))) {
      return conRadio({
        ...base, fuente: "gps", distanciaM: g.distanciaM, incertidumbreM: prec > 0 ? prec : null,
        angulo: dentroDelMargen && prec > 0 ? anguloEstable(m.id) : g.angulo, anguloMedido: !(dentroDelMargen && prec > 0),
        detalle: `Ubicación de los dos aparatos: a ${metros(g.distanciaM)}${prec > 0 ? ` (±${metros(prec)})` : ""}, ${
          dentroDelMargen && prec > 0 ? "más cerca que su margen de error, así que el rumbo no se sabe" : "rumbo real"
        }.${vieja ? ` Última posición conocida, medida hace ${hace(edad)}.` : ""}`,
      });
    }
  }
  const angulo = anguloEstable(m.id);
  const tipo = m.tipoRadio ?? "otro";
  if (finito(m.rssiDbm)) {
    const r = distanciaPorRssi(m.rssiDbm, tipo);
    return conRadio({
      ...base, fuente: "rssi", distanciaM: r.distanciaM, incertidumbreM: r.incertidumbreM, angulo, anguloMedido: false,
      detalle: `Estimada por la potencia recibida (${Math.round(m.rssiDbm)} dBm, modelo de ${tipo}): ~${metros(r.distanciaM)} (±${metros(r.incertidumbreM)}). El rumbo no se sabe.`,
    });
  }
  if (finito(m.distanciaRfM) && m.distanciaRfM > 0) {
    return conRadio({
      ...base, fuente: "rssi", distanciaM: m.distanciaRfM, incertidumbreM: finito(m.incertidumbreRfM) ? m.incertidumbreRfM : null,
      angulo, anguloMedido: false,
      detalle: `Estimada por la señal de radio que dio su fuente: ~${metros(m.distanciaRfM)}. El rumbo no se sabe.`,
    });
  }
  if (local) {
    return conRadio({
      ...base, fuente: "red local", distanciaM: local.distanciaM, incertidumbreM: local.incertidumbreM, angulo, anguloMedido: false,
      detalle: `Enlace directo abierto por ${local.texto}${base.rttMs != null ? ` (${Math.round(base.rttMs)} ms)` : ""}: está cerca de ti. La distancia es el alcance típico de ese medio, no una medida, y el rumbo no se sabe.`,
    });
  }
  if (base.rttMs != null) {
    return conRadio({
      ...base, fuente: "rtt", distanciaM: null, incertidumbreM: null, angulo, anguloMedido: false,
      detalle: `Ida y vuelta medida de ${Math.round(base.rttMs)} ms: dice lo cerca que está por la red, no son metros.`,
    });
  }
  if (base.saltos != null) {
    return conRadio({
      ...base, fuente: "saltos", distanciaM: null, incertidumbreM: null, angulo, anguloMedido: false,
      detalle: `Se llega en ${base.saltos} ${base.saltos === 1 ? "salto" : "saltos"}; sin distancia medida.`,
    });
  }
  return conRadio({
    ...base, fuente: "sin medir", distanciaM: null, incertidumbreM: null, angulo, anguloMedido: false,
    detalle: "Sin GPS, potencia, ida y vuelta ni saltos: posición sin medir.",
  });
}

/* ── Colocar en el lienzo, sin encimar ──────────────────────────────────────── */

export interface Lienzo {
  ancho: number;
  alto: number;
  /** Margen libre alrededor del círculo (unidades del lienzo). */
  margen?: number;
}

export interface Caja {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

export interface PosicionRadar extends PosicionEstimada {
  etiqueta: string;
  x: number;
  y: number;
  /** Radio de la marca (unidades del lienzo). */
  radioMarca: number;
  lado: "izq" | "der";
  /** Caja de la etiqueta. */
  caja: Caja;
  /** Cuánto se movió en ángulo para no encimarse (rad, valor absoluto). */
  desplazadoRad: number;
  /** Cuánto se empujó hacia fuera (fracción del radio); 0 si no hizo falta. */
  desplazadoRadio: number;
}

export interface Colocacion {
  centro: { x: number; y: number };
  radioMax: number;
  /** Tamaño de letra de las etiquetas (unidades del lienzo). */
  letra: number;
  /** Lo que ocupa «Tú» en el centro. */
  centroCaja: Caja;
  radioCentro: number;
  posiciones: PosicionRadar[];
}

const MAX_ETIQUETA = 24;

export function recortarEtiqueta(t: string): string {
  const s = t.trim();
  return s.length > MAX_ETIQUETA ? `${s.slice(0, MAX_ETIQUETA - 1)}…` : s;
}

function cajaTotal(p: { x: number; y: number; radioMarca: number; caja: Caja }): Caja {
  const x1 = Math.min(p.x - p.radioMarca, p.caja.x);
  const y1 = Math.min(p.y - p.radioMarca, p.caja.y);
  const x2 = Math.max(p.x + p.radioMarca, p.caja.x + p.caja.ancho);
  const y2 = Math.max(p.y + p.radioMarca, p.caja.y + p.caja.alto);
  return { x: x1, y: y1, ancho: x2 - x1, alto: y2 - y1 };
}

function cruce(a: Caja, b: Caja, holgura = 0): { ox: number; oy: number } | null {
  const ox = Math.min(a.x + a.ancho, b.x + b.ancho) - Math.max(a.x, b.x) + holgura;
  const oy = Math.min(a.y + a.alto, b.y + b.alto) - Math.max(a.y, b.y) + holgura;
  return ox > 0 && oy > 0 ? { ox, oy } : null;
}

/**
 * Pares que se encima(n) (marca + etiqueta de cada uno). Con `centro`, también lo que tapa a «Tú» (par con "yo").
 * Lista vacía = nada se encima.
 */
export function solapes(posiciones: readonly Pick<PosicionRadar, "id" | "x" | "y" | "radioMarca" | "caja">[], centro?: Caja): [string, string][] {
  const out: [string, string][] = [];
  const cajas = posiciones.map(cajaTotal);
  for (let i = 0; i < cajas.length; i++) {
    if (centro && cruce(cajas[i], centro)) out.push(["yo", posiciones[i].id]);
    for (let j = i + 1; j < cajas.length; j++) if (cruce(cajas[i], cajas[j])) out.push([posiciones[i].id, posiciones[j].id]);
  }
  return out;
}

/**
 * Coloca las posiciones en el lienzo. Determinista. `etiqueta` es el texto que se rotula junto a la marca.
 */
export function colocarEnRadar(entrada: readonly (PosicionEstimada & { etiqueta: string })[], lienzo: Lienzo): Colocacion {
  const margen = lienzo.margen ?? 28;
  const centro = { x: lienzo.ancho / 2, y: lienzo.alto / 2 };
  const radioMax = Math.max(40, Math.min(lienzo.ancho, lienzo.alto) / 2 - margen);
  const letra = limitar(radioMax * 0.045, 11, 22);
  const altoEtq = letra * 1.3;
  const radioMarca = Math.max(7, radioMax * 0.026);
  const radioCentro = Math.max(16, radioMax * 0.07);
  const centroCaja: Caja = { x: centro.x - radioCentro, y: centro.y - radioCentro, ancho: radioCentro * 2, alto: radioCentro * 2 };
  const hueco = 4;

  // Orden estable: por radio y luego por id.
  const ordenadas = [...entrada].sort((a, b) => a.radio - b.radio || a.id.localeCompare(b.id));
  const items = ordenadas.map((p) => {
    const etiqueta = recortarEtiqueta(p.etiqueta);
    return {
      p, etiqueta, anchoEtq: Math.max(letra, etiqueta.length * letra * 0.56),
      r0: p.radio * radioMax, r: Math.max(p.radio * radioMax, radioCentro + radioMarca + hueco), a0: p.angulo, a: p.angulo,
    };
  });

  const geometria = (it: (typeof items)[number]) => {
    const x = centro.x + Math.cos(it.a) * it.r;
    const y = centro.y + Math.sin(it.a) * it.r;
    const der = x >= centro.x;
    let lado: "izq" | "der" = der ? "der" : "izq";
    const xDer = x + radioMarca + 6;
    const xIzq = x - radioMarca - 6 - it.anchoEtq;
    if (lado === "der" && xDer + it.anchoEtq > lienzo.ancho) lado = "izq";
    else if (lado === "izq" && xIzq < 0) lado = "der";
    let cx = lado === "der" ? xDer : xIzq;
    cx = limitar(cx, 0, Math.max(0, lienzo.ancho - it.anchoEtq));
    const caja: Caja = { x: cx, y: y - altoEtq / 2, ancho: it.anchoEtq, alto: altoEtq };
    return { id: it.p.id, x, y, radioMarca, caja, lado };
  };

  const maxR = radioMax - radioMarca;
  for (let vuelta = 0; vuelta < 600; vuelta++) {
    const g = items.map(geometria);
    const cajas = g.map(cajaTotal);
    let movio = false;
    for (let i = 0; i < items.length; i++) {
      // «Tú» no se tapa: hacia fuera.
      if (cruce(cajas[i], centroCaja, hueco)) {
        items[i].r = Math.min(maxR, items[i].r + altoEtq * 0.5);
        movio = true;
      }
      for (let j = i + 1; j < items.length; j++) {
        const c = cruce(cajas[i], cajas[j], hueco);
        if (!c) continue;
        movio = true;
        const A = items[i], B = items[j];
        // En ángulo: cada una la mitad de lo que falta, hacia donde ya se separan.
        let s = Math.sign(Math.atan2(Math.sin(B.a - A.a), Math.cos(B.a - A.a)));
        if (s === 0) s = A.p.id < B.p.id ? 1 : -1;
        const falta = Math.min(c.ox, c.oy) + 1;
        A.a -= (s * falta * 0.5) / Math.max(A.r, 1);
        B.a += (s * falta * 0.5) / Math.max(B.r, 1);
        // Si el choque se resiste, la de fuera (o la segunda en el orden) se aleja un poco.
        if (vuelta > 60 && vuelta % 3 === 0) {
          const fuera = B.r >= A.r ? B : A;
          fuera.r = Math.min(maxR, fuera.r + Math.min(altoEtq * 0.6, c.oy + 1));
        }
      }
    }
    // Orden radial: nadie con radio medido mayor queda dentro de uno con radio medido menor.
    let maxPrevio = 0;
    let k = 0;
    while (k < items.length) {
      let fin = k;
      while (fin + 1 < items.length && items[fin + 1].r0 === items[k].r0) fin++;
      let maxGrupo = 0;
      for (let t = k; t <= fin; t++) {
        if (items[t].r < maxPrevio) items[t].r = Math.min(maxR, maxPrevio);
        maxGrupo = Math.max(maxGrupo, items[t].r);
      }
      maxPrevio = Math.max(maxPrevio, maxGrupo);
      k = fin + 1;
    }
    if (!movio) break;
  }

  const g = items.map(geometria);
  const posiciones: PosicionRadar[] = items.map((it, i) => ({
    ...it.p,
    etiqueta: it.etiqueta,
    angulo: normalizarAngulo(it.a),
    x: g[i].x,
    y: g[i].y,
    radioMarca,
    lado: g[i].lado,
    caja: g[i].caja,
    desplazadoRad: Math.abs(Math.atan2(Math.sin(it.a - it.a0), Math.cos(it.a - it.a0))),
    desplazadoRadio: Math.max(0, (it.r - it.r0) / radioMax),
  }));
  // Que «desplazadoRad» sea exactamente 0 cuando no se tocó (comparaciones en las pruebas y en la interfaz).
  for (const p of posiciones) if (p.desplazadoRad < 1e-12) p.desplazadoRad = 0;
  return { centro, radioMax, letra, centroCaja, radioCentro, posiciones: posiciones.sort((a, b) => a.id.localeCompare(b.id)) };
}
