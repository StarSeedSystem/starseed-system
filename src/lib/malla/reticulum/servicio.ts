/**
 * malla/reticulum/servicio — enciende y apaga la red Reticulum según los ajustes (DSM1222D · 2026-12-22).
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *  · Apagada (así viene de fábrica): no se carga el motor. Encendida: se registra cuando el motor ya funciona.
 *  · Lo que falla se reintenta con espera creciente, de 5 s a 5 min. Un nodo que el conector apagó
 *    (`apagadoPor`) no se vuelve a llamar: solo la persona lo despierta, apagando y encendiendo la red.
 *  · Cada encendido es una sesión propia: lo que llega tarde de una sesión apagada se para y no se registra.
 * Un solo servicio por aplicación: dos serían dos motores con dos direcciones.
 */

import { crearConectorReticulum, type ConectorReticulum, type OpcionesReticulum } from "@/lib/malla/conectores/conector-reticulum";
import { registrarConector } from "@/lib/malla/conectores/registro";
import { safeGet } from "@/lib/safe-storage";
import { normalizarAjustesReticulum } from "./ajustes";
import { cargarMotorReticulum } from "./cargar-motor";
import { crearVinculosReticulum } from "./vinculos";

export const CLAVE_AJUSTES_RETICULUM = "starseed.malla.reticulum.ajustes.v1";
export const ESPERA_MIN_MS = 5_000;
export const ESPERA_MAX_MS = 5 * 60_000;

export interface DepsServicioReticulum {
  leerAjustes?: () => unknown; // tal como se guardaron: aquí se normalizan
  crearMotor?: OpcionesReticulum["crearMotor"];
  vinculos?: OpcionesReticulum["vinculos"];
  registrar?: typeof registrarConector;
  programar?: (fn: () => void, ms: number) => () => void; // devuelve cómo cancelarlo
}

export interface ServicioReticulum {
  /** Relee los ajustes y enciende, apaga o cambia nodos. Se llama después de guardarlos. */
  aplicar(): void;
  /** Retira el conector y para el motor. No cambia los ajustes guardados. */
  apagar(): Promise<void>;
  /** El conector con el motor en marcha; null si está apagado o aún no arrancó. */
  conector(): ConectorReticulum | null;
  /** Por qué no arrancó el motor la última vez; null si no hay fallo. */
  fallo(): string | null;
}

interface Sesion {
  con: ConectorReticulum;
  nodos: readonly string[];
  viva: boolean;
  fallo: string | null;
  relojes: Set<() => void>;
  retirar?: () => void; // existe solo con el conector registrado
}

const leerGuardados = (): unknown => JSON.parse(safeGet(CLAVE_AJUSTES_RETICULUM) ?? "null");
const conTemporizador = (fn: () => void, ms: number) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); };
const siguiente = (ms: number) => Math.min(ms * 2, ESPERA_MAX_MS);

export function iniciarServicioReticulum(deps: DepsServicioReticulum = {}): ServicioReticulum {
  const { leerAjustes = leerGuardados, crearMotor = () => cargarMotorReticulum(), registrar = registrarConector, programar = conTemporizador } = deps;
  const vinculos = deps.vinculos ?? crearVinculosReticulum().mapa;
  let actual: Sesion | null = null;

  function ajustes() {
    try { return normalizarAjustesReticulum(leerAjustes()); } catch { return normalizarAjustesReticulum(null); } // rotos: apagada
  }
  function luego(s: Sesion, fn: () => void, ms: number): void {
    const cancelar = programar(() => { s.relojes.delete(cancelar); if (s.viva) fn(); }, ms);
    s.relojes.add(cancelar);
  }
  async function conectar(s: Sesion, url: string, espera: number): Promise<void> {
    const conectado = await s.con.enlazar(url);
    if (conectado || !s.viva || s.con.medios().some((m) => m.url === url && m.apagadoPor)) return;
    luego(s, () => void conectar(s, url, siguiente(espera)), espera);
  }
  async function arrancar(s: Sesion, espera: number): Promise<void> {
    const listo = await s.con.arrancar();
    if (!s.viva) return s.con.detener(); // se apagó mientras el motor cargaba
    if (!listo) {
      s.fallo ??= "el motor no quedó listo";
      return luego(s, () => void arrancar(s, siguiente(espera)), espera);
    }
    s.fallo = null;
    s.retirar = registrar(s.con);
    for (const url of s.nodos) void conectar(s, url, ESPERA_MIN_MS);
  }
  function nuevaSesion(nodos: readonly string[]): Sesion {
    const motor = () => crearMotor().catch((e: unknown) => {
      s.fallo = e instanceof Error ? e.message : String(e);
      throw e;
    });
    const s: Sesion = { con: crearConectorReticulum({ crearMotor: motor, vinculos }), nodos, viva: true, fallo: null, relojes: new Set() };
    return s;
  }

  const servicio: ServicioReticulum = {
    aplicar() {
      const { encendida, nodos } = ajustes();
      // El conector no sabe soltar un solo nodo: si se quita alguno, se empieza de nuevo.
      if (!encendida || actual?.nodos.some((n) => !nodos.includes(n))) void servicio.apagar();
      if (!encendida) return;
      if (!actual) return void arrancar((actual = nuevaSesion(nodos)), ESPERA_MIN_MS);
      const s = actual;
      const nuevos = nodos.filter((n) => !s.nodos.includes(n));
      s.nodos = nodos; // si el motor aún carga, los conecta `arrancar`
      if (s.retirar) for (const url of nuevos) void conectar(s, url, ESPERA_MIN_MS);
    },
    async apagar() {
      const s = actual;
      if (!s) return;
      actual = null;
      s.viva = false;
      for (const cancelar of s.relojes) cancelar();
      s.retirar?.();
      await s.con.detener();
    },
    conector: () => (actual?.retirar ? actual.con : null),
    fallo: () => actual?.fallo ?? null,
  };
  servicio.aplicar();
  return servicio;
}
