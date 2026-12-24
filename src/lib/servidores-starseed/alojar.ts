"use client";

/**
 * Cerebros, nodos y neuronas en un servidor StarSeed (SEM1224 · architecture/nodos-starseed-1224.md §7).
 *   · respaldo  — solo sube: una copia al día;
 *   · principal — vivo: lo que cambia en un lado llega al otro mientras StarSeed OS está abierto.
 * Nunca borra nada por su cuenta en ninguno de los dos lados, y lo cifrado viaja cifrado.
 */
import { createClient } from "@/utils/supabase/client";
import { getBrain, type Brain } from "@/lib/brains/brains";
import { saveMemoryFile, updateMemoryContent } from "@/lib/cerebro/memory-files";
import { esCifrado } from "@/lib/cifrado/nucleo.mjs";
import { prepararSalida } from "@/lib/cifrado/salida";
import { listNeurons, setNeuronName, setNeuronSettings, setPermission, settingsFor, type Neuron, type NeuronPermissions, type NeuronSettings } from "@/lib/neurons/neurons";
import { cuentaLeida, refrescarCuenta, type NodoStarseed } from "./cuenta";
import { esObjeto } from "./guardado";
import { anotarUltima, basesDe, claveLugar, decidir, guardarBases, leerLugares, ponerLugar, toca, ultimaDe, type Bases, type Lugar, type Papel } from "./lugares";
import { ErrorNodo, archivos, bajar, borrar, compartirArchivo, crear, encender, mio, moverArchivo, nuevoId, ponerEnRecurso, quitarArchivo, subir, type ArchivoNodo } from "./nodo";

const PAGINA = 500;
const LOTE = 60;
const VERSIONES = 3;
export const carpetaCerebro = (id: string): string => `cerebros/${id}/`;
const rutaNeurona = (id: string) => `neuronas/${id}.json`;

export async function huella(datos: Blob): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", await new Response(datos).arrayBuffer());
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}
const SECRETO = /token|secret|passw|contrase|clave|credential|api_?key|psk|private/i;
/** PURA. La copia de unos ajustes no lleva claves ni contraseñas, estén donde estén. */
export function sinSecretos<T>(x: T): T {
  if (Array.isArray(x)) return x.map(sinSecretos) as T;
  if (!esObjeto(x)) return x;
  return Object.fromEntries(Object.entries(x).filter(([k]) => !SECRETO.test(k)).map(([k, v]) => [k, sinSecretos(v)])) as T;
}
const texto = (t: string, tipo = "text/markdown") => new Blob([t], { type: `${tipo};charset=utf-8` });
const enJson = (x: unknown) => texto(JSON.stringify(x, null, 1), "application/json");

async function porTandas<T>(xs: readonly T[], f: (x: T) => Promise<void>): Promise<void> {
  const cola = [...xs];
  await Promise.all(Array.from({ length: Math.min(4, cola.length) }, async () => { for (let x = cola.shift(); x !== undefined; x = cola.shift()) await f(x); }));
}

/* ── Memorias de un cerebro, tal como están guardadas. Aquí un fallo de lectura no puede parecer «vacío». ── */
interface Ficha { id: string; name: string; updated_at: string }
const NO_LEE = "No se pudieron leer las memorias de este cerebro. No se ha cambiado nada.";
async function fichas(cerebroId: string): Promise<Ficha[]> {
  const todas: Ficha[] = [];
  for (;;) {
    const { data, error } = await createClient().from("brain_memory_files").select("id,name,updated_at").eq("brain_id", cerebroId).order("id").range(todas.length, todas.length + PAGINA - 1);
    if (error || !data) throw new Error(NO_LEE);
    todas.push(...(data as Ficha[]));
    if (data.length < PAGINA) return todas;
  }
}
async function contenidos(ids: readonly string[]): Promise<Map<string, { content: string; updated_at: string }>> {
  const r = new Map<string, { content: string; updated_at: string }>();
  for (let i = 0; i < ids.length; i += LOTE) {
    const { data, error } = await createClient().from("brain_memory_files").select("id,content,updated_at").in("id", ids.slice(i, i + LOTE));
    if (error || !data) throw new Error(NO_LEE);
    for (const f of data as { id: string; content: string | null; updated_at: string }[]) r.set(f.id, { content: f.content ?? "", updated_at: f.updated_at });
  }
  return r;
}

