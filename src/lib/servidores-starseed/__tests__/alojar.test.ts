// @vitest-environment jsdom
/** SEM1224: guardar un cerebro o una neurona en un servidor, contra un nodo y una base en memoria. */
import { Blob as BlobDeNode } from "node:buffer";
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

interface Fila { id: string; brain_id: string; name: string; content: string; updated_at: string }
const m = vi.hoisted(() => ({ filas: [] as unknown[], nodos: [] as unknown[], falla: false, reloj: 0, sinCifrar: 0, cerebro: {} as object | null, neurona: {} as object, ajustes: vi.fn(), permiso: vi.fn(), nombre: vi.fn() }));
const filas = () => m.filas as Fila[];
const ahora = () => `2026-12-24T00:00:${String(++m.reloj).padStart(2, "0")}Z`;

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    rpc: async (f: string) => ({ data: f === "starseed_mis_nodos" ? m.nodos : { prueba: true }, error: null }),
    auth: { getSession: async () => ({ data: { session: { access_token: "s" } } }), onAuthStateChange: () => ({}) },
    from: () => {
      let ve = () => filas();
      const listo = () => (m.falla ? { data: null, error: { message: "corte" } } : { data: ve().map((f) => ({ ...f })), error: null });
      const q = {
        select: () => q, order: () => q,
        eq: (k: keyof Fila, v: string) => { const a = ve; ve = () => a().filter((f) => f[k] === v); return q; },
        in: async (k: keyof Fila, v: string[]) => { const a = ve; ve = () => a().filter((f) => v.includes(f[k])); return listo(); },
        range: async (a: number, b: number) => { const antes = ve; ve = () => antes().slice(a, b + 1); return listo(); },
      };
      return q;
    },
  }),
}));
vi.mock("@/lib/brains/brains", () => ({ getBrain: async () => m.cerebro }));
vi.mock("@/lib/cifrado/salida", () => ({ prepararSalida: async () => m.sinCifrar }));
vi.mock("@/lib/cerebro/memory-files", () => ({
  updateMemoryContent: async (id: string, content: string) => { Object.assign(filas().find((f) => f.id === id)!, { content, updated_at: ahora() }); return true; },
  saveMemoryFile: async (f: Fila) => { filas().push({ ...f, updated_at: ahora() }); return f; },
}));
vi.mock("@/lib/neurons/neurons", () => ({ listNeurons: async () => [m.neurona], settingsFor: () => ({ role: "ambos", casaos: { url: "http://casa", token: "no-debe-salir" } }), setNeuronSettings: m.ajustes, setPermission: m.permiso, setNeuronName: m.nombre }));

import { alojar, dejar, hacerPublico, leerVersion, recuperarVersion, sincronizar, sinSecretos, sobrantes, soltarAntesDeBorrar, traerDelServidor, versionesAnteriores } from "../alojar";
import { ALGORITMO, MARCA_TEXTO, crearLlave, esCifrado } from "@/lib/cifrado/nucleo.mjs";
import type { NodoStarseed } from "../cuenta";
import { claveLugar, leerLugares, ultimaDe, type Lugar } from "../lugares";
import type { Brain } from "@/lib/brains/brains";

const NODO = { id: "a1", nombre: "A1", url: "https://nodo.prueba", topeDia: 500 } as NodoStarseed;
const CEREBRO = { id: "c1", name: "Mi cerebro", scope: "account", description: "", config: { cifrado: { clavePublica: "no-debe-salir" }, color: "azul" }, includes: {}, servers: [{ id: "x", name: "Casa", keyRef: "CASA" }] } as unknown as Brain;
const SUJETO = { tipo: "cerebro", id: "c1", nombre: "Mi cerebro" } as const;
type Guardado = { texto: string; cifrado: boolean; enlace: string | null; modificado: number };
const disco = new Map<string, Guardado>();
let recursos: { id: string; tipo: string; estado: string }[] = [], pedidos: string[] = [], caido: number | null = null;
const poner = (id: string, content: string) => { const f = filas().find((x) => x.id === id); if (f) Object.assign(f, { content, updated_at: ahora() }); else filas().push({ id, brain_id: "c1", name: `${id}.md`, content, updated_at: ahora() }); };
const enNodo = (id: string) => disco.get(`cerebros/c1/memorias/${id}.md`)?.texto;
const editarEnNodo = (id: string, texto: string) => { disco.get(`cerebros/c1/memorias/${id}.md`)!.texto = texto; };
const lugar = (): Lugar => leerLugares()[claveLugar("cerebro", "c1")];

