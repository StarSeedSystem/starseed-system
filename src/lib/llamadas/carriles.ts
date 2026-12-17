/**
 * carriles — un carril estable por flujo de la llamada (LLA1110D). Lógica PURA (el tiempo se inyecta).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Antes la llamada tenía UN medio y lo decidían dos señales que se contradecían (ver
 * architecture/llamadas-telefonia.md § «Carriles por flujo»): el medio daba un salto cada medio segundo.
 * Ahora cada flujo —señalización, voz, vídeo de cámara, pantalla y datos— tiene su carril, elegido entre
 * los carriles que de verdad están arriba, con estas reglas:
 *  · Voz: estabilidad y poco retardo. Se queda donde funciona; solo se mueve si su carril está caído o
 *    degradado de forma SOSTENIDA (EVIDENCIA) y una sola vez por ENFRIAMIENTO. Que aparezca otro carril
 *    mejor nunca la mueve.
 *  · Vídeo y pantalla: capacidad. WebRTC (o un carril Wi-Fi) si lo hay; vídeo ligero por el enlace de
 *    datos si solo hay Bluetooth. Suben a un carril mejor con histéresis (sano durante EVIDENCIA).
 *  · Cada flujo cae y vuelve por su cuenta sin tocar a los demás.
 *  · La persona puede forzar un carril por flujo; si el forzado no está arriba, manda la elección automática.
 *  · Desempate entre los dos extremos: decide el DIRECTOR (el par descortés de la negociación, id menor) y
 *    el otro sigue lo que el director hace con la voz (ver `soyDirector`).
 */

export type Flujo = "senal" | "voz" | "video" | "pantalla" | "datos";
export type Carril = "webrtc" | "awdl" | "wifi-aware" | "wifi-direct" | "lan-tcp" | "ble-l2cap" | "ble-gatt";

export const FLUJOS: readonly Flujo[] = ["senal", "voz", "video", "pantalla", "datos"];
export const CARRILES: readonly Carril[] = ["webrtc", "awdl", "wifi-aware", "wifi-direct", "lan-tcp", "ble-l2cap", "ble-gatt"];

/** Una medida de salud de un carril, tal como la ve este extremo. */
export interface MuestraCarril {
  carril: Carril;
  arriba: boolean;
  rttMs?: number | null;
  perdidaPct?: number | null;
  kbps?: number | null;
}

export interface ReglaFlujo {
  /** Orden de preferencia para la PRIMERA elección (y para subir, si `subir`). */
  preferencia: readonly Carril[];
  /** Cuánto tiempo seguido hace falta la evidencia (caído/degradado, o mejor y sano) para cambiar. */
  evidenciaMs: number;
  /** Tiempo mínimo entre dos cambios del mismo flujo. */
  enfriamientoMs: number;
  /** ¿Sube a un carril preferido cuando aparece (con histéresis)? La voz NO. */
  subir: boolean;
  /**
   * (MLL1111C) Cuánto tiempo seguido CAÍDO (no degradado) hace falta para dejar el carril si hay otro ya abierto. La voz y la
   * señal se van en el primer tic (0 ms): la comprobación de vida ya dio la evidencia. Sin valor: la mitad de `evidenciaMs`.
   */
  caidaMs?: number;
  /** (MLL1111C) ¿Ordena por capacidad medida los carriles Wi-Fi (directo frente a router)? Vídeo, pantalla y datos. */
  porCapacidad?: boolean;
}

const BLE: readonly Carril[] = ["ble-l2cap", "ble-gatt"];
const IP: readonly Carril[] = ["webrtc", "wifi-direct", "wifi-aware", "awdl", "lan-tcp"];