/** Guarda lo que había en el servidor antes de cambiarlo y conserva las tres últimas versiones de cada memoria. */
async function apartar(n: NodoStarseed, carpeta: string, id: string, f: ArchivoNodo, listado: readonly ArchivoNodo[]): Promise<void> {
  if (f.enlace) return; // mover un archivo compartido se llevaría su enlace
  try { await moverArchivo(n, f.ruta, `${carpeta}anteriores/${id}/${f.huella.slice(0, 16)}.md`); } catch (e) { if (!(e instanceof ErrorNodo && e.codigo === 409)) throw e; }
  const viejas = listado.filter((x) => x.ruta.startsWith(`${carpeta}anteriores/${id}/`)).sort((a, b) => b.modificado - a.modificado).slice(VERSIONES - 1);
  for (const v of viejas) await quitarArchivo(n, v.ruta);
}

export interface Resultado { subidas: number; bajadas: number; choques: number; fallos: number; soloEnServidor: string[]; texto: string }
const cuantas = (n: number, una: string, varias: string) => `${n} ${n === 1 ? una : varias}`;
/** PURA. */
export function resumir(r: Omit<Resultado, "texto">): string {
  const partes = [
    r.subidas && `${cuantas(r.subidas, "memoria subida", "memorias subidas")}`,
    r.bajadas && `${cuantas(r.bajadas, "traída del servidor", "traídas del servidor")}`,
    r.choques && `${cuantas(r.choques, "cambió", "cambiaron")} en los dos lados: vale la de StarSeed OS y la otra queda en «anteriores»`,
    r.fallos && `${cuantas(r.fallos, "no se pudo pasar", "no se pudieron pasar")} y se reintentará`,
  ].filter(Boolean);
  return partes.length ? `${partes.join(" · ")}.` : "Al día.";
}

const idDe = (ruta: string) => ruta.slice(ruta.lastIndexOf("/") + 1).replace(/\.md$/, "");

