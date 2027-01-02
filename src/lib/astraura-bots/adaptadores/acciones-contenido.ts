"use client";

/**
 * Bots de Astraura · acciones sobre CONTENIDO (BOT0102 · architecture/astraura-bots.md §6): pizarras, tareas, memoria,
 * mensajes, imágenes, páginas e interfaz. PRECONDICIÓN: la acción ya pasó `validarAccion` + `decidirAccion` y el bucle.
 * Los almacenes se cargan a demanda. Lo que no se puede hacer se dice tal cual; nada se simula.
 */
import type { EntradaGenesis } from "@/lib/genesis/operaciones";
import type { CanvasBlock } from "@/lib/canvas/canvas";
import { ORDEN_ALCANCE, type AlcanceMemoria } from "@/lib/nucleo/alcance-memoria";
import type { AccionBot } from "../acciones";
import { puedeEscribirMemoria } from "../permisos";
import { esBotDeEntidad, esInvitado } from "../tipos";
import type { DepsEjecutor, ResultadoEjecucion } from "./ejecutor-acciones";

const f = (motivo: string): ResultadoEjecucion => ({ ok: false, previo: {}, motivo });
const objeto = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : undefined);
const cadena = (v: unknown, max: number): string | undefined => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

const esAlcance = (v: unknown): v is AlcanceMemoria => ORDEN_ALCANCE.some((a) => a === v);

/* ── Pizarras ────────────────────────────────────────────────────────────── */

/** La pizarra abierta escucha este evento y aplica el cambio ella misma: así su autoguardado no lo pisa. */
export const EVENTO_PIZARRA_BOT = "starseed:pizarra-bot";
export interface DetallePizarraBot { id: string; aplicar: (bloques: CanvasBlock[]) => CanvasBlock[] }

const MAX_OPERACIONES = 40;
/** Cómo estaba cada bloque tocado (null = no existía). Se guarda aquí porque una pizarra no cabe en el registro. */
const copias = new Map<string, Map<string, CanvasBlock | null>>();

const URL_SEGURA = /^(https:\/\/|\/(?!\/))/;

/** Aplica las operaciones y anota qué había antes de cada bloque. */
function aplicarABloques(
  bloques: CanvasBlock[], ops: readonly Record<string, unknown>[], nuevo: (tipo: "text" | "link", i: number) => CanvasBlock,
  antes: Map<string, CanvasBlock | null>, problemas: string[],
): CanvasBlock[] {
  let lista = [...bloques];
  const recordar = (id: string) => { if (!antes.has(id)) antes.set(id, lista.find((b) => b.id === id) ?? null); };
  for (const o of ops) {
    if (o.op === "añadir") {
      const url = cadena(o.url, 2000);
      const texto = cadena(o.texto, 4000);
      if (!url && !texto) { problemas.push("«añadir» necesita texto o url."); continue; }
      if (url && !URL_SEGURA.test(url)) { problemas.push("El enlace ha de ser https o una ruta del OS."); continue; }
      const b = nuevo(url ? "link" : "text", lista.length);
      recordar(b.id);
      lista = [...lista, {
        ...b, data: url ? { url } : { text: texto }, title: cadena(o.titulo, 120) ?? b.title,
        x: num(o.x) ?? b.x, y: num(o.y) ?? b.y, w: Math.max(80, num(o.w) ?? b.w), h: Math.max(60, num(o.h) ?? b.h),
      }];
      continue;
    }
    const actual = lista.find((b) => b.id === o.id);
    if (!actual) { problemas.push(`No hay ningún bloque «${String(o.id)}».`); continue; }
    if (actual.locked) { problemas.push(`«${actual.title ?? actual.id}» está bloqueado: no lo toco.`); continue; }
    if (o.op === "quitar") { recordar(actual.id); lista = lista.filter((b) => b.id !== actual.id); continue; }
    if (o.op !== "mover" && o.op !== "editar") { problemas.push(`Operación «${String(o.op)}» desconocida.`); continue; }
    recordar(actual.id);
    const texto = cadena(o.texto, 4000);
    const cambiado: CanvasBlock = o.op === "mover"
      ? { ...actual, x: num(o.x) ?? actual.x, y: num(o.y) ?? actual.y, w: Math.max(80, num(o.w) ?? actual.w), h: Math.max(60, num(o.h) ?? actual.h) }
      : { ...actual, title: cadena(o.titulo, 120) ?? actual.title, data: texto && actual.kind === "text" ? { ...actual.data, text: texto } : actual.data };
    lista = lista.map((b) => (b.id === actual.id ? cambiado : b));
  }
  return lista;
}