export const REGLAS: Record<Flujo, ReglaFlujo> = {
  // La señalización va por lo que esté: la prioridad es que llegue (el transporte universal ya reintenta).
  senal: { preferencia: ["lan-tcp", "wifi-direct", "wifi-aware", "awdl", ...BLE, "webrtc"], evidenciaMs: 3_000, enfriamientoMs: 10_000, subir: false, caidaMs: 0 },
  voz: { preferencia: ["webrtc", ...BLE, "lan-tcp", "wifi-direct", "wifi-aware", "awdl"], evidenciaMs: 6_000, enfriamientoMs: 30_000, subir: false, caidaMs: 0 },
  video: { preferencia: [...IP, ...BLE], evidenciaMs: 3_000, enfriamientoMs: 10_000, subir: true, caidaMs: 1_000, porCapacidad: true },
  pantalla: { preferencia: [...IP, ...BLE], evidenciaMs: 3_000, enfriamientoMs: 10_000, subir: true, caidaMs: 1_000, porCapacidad: true },
  datos: { preferencia: ["lan-tcp", "wifi-direct", "wifi-aware", "awdl", "webrtc", ...BLE], evidenciaMs: 3_000, enfriamientoMs: 10_000, subir: true, caidaMs: 1_000, porCapacidad: true },
};

/**
 * (MLL1111C) Comprobación de vida de WebRTC: con el par «conectado», si en este tiempo no entra NINGÚN byte (ni audio, ni
 * vídeo, ni RTCP), el carril se da por caído sin esperar al plazo de ICE (que tarda 5–30 s en decir «disconnected»).
 */
export const SILENCIO_WEBRTC_MS = 1_000;

/**
 * (MLL1111C) Espera antes del reintento n de ICE con una ruta IP viva. LLA1112A: 3, 6, 12, 30, 60 y luego cada 120 s (antes
 * 3, 6, 12 y cada 15 s: en la prueba 39 la Mac reintentó ocho veces en cada llamada solo por Bluetooth, cada 15–35 s, con una
 * ruta anunciada que no llevaba nada, y la ventana decía «Reconectando…» en cada intento).
 */
export function esperaReintentoIce(n: number): number {
  const escala = [3_000, 6_000, 12_000, 30_000, 60_000, 120_000];
  return escala[Math.min(Math.max(0, Math.floor(n)), escala.length - 1)];
}

/**
 * AUD1117 · Cuánto se espera a que vuelva el enlace de una llamada que ya estaba en pie antes de darla por perdida.
 * Antes, los 15 s del motor y los 20 s de la llamada directa eran el fin: un corte corto del Bluetooth colgaba la
 * llamada. Ahora son solo el momento en que se enseña «Reconectando…»; el fin llega a los 90 s.
 */
export const ESPERA_RECONEXION_MS = 90_000;

/**
 * AUD1117 · Momento (20 s) en que la llamada directa enseña «Reconectando…» al perder su único enlace. No es el fin:
 * el fin solo llega a `ESPERA_RECONEXION_MS`. El motor de llamadas usa su propio umbral de 15 s (`LIMITE_CONECTANDO_MS`).
 */
export const ESPERA_RECONECTANDO_MS = 20_000;

/** AUD1117 · Motivo visible en los dos extremos cuando el enlace no vuelve en `ESPERA_RECONEXION_MS`. */
export const MOTIVO_RECONEXION_AGOTADA = `Se perdió el enlace con el otro aparato y no volvió en ${Math.round(ESPERA_RECONEXION_MS / 1000)} s. Comprueba que sigue cerca y vuelve a intentarlo.`;

/** AUD1117 · Lo que se sabe en un tic de una llamada que se quedó sin enlace. */
export interface EntradaCorteEnlace {
  /** ms desde que se perdió el enlace. */
  sinEnlaceMs: number;
  /** ¿La llamada ya estaba en pie (había audio) antes del corte? */
  estabaEnPie: boolean;
  /** ¿Hay otro carril vivo con ese par? Entonces manda el relevo de siempre. */
  otroCarril: boolean;
  /** ¿El enlace ha vuelto? */
  enlaceVuelve?: boolean;
}

/** «seguir»: el comportamiento de siempre · «reconectando»: esperar sin colgar · «terminar»: la espera se agotó. */
export type DecisionCorteEnlace = "seguir" | "reconectando" | "terminar";

/**
 * AUD1117 · ¿Qué se hace con una llamada en pie que ha perdido su único carril? Pura: el tiempo entra en `sinEnlaceMs`.
 * Un corte de hasta 90 s no cuelga: se espera y vuelve sola al volver el enlace. Pasados 90 s se termina con motivo.
 * Con otro carril vivo, o si la llamada no llegó a estar en pie, no se toca lo que ya hacía el motor.
 */