export async function sincronizarCerebro(n: NodoStarseed, cerebro: Brain, lugar: Pick<Lugar, "papel" | "publico">): Promise<Resultado> {
  const carpeta = carpetaCerebro(cerebro.id);
  const [locales, listado] = await Promise.all([fichas(cerebro.id), archivos(n, carpeta)]);
  const remotas = new Map(listado.filter((f) => f.ruta.startsWith(`${carpeta}memorias/`)).map((f) => [idDe(f.ruta), f]));
  const bases = basesDe(cerebro.id);
  const nuevas: Bases = {};
  const porMirar = locales.filter((f) => {
    const b = bases[f.id], igual = !!b && b.t === f.updated_at && remotas.get(f.id)?.huella.slice(0, 16) === b.h;
    if (igual) nuevas[f.id] = b;
    return !igual;
  });
  const r = { subidas: 0, bajadas: 0, choques: 0, fallos: 0, soloEnServidor: [] as string[] };
  let ultimoFallo: unknown = null;
  if (porMirar.length) {
    const sinCifrar = await prepararSalida(cerebro);
    if (sinCifrar) throw new Error(`Quedan ${sinCifrar} memorias sin cifrar. Termina el cifrado en Cerebro › Memorias › Ajustes; no se ha enviado nada.`);
    const leidas = await contenidos(porMirar.map((f) => f.id));
    await porTandas(porMirar, async ({ id }) => {
      const l = leidas.get(id);
      if (!l) return; // borrada mientras tanto
      const ruta = `${carpeta}memorias/${id}.md`, f = remotas.get(id), aqui = texto(l.content), h = await huella(aqui), alla = f?.huella.slice(0, 16);
      try {
        const que = decidir(lugar.papel, h, alla, bases[id]?.h);
        if (que === "bajar") {
          const t = await (await bajar(n, ruta)).text();
          if (!(await updateMemoryContent(id, t))) throw new Error("No se pudo guardar aquí lo que cambió en el servidor.");
          nuevas[id] = { h: alla!, t: "" };
          r.bajadas++;
          return;
        }
        if (que !== "igual") {
          if (f) await apartar(n, carpeta, id, f, listado);
          await subir(n, ruta, aqui, aqui.type, esCifrado(l.content));
          if (que === "conflicto") r.choques++; else r.subidas++;
        }
        nuevas[id] = { h, t: l.updated_at };
      } catch (e) {
        // Lo que afecta a todas (sin sitio, sin Semillas, sin conexión) se dice tal cual; lo demás se cuenta.
        r.fallos++; ultimoFallo = e;
        if (bases[id]) nuevas[id] = bases[id];
      }
    });
  }
  guardarBases(cerebro.id, nuevas);
  if (r.fallos && r.fallos === porMirar.length) throw ultimoFallo;

  const mias = new Set(locales.map((f) => f.id));
  r.soloEnServidor = [...remotas.keys()].filter((id) => !mias.has(id));
  const { cifrado: _llavero, ...config } = (cerebro.config ?? {}) as Record<string, unknown>;
  const nombresViejos = r.soloEnServidor.length ? await indiceDe(n, cerebro.id).catch(() => ({})) : {};
  const indice = enJson({
    v: 1, id: cerebro.id, nombre: cerebro.name, descripcion: cerebro.description, ambito: cerebro.scope, config: sinSecretos(config), incluye: sinSecretos(cerebro.includes), servidores: sinSecretos(cerebro.servers),
    memorias: { ...Object.fromEntries(r.soloEnServidor.map((id) => [id, (nombresViejos as Record<string, string>)[id] ?? `${id}.md`])), ...Object.fromEntries(locales.map((f) => [f.id, f.name])) },
  });
  if (listado.find((f) => f.ruta === `${carpeta}indice.json`)?.huella.slice(0, 16) !== (await huella(indice))) await subir(n, `${carpeta}indice.json`, indice);
  if (lugar.publico && (r.subidas || r.bajadas || r.choques || !listado.some((f) => f.ruta === `${carpeta}publico.md`))) await subirPublico(n, cerebro, locales);
  return { ...r, texto: resumir(r) };
}

async function indiceDe(n: NodoStarseed, cerebroId: string): Promise<Record<string, string>> {
  const x: unknown = JSON.parse(await (await bajar(n, `${carpetaCerebro(cerebroId)}indice.json`)).text());
  return esObjeto(x) && esObjeto(x.memorias) ? (x.memorias as Record<string, string>) : {};
}

/* ── Leer un cerebro público con un enlace ── */
async function subirPublico(n: NodoStarseed, cerebro: Brain, locales: readonly Ficha[]): Promise<void> {
  const c = await contenidos(locales.map((f) => f.id));
  if ([...c.values()].some((x) => esCifrado(x.content))) throw new Error("Este cerebro tiene memorias cifradas: un enlace no puede enseñarlas.");
  const cuerpo = [...locales].sort((a, b) => a.name.localeCompare(b.name)).map((f) => `## ${f.name}\n\n${c.get(f.id)?.content ?? ""}`).join("\n\n");
  await subir(n, `${carpetaCerebro(cerebro.id)}publico.md`, texto(`# ${cerebro.name}\n\n${cerebro.description ?? ""}\n\n${cuerpo}\n`));
}
/** Devuelve el enlace de lectura, o `null` si se quitó. */
export async function hacerPublico(n: NodoStarseed, cerebro: Brain, si: boolean): Promise<string | null> {
  const clave = claveLugar("cerebro", cerebro.id), ruta = `${carpetaCerebro(cerebro.id)}publico.md`;
  let enlace: string | null = null;
  if (si) {
    await subirPublico(n, cerebro, await fichas(cerebro.id));
    enlace = await compartirArchivo(n, ruta, true);
  } else await quitarSiEsta(n, ruta);
  const l = leerLugares()[clave];
  if (l) ponerLugar(clave, { nodoId: l.nodoId, papel: l.papel, ...(si ? { publico: true } : {}) });
  return enlace;
}
export const enlacePublico = (n: NodoStarseed, cerebroId: string) => compartirArchivo(n, `${carpetaCerebro(cerebroId)}publico.md`, true);
const quitarSiEsta = (n: NodoStarseed, ruta: string) => quitarArchivo(n, ruta).catch((e) => { if (!(e instanceof ErrorNodo && e.codigo === 404)) throw e; });