/** Repone solo los bloques que tocó el bot; lo que otra persona cambió después se queda como está. */
function reponer(bloques: CanvasBlock[], copia: Map<string, CanvasBlock | null>): CanvasBlock[] {
  const quedan = bloques.filter((b) => copia.get(b.id) !== null).map((b) => copia.get(b.id) ?? b);
  const faltan = [...copia.values()].filter((b): b is CanvasBlock => b !== null && !quedan.some((q) => q.id === b.id));
  return [...quedan, ...faltan];
}

/** `operaciones`: lista de `{op: añadir|mover|editar|quitar, id?, texto?, url?, titulo?, x?, y?, w?, h?}`. Solo pizarras tuyas. */
export async function operarPizarra(args: AccionBot["args"]): Promise<ResultadoEjecucion> {
  const { getCanvas, saveCanvas, defaultBlock } = await import("@/lib/canvas/canvas");
  const { uidActual } = await import("@/lib/consumo/usuario");
  const lienzo = await getCanvas(String(args.pizarra));
  if (!lienzo) return f(`No encuentro la pizarra «${String(args.pizarra)}» (¿has iniciado sesión?).`);
  if (!lienzo.owner || lienzo.owner !== (await uidActual())) return f("Esa pizarra es de otra persona: no la cambio.");
  const ops = (Array.isArray(args.operaciones) ? args.operaciones : [args.operaciones]).map(objeto);
  if (ops.length > MAX_OPERACIONES) return f(`Como mucho ${MAX_OPERACIONES} operaciones a la vez.`);

  const copia = ops.length === 1 && ops[0].op === "restaurar" ? copias.get(String(ops[0].copia)) : undefined;
  if (ops[0]?.op === "restaurar" && !copia) return f("Ya no tengo la copia de cómo estaba la pizarra.");
  const antes = new Map<string, CanvasBlock | null>();
  const problemas: string[] = [];
  // Se calcula una vez sobre lo guardado para saber si hay algo que hacer; los bloques nuevos llevan id fijo.
  const creados: CanvasBlock[] = [];
  let turno = 0;
  const nuevo = (tipo: "text" | "link", i: number) => (creados[turno] ??= defaultBlock(tipo, i), creados[turno++]);
  const aplicar = (bloques: CanvasBlock[]): CanvasBlock[] => {
    if (copia) return reponer(bloques, copia);
    antes.clear(); problemas.length = 0; turno = 0;
    return aplicarABloques(bloques, ops, nuevo, antes, problemas);
  };
  const siguiente = aplicar(lienzo.blocks);
  if (!copia && antes.size === 0) return f(`No cambié la pizarra. ${problemas.join(" ")}`.trim());

  const aviso = new CustomEvent<DetallePizarraBot>(EVENTO_PIZARRA_BOT, { cancelable: true, detail: { id: lienzo.id, aplicar } });
  const laTieneAbierta = typeof window !== "undefined" && !window.dispatchEvent(aviso);
  if (!laTieneAbierta && !(await saveCanvas({ ...lienzo, blocks: siguiente }))) return f("No pude guardar la pizarra.");
  if (copia) return { ok: true, previo: {}, motivo: `Pizarra «${lienzo.title}» como estaba.` };
  const clave = `copia-${lienzo.id}-${Date.now()}`;
  copias.set(clave, antes); // la misma referencia: si la pizarra está abierta, se rellena con lo que ella tenía de verdad
  if (copias.size > 20) copias.delete(copias.keys().next().value as string);
  return {
    ok: true, previo: { valor: { operaciones: [{ op: "restaurar", copia: clave }] } },
    motivo: [`Pizarra «${lienzo.title}»: ${antes.size} ${antes.size === 1 ? "bloque cambiado" : "bloques cambiados"}.`, ...problemas].join(" "),
  };
}

/* ── Tareas ──────────────────────────────────────────────────────────────── */

export async function crearTareaBot(args: AccionBot["args"], dep: DepsEjecutor): Promise<ResultadoEjecucion> {
  if (!dep.bot) return f("No sé qué bot dirige la tarea: no la creé.");
  if (esBotDeEntidad(dep.bot)) return f("Las tareas de un grupo o una página se crean en PoliGenesis, no en tu lista personal.");
  const { crearTarea, verificacionInicial } = await import("../tareas-bot");
  const { guardar, listar } = await import("./almacen-tareas");
  const t = crearTarea(args, dep.bot.id, "genesis", String(Date.now()));
  if ("problemas" in t) return f(`No creé la tarea: ${t.problemas.join(" ")}`);
  guardar(t, verificacionInicial(t, []));
  if (!listar(dep.bot.id).some((g) => g.tarea.id === t.id)) return f("No pude guardar la tarea (almacenamiento lleno o bloqueado).");
  return {
    ok: true, previo: { idEnviado: `tarea:${JSON.stringify([dep.bot.id, t.id])}` },
    motivo: `Tarea «${t.titulo}» creada con ${t.criterios.length} ${t.criterios.length === 1 ? "criterio" : "criterios"}; la ves en las tareas de ${dep.bot.nombre}.`,
  };
}

