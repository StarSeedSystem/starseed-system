"use client";

/**
 * Bots de Astraura · DESPACHO (BOT0102 · architecture/astraura-bots.md §5.3 y §6.2). Un solo sitio por el que pasa todo
 * lo que un bot pide en cualquier chat o por voz: validar → decidir con el nivel que eligió la persona → aplicar lo
 * permitido, o dejar la propuesta esperando a que ella confirme en la tarjeta (`PropuestasBot`).
 * Usa el bot GUARDADO (si está en pausa no actúa) y un control por acción, así una propuesta pendiente no bloquea otras.
 * Ninguna propuesta se confirma sola ni sobrevive a recargar la página.
 */
import type { AccionBot, ResultadoDeshacer } from "../acciones";
import { META_ACCION } from "../acciones";
import type { EntradaRegistro } from "../bucle";
import { describirAccion, type DescripcionAccion } from "../descripcion-accion";
import { extraerDirectivas } from "../directiva-bot";
import { NIVEL_POR_DEFECTO, type NivelBot } from "../permisos";
import { botPredeterminado } from "../predeterminado";
import type { Bot } from "../tipos";
import { leerBots } from "./almacen-bots";
import { crearControlBucle, type ControlBucle } from "./control-bucle";
import type { DepsEjecutor } from "./ejecutor-acciones";

export type FasePropuesta = "esperando" | "actuando" | "aplicada" | "fallo";
export interface PropuestaBot {
  id: string;
  nombreBot: string;
  tipo: AccionBot["tipo"];
  descripcion: DescripcionAccion;
  riesgo: "bajo" | "medio" | "alto";
  /** Por qué espera, o qué pasó al aplicarla. */
  motivo: string;
  fase: FasePropuesta;
  reversible: boolean;
}
export interface ResultadoDespacho { tipo: string; ok: boolean; mensaje: string }

type Entorno = Pick<DepsEjecutor, "router" | "onStatus">;
interface Interna { vista: PropuestaBot; control: ControlBucle }

const CLAVE_NIVELES = "starseed.astraura.niveles-bots";
const NIVELES: readonly string[] = ["nada", "proponer", "aplicar-bajo", "aplicar"];
const MAX_EN_PANTALLA = 12;
/** Moverse por el OS ya tiene «atrás»: no hace falta ofrecer deshacerlo en una tarjeta. */
const SIN_TARJETA: readonly string[] = ["navegar", "abrir-app"];

let internas: readonly Interna[] = [];
let vistas: readonly PropuestaBot[] = [];
const oyentes = new Set<() => void>();
let apariencia: (() => DepsEjecutor["apariencia"]) | null = null;
let serie = 0;

function publicar(siguiente: readonly Interna[]): void {
  internas = siguiente;
  vistas = siguiente.map((i) => i.vista);
  oyentes.forEach((o) => o());
}
const cambiar = (id: string, parche: Partial<PropuestaBot>): void =>
  publicar(internas.map((i) => (i.vista.id === id ? { ...i, vista: { ...i.vista, ...parche } } : i)));

export const propuestasBot = (): readonly PropuestaBot[] => vistas;
export function suscribirPropuestas(cb: () => void): () => void {
  oyentes.add(cb);
  return () => { oyentes.delete(cb); };
}
/** La tarjeta vive dentro del proveedor de apariencia y presta su lector mientras está montada. */
export function registrarApariencia(leer: () => DepsEjecutor["apariencia"]): () => void {
  apariencia = leer;
  return () => { if (apariencia === leer) apariencia = null; };
}

/** El nivel de confianza que la persona eligió para ese bot en «Tus bots». */
export function nivelDeBot(botId: string): NivelBot {
  try {
    const mapa = JSON.parse(window.localStorage.getItem(CLAVE_NIVELES) ?? "{}") as Record<string, unknown>;
    const n = mapa?.[botId];
    return typeof n === "string" && NIVELES.includes(n) ? (n as NivelBot) : NIVEL_POR_DEFECTO;
  } catch {
    return NIVEL_POR_DEFECTO;
  }
}