/* ── Lo que solo queda en el servidor ── */
/** Vuelve a poner en el cerebro las memorias que aquí ya no están. Las que se movieron a otro cerebro no se tocan. */
export async function traerDelServidor(n: NodoStarseed, cerebro: Brain, ids: readonly string[]): Promise<number> {
  const nombres = await indiceDe(n, cerebro.id).catch(() => ({}) as Record<string, string>);
  const existen = await contenidos(ids);
  let hechas = 0;
  for (const id of ids) {
    if (existen.has(id)) continue;
    const content = await (await bajar(n, `${carpetaCerebro(cerebro.id)}memorias/${id}.md`)).text();
    if (!(await saveMemoryFile({ id, brain_id: cerebro.id, name: nombres[id] ?? `${id}.md`, content }))) throw new Error("No se pudo guardar una de las memorias. Prueba otra vez.");
    hechas++;
  }
  return hechas;
}
export async function quitarSobrantes(n: NodoStarseed, cerebroId: string, ids: readonly string[]): Promise<void> {
  for (const id of ids) await quitarSiEsta(n, `${carpetaCerebro(cerebroId)}memorias/${id}.md`);
}

/* ── Neuronas ── */
interface CopiaNeurona { v: 1; id: string; nombre: string; tipo: string; permisos: NeuronPermissions; ajustes: NeuronSettings }
const copiaDe = (x: Neuron): CopiaNeurona => ({ v: 1, id: x.id, nombre: x.name, tipo: x.kind, permisos: x.permissions, ajustes: sinSecretos(settingsFor(x.id)) });

export async function sincronizarNeurona(n: NodoStarseed, neurona: Neuron, lugar: Pick<Lugar, "papel" | "recursoId">): Promise<string> {
  const copia = enJson(copiaDe(neurona)), ruta = rutaNeurona(neurona.id), h = await huella(copia);
  const antes = (await archivos(n, ruta)).find((f) => f.ruta === ruta);
  const cambio = antes?.huella.slice(0, 16) !== h;
  if (cambio) await subir(n, ruta, copia);
  if (lugar.papel === "principal") {
    const r = (await mio(n)).recursos.find((x) => x.id === lugar.recursoId);
    if (!r) return "Copia al día. Su neurona virtual ya no existe: vuelve a elegir «Vive en el servidor» para crearla.";
    if (r.estado !== "encendido") return "Copia al día. Su neurona virtual está apagada; enciéndela en «Mi servidor».";
    if (cambio) await ponerEnRecurso(n, r.id, "/datos/neurona.json", copia);
    return "Encendida en el servidor, con tus ajustes al día.";
  }
  return cambio ? "Copia actualizada." : "Al día.";
}
/** Pone en `destino` el nombre, los permisos y los ajustes guardados de `origen`. */
export async function restaurarNeurona(n: NodoStarseed, origen: string, destino: string): Promise<void> {
  const x: unknown = JSON.parse(await (await bajar(n, rutaNeurona(origen))).text());
  if (!esObjeto(x) || x.v !== 1 || !esObjeto(x.permisos) || !esObjeto(x.ajustes)) throw new Error("La copia de esa neurona no se puede leer.");
  const c = x as unknown as CopiaNeurona;
  // En otro aparato, aceptar órdenes de agentes o compartir micrófono y cámara se decide allí.
  const delicado = (k: string) => origen !== destino && (k === "agent" || k === "senses");
  for (const [k, v] of Object.entries(c.permisos)) if (typeof v === "boolean" && !delicado(k)) setPermission(destino, k as keyof NeuronPermissions, v);
  setNeuronSettings(destino, c.ajustes);
  if (origen === destino && c.nombre) await setNeuronName(destino, c.nombre);
}

