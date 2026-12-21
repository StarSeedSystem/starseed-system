/**
 * Ejecutor de control directo (Freefall) — convierte órdenes de la gramática en acciones
 * según el destino: (a) dentro de StarSeed OS → Mausbot, (b) esta neurona → Tauri nativo,
 * (c) otra neurona → canal control-remoto. Puro, sin efectos al importar, todo inyectable.
 */

import {
  validarModo,
  validarNivelDestino,
  tipoRiesgo,
  requiereConfirmacion,
  pasarCompuerta,
  type AccionControl,
  type ContextoCompuerta,
  type CompuertaDecision,
  type ModoCompuerta,
  type NivelDestino,
} from "./compuerta";
import type { AccionAgente, NivelBot } from "@/lib/mausbot/cursor-agente";
import { definicion as obtenerDefinicion, capacidadesDeNivel, type Args, type Nivel, type DefAccion } from "@/lib/control-remoto/niveles";
import type { RespuestaOrden } from "@/lib/control-remoto/orden";
import type { EjecutorFn } from "./sesion";

// ── Tipos de la gramática Freefall ────────────────────────────────────────────────

export type OrdenGramatica =
  | { tipo: "click"; objetivo: string }
  | { tipo: "type"; objetivo: string; texto: string }
  | { tipo: "press"; tecla: string }
  | { tipo: "drag"; desde: string; hasta: string }
  | { tipo: "scroll"; objetivo: string; direccion: "arriba" | "abajo" | "izquierda" | "derecha"; cantidad?: number }
  | { tipo: "open"; url: string }
  | { tipo: "hover"; objetivo: string }
  | { tipo: "point"; objetivo: string }
  | { tipo: "inspect"; objetivo: string }
  | { tipo: "say"; texto: string }
  | { tipo: "done"; nota?: string }
  | { tipo: "circle"; objetivo: string }
  | { tipo: "arrow"; desde: string; hasta: string }
  | { tipo: "highlight"; objetivo: string }
  | { tipo: "enviar"; objetivo: string }
  | { tipo: "borrar"; objetivo: string }
  | { tipo: "pagar"; objetivo: string }
  | { tipo: "comprar"; objetivo: string }
  | { tipo: "escribir-credenciales"; objetivo: string }
  | { tipo: "cerrar-app"; objetivo: string }
  | { tipo: "cerrar-ventana"; objetivo: string }
  | { tipo: "cerrar-pestana"; objetivo: string }
  | { tipo: "volumen"; nivel?: number }
  | { tipo: "brillo"; nivel?: number };

export type DestinoEjecucion = "os" | "neurona-propia" | "otra-neurona";

export interface ContextoEjecucion {
  destino: DestinoEjecucion;
  neuronaDestino?: string;        // para "otra-neurona"
  dispositivoId?: string;         // para Mausbot
  modo: ModoCompuerta;
  nivelDestino: NivelDestino;
  confirmacionPorDestino?: boolean;
  dobleEscActivo?: boolean;
  entradaUsuarioActiva?: boolean;
}

export interface ResultadoEjecucion {
  ok: boolean;
  accion: OrdenGramatica;
  destino: DestinoEjecucion;
  ejecutado: boolean;
  motivo?: string;
  detalle?: unknown;
}

// ── Puertos inyectables (dobles en tests) ────────────────────────────────────────

export interface PuertoMausbot {
  puedeActuar: (params: { deviceId: string; nivel?: NivelBot; reversible?: boolean }) => Promise<{ ok: boolean; motivo?: string; requiereConfirmacion?: boolean }>;
  anunciarAccion: (accion: Omit<AccionAgente, "ts">) => void;
}

export interface PuertoNativo {
  disponible: () => boolean;
  controlEntrada: (sesion: string, sobre: "click" | "type" | "press" | "drag" | "scroll" | "tecla" | "volumen" | "brillo" | "texto") => Promise<{ ok: boolean; motivo?: string }>;
}

