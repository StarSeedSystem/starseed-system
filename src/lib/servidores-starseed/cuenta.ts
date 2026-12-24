"use client";

/**
 * Tu cuenta de Semillas (NOD1224 · architecture/nodos-starseed-1224.md §4). La cartera, los planes, los precios y los nodos
 * salen SIEMPRE de la base de datos: aquí no se decide ningún gasto. Hoy solo funciona en las cuentas de prueba, con
 * compras simuladas; las demás ven «todavía no disponible».
 */
import { useEffect, useSyncExternalStore } from "react";
import { createClient } from "@/utils/supabase/client";
import type { Lote } from "./cartera";
import { enAppOficial } from "./fase";

export const SERVICIO_NOMBRE: Record<string, string> = {
  almacen: "Almacén", "neurona-virtual": "Neuronas virtuales", contenedor: "Contenedores", "nodo-virtual": "Nodos virtuales",
  refuerzo: "Refuerzo", ia: "IA", abrir: "Abrir en StarSeed", vpn: "VPN",
};
export const AMBITOS_TOPE = ["todo", "almacen", "neurona-virtual", "contenedor", "nodo-virtual", "ia", "vpn"] as const;
export type AmbitoTope = (typeof AMBITOS_TOPE)[number];
export type Periodo = "dia" | "mes";

export interface TarifaNodo { almacenGbMes: number; discoGbMes: number; vcpuHora: number; ramGbHora: number; salidaGb: number; iaMilTokens: number; vpnGb: number }
export interface Plan { id: string; nombre: string; semillasMes: number; usd: number }
export interface Compra { concepto: string; semillas: number; usd: number; simulada: boolean; creada: string }
export interface Gasto { servicio: string; nodo: string | null; reservado: number; gastado: number | null; creada: string }
export interface Tope { ambito: string; periodo: Periodo; tope: number }
export interface Cartera {
  encendidas: boolean; prueba: boolean; saldo: number; plan: string | null; planes: Plan[]; precioSemilla: number; tarifa: TarifaNodo;
  cafe: { tope: number; usado: number }; gastoHoy: number; gastoMes: Record<string, number>; lotes: Lote[]; topes: Tope[]; compras: Compra[]; gastos: Gasto[];
}
export interface Capacidad { vcpu: number; ramMb: number; discoMb: number }
export interface NodoStarseed {
  id: string; nombre: string; pais: string; region: string; url: string; prueba: boolean; visto: string | null; topeDia: number | null;
  capacidad: { oferta?: Capacidad; libre?: Capacidad; ia?: string[] };
}
export interface Grano { id: string; nombre: string; por100g: number; gramos: number }

export type Cuenta =
  | { estado: "cargando" }
  | { estado: "no-disponible" }
  | { estado: "error"; motivo: string }
  | { estado: "lista"; cartera: Cartera; nodos: NodoStarseed[] };

const CARGANDO: Cuenta = { estado: "cargando" };
let actual: Cuenta = CARGANDO;
let enCurso: Promise<Cuenta> | null = null;
let leida = 0;
const oyentes = new Set<() => void>();
const poner = (c: Cuenta) => { actual = c; oyentes.forEach((f) => f()); };

/** Los avisos de la base vienen en minúscula y ya en español; lo demás se resume. */
export function enFrase(motivo: unknown): string {
  const m = motivo instanceof Error ? motivo.message : typeof motivo === "string" ? motivo : "";
  if (!m || /fetch|network|JWT|schema cache|permission denied/i.test(m)) return "No se pudo hablar con tu cartera. Prueba en un momento.";
  return `${m[0].toUpperCase()}${m.slice(1)}${/[.!?]$/.test(m) ? "" : "."}`;
}

async function llamar<T>(funcion: string, datos: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await createClient().rpc(funcion, datos);
  if (error) throw new Error(enFrase(error.message));
  return data as T;
}

let vigilando = false;
/** Al cerrar sesión se vacía lo leído. `createClient` es la única instancia de la pestaña: basta una escucha. */
function vigilarSesion(): void {
  if (vigilando) return;
  vigilando = true;
  createClient().auth.onAuthStateChange((suceso) => { if (suceso === "SIGNED_OUT") olvidarCuenta(); });
}

/** Vuelve a leer la cartera y los nodos. Las lecturas a la vez se comparten. */
export function refrescarCuenta(): Promise<Cuenta> {
  enCurso ??= (async () => {
    try {
      vigilarSesion();
      if (await enAppOficial()) return { estado: "no-disponible" } as const;
      const { data } = await createClient().auth.getSession();
      if (!data.session) return { estado: "no-disponible" } as const;
      const cartera = await llamar<Cartera>("semillas_mi_cartera");
      if (!cartera.prueba && !cartera.encendidas) return { estado: "no-disponible" } as const;
      return { estado: "lista", cartera, nodos: await llamar<NodoStarseed[]>("starseed_mis_nodos") } as const;
    } catch (e) {
      return { estado: "error", motivo: enFrase(e) } as const;
    }
  })().then((c) => {
    enCurso = null;
    leida = Date.now();
    // Un fallo suelto no borra lo que ya se veía.
    if (c.estado !== "error" || actual.estado !== "lista") poner(c);
    return c;
  });
  return enCurso;
}

/** `pedir: false` solo mira lo ya leído: sirve en menús que se pintan a menudo. */
export function useCuentaStarseed(pedir = true): Cuenta {
  const c = useSyncExternalStore((f) => { oyentes.add(f); return () => { oyentes.delete(f); }; }, () => actual, () => CARGANDO);
  useEffect(() => { if (pedir && Date.now() - leida > 30_000) void refrescarCuenta(); }, [pedir]);
  return c;
}
export const cuentaLeida = (): Cuenta => actual;
/** Al cerrar sesión o en las pruebas: nada de una cuenta queda a la vista de otra. */
export function olvidarCuenta(): void { leida = 0; poner(CARGANDO); }

/** El nodo que se usa cuando nadie elige: el primero autorizado. */
export const nodoAutorizado = (c: Cuenta = actual): NodoStarseed | null =>
  c.estado === "lista" ? c.nodos.find((n) => n.topeDia !== null) ?? null : null;

async function yRefrescar<T>(p: Promise<T>): Promise<T> {
  const r = await p;
  await enCurso; // una lectura anterior a este cambio no vale
  await refrescarCuenta();
  return r;
}
/** `clave` identifica la compra: repetirla con la misma no compra dos veces. */
export const comprar = (semillas: number, clave: string) => yRefrescar(llamar<number>("semillas_comprar", { p_semillas: semillas, p_clave: clave }));
export const contratar = (plan: string | null) => yRefrescar(llamar<void>("semillas_contratar", { p_plan: plan }));
export const autorizarNodo = (nodo: string, topeDia: number | null) => yRefrescar(llamar<void>("starseed_autorizar_nodo", { p_nodo: nodo, p_tope_dia: topeDia }));
export const ponerTope = (ambito: AmbitoTope, periodo: Periodo, tope: number | null) => yRefrescar(llamar<void>("semillas_poner_tope", { p_ambito: ambito, p_periodo: periodo, p_tope: tope }));
export const misGranos = () => llamar<{ disponible: boolean; simulado: boolean; granos: Grano[] }>("semillas_mis_granos");
export const cambiarGranos = (grano: string, gramos: number, clave: string) => yRefrescar(llamar<number>("semillas_cambiar_granos", { p_grano: grano, p_gramos: gramos, p_clave: clave }));