/* ── Elegir, cambiar y quitar ── */
export type Sujeto = { tipo: "cerebro"; id: string; nombre: string } | { tipo: "neurona"; id: string; nombre: string };

/** El almacén se crea una sola vez, con 1 GB o lo que quepa. */
async function conAlmacen(n: NodoStarseed): Promise<void> {
  const a = (await mio(n)).recursos.find((r) => r.tipo === "almacen");
  if (!a) await crear(n, nuevoId(), "almacen", "Almacén", { discoMb: 1024 });
}

const enCurso = new Map<string, Promise<string>>();
/** Una sincronía a la vez por cerebro o neurona, y su resultado queda anotado en este aparato. */
export function sincronizar(n: NodoStarseed, s: Pick<Sujeto, "tipo" | "id">, lugar: Lugar): Promise<string> {
  const clave = claveLugar(s.tipo, s.id);
  const ya = enCurso.get(clave);
  if (ya) return ya;
  const p = (async () => {
    try {
      const t = await hacer(n, s, lugar);
      anotarUltima(clave, { t: Date.now(), ok: true, texto: t });
      return t;
    } catch (e) {
      const t = e instanceof Error ? e.message : "No se pudo completar.";
      anotarUltima(clave, { t: Date.now(), ok: false, texto: t });
      throw e instanceof Error ? e : new Error(t);
    } finally { enCurso.delete(clave); }
  })();
  enCurso.set(clave, p);
  return p;
}
async function hacer(n: NodoStarseed, s: Pick<Sujeto, "tipo" | "id">, lugar: Lugar): Promise<string> {
  if (s.tipo === "cerebro") {
    const c = await getBrain(s.id);
    if (!c) throw new Error("No se pudo leer el cerebro. No se ha cambiado nada.");
    const r = await sincronizarCerebro(n, c, lugar);
    return r.soloEnServidor.length ? `${r.texto} ${cuantas(r.soloEnServidor.length, "memoria está", "memorias están")} solo en el servidor.` : r.texto;
  }
  const x = (await listNeurons()).find((y) => y.id === s.id);
  if (!x) throw new Error("No se encontró esa neurona. No se ha cambiado nada.");
  return sincronizarNeurona(n, x, lugar);
}

/** Memorias que están en el servidor y ya no en el cerebro. */
export async function sobrantes(n: NodoStarseed, cerebroId: string): Promise<string[]> {
  const carpeta = `${carpetaCerebro(cerebroId)}memorias/`;
  const [l, r] = await Promise.all([fichas(cerebroId), archivos(n, carpeta)]);
  const mias = new Set(l.map((f) => f.id));
  return r.map((f) => idDe(f.ruta)).filter((id) => !mias.has(id));
}

