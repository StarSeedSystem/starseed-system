/**
 * internet-gratuito/enlace-puerta — une los límites por antena con la puerta de la malla (INT1222).
 * Lo usa `puerta/servicio.ts`: le dice si la salida propia se presta a la capa pública y le da el ritmo por antena.
 */

import { clasificarConexion } from "@/lib/malla/internet/conexion-limitada";
import type { EstadoConexion } from "@/lib/malla/internet/tipos";
import { gratuitoActivo, type AjustesGratuito } from "./ajustes";
import { gamaDeAparato, limiteAntena, ofertaInternet, type Antena, type LimiteAntena, type OfertaInternet } from "./limites-antena";
import { crearRitmo } from "./ritmo";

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
  /** Para `DepsGestor.ritmoPublico`. */
  ritmo(vecino: string, lado: "ofrecido" | "propio", bytes: number): Promise<boolean>;
}

export function crearEnlaceGratuito(deps: {
  ajustes: () => AjustesGratuito;
  /** Lo que declaró la persona en «¿esta conexión tiene límite?» (`declaraLimitada`). */
  declarada: () => boolean | null;
  fisico: () => { bateria: number | null; cargando: boolean };
  /** Lo que dice el sistema de esta conexión: con límite, sin él, o no lo dice. */
  medidaSistema?: () => boolean | null;
  conInternet: () => boolean;
  /** Cuenta lo prestado hoy por conexión limitada. Guardado: reiniciar la app no devuelve el tope del día. */
  almacen: Pick<Storage, "getItem" | "setItem">;
  antenaDe: (vecino: string) => Antena;
  /** Capacidad medida de cada antena, si se conoce. */
  capacidadKbps?: (antena: Antena) => number | null;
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
    return clasificarConexion({ declarada: deps.declarada(), nativaMedida, tipo: e.tipoRed, saveData: e.ahorroDatos, effectiveType: e.tipoEfectivo }).estado;
  };
  const oferta = (): OfertaInternet => {
    const a = deps.ajustes();
    return ofertaInternet({ activo: gratuitoActivo(a), conInternet: deps.conInternet(), conexion: conexion(), permisoLimitada: a.limitada, mbLimitadaHoy: usadosHoy() / 1024 ** 2 });
  };
  const limite = (antena: Antena): LimiteAntena => {
    const e = entorno();
    const f = deps.fisico();
    return limiteAntena({
      antena,
      capacidadKbps: deps.capacidadKbps?.(antena) ?? null,
      manualKbps: deps.ajustes().manualKbps[antena] ?? null,
      gama: gamaDeAparato(e.memoriaGb, e.nucleos),
      bateria: f.bateria,
      cargando: f.cargando,
      bateriaMin: 0.3,
    });
  };
  const ritmo = crearRitmo({
    limiteKbps: (antena, lado) => {
      const l = limite(antena);
      if (lado === "propio") return l.propioKbps;
      const o = oferta();
      return o.aporta && o.topeKbps !== null ? Math.min(l.mallaKbps, o.topeKbps) : l.mallaKbps;
    },
    ahora,
    esperar: deps.esperar,
  });
  return {
    oferta,
    presta: () => (gratuitoActivo(deps.ajustes()) ? oferta().aporta : undefined),
    limites: (antenas = ["cable", "wifi", "bluetooth"]) => antenas.map(limite),
    ritmo: (vecino, lado, bytes) => {
      if (!gratuitoActivo(deps.ajustes())) return Promise.resolve(true);
      if (lado === "ofrecido" && oferta().motivo === "limitada-con-permiso") deps.almacen.setItem(CLAVE_USO_LIMITADA, JSON.stringify({ dia: hoy(), bytes: usadosHoy() + bytes }));
      return ritmo.tomar(deps.antenaDe(vecino), lado, bytes);
    },
  };
}