export function decidirCorteEnlace(e: EntradaCorteEnlace): DecisionCorteEnlace {
  if (e.enlaceVuelve || e.otroCarril) return "seguir";
  if (!e.estabaEnPie) return "seguir";
  return e.sinEnlaceMs >= ESPERA_RECONEXION_MS ? "terminar" : "reconectando";
}

/**
 * LLA1112A: intentos de WebRTC por la MISMA ruta IP (misma fuente: el mismo enlace local, la misma red nativa o el mismo Wi-Fi
 * directo) sin que ICE llegue a conectar; pasado el tope no se vuelve a intentar hasta que la ruta cambie (otra fuente u otro
 * enlace) o vuelva a aparecer tras desaparecer. Cuatro intentos cubren 51 s con la escala de arriba: lo que tarda de sobra
 * una ruta de verdad en dejar pasar ICE (1,5 s en el aparato, prueba 33).
 */
export const TOPE_REINTENTOS_ICE_RUTA = 4;

/** LLA1112A: lo que el motor sabe de la ruta IP hacia un par en un tic. */
export interface EntradaReintentoIce {
  ahora: number;
  /** ¿Hay ruta IP? (lo que dice el transporte: wifi directo, enlace local o red nativa). */
  ip: boolean | null;
  /** Lo visto en el tic anterior. */
  antes: boolean | null;
  /** ¿La ruta lleva tráfico de verdad? (un rtt medido, un enlace Wi-Fi directo activo…). null: no se sabe (se acepta, como antes). */
  conTrafico: boolean | null;
  /** Identidad de la ruta («local:…», «nativo», «wifi-directo»…): un cambio es una ruta nueva. */
  fuente: string | null;
  /** Fuente del último intento. */
  fuenteAnterior: string | null;
  /** Estado WebRTC del par. */
  conexion: string;
  /** Intentos ya hechos con esta fuente sin conectar. */
  intentos: number;
  ultimoIntento: number;
  /**
   * LLA1114G · ¿El sistema avisa de los cambios de red en este aparato? Con aviso, un reintento por temporizador necesita
   * una prueba nueva de ruta (el aviso o una ruta que reaparece); sin aviso, manda la escala de espera de siempre.
   */
  vigilaRed?: boolean;
  /** LLA1114G · Cuándo llegó el último aviso de cambio de red (ms), o null si no ha llegado ninguno. */
  senalRedDesde?: number | null;
}

export type DecisionReintentoIce =
  | { reintentar: true; n: number; motivo: "ruta-nueva" | "vence" | "senal-red" }
  | { reintentar: false; motivo: "conectado" | "sin-ruta" | "sin-trafico" | "tope" | "espera" | "rebote" | "espera-senal" };

/**
 * LLA1112A · ¿Se reintenta ICE ahora? Pura. Solo con una ruta IP que lleva tráfico (o de la que no se sabe, el
 * comportamiento de antes), con la escala de `esperaReintentoIce` contada POR FUENTE y como mucho `TOPE_REINTENTOS_ICE_RUTA`
 * veces por la misma. Una fuente nueva (otro enlace, o la ruta que vuelve tras desaparecer) empieza la cuenta.
 */