export interface PuertoCanalRemoto {
  mandarOrden: (para: string, nombre: string, args: Args, opciones?: { nivel?: Nivel; sesion?: string | null; esperaMs?: number }) => Promise<RespuestaOrden>;
  abrirSesion?: (para: string, nivel: Nivel) => Promise<{ ok: boolean; token?: string; motivo?: string }>;
  leerEstado?: (para: string) => Promise<RespuestaOrden>;
}

export interface PuertosEjecucion {
  mausbot?: PuertoMausbot;
  nativo?: PuertoNativo;
  canalRemoto?: PuertoCanalRemoto;
}

// Estado interno para tests (no persistente)
let _puertos: PuertosEjecucion = {};

/** Inyecta puertos para tests (sobrescribe los reales). */
export function __setPuertosMock(puertos: PuertosEjecucion): void {
  _puertos = { ..._puertos, ...puertos };
}

/** Resetea a puertos reales (llama en afterEach de tests). */
export function __resetPuertos(): void {
  _puertos = {};
}

/**
 * Puertos reales, cargados al usarse (nada al importar). Sin puerto nativo a propósito: el comando
 * actual solo admite sesiones remotas y el ejecutor lo dice como «capacidad no disponible» (NAT1217B).
 */
function puertosReales(): PuertosEjecucion {
  return {
    mausbot: {
      puedeActuar: async (p) => (await import("@/lib/mausbot/cursor-agente")).puedeActuar(p),
      anunciarAccion: (a) => void import("@/lib/mausbot/cursor-agente").then((m) => m.anunciarAccion(a)),
    },
    canalRemoto: {
      mandarOrden: async (para, nombre, args, o) => (await import("@/lib/control-remoto/canal")).mandarOrden(para, nombre, args, o),
    },
  };
}

/** Ejecutor para `SesionControl`: cada acción de la sesión pasa por `ejecutarOrden` con el destino dado. */
export function ejecutorDeSesion(ctx: ContextoEjecucion, puertos?: PuertosEjecucion): EjecutorFn {
  return async (accion) => {
    const orden = {
      tipo: accion.tipo, objetivo: accion.objetivo, texto: accion.texto ?? "", tecla: accion.objetivo,
      desde: accion.objetivo, hasta: accion.texto ?? "", url: accion.objetivo, direccion: "abajo",
    } as unknown as OrdenGramatica;
    const r = await ejecutarOrden(orden, ctx, puertos);
    if (!r.ok) throw new Error(r.motivo ?? "Orden rechazada");
    return { ok: r.ejecutado };
  };
}

// ── Funciones puras de mapeo gramática → acciones ────────────────────────────────

export function ordenAMausbot(orden: OrdenGramatica, deviceId: string, nivel: NivelBot, reversible: boolean): Omit<AccionAgente, "ts"> | null {
  const base = { deviceId, nivel, reversible, etiqueta: "" as string, rect: { x: 0, y: 0, width: 0, height: 0 } as DOMRect };

  switch (orden.tipo) {
    case "click":
      return { ...base, tipo: "click", etiqueta: `Click en ${orden.objetivo}`, rect: { x: 0, y: 0, width: 1, height: 1 } };
    case "type":
      return { ...base, tipo: "type", etiqueta: `Escribe en ${orden.objetivo}`, rect: { x: 0, y: 0, width: 1, height: 1 } };
    case "scroll":
      return { ...base, tipo: "scroll", etiqueta: `Scroll ${orden.direccion} en ${orden.objetivo}`, rect: { x: 0, y: 0, width: 1, height: 1 } };
    case "hover":
      return { ...base, tipo: "hover", etiqueta: `Hover en ${orden.objetivo}`, rect: { x: 0, y: 0, width: 1, height: 1 } };
    case "enviar":
    case "borrar":
    case "pagar":
    case "comprar":
    case "escribir-credenciales":
    case "cerrar-app":
    case "cerrar-ventana":
    case "cerrar-pestana":
      return { ...base, tipo: "click", etiqueta: `${orden.tipo} en ${orden.objetivo}`, rect: { x: 0, y: 0, width: 1, height: 1 } };
    case "point":
      return { ...base, tipo: "hover", etiqueta: `Señala ${orden.objetivo}`, rect: { x: 0, y: 0, width: 1, height: 1 } };
    case "inspect":
      return { ...base, tipo: "hover", etiqueta: `Inspecciona ${orden.objetivo}`, rect: { x: 0, y: 0, width: 1, height: 1 } };
    case "circle":
      return { ...base, tipo: "hover", etiqueta: `Círculo en ${orden.objetivo}`, rect: { x: 0, y: 0, width: 1, height: 1 } };
    case "arrow":
      return { ...base, tipo: "hover", etiqueta: `Flecha ${orden.desde} → ${orden.hasta}`, rect: { x: 0, y: 0, width: 1, height: 1 } };
    case "highlight":
      return { ...base, tipo: "hover", etiqueta: `Resalta ${orden.objetivo}`, rect: { x: 0, y: 0, width: 1, height: 1 } };
    default:
      return null;
  }
}

