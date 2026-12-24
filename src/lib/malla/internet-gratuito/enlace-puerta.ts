/**
 * internet-gratuito/enlace-puerta — une los límites por antena con la puerta de la malla (INT1222).
 * Lo usa `puerta/servicio.ts`: le dice si la salida propia se presta a la capa pública y le da el ritmo por antena.
 */

import { clasificarConexion } from "@/lib/malla/internet/conexion-limitada";
import type { EstadoConexion } from "@/lib/malla/internet/tipos";
import { gratuitoActivo, type AjustesGratuito } from "./ajustes";
import { crearCapacidadViva } from "./capacidad-viva";
import { bateriaBaja, gamaDeAparato, limiteAntena, ofertaInternet, type Antena, type LimiteAntena, type OfertaInternet } from "./limites-antena";
import { crearRepartoPuertas } from "./reparto-puertas";
import { crearRitmo } from "./ritmo";
import type { EntradaTabla } from "@/lib/malla/puerta/tabla";

/** A partir de aquí una vecina cuenta como que aporta: pesa el doble cuando varias piden a la vez. */
const APORTA_BYTES = 1024 * 1024;
const CLAVE_USO_LIMITADA = "starseed.internet-gratuito.limitada-hoy.v1";

/** Antena de un enlace del transporte universal. Los de radio desconocida cuentan como Wi-Fi. */
export function antenaDeEnlace(tipoEnlace: string, etiqueta = ""): Antena {
  if (tipoEnlace === "ble" || /bluetooth/i.test(etiqueta)) return "bluetooth";
  if (/halow|802\.11ah/i.test(etiqueta)) return "halow";
  if (/ethernet|cable|usb|thunderbolt/i.test(etiqueta)) return "cable";
  return "wifi";
}

export interface EntornoAparato {
  memoriaGb?: number | null;
  nucleos?: number | null;
  tipoRed?: string;
  ahorroDatos?: boolean;
  tipoEfectivo?: string;
}

export function leerEntorno(): EntornoAparato {
  if (typeof navigator === "undefined") return {};
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { type?: string; saveData?: boolean; effectiveType?: string } };
  return { memoriaGb: n.deviceMemory ?? null, nucleos: n.hardwareConcurrency ?? null, tipoRed: n.connection?.type, ahorroDatos: n.connection?.saveData, tipoEfectivo: n.connection?.effectiveType };
}

export interface EnlaceGratuito {
  oferta(): OfertaInternet;
  /** Para `EstadoPropio.prestaPublica`. Sin internet gratuito encendido rige la regla de siempre (`undefined`). */
  presta(): boolean | undefined;
  limites(antenas?: readonly Antena[]): LimiteAntena[];
  /** Para `DepsGestor.repartirPublica`. `null`: que siga con la mejor. */
  repartir(host: string, candidatas: EntradaTabla[], enUso: (puerta: string) => number, trozo?: boolean): EntradaTabla | null;
  /** Para `DepsGestor.ritmoPublico`. */
  ritmo(vecino: string, lado: "ofrecido" | "propio", bytes: number, quien?: string): Promise<boolean>;
  /** INT1222-X · Lo que tardó internet en la comprobación de siempre: así se sabe qué es lo normal en esta red. */
  anotarRetraso(ms: number | null): void;
  /** INT1222-X · Cambió la red: la capacidad aprendida ya no vale. */
  otraRed(): void;
}

/** Con menos y sin cargador no se presta internet a otras cuentas. */
const BATERIA_MIN = 0.3;