beforeEach(() => {
  localStorage.clear(); disco.clear(); recursos = []; pedidos = []; caido = null;
  Object.assign(m, { nodos: [NODO], filas: [], falla: false, sinCifrar: 0, cerebro: CEREBRO, neurona: { id: "n1", name: "Portátil", kind: "laptop", permissions: { compute: true, agent: true, senses: false } } });
  m.ajustes.mockReset(); m.permiso.mockReset(); m.nombre.mockReset();
  vi.stubGlobal("Blob", BlobDeNode); // el de jsdom no sabe leerse
  vi.stubGlobal("fetch", vi.fn(async (u: string, init: RequestInit = {}) => {
    const url = new URL(u), metodo = init.method ?? "GET", ruta = decodeURIComponent(url.pathname.replace("/v1/archivos/", ""));
    pedidos.push(`${metodo} ${decodeURIComponent(url.pathname)}`);
    if (caido && metodo === "PUT") return Response.json({ error: "no cabe en tu almacén" }, { status: caido });
    if (url.pathname === "/v1/mio") return Response.json({ recursos, usadoBytes: 0, eventos: [] });
    if (url.pathname === "/v1/recursos") { const b = JSON.parse(String(init.body)); const r = { ...b, estado: b.tipo === "almacen" ? "encendido" : "parado" }; recursos.push(r); return Response.json(r); }
    const rec = /^\/v1\/recursos\/([^/]+)(\/\w+)?$/.exec(url.pathname);
    if (rec) { const r = recursos.find((x) => x.id === rec[1])!; if (metodo === "DELETE") recursos = recursos.filter((x) => x !== r); if (rec[2] === "/encender") r.estado = "encendido"; return Response.json(r); }
    if (url.pathname === "/v1/archivos") return Response.json({ archivos: [...disco].filter(([k]) => k.startsWith(url.searchParams.get("prefijo") ?? "")).map(([k, f]) => ({ ruta: k, bytes: f.texto.length, huella: createHash("sha256").update(f.texto).digest("hex"), enlace: f.enlace, modificado: f.modificado })) });
    if (metodo === "PUT") { disco.set(ruta, { texto: await (init.body as Blob).text(), cifrado: new Headers(init.headers).get("x-cifrado") === "1", enlace: disco.get(ruta)?.enlace ?? null, modificado: ++m.reloj }); return Response.json({}); }
    const f = disco.get(ruta);
    if (!f) return Response.json({ error: "no existe" }, { status: 404 });
    if (metodo === "DELETE") { disco.delete(ruta); return Response.json({}); }
    if (metodo === "POST") {
      const b = JSON.parse(String(init.body));
      if (b.mover) { if (disco.has(b.mover)) return Response.json({ error: "ya hay" }, { status: 409 }); disco.delete(ruta); disco.set(b.mover, f); }
      if (typeof b.compartir === "boolean") f.enlace = b.compartir ? "abc" : null;
      return Response.json({ enlace: f.enlace && `https://nodo.prueba/a/${f.enlace}` });
    }
    return new Response(f.texto);
  }));
});

describe("cerebro en un servidor", () => {
  it("crea el almacén, sube todo y la segunda vez no vuelve a subir nada", async () => {
    poner("a", "uno"); poner("b", "dos");
    expect(await alojar(NODO, SUJETO, "respaldo")).toBe("2 memorias subidas.");
    expect(recursos.map((r) => r.tipo)).toEqual(["almacen"]);
    expect([enNodo("a"), enNodo("b")]).toEqual(["uno", "dos"]);
    expect(disco.get("cerebros/c1/indice.json")!.texto).toContain("a.md");
    expect([...disco.values()].some((f) => f.texto.includes("no-debe-salir"))).toBe(false);
    pedidos = [];
    expect(await sincronizar(NODO, SUJETO, lugar())).toBe("Al día.");
    expect(pedidos.filter((p) => !p.startsWith("GET"))).toEqual([]);
  });

  it("el respaldo nunca trae cambios y guarda la versión anterior", async () => {
    poner("a", "uno");
    await alojar(NODO, SUJETO, "respaldo");
    editarEnNodo("a", "tocado en el servidor");
    await sincronizar(NODO, SUJETO, lugar());
    expect(filas()[0].content).toBe("uno");
    expect(enNodo("a")).toBe("uno");
    expect([...disco].filter(([k]) => k.includes("/anteriores/a/")).map(([, f]) => f.texto)).toEqual(["tocado en el servidor"]);
  });

  it("vivo: pasa los cambios en los dos sentidos y, si chocan, conserva los dos", async () => {
    poner("a", "uno");
    await alojar(NODO, SUJETO, "principal");
    editarEnNodo("a", "desde el servidor");
    expect(await sincronizar(NODO, SUJETO, lugar())).toBe("1 traída del servidor.");
    expect(filas()[0].content).toBe("desde el servidor");
    poner("a", "desde aquí");
    await sincronizar(NODO, SUJETO, lugar());
    expect(enNodo("a")).toBe("desde aquí");
    poner("a", "aquí"); editarEnNodo("a", "allí");
    expect(await sincronizar(NODO, SUJETO, lugar())).toContain("1 cambió en los dos lados");
    expect(enNodo("a")).toBe("aquí");
    expect([...disco].some(([k, f]) => k.includes("/anteriores/a/") && f.texto === "allí")).toBe(true);
  });

  it("conserva como mucho tres versiones anteriores", async () => {
    poner("a", "0");
    await alojar(NODO, SUJETO, "respaldo");
    for (let i = 1; i <= 6; i++) { poner("a", String(i)); await sincronizar(NODO, SUJETO, lugar()); }
    expect([...disco].filter(([k]) => k.includes("/anteriores/a/")).map(([, f]) => f.texto).sort()).toEqual(["3", "4", "5"]);
  });

  it("un fallo al leer la base no se toma por un cerebro vacío ni borra nada", async () => {
    poner("a", "uno");
    await alojar(NODO, SUJETO, "principal");
    m.falla = true;
    await expect(sincronizar(NODO, SUJETO, lugar())).rejects.toThrow("No se ha cambiado nada");
    expect(enNodo("a")).toBe("uno");
    expect(ultimaDe("cerebro:c1")?.ok).toBe(false);
  });

  it("lo borrado aquí se queda en el servidor hasta que la persona decide, y se puede traer con su nombre", async () => {
    poner("a", "uno"); poner("b", "dos");
    await alojar(NODO, SUJETO, "principal");
    m.filas = filas().filter((f) => f.id !== "b");
    expect(await sincronizar(NODO, SUJETO, lugar())).toContain("1 memoria está solo en el servidor");
    expect(filas()).toHaveLength(1);
    expect(await sobrantes(NODO, "c1")).toEqual(["b"]);
    expect(await traerDelServidor(NODO, CEREBRO, ["b"])).toBe(1);
    expect(filas().find((f) => f.id === "b")).toMatchObject({ name: "b.md", content: "dos", brain_id: "c1" });
  });

  it("no trae de vuelta una memoria que se movió a otro cerebro", async () => {
    poner("a", "uno");
    await alojar(NODO, SUJETO, "principal");
    filas()[0].brain_id = "c2";
    expect(await traerDelServidor(NODO, CEREBRO, ["a"])).toBe(0);
    expect(filas()[0].brain_id).toBe("c2");
  });

  it("con el cifrado a medias no envía nada, y sin sitio lo dice", async () => {
    poner("a", "uno");
    m.sinCifrar = 1;
    await expect(alojar(NODO, SUJETO, "respaldo")).rejects.toThrow("sin cifrar");
    expect(disco.size).toBe(0);
    m.sinCifrar = 0; caido = 413;
    await expect(sincronizar(NODO, SUJETO, lugar())).rejects.toThrow("No cabe en tu almacén");
  });

  it("el enlace de lectura se abre, se cierra y no sobrevive a dejar el servidor", async () => {
    poner("a", "hola");
    await alojar(NODO, SUJETO, "respaldo");
    expect(await hacerPublico(NODO, CEREBRO, true)).toBe("https://nodo.prueba/a/abc");
    expect(disco.get("cerebros/c1/publico.md")!.texto).toContain("hola");
    expect(lugar().publico).toBe(true);
    await dejar(NODO, SUJETO, false);
    expect(disco.has("cerebros/c1/publico.md")).toBe(false);
    expect(enNodo("a")).toBe("hola");
    expect(lugar()).toBeUndefined();
  });

  it("lo que se borra o se renombra deja de verse en el enlace, y sin cambios no se vuelve a subir", async () => {
    poner("a", "hola"); poner("b", "privado");
    await alojar(NODO, SUJETO, "principal");
    await hacerPublico(NODO, CEREBRO, true);
    m.filas = filas().filter((f) => f.id !== "b");
    await sincronizar(NODO, SUJETO, lugar());
    expect(disco.get("cerebros/c1/publico.md")).toMatchObject({ enlace: "abc" });
    expect(disco.get("cerebros/c1/publico.md")!.texto).not.toContain("privado");
    Object.assign(filas()[0], { name: "nuevo.md", updated_at: ahora() });
    await sincronizar(NODO, SUJETO, lugar());
    expect(disco.get("cerebros/c1/publico.md")!.texto).toContain("## nuevo.md");
    pedidos = [];
    await sincronizar(NODO, SUJETO, lugar());
    expect(pedidos.filter((p) => !p.startsWith("GET"))).toEqual([]);
  });

  it("al cifrar el cerebro, el enlace abierto se cierra", async () => {
    poner("a", "hola");
    await alojar(NODO, SUJETO, "respaldo");
    await hacerPublico(NODO, CEREBRO, true);
    const { llave, sobres } = await crearLlave("una frase larga de prueba");
    const cifrada = `${MARCA_TEXTO}\n${JSON.stringify({ llave, alg: ALGORITMO, iv: "AAAA", sobres })}\nAAAA\n`;
    expect(esCifrado(cifrada)).toBe(true);
    poner("a", cifrada);
    expect(await sincronizar(NODO, SUJETO, lugar())).toContain("El enlace de lectura se cerró");
    expect(disco.has("cerebros/c1/publico.md")).toBe(false);
    expect(lugar()).toEqual({ nodoId: "a1", papel: "respaldo" });
    await expect(hacerPublico(NODO, CEREBRO, true)).rejects.toThrow("cifradas");
  });

  it("recupera una versión anterior y la de ahora pasa a las anteriores", async () => {
    poner("a", "primera");
    await alojar(NODO, SUJETO, "respaldo");
    poner("a", "segunda");
    await sincronizar(NODO, SUJETO, lugar());
    poner("a", "tercera, sin subir");
    const [v] = await versionesAnteriores(NODO, "c1");
    expect(v).toMatchObject({ memoriaId: "a", nombre: "a.md" });
    expect(await leerVersion(NODO, "c1", v)).toBe("primera");
    await recuperarVersion(NODO, CEREBRO, v);
    expect([filas()[0].content, enNodo("a")]).toEqual(["primera", "primera"]);
    expect(await Promise.all((await versionesAnteriores(NODO, "c1")).map((x) => leerVersion(NODO, "c1", x)))).toContain("tercera, sin subir");
  });

  it("recupera también la versión anterior de una memoria borrada, y no toca la que está en otro cerebro", async () => {
    poner("a", "primera");
    await alojar(NODO, SUJETO, "principal");
    poner("a", "segunda");
    await sincronizar(NODO, SUJETO, lugar());
    const [v] = await versionesAnteriores(NODO, "c1");
    filas()[0].brain_id = "c2";
    await expect(recuperarVersion(NODO, CEREBRO, v)).rejects.toThrow("otro cerebro");
    m.filas = [];
    await recuperarVersion(NODO, CEREBRO, v);
    expect(filas()).toMatchObject([{ id: "a", name: "a.md", content: "primera", brain_id: "c1" }]);
  });

  it("antes de borrar un cerebro quita su copia y su enlace; sin servidor, falla y no olvida nada", async () => {
    await soltarAntesDeBorrar("c1");
    expect(pedidos).toEqual([]);
    poner("a", "uno");
    await alojar(NODO, SUJETO, "principal");
    await hacerPublico(NODO, CEREBRO, true);
    m.nodos = [];
    await expect(soltarAntesDeBorrar("c1")).rejects.toThrow("no está disponible");
    expect(lugar().publico).toBe(true);
    m.nodos = [NODO];
    await soltarAntesDeBorrar("c1");
    expect(disco.size).toBe(0);
    expect(lugar()).toBeUndefined();
  });

  it("dejarlo quitando la copia solo borra lo de ese cerebro", async () => {
    poner("a", "uno");
    await alojar(NODO, SUJETO, "respaldo");
    disco.set("otra/cosa.txt", { texto: "mía", cifrado: false, enlace: null, modificado: 1 });
    await dejar(NODO, SUJETO, true);
    expect([...disco.keys()]).toEqual(["otra/cosa.txt"]);
    expect(filas()).toHaveLength(1);
  });
});

describe("neurona en un servidor", () => {
  const N = { tipo: "neurona", id: "n1", nombre: "Portátil" } as const;
  it("respalda sus ajustes sin claves", async () => {
    await alojar(NODO, N, "respaldo");
    const t = disco.get("neuronas/n1.json")!.texto;
    expect(JSON.parse(t)).toMatchObject({ nombre: "Portátil", permisos: { compute: true } });
    expect(t).not.toContain("no-debe-salir");
    expect(recursos.map((r) => r.tipo)).toEqual(["almacen"]);
  });

  it("vivir en el servidor crea y enciende una sola neurona virtual, y quitarla la borra", async () => {
    await alojar(NODO, N, "principal");
    await alojar(NODO, N, "principal");
    expect(recursos.filter((r) => r.tipo === "neurona")).toMatchObject([{ estado: "encendido" }]);
    await dejar(NODO, N, true);
    expect(recursos.map((r) => r.tipo)).toEqual(["almacen"]);
  });
});

it("sinSecretos quita claves a cualquier profundidad", () => {
  expect(sinSecretos({ a: 1, apiKey: "x", lista: [{ token: "x", b: 2 }] })).toEqual({ a: 1, lista: [{ b: 2 }] });
});