export function ordenANativo(orden: OrdenGramatica): { nombre: string; args: Args } | null {
  switch (orden.tipo) {
    case "click":
      return { nombre: "gesto", args: { dedos: [{ id: 0, puntos: [[0.5, 0.5, 100]] }], sigue: false } };
    case "type":
      return { nombre: "texto", args: { texto: orden.texto } };
    case "press":
      return { nombre: "tecla", args: { cual: orden.tecla } };
    case "drag":
      return { nombre: "gesto", args: { dedos: [{ id: 0, puntos: [[0.3, 0.5, 0], [0.7, 0.5, 500]] }], sigue: false } };
    case "scroll":
      return { nombre: "gesto", args: { dedos: [{ id: 0, puntos: [[0.5, 0.3, 0], [0.5, 0.7, 300]] }], sigue: false } };
    case "volumen":
      return { nombre: "volumen", args: { flujo: "multimedia", nivel: orden.nivel ?? 0.5 } };
    case "brillo":
      return { nombre: "brillo", args: { nivel: orden.nivel ?? 0.5 } };
    default:
      return null;
  }
}

function nombreControlRemoto(tipoGramatica: OrdenGramatica["tipo"]): string | null {
  const mapa: Record<OrdenGramatica["tipo"], string | null> = {
    click: "gesto",
    type: "texto",
    press: "tecla",
    drag: "gesto",
    scroll: "gesto",
    open: null,
    hover: null,
    point: null,
    inspect: null,
    say: null,
    done: null,
    circle: null,
    arrow: null,
    highlight: null,
    enviar: null,
    borrar: null,
    pagar: null,
    comprar: null,
    "escribir-credenciales": null,
    "cerrar-app": null,
    "cerrar-ventana": null,
    "cerrar-pestana": null,
    volumen: null,
    brillo: null,
  };
  return mapa[tipoGramatica] ?? null;
}

export function ordenACanalRemoto(orden: OrdenGramatica, definicion: DefAccion): { nombre: string; args: Args } | null {
  const nombreRemoto = nombreControlRemoto(orden.tipo);
  if (!nombreRemoto) return null;
  const nativo = ordenANativo(orden);
  const validado = definicion.validar((nativo?.args ?? {}) as Args);
  if (!validado) return null;
  return { nombre: nombreRemoto, args: validado };
}

// ── Ejecutor principal ──────────────────────────────────────────────────────────

/**
 * Ejecuta una orden de la gramática Freefall según el destino.
 * Pasa primero por la compuerta de seguridad.
 */