export function decidirReintentoIce(e: EntradaReintentoIce): DecisionReintentoIce {
  if (e.conexion === "conectado") return { reintentar: false, motivo: "conectado" };
  if (e.ip !== true) return { reintentar: false, motivo: "sin-ruta" };
  if (e.conTrafico === false) return { reintentar: false, motivo: "sin-trafico" };
  const nueva = e.antes === false || (e.fuente !== null && e.fuente !== e.fuenteAnterior);
  const n = nueva ? 0 : e.intentos;
  if (n >= TOPE_REINTENTOS_ICE_RUTA) return { reintentar: false, motivo: "tope" };
  if (e.ahora - e.ultimoIntento < 1500) return { reintentar: false, motivo: "rebote" };
  if (nueva) {
    // LLA1114G · Un cambio de FUENTE sin que la ruta llegue a desaparecer (local → nativo → local…) no es una ruta nueva
    // si hace poco que un intento no conectó: prueba 42, 22:25:03 y 22:25:13, con la tableta sin Wi-Fi.
    const soloFuente = e.antes !== false;
    const aviso = typeof e.senalRedDesde === "number" && e.senalRedDesde > e.ultimoIntento;
    if (e.vigilaRed && soloFuente && !aviso && e.intentos > 0 && e.ahora - e.ultimoIntento < 30_000) return { reintentar: false, motivo: "espera-senal" };
    return { reintentar: true, n: 1, motivo: "ruta-nueva" };
  }
  const caida = e.conexion === "fallida" || e.conexion === "reconectando";
  if (!caida) return { reintentar: false, motivo: "espera" };
  // LLA1114G · Prueba 42: con la tableta sin Wi-Fi la Mac reintentó cuatro veces en 16 s por «rutas» que el registro daba por
  // vivas (un rtt de antes de la caída). Un intento que no conectó es la mejor prueba de que esa ruta no lleva nada: el
  // siguiente espera a una prueba NUEVA (aviso de cambio de red, o la ruta que desaparece y vuelve: `nueva`), no a un reloj.
  if (e.vigilaRed) {
    const aviso = typeof e.senalRedDesde === "number" && e.senalRedDesde > e.ultimoIntento;
    if (aviso) return { reintentar: true, n: n + 1, motivo: "senal-red" };
    return { reintentar: false, motivo: "espera-senal" };
  }
  if (e.ahora - e.ultimoIntento >= esperaReintentoIce(n)) return { reintentar: true, n: n + 1, motivo: "vence" };
  return { reintentar: false, motivo: "espera" };
}

/** (MLL1111C) Carriles Wi-Fi que compiten por capacidad: el directo entre neuronas frente al router (red local). */
const POR_CAPACIDAD: readonly Carril[] = ["wifi-direct", "wifi-aware", "awdl", "lan-tcp"];

/** (MLL1111C) Histéresis: otro carril tiene que medir un 25 % más que el actual para quitarle el sitio. */
export const MARGEN_CAPACIDAD = 1.25;

/** (MLL1111C) Capacidad útil de un carril: kb/s medidos penalizados por el retardo (100 ms de ida y vuelta la parten a la mitad). */
export function capacidadCarril(m: MuestraCarril | undefined | null): number | null {
  if (!m || !m.arriba || typeof m.kbps !== "number" || !(m.kbps > 0)) return null;
  const rtt = typeof m.rttMs === "number" && m.rttMs > 0 ? m.rttMs : 0;
  return (m.kbps * 100) / (100 + rtt);
}

/**
 * (MLL1111C, petición 8 de Alex) Orden de preferencia con los carriles Wi-Fi reordenados por capacidad medida: si el Wi-Fi
 * directo entre las neuronas mide más que la red del router, va delante (y al revés). Solo cuando hay al menos DOS carriles
 * Wi-Fi medidos; los demás conservan su sitio. `actual` lleva la ventaja de la histéresis (`MARGEN_CAPACIDAD`).
 */
export function ordenPorCapacidad(pref: readonly Carril[], porCarril: ReadonlyMap<Carril, MuestraCarril>, actual: Carril | null): Carril[] {
  const medidos = pref.filter((c) => POR_CAPACIDAD.includes(c) && capacidadCarril(porCarril.get(c)) !== null);
  if (medidos.length < 2) return [...pref];
  const efectiva = (c: Carril) => (capacidadCarril(porCarril.get(c)) ?? 0) * (c === actual ? MARGEN_CAPACIDAD : 1);
  const ordenados = [...medidos].sort((a, b) => efectiva(b) - efectiva(a) || pref.indexOf(a) - pref.indexOf(b));
  let k = 0;
  return pref.map((c) => (medidos.includes(c) ? ordenados[k++] : c));
}

/** Umbrales de «sano» (los mismos que `nivelCalidadVoz` usa para «mala»). */
export function carrilSano(m: MuestraCarril | undefined | null): boolean {
  if (!m || !m.arriba) return false;
  if ((m.perdidaPct ?? 0) >= 15) return false;
  if ((m.rttMs ?? 0) >= 1200) return false;
  return true;
}