export async function alojar(n: NodoStarseed, s: Sujeto, papel: Papel): Promise<string> {
  const clave = claveLugar(s.tipo, s.id), antes = leerLugares()[clave];
  await conAlmacen(n);
  const mismo = antes?.nodoId === n.id ? antes : undefined;
  if (!mismo && s.tipo === "cerebro") guardarBases(s.id, null);
  let lugar: Lugar = { ...mismo, nodoId: n.id, papel };
  if (s.tipo === "neurona" && papel === "principal") {
    const vive = mismo?.recursoId ? (await mio(n)).recursos.find((r) => r.id === mismo.recursoId) : undefined;
    const r = vive ?? (await crear(n, nuevoId(), "neurona", s.nombre.slice(0, 60) || "Neurona", { vcpu: 0.5, ramMb: 512, discoMb: 1024, apagarMin: 60, internet: true }));
    lugar = { ...lugar, recursoId: r.id };
    ponerLugar(clave, lugar); // si algo falla después, la máquina ya creada no queda suelta
    if (r.estado !== "encendido") await encender(n, r.id);
    const x = (await listNeurons()).find((y) => y.id === s.id);
    if (x) await ponerEnRecurso(n, r.id, "/datos/neurona.json", enJson(copiaDe(x)));
  }
  ponerLugar(clave, lugar);
  const t = await sincronizar(n, s, lugar);
  void refrescarCuenta();
  return t;
}

/** Deja de usar el servidor. `borrarCopia` quita también lo que hay allí; lo de StarSeed OS no se toca nunca. */
export async function dejar(n: NodoStarseed | null, s: Pick<Sujeto, "tipo" | "id">, borrarCopia: boolean): Promise<void> {
  const clave = claveLugar(s.tipo, s.id), lugar = leerLugares()[clave];
  await enCurso.get(clave)?.catch(() => undefined);
  if (borrarCopia) {
    if (!n) throw new Error("El servidor no está disponible. Prueba en un momento.");
    if (s.tipo === "cerebro") for (const f of await archivos(n, carpetaCerebro(s.id))) await quitarSiEsta(n, f.ruta);
    else await quitarSiEsta(n, rutaNeurona(s.id));
    if (lugar?.recursoId) await borrar(n, lugar.recursoId).catch((e) => { if (!(e instanceof ErrorNodo && e.codigo === 404)) throw e; });
  }
  // Un enlace abierto no sobrevive a dejar el servidor, aunque se conserve la copia.
  else if (n && lugar?.publico) await quitarSiEsta(n, `${carpetaCerebro(s.id)}publico.md`);
  ponerLugar(clave, null);
  anotarUltima(clave, null);
  if (s.tipo === "cerebro") guardarBases(s.id, null);
}

/** Lo que toca ahora, uno tras otro. Sin nada alojado no pide nada a nadie. */
export async function sincronizarLoQueToque(): Promise<void> {
  const pendientes = Object.entries(leerLugares()).filter(([k, l]) => toca(l.papel, ultimaDe(k), Date.now()));
  if (!pendientes.length || !navigator.onLine) return;
  const leida = cuentaLeida();
  const cuenta = leida.estado === "lista" ? leida : await refrescarCuenta();
  if (cuenta.estado !== "lista") return;
  for (const [k, l] of pendientes) {
    const n = cuenta.nodos.find((x) => x.id === l.nodoId && x.topeDia !== null);
    if (!n) { anotarUltima(k, { t: Date.now(), ok: false, texto: "El servidor elegido no está disponible o ya no tiene tu permiso." }); continue; }
    const i = k.indexOf(":");
    await sincronizar(n, { tipo: k.slice(0, i) as Sujeto["tipo"], id: k.slice(i + 1) }, l).catch(() => undefined);
  }
}

/** Paso de «Sincronizar ahora» del cerebro. `null` si no vive en ningún servidor. */
export async function sincronizarCerebroAlojado(cerebroId: string): Promise<{ ok: boolean; texto: string } | null> {
  const l = leerLugares()[claveLugar("cerebro", cerebroId)];
  if (!l) return null;
  const c = await refrescarCuenta();
  const n = c.estado === "lista" ? c.nodos.find((x) => x.id === l.nodoId && x.topeDia !== null) : undefined;
  if (!n) return { ok: false, texto: "El servidor StarSeed elegido no está disponible." };
  try { return { ok: true, texto: `${n.nombre}: ${await sincronizar(n, { tipo: "cerebro", id: cerebroId }, l)}` }; } catch (e) { return { ok: false, texto: `${n.nombre}: ${e instanceof Error ? e.message : "no respondió."}` }; }
}