/** El bot de la orbe, tal como está guardado (con su pausa y su personalidad). */
export async function botActivo(): Promise<Bot> {
  const { uidActual } = await import("@/lib/consumo/usuario");
  const uid = await uidActual().catch(() => null);
  return uid ? (leerBots(uid, uid)[0] ?? botPredeterminado(uid, uid)) : botPredeterminado("local", "local");
}

/** Nombres que la persona reconoce, solo de lo que toca esta acción. `null` = ese destino no es suyo. */
async function nombresDe(a: AccionBot): Promise<Record<string, string> | null> {
  try {
    if (a.tipo === "mensaje.enviar") {
      const chat = (await (await import("./chats-bot")).misChats()).find((t) => t.id === a.args.canal);
      return chat ? { [chat.id]: chat.nombre } : null;
    }
    if (a.tipo === "pizarra.operar") {
      const { getCanvas } = await import("@/lib/canvas/canvas");
      const c = await getCanvas(String(a.args.pizarra));
      return c ? { [c.id]: c.title, ...Object.fromEntries(c.blocks.map((b) => [b.id, b.title ?? b.kind])) } : null;
    }
    if (a.tipo.startsWith("widget.") || a.tipo === "dashboard.editar") {
      const { puertosDelOs } = await import("@/lib/genesis/puertos-os");
      const t = puertosDelOs().tableros;
      const nombres: Record<string, string> = {};
      for (const tablero of t.listar()) {
        nombres[tablero.id] = tablero.nombre;
        if (tablero.principal) nombres.principal = tablero.nombre;
        for (const w of t.leerWidgets(tablero.id)) nombres[w.id] = t.widgetConocido(w.widget_type)?.nombre ?? w.widget_type;
      }
      return nombres;
    }
  } catch { /* sin nombres se enseñan los ids */ }
  return {};
}

/** Añade al registro del aparato solo lo nuevo de este control: dos acciones a la vez no se pisan. */
function anotador(): (botId: string, registro: readonly EntradaRegistro[]) => void {
  let anotadas = 0;
  let cola: Promise<void> = Promise.resolve();
  return (botId, registro) => {
    const nuevas = registro.slice(anotadas);
    anotadas = registro.length;
    cola = cola.then(async () => {
      const { leerRegistroLocal, guardarRegistroLocal } = await import("./use-bucle-bot");
      guardarRegistroLocal(botId, [...leerRegistroLocal(botId), ...nuevas]);
    }).catch(() => undefined);
  };
}

const seDeshace = (d: ResultadoDeshacer | undefined): boolean => !!d && ("accion" in d || "retirar" in d);

async function despacharAccion(accion: AccionBot, bot: Bot, entorno: Entorno): Promise<ResultadoDespacho> {
  const nombres = await nombresDe(accion);
  if (!nombres) return { tipo: accion.tipo, ok: false, mensaje: "Ese destino no está entre los tuyos: no hice nada." };
  const { crearAgenteMundoRef } = await import("@/lib/avatares/mundo/agente-mundo");
  const agente = crearAgenteMundoRef({ origen: "bot", idOrigen: bot.id, nombre: bot.nombre, dueno: { tipo: bot.dueno.tipo, id: bot.dueno.id } });
  let dicho = "";
  const deps = (): DepsEjecutor => ({ ...entorno, actor: `bot:${bot.id}`, agente, bot, apariencia: apariencia?.() });
  const control = crearControlBucle({
    bot, guardar: anotador(),
    ejecutar: async (a) => {
      const r = await (await import("./ejecutor-acciones")).ejecutarAccion(a, deps());
      dicho = r.motivo;
      return r;
    },
    retirar: async (id) => (await import("./retirar")).retirarDelOs(id, entorno),
  });
  const estado = await control.proponer(accion, nivelDeBot(bot.id), "dueno");
  const descripcion = describirAccion(accion, nombres);
  const vista: PropuestaBot = {
    id: `p${++serie}`, nombreBot: bot.nombre, tipo: accion.tipo, descripcion,
    riesgo: META_ACCION[accion.tipo].riesgo, motivo: dicho, fase: "aplicada", reversible: seDeshace(estado.ultimaAplicada?.deshacer),
  };
  if (estado.fase === "esperando") {
    publicar([...internas, { control, vista: { ...vista, fase: "esperando", motivo: estado.pendiente?.decision.motivo ?? "" } }]);
    return { tipo: accion.tipo, ok: true, mensaje: `${descripcion.titulo}: espera tu confirmación en la tarjeta de ${bot.nombre}.` };
  }
  if (estado.fase !== "hecho") {
    return { tipo: accion.tipo, ok: false, mensaje: dicho || control.problemas()[0] || estado.registro.at(-1)?.motivo || "No lo hice." };
  }
  if (vista.reversible && !SIN_TARJETA.includes(accion.tipo)) {
    // Las aplicadas más viejas dejan sitio; una que espera respuesta nunca se retira sola.
    const sobran = internas.filter((i) => i.vista.fase !== "esperando" && i.vista.fase !== "actuando").slice(0, Math.max(0, internas.length + 1 - MAX_EN_PANTALLA));
    publicar([...internas.filter((i) => !sobran.includes(i)), { control, vista }]);
  }
  return { tipo: accion.tipo, ok: true, mensaje: dicho };
}