export function crearEnlaceGratuito(deps: {
  ajustes: () => AjustesGratuito;
  /** Lo que declaró la persona en «¿esta conexión tiene límite?» (`declaraLimitada`). */
  declarada: () => boolean | null;
  /** Lo dijo estando en una red de pago (`declaradaEnDePago`). */
  declaradaEnDePago?: () => boolean;
  fisico: () => { bateria: number | null; cargando: boolean };
  /** Lo que dice el sistema de esta conexión: con límite, sin él, o no lo dice. */
  medidaSistema?: () => boolean | null;
  conInternet: () => boolean;
  /** Cuenta lo prestado hoy por conexión limitada. Guardado: reiniciar la app no devuelve el tope del día. */
  almacen: Pick<Storage, "getItem" | "setItem">;
  antenaDe: (vecino: string) => Antena;
  /** INT1222-X · Cuánto tarda en contestar internet ahora, en ms. `null` sin internet propio; `Infinity` si no contestó. */
  retraso?: () => Promise<number | null>;
  aLaVista?: () => boolean;
  entorno?: () => EntornoAparato;
  ahora?: () => number;
  esperar?: (ms: number) => Promise<void>;
}): EnlaceGratuito {
  const entorno = deps.entorno ?? leerEntorno;
  const ahora = deps.ahora ?? (() => Date.now());
  const hoy = (): string => {
    const d = new Date(ahora());
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  };
  const usadosHoy = (): number => {
    try {
      const o = JSON.parse(deps.almacen.getItem(CLAVE_USO_LIMITADA) ?? "null") as { dia?: string; bytes?: number } | null;
      return o?.dia === hoy() && typeof o.bytes === "number" && o.bytes >= 0 ? o.bytes : 0;
    } catch {
      return 0;
    }
  };
  const conexion = (): EstadoConexion => {
    const e = entorno();
    const m = deps.medidaSistema?.() ?? null;
    // Un «sin límite» del sistema no tapa los datos móviles ni el ahorro de datos: ahí manda lo prudente.
    const nativaMedida = m === false && (e.tipoRed === "cellular" || e.ahorroDatos === true) ? null : m;
    return clasificarConexion({ declarada: deps.declarada(), declaradaEnDePago: deps.declaradaEnDePago?.(), nativaMedida, tipo: e.tipoRed, saveData: e.ahorroDatos, effectiveType: e.tipoEfectivo }).estado;
  };
  const oferta = (): OfertaInternet => {
    const a = deps.ajustes();
    return ofertaInternet({ activo: gratuitoActivo(a), conInternet: deps.conInternet(), bateriaBaja: bateriaBaja({ ...deps.fisico(), bateriaMin: BATERIA_MIN }), conexion: conexion(), permisoLimitada: a.limitada, mbLimitadaHoy: usadosHoy() / 1024 ** 2 });
  };
  const esperar = deps.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  /** Lo que de verdad puede pasar por esa antena en ese sentido, con el tope de una conexión limitada. */
  const topeKbps = (antena: Antena, lado: "ofrecido" | "propio"): number => {
    const l = limite(antena);
    if (lado === "propio") return l.propioKbps;
    const o = oferta();
    return o.aporta && o.topeKbps !== null ? Math.min(l.mallaKbps, o.topeKbps) : l.mallaKbps;
  };
  const viva = crearCapacidadViva({ limite: (antena) => limite(antena), retraso: deps.retraso, aLaVista: deps.aLaVista, ahora, esperar });
  const limite = (antena: Antena): LimiteAntena => {
    const e = entorno();
    const f = deps.fisico();
    return limiteAntena({
      antena,
      capacidadKbps: viva.kbps(antena),
      manualKbps: deps.ajustes().manualKbps[antena] ?? null,
      gama: gamaDeAparato(e.memoriaGb, e.nucleos),
      bateria: f.bateria,
      cargando: f.cargando,
      bateriaMin: BATERIA_MIN,
    });
  };
  const ritmo = crearRitmo({ limiteKbps: topeKbps, ahora, esperar });
  const tomar = async (antena: Antena, lado: "ofrecido" | "propio", bytes: number, quien?: string, peso?: number): Promise<boolean> => {
    const hay = await ritmo.tomar(antena, lado, bytes, quien, peso);
    if (hay) viva.contar(antena, lado, bytes);
    return hay;
  };
  const reparto = crearRepartoPuertas({ ahora });
  /** Lo que cada vecina me ha dado, medido aquí: lo que diga de sí misma no cuenta (INT1222-D). */
  const aportado = new Map<string, number>();
  return {
    oferta,
    repartir: (host, candidatas, enUso, trozo = false) => {
      // Los trozos de un archivo se reparten también entre mis neuronas, y para eso no hace falta el internet gratuito.
      if (!trozo && !gratuitoActivo(deps.ajustes())) return null;
      const id = reparto.elegir(host, candidatas.map(({ anuncio: a, vecino, fallos }) => ({
        id: a.id, antenaKbps: limite(deps.antenaDe(vecino)).propioKbps, puertaKbps: a.anchoKbps, saltos: a.saltos, medida: a.medida, enUso: enUso(a.id), fallos,
      })), trozo);
      return candidatas.find((c) => c.anuncio.id === id) ?? null;
    },
    presta: () => (gratuitoActivo(deps.ajustes()) ? oferta().aporta : undefined),
    limites: (antenas = ["cable", "wifi", "bluetooth"]) => antenas.map(limite),
    ritmo: (vecino, lado, bytes, quien = vecino) => {
      if (!gratuitoActivo(deps.ajustes())) return Promise.resolve(true);
      if (lado === "ofrecido" && oferta().motivo === "limitada-con-permiso") deps.almacen.setItem(CLAVE_USO_LIMITADA, JSON.stringify({ dia: hoy(), bytes: usadosHoy() + bytes }));
      if (lado === "propio") {
        if (!aportado.has(vecino) && aportado.size >= 256) aportado.delete(aportado.keys().next().value as string);
        aportado.set(vecino, (aportado.get(vecino) ?? 0) + bytes);
        return tomar(deps.antenaDe(vecino), lado, bytes);
      }
      return tomar(deps.antenaDe(vecino), lado, bytes, quien, (aportado.get(quien) ?? 0) >= APORTA_BYTES ? 2 : 1);
    },
    anotarRetraso: (ms) => viva.anotar(ms),
    otraRed: () => viva.olvidar(),
  };
}