/** ¿Este extremo decide (director) frente a ese par? El descortés de la negociación (id menor), así es la misma regla en los dos. */
export function soyDirector(miId: string, otroId: string): boolean {
  return miId < otroId;
}

export function esCarrilBle(c: Carril | null | undefined): boolean {
  return c === "ble-l2cap" || c === "ble-gatt";
}

export function esCarrilIp(c: Carril | null | undefined): boolean {
  return !!c && !esCarrilBle(c);
}

export interface CambioCarril {
  flujo: Flujo;
  de: Carril | null;
  a: Carril | null;
  motivo: string;
  /** Las muestras que sostienen la decisión (para el registro). */
  muestras: string;
}

interface EstadoFlujo {
  actual: Carril | null;
  ultimoCambio: number;
  /** Desde cuándo el carril actual está caído o degradado (null: sano). */
  maloDesde: number | null;
  /** Candidato mejor y desde cuándo está sano sin interrupción (solo flujos que suben). */
  mejor: Carril | null;
  mejorDesde: number | null;
}

/** Texto corto de las muestras: «ble-l2cap:ok rtt=80 · webrtc:caido». */
export function textoMuestras(ms: readonly MuestraCarril[]): string {
  return ms
    .map((m) => {
      if (!m.arriba) return `${m.carril}:caido`;
      const p: string[] = [`${m.carril}:${carrilSano(m) ? "ok" : "mal"}`];
      if (typeof m.rttMs === "number") p.push(`rtt=${Math.round(m.rttMs)}`);
      if (typeof m.perdidaPct === "number" && m.perdidaPct > 0) p.push(`perd=${Math.round(m.perdidaPct)}%`);
      if (typeof m.kbps === "number") p.push(`kbps=${Math.round(m.kbps)}`);
      return p.join(" ");
    })
    .join(" · ");
}

/**
 * Elige y mantiene el carril de cada flujo. Una instancia por par. `actualizar` es la única entrada: con las
 * muestras de ahora devuelve los cambios (normalmente ninguno). Es determinista: mismas muestras y mismo
 * tiempo → misma respuesta, así los dos extremos convergen.
 */
export class SelectorCarriles {
  private readonly e = new Map<Flujo, EstadoFlujo>();
  private readonly forzados = new Map<Flujo, Carril>();
  private readonly reglas: Record<Flujo, ReglaFlujo>;

  constructor(reglas: Partial<Record<Flujo, Partial<ReglaFlujo>>> = {}) {
    const r = {} as Record<Flujo, ReglaFlujo>;
    for (const f of FLUJOS) r[f] = { ...REGLAS[f], ...(reglas[f] ?? {}) };
    this.reglas = r;
    for (const f of FLUJOS) this.e.set(f, { actual: null, ultimoCambio: -Infinity, maloDesde: null, mejor: null, mejorDesde: null });
  }

  carril(f: Flujo): Carril | null {
    return this.e.get(f)!.actual;
  }

  forzado(f: Flujo): Carril | null {
    return this.forzados.get(f) ?? null;
  }

  /** La persona fuerza (o suelta, con null) el carril de un flujo. Se aplica en el siguiente `actualizar`. */
  forzar(f: Flujo, c: Carril | null): void {
    if (c) this.forzados.set(f, c);
    else this.forzados.delete(f);
  }

  /** El otro extremo (director) movió este flujo: se sigue sin esperar evidencia propia, y cuenta como cambio (enfriamiento). */
  seguir(f: Flujo, c: Carril | null, ahora: number): CambioCarril | null {
    const s = this.e.get(f)!;
    if (s.actual === c) return null;
    const de = s.actual;
    s.actual = c;
    s.ultimoCambio = ahora;
    s.maloDesde = null;
    s.mejor = null;
    s.mejorDesde = null;
    return { flujo: f, de, a: c, motivo: "sigue-al-director", muestras: "" };
  }