/* ── Memoria ─────────────────────────────────────────────────────────────── */

export async function recordarEnBoveda(args: AccionBot["args"], dep: DepsEjecutor): Promise<ResultadoEjecucion> {
  if (!dep.bot) return f("No sé qué bot quiere recordar: no guardé nada.");
  if (!esAlcance(args.alcance)) return f("El alcance ha de ser personal, perfil, grupo o publica.");
  if (!puedeEscribirMemoria(dep.bot, args.alcance)) return f(`«${dep.bot.nombre}» no puede escribir en la memoria «${args.alcance}».`);
  if (esInvitado(dep.bot) || esBotDeEntidad(dep.bot) || (args.alcance !== "personal" && args.alcance !== "perfil")) {
    return f("Por ahora un bot solo guarda recuerdos en tu bóveda personal; la memoria del grupo y la pública no tienen aún dónde escribirse desde aquí.");
  }
  const { createMemory, getMemory } = await import("@/lib/memory-vault");
  const texto = String(args.texto);
  const titulo = texto.split("\n")[0].slice(0, 60);
  const doc = createMemory({
    name: titulo, category: args.alcance === "perfil" ? "Perfil" : "Personal", tags: ["bot", dep.bot.nombre],
    markdown: `# ${titulo}\n\n${texto}\n\n*Lo anotó ${dep.bot.nombre}.*\n`,
  });
  if (!getMemory(doc.id)) return f("No pude guardar el recuerdo (almacenamiento lleno o bloqueado).");
  return { ok: true, previo: { idEnviado: `memoria:${doc.id}` }, motivo: `Recuerdo guardado en tu bóveda: «${titulo}».` };
}

/* ── Mensajes ────────────────────────────────────────────────────────────── */

/** Cada envío lo confirmó una persona viendo el chat y el texto (riesgo alto: siempre). */
export async function enviarMensaje(args: AccionBot["args"]): Promise<ResultadoEjecucion> {
  const { listThreads, sendMessage } = await import("@/lib/messages/dm");
  const hilo = (await listThreads()).find((t) => t.id === args.canal);
  if (!hilo) return f("Ese chat no está entre los tuyos: no envié nada.");
  const m = await sendMessage(hilo.id, { body: String(args.texto) });
  if (!m) return f("No se pudo enviar el mensaje.");
  return { ok: true, previo: { idEnviado: `mensaje:${m.id}` }, motivo: `Mensaje enviado${hilo.title ? ` a «${hilo.title}»` : ""}.` };
}

/* ── Imágenes ────────────────────────────────────────────────────────────── */

export async function generarImagenBot(args: AccionBot["args"]): Promise<ResultadoEjecucion> {
  const { runAuroraTool } = await import("@/lib/integrations/aurora-tools");
  const r: unknown = await runAuroraTool("generar_imagen", args);
  const o = objeto(r);
  if (o.ok !== true) return f(cadena(o.error, 300) ?? cadena(o.message, 300) ?? "No se pudo generar la imagen.");
  return { ok: true, previo: {}, motivo: "Imagen creada y guardada en tu Biblioteca." };
}

/* ── Páginas ─────────────────────────────────────────────────────────────── */

/** Entradas aplicadas en esta pestaña; al recargar, el deshacer las busca en el historial de Genesis. */
export const entradasPagina = new Map<string, EntradaGenesis>();

/** Pasa por Genesis (misma validación, misma comprobación de dueño y mismo historial que si la editara la persona). */
export async function editarPagina(args: AccionBot["args"]): Promise<ResultadoEjecucion> {
  const { puertosDelOs, contextoDeMiCuenta } = await import("@/lib/genesis/puertos-os");
  const { aplicarOperacion } = await import("@/lib/genesis/aplicar");
  const { anotar } = await import("@/lib/genesis/historial");
  const { paginasPropias } = await contextoDeMiCuenta();
  if (!paginasPropias.includes(String(args.pagina))) return f(`«${String(args.pagina)}» no está entre tus páginas: no la cambio.`);
  const r = await aplicarOperacion(
    { tipo: "pagina.editar", motivo: "Lo propuso tu bot y lo confirmaste.", destino: { tipo: "pagina", slug: String(args.pagina) }, cambios: objeto(args.cambios) },
    { tipo: "persona" }, puertosDelOs(), { paginasPropias },
  );
  if (!r.ok) return f(r.motivo);
  entradasPagina.set(r.entrada.id, r.entrada);
  await anotar(r.entrada).catch(() => undefined);
  return { ok: true, previo: { idEnviado: `pagina:${r.entrada.id}` }, motivo: r.resultado };
}