/** Todas las directivas `[[BOT: …]]` de una respuesta, en orden. Nunca lanza. */
export async function despacharDirectivas(texto: string, entorno: Entorno): Promise<ResultadoDespacho[]> {
  const { acciones, problemas } = extraerDirectivas(texto);
  const salida: ResultadoDespacho[] = problemas.map((mensaje) => ({ tipo: "bot", ok: false, mensaje }));
  if (!acciones.length) return salida;
  const bot = await botActivo();
  for (const a of acciones) {
    try {
      salida.push(await despacharAccion(a, bot, entorno));
    } catch {
      salida.push({ tipo: a.tipo, ok: false, mensaje: `No pude preparar «${a.tipo}».` });
    }
  }
  return salida;
}

const buscar = (id: string): Interna | undefined => internas.find((i) => i.vista.id === id);

/** Solo la llama el botón «Confirmar» de la tarjeta. */
export async function confirmarPropuesta(id: string): Promise<void> {
  const i = buscar(id);
  if (!i || i.vista.fase !== "esperando") return;
  cambiar(id, { fase: "actuando" });
  const e = await i.control.confirmar("persona");
  const ultima = e.registro.at(-1);
  if (e.fase === "hecho") cambiar(id, { fase: "aplicada", motivo: "Hecho.", reversible: seDeshace(e.ultimaAplicada?.deshacer) });
  else cambiar(id, { fase: "fallo", motivo: ultima?.motivo ?? "No se pudo hacer.", reversible: false });
}
export function rechazarPropuesta(id: string): void {
  const i = buscar(id);
  if (!i || i.vista.fase !== "esperando") return;
  i.control.rechazar("persona");
  cerrarPropuesta(id, true);
}
export async function deshacerPropuesta(id: string): Promise<void> {
  const i = buscar(id);
  if (!i || i.vista.fase !== "aplicada" || !i.vista.reversible) return;
  cambiar(id, { fase: "actuando" });
  const antes = i.control.estado().ultimaAplicada;
  const r = await i.control.deshacer("persona");
  const deshecho = !!antes && !r.estado.ultimaAplicada;
  // Si falló se puede reintentar: lo aplicado sigue ahí.
  cambiar(id, { fase: "aplicada", motivo: r.motivo, reversible: !deshecho });
}
/** Quita la tarjeta de la vista. Una propuesta que espera respuesta solo se cierra rechazándola. */
export function cerrarPropuesta(id: string, forzar = false): void {
  const i = buscar(id);
  if (!i || (!forzar && (i.vista.fase === "esperando" || i.vista.fase === "actuando"))) return;
  publicar(internas.filter((x) => x.vista.id !== id));
}