  /**
   * Fija el carril a lo que pasa DE VERDAD (la voz arrancó por un carril, la señal va por el enlace directo). No arranca
   * el enfriamiento salvo que antes ya hubiera carril (un cambio real).
   */
  fijar(f: Flujo, c: Carril | null, ahora: number): CambioCarril | null {
    const s = this.e.get(f)!;
    if (s.actual === c) return null;
    const de = s.actual;
    if (de !== null) s.ultimoCambio = ahora;
    s.actual = c;
    s.maloDesde = null;
    s.mejor = null;
    s.mejorDesde = null;
    return { flujo: f, de, a: c, motivo: "arranque", muestras: "" };
  }

  /** El orden de preferencia de ese flujo ahora (MLL1111C: con los carriles Wi-Fi ordenados por capacidad si el flujo la pide). */
  private orden(f: Flujo, porCarril: Map<Carril, MuestraCarril>): readonly Carril[] {
    const r = this.reglas[f];
    return r.porCapacidad ? ordenPorCapacidad(r.preferencia, porCarril, this.e.get(f)!.actual) : r.preferencia;
  }

  /** Carriles que pueden llevar ese flujo, en su orden de preferencia, entre los que están arriba. */
  private candidatos(f: Flujo, porCarril: Map<Carril, MuestraCarril>, puede: (f: Flujo, c: Carril) => boolean): Carril[] {
    return this.orden(f, porCarril).filter((c) => puede(f, c) && carrilSano(porCarril.get(c)));
  }

  /**
   * Revisa todos los flujos (o los de `solo`). `puede(f, c)`: si ese carril sabe llevar ese flujo en este
   * aparato (p. ej. la voz por `lan-tcp` no existe: con IP la voz va por WebRTC).
   */
  actualizar(muestras: readonly MuestraCarril[], ahora: number, puede: (f: Flujo, c: Carril) => boolean = () => true, solo: readonly Flujo[] = FLUJOS): CambioCarril[] {
    const porCarril = new Map<Carril, MuestraCarril>();
    for (const m of muestras) porCarril.set(m.carril, m);
    const texto = textoMuestras(muestras);
    const cambios: CambioCarril[] = [];
    for (const f of solo) {
      const regla = this.reglas[f];
      const s = this.e.get(f)!;
      const cands = this.candidatos(f, porCarril, puede);
      const mover = (a: Carril | null, motivo: string) => {
        if (a === s.actual) return;
        cambios.push({ flujo: f, de: s.actual, a, motivo, muestras: texto });
        // La primera elección no es un «cambio»: no arranca el enfriamiento (si no, el primer carril mejor esperaría de más).
        if (s.actual !== null) s.ultimoCambio = ahora;
        s.actual = a;
        s.maloDesde = null;
        s.mejor = null;
        s.mejorDesde = null;
      };
      // 1) Forzado por la persona y arriba: manda (sin esperar).
      const forz = this.forzados.get(f);
      if (forz && puede(f, forz) && porCarril.get(forz)?.arriba) {
        if (s.actual !== forz) mover(forz, "forzado");
        continue;
      }
      // 2) Primera elección: el preferido que esté sano.
      if (s.actual === null) {
        if (cands.length) mover(cands[0], "primera-eleccion");
        continue;
      }
      // 3) ¿El actual está sano?
      const actual = porCarril.get(s.actual);
      const sano = carrilSano(actual) && puede(f, s.actual);
      if (!sano) {
        if (s.maloDesde === null) s.maloDesde = ahora;
        const caido = !actual?.arriba;
        // Caído del todo: basta media evidencia; degradado: la evidencia entera. Siempre con enfriamiento,
        // salvo que el carril haya desaparecido y haya otro (no se deja el flujo sin carril por el enfriamiento).
        // (MLL1111C) Caído: `caidaMs` (voz y señal, el primer tic; vídeo y datos, 1 s). Antes: media evidencia (3 s la voz).
        const espera = caido ? (regla.caidaMs ?? regla.evidenciaMs / 2) : regla.evidenciaMs;
        const enfriado = ahora - s.ultimoCambio >= regla.enfriamientoMs || caido;
        if (ahora - s.maloDesde >= espera && enfriado) {
          const destino = cands.find((c) => c !== s.actual) ?? null;
          if (destino) mover(destino, caido ? `${s.actual}-caido` : `${s.actual}-degradado`);
          else if (caido && !cands.length) mover(null, `${s.actual}-caido-sin-alternativa`);
        }
        continue;
      }
      s.maloDesde = null;
      // 4) Sano. La voz se queda; los flujos que suben miran si hay uno preferido sano de forma sostenida.
      if (!regla.subir) continue;
      const orden = this.orden(f, porCarril);
      const iActual = orden.indexOf(s.actual);
      const mejor = cands.find((c) => orden.indexOf(c) < iActual) ?? null;
      if (!mejor) {
        s.mejor = null;
        s.mejorDesde = null;
        continue;
      }
      if (s.mejor !== mejor) {
        s.mejor = mejor;
        s.mejorDesde = ahora;
      }
      if (ahora - (s.mejorDesde ?? ahora) >= regla.evidenciaMs && ahora - s.ultimoCambio >= regla.enfriamientoMs) {
        // (MLL1111C) Si sube porque mide más (y no por el orden de siempre), lo dice.
        const porCapacidad = regla.preferencia.indexOf(mejor) > regla.preferencia.indexOf(s.actual);
        mover(mejor, porCapacidad ? `${mejor}-mas-capacidad` : `${mejor}-mejor-sostenido`);
      }
    }
    return cambios;
  }