export async function ejecutarOrden(
  orden: OrdenGramatica,
  ctx: ContextoEjecucion,
  puertos?: PuertosEjecucion
): Promise<ResultadoEjecucion> {
  // 1. Validar modo y nivel
  const modoValido = validarModo(ctx.modo);
  const nivelValido = validarNivelDestino(ctx.nivelDestino);
  if (!modoValido || !nivelValido) {
    return {
      ok: false,
      accion: orden,
      destino: ctx.destino,
      ejecutado: false,
      motivo: `Modo o nivel destino inválido: modo=${ctx.modo}, nivel=${ctx.nivelDestino}`,
    };
  }

  // 2. Pasar por compuerta de seguridad
  const accionControl: AccionControl = {
    tipo: orden.tipo,
    objetivo: "objetivo" in orden ? orden.objetivo : "tecla" in orden ? orden.tecla : "texto" in orden ? orden.texto : orden.tipo,
    texto: "texto" in orden ? orden.texto : undefined,
    reversible: esReversible(orden),
  };

  const decision = pasarCompuerta(accionControl, {
    modo: modoValido,
    nivelDestino: nivelValido,
    confirmacionPorDestino: ctx.confirmacionPorDestino,
    dobleEscActivo: ctx.dobleEscActivo,
    entradaUsuarioActiva: ctx.entradaUsuarioActiva,
  });

  if (decision.requiereConfirmacion) {
    return {
      ok: true,
      accion: orden,
      destino: ctx.destino,
      ejecutado: false,
      motivo: "Requiere confirmación del usuario",
      detalle: { requiereConfirmacion: true, riesgo: decision.riesgo },
    };
  }

  if (!decision.ejecutar) {
    return {
      ok: false,
      accion: orden,
      destino: ctx.destino,
      ejecutado: false,
      motivo: decision.motivo,
      detalle: { requiereConfirmacion: decision.requiereConfirmacion, riesgo: decision.riesgo },
    };
  }

  // 3. Ejecutar según destino
  const puertosEfectivos = puertos ?? (Object.keys(_puertos).length ? _puertos : puertosReales());

  switch (ctx.destino) {
    case "os":
      return ejecutarEnOS(orden, ctx, puertosEfectivos.mausbot, decision.modo);
    case "neurona-propia":
      return ejecutarEnNeuronaPropia(orden, ctx, puertosEfectivos.nativo);
    case "otra-neurona":
      return ejecutarEnOtraNeurona(orden, ctx, puertosEfectivos.canalRemoto);
    default:
      return {
        ok: false,
        accion: orden,
        destino: ctx.destino,
        ejecutado: false,
        motivo: `Destino desconocido: ${ctx.destino}`,
      };
  }
}

async function ejecutarEnOS(
  orden: OrdenGramatica,
  ctx: ContextoEjecucion,
  mausbot?: PuertoMausbot,
  modo?: ModoCompuerta
): Promise<ResultadoEjecucion> {
  if (!mausbot) {
    return { ok: false, accion: orden, destino: "os", ejecutado: false, motivo: "Puerto Mausbot no disponible" };
  }

  const deviceId = ctx.dispositivoId ?? "local";
  const nivelBot = modo === "conducir" ? "aplicar" : modo === "fondo" ? "aplicar-bajo" : "proponer";
  const reversible = esReversible(orden);

  const puede = await mausbot.puedeActuar({ deviceId, nivel: nivelBot, reversible });
  if (!puede.ok) {
    return { ok: false, accion: orden, destino: "os", ejecutado: false, motivo: puede.motivo };
  }

  const accionMausbot = ordenAMausbot(orden, deviceId, nivelBot, reversible);
  if (!accionMausbot) {
    return { ok: false, accion: orden, destino: "os", ejecutado: false, motivo: `Acción ${orden.tipo} no soportada en Mausbot` };
  }

  if (puede.requiereConfirmacion) {
    return { ok: true, accion: orden, destino: "os", ejecutado: false, motivo: "Requiere confirmación", detalle: { requiereConfirmacion: true } };
  }

  mausbot.anunciarAccion(accionMausbot);
  return { ok: true, accion: orden, destino: "os", ejecutado: true, motivo: "Anunciado a Mausbot" };
}