  /** Foto para la interfaz: el carril de cada flujo, y el forzado si lo hay. */
  foto(): Record<Flujo, { carril: Carril | null; forzado: Carril | null }> {
    const out = {} as Record<Flujo, { carril: Carril | null; forzado: Carril | null }>;
    for (const f of FLUJOS) out[f] = { carril: this.e.get(f)!.actual, forzado: this.forzados.get(f) ?? null };
    return out;
  }
}

/**
 * VOZ1216 · Lo que dice la ventana cuando el otro aparato no puede llevar la voz por el carril que se forzó a mano
 * («El otro aparato no puede llevar la voz por Bluetooth ahora»). Quien forzó no se queda sordo: la voz sigue por WebRTC.
 */
export function textoRechazoVozForzada(carril: Carril | null): string {
  return `El otro aparato no puede llevar la voz por ${etiquetaCarril(carril)} ahora`;
}

/** Nombre corto para la persona: «Bluetooth», «Wi-Fi directo», «red local»… */
export function etiquetaCarril(c: Carril | null): string {
  switch (c) {
    case "webrtc":
      return "WebRTC";
    case "awdl":
      return "AWDL";
    case "wifi-aware":
      return "Wi-Fi Aware";
    case "wifi-direct":
      return "Wi-Fi directo";
    case "lan-tcp":
      return "red local";
    case "ble-l2cap":
    case "ble-gatt":
      return "Bluetooth";
    default:
      return "—";
  }
}

/** «Voz: Bluetooth · Vídeo: Wi-Fi directo» (solo los flujos con carril). */
export function textoCarriles(f: Partial<Record<Flujo, { carril: Carril | null }>>): string {
  const nombres: Record<Flujo, string> = { senal: "Señal", voz: "Voz", video: "Vídeo", pantalla: "Pantalla", datos: "Datos" };
  return (["voz", "video", "pantalla"] as Flujo[])
    .filter((k) => f[k]?.carril)
    .map((k) => `${nombres[k]}: ${etiquetaCarril(f[k]!.carril)}`)
    .join(" · ");
}

/**
 * Limitador del registro: como mucho `max` líneas por clave cada `ventanaMs` (por defecto 4 por minuto).
 * Devuelve true si se puede anotar.
 */
export class LimiteRegistro {
  private readonly t = new Map<string, number[]>();
  constructor(
    private readonly max = 4,
    private readonly ventanaMs = 60_000,
  ) {}
  puede(clave: string, ahora: number): boolean {
    const l = (this.t.get(clave) ?? []).filter((x) => ahora - x < this.ventanaMs);
    if (l.length >= this.max) {
      this.t.set(clave, l);
      return false;
    }
    l.push(ahora);
    this.t.set(clave, l);
    return true;
  }
}