async function ejecutarEnNeuronaPropia(
  orden: OrdenGramatica,
  ctx: ContextoEjecucion,
  nativo?: PuertoNativo
): Promise<ResultadoEjecucion> {
  if (!nativo || !nativo.disponible()) {
    return {
      ok: false,
      accion: orden,
      destino: "neurona-propia",
      ejecutado: false,
      motivo: "Capacidad no disponible: el comando nativo actual solo admite sesiones remotas (requiere NAT1217B)",
    };
  }

  const mapeado = ordenANativo(orden);
  if (!mapeado) {
    return { ok: false, accion: orden, destino: "neurona-propia", ejecutado: false, motivo: `Acción ${orden.tipo} no mapeada a comando nativo` };
  }

  // Nota: en implementación real se necesitaría una sesión activa
  // Aquí solo validamos que el comando existe
  return { ok: true, accion: orden, destino: "neurona-propia", ejecutado: true, motivo: `Comando nativo ${mapeado.nombre} preparado`, detalle: mapeado };
}

async function ejecutarEnOtraNeurona(
  orden: OrdenGramatica,
  ctx: ContextoEjecucion,
  canal?: PuertoCanalRemoto
): Promise<ResultadoEjecucion> {
  if (!canal) {
    return { ok: false, accion: orden, destino: "otra-neurona", ejecutado: false, motivo: "Canal remoto no disponible" };
  }

  if (!ctx.neuronaDestino) {
    return { ok: false, accion: orden, destino: "otra-neurona", ejecutado: false, motivo: "Falta neuronaDestino para destino 'otra-neurona'" };
  }

  const nombreRemoto = nombreControlRemoto(orden.tipo);
  if (!nombreRemoto) {
    return { ok: false, accion: orden, destino: "otra-neurona", ejecutado: false, motivo: `Acción ${orden.tipo} no existe en vocabulario de control remoto (no mapeable)` };
  }

  const defAccion = obtenerDefinicion(nombreRemoto);
  if (!defAccion) {
    return { ok: false, accion: orden, destino: "otra-neurona", ejecutado: false, motivo: `Acción ${nombreRemoto} no existe en vocabulario de control remoto` };
  }

  const mapeado = ordenACanalRemoto(orden, defAccion);
  if (!mapeado) {
    return { ok: false, accion: orden, destino: "otra-neurona", ejecutado: false, motivo: `Acción ${orden.tipo} no válida para control remoto` };
  }

  // Verificar nivel requerido
  const nivelRequerido = defAccion.nivel as NivelDestino;
  if (!nivelPermite(ctx.nivelDestino, nivelRequerido)) {
    return {
      ok: false,
      accion: orden,
      destino: "otra-neurona",
      ejecutado: false,
      motivo: `Nivel destino '${ctx.nivelDestino}' insuficiente (requiere '${nivelRequerido}')`,
    };
  }

  const resultado = await canal.mandarOrden(ctx.neuronaDestino, mapeado.nombre, mapeado.args, { nivel: ctx.nivelDestino as Nivel });
  return {
    ok: resultado.ok,
    accion: orden,
    destino: "otra-neurona",
    ejecutado: resultado.ok,
    motivo: resultado.ok ? "Orden enviada" : resultado.motivo,
    detalle: resultado,
  };
}

// ── Utilidades ──────────────────────────────────────────────────────────────────

export function esReversible(orden: OrdenGramatica): boolean {
  const reversibles: OrdenGramatica["tipo"][] = ["click", "scroll", "hover", "open", "point", "inspect", "circle", "arrow", "highlight"];
  return reversibles.includes(orden.tipo);
}

export function nivelPermite(nivelDestino: NivelDestino, nivelRequerido: NivelDestino): boolean {
  const orden: NivelDestino[] = ["ver", "controlar", "modificar", "administrar"];
  return orden.indexOf(nivelDestino) >= orden.indexOf(nivelRequerido);
}