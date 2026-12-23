/** Canal de llamada por un nodo propio (NEN1222E): un nodo falso en memoria, reloj a mano y el cifrado de verdad. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MetaPresencia, SenalLlamada } from "@/lib/llamadas/tipos";
import type { ConexionCanal } from "@/lib/llamadas/senalizacion";
import { abrirCanalLlamadaPorNodo } from "../canal-llamada-nodo";
import type { InvitacionNodo } from "../nodos";
import { crearClaveSobre, sellarSobre } from "../sobre";

/** El nodo y su cliente WebSocket: pide el saludo, contesta «listo» y reparte los sobres a los demás. */
class NodoFalso {
  static todos: NodoFalso[] = [];
  static cable: string[] = [];
  static modo: "bien" | "rechaza" | "sin-red" = "bien";
  readyState = 0;
  dentro = false;
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code: number }) => void) | null = null;
  constructor(readonly url: string) {
    NodoFalso.todos.push(this);
    queueMicrotask(() => {
      if (NodoFalso.modo === "sin-red") return this.caer(1006);
      this.readyState = 1;
      this.onopen?.();
    });
  }
  send(texto: string): void {
    NodoFalso.cable.push(texto);
    if (!this.dentro) {
      if (NodoFalso.modo === "rechaza" || JSON.parse(texto).t !== "hola") return this.caer(1008);
      this.dentro = true;
      this.onmessage?.({ data: '{"t":"listo","n":1}' });
      return;
    }
    for (const otro of NodoFalso.todos) if (otro !== this && otro.dentro) otro.onmessage?.({ data: texto });
  }
  close(): void {
    this.caer(1000);
  }
  caer(code: number): void {
    this.readyState = 3;
    this.dentro = false;
    this.onclose?.({ code });
  }
}

/** Reloj a mano: nada corre hasta que la prueba avanza. */
function crearReloj() {
  let t = 1_000;
  let n = 0;
  const citas = new Map<number, { en: number; fn: () => void }>();
  return {
    ahora: () => t,
    poner: (fn: () => void, ms: number) => (citas.set(++n, { en: t + ms, fn }), n),
    quitar: (h: unknown) => void citas.delete(h as number),
    pendientes: () => citas.size,
    avanzar(ms: number) {
      const fin = t + ms;
      for (;;) {
        const cita = Array.from(citas).filter(([, x]) => x.en <= fin).sort((a, b) => a[1].en - b[1].en).at(0);
        if (!cita) break;
        citas.delete(cita[0]);
        t = cita[1].en;
        cita[1].fn();
      }
      t = fin;
    },
  };
}

let reloj: ReturnType<typeof crearReloj>;
let invitacion: InvitacionNodo;
const meta = (id: string, unido: number): MetaPresencia => ({
  id, uid: null, nombre: `Persona ${id}`, avatar: null, invitado: true, micro: true, camara: false, pantalla: false, unido,
});
const abrir = (clave: string, mas: Partial<Parameters<typeof abrirCanalLlamadaPorNodo>[0]> = {}) =>
  abrirCanalLlamadaPorNodo({ invitacion, sesionId: "s1", clave, WebSocketImpl: NodoFalso as unknown as typeof WebSocket, ...reloj, ...mas });
const ids = (c: ConexionCanal) => c.presencia().map((p) => p.id);
const hasta = (fn: () => void) => vi.waitFor(fn, { interval: 2, timeout: 2_000 });
const tic = () => new Promise<void>((ok) => queueMicrotask(() => queueMicrotask(ok)));
const texto = (de: string, t: string): SenalLlamada => ({ tipo: "texto", de, texto: t, en: 1 });
const oir = (c: ConexionCanal) => {
  const lista: SenalLlamada[] = [];
  c.onSenal((s) => lista.push(s));
  return lista;
};

beforeEach(() => {
  NodoFalso.todos = [];
  NodoFalso.cable = [];
  NodoFalso.modo = "bien";
  reloj = crearReloj();
  const sala = `ll-${crypto.randomUUID().replace(/-/g, "")}`;
  invitacion = { u: "https://nodo.example", s: sala, k: crearClaveSobre(), p: `99.${crearClaveSobre()}`, m: "nodo", n: "Mi nodo" };
});

/** Tres personas ya dentro y viéndose. */
async function tres() {
  const canales = ["a", "b", "c"].map((id, i) => {
    const c = abrir(id);
    c.publicar(meta(id, i));
    return c;
  });
  await hasta(() => canales.forEach((c) => expect(ids(c)).toEqual(["a", "b", "c"])));
  return canales;
}

describe("presencia de tres o más", () => {
  it("los tres se ven y, al irse uno, los otros lo saben", async () => {
    const [a, b, c] = await tres();
    expect(a.estado()).toBe("dentro");
    b.soltar();
    expect(b.suscrito()).toBe(false);
    await hasta(() => [a, c].forEach((x) => expect(ids(x)).toEqual(["a", "c"])));
    await hasta(() => expect(NodoFalso.todos[1].readyState).toBe(3));
  });

  it("quien llega tarde ve a los que estaban sin esperar a la repetición", async () => {
    const canales = await tres();
    const d = abrir("d");
    d.publicar(meta("d", 9));
    // El reloj no avanza: ninguna repetición pudo salir.
    await hasta(() => [...canales, d].forEach((x) => expect(ids(x)).toEqual(["a", "b", "c", "d"])));
  });

  it("quien calla 30 s deja de verse; quien sigue, no", async () => {
    const [a, b, c] = await tres();
    const [enA, enB] = [oir(a), oir(b)];
    c.enviar(texto("c", "lo último que digo")); // detrás de él ya no queda ninguna presencia de «c» en camino
    await hasta(() => [enA, enB].forEach((l) => expect(l).toHaveLength(1)));
    NodoFalso.todos[2].onclose = null; // «c» se queda mudo: ni se despide ni vuelve
    NodoFalso.todos[2].caer(1006);
    for (let i = 1; i <= 3; i++) {
      expect(ids(a)).toEqual(["a", "b", "c"]);
      reloj.avanzar(10_000);
      a.enviar(texto("a", `${i}`)); // va detrás de la presencia repetida
      b.enviar(texto("b", `${i}`));
      await hasta(() => [enA, enB].forEach((l) => expect(l).toHaveLength(1 + i)));
    }
    expect([ids(a), ids(b)]).toEqual([["a", "b"], ["a", "b"]]);
  });
});

describe("lo que ve el nodo y a quién llega", () => {
  it("ni el nombre ni el SDP viajan en claro, y una señal dirigida solo llega a su destino", async () => {
    const [a, b, c] = await tres();
    const [enB, enC] = [oir(b), oir(c)];
    const sdp = "v=0 candidato-secreto";
    a.enviar({ tipo: "senal", de: "a", para: "b", desc: { type: "offer", sdp } });
    a.enviar(texto("a", "para todos"));
    await hasta(() => [enB, enC].forEach((l) => expect(l.at(-1)).toEqual(texto("a", "para todos"))));
    expect(enB[0]).toMatchObject({ para: "b", desc: { sdp } });
    expect(enC).toHaveLength(1);
    const cable = NodoFalso.cable.join("\n");
    for (const claro of ["Persona", "candidato-secreto", "llc.", invitacion.k]) expect(cable).not.toContain(claro);
    expect(NodoFalso.todos[0].url).toBe("wss://nodo.example/v1/llamada");
  });

  it("basura, sobres ajenos, otra sesión y quien usa mi id se ignoran", async () => {
    const [a, b] = await tres();
    const enA = oir(a);
    const llegar = (t: unknown) => NodoFalso.todos[0].onmessage?.({ data: t });
    const sobre = async (o: unknown, k = invitacion.k, s = invitacion.s) => llegar(JSON.stringify({ t: "sob", c: await sellarSobre(k, s, JSON.stringify(o)) }));
    for (const x of ["", "no json", "null", "[]", '{"t":"sob"}', '{"t":"sob","c":"zzz"}', new ArrayBuffer(4)]) llegar(x);
    const intrusa = { t: "llc.pres", s: "s1", meta: meta("intrusa", 0) };
    await sobre(intrusa, crearClaveSobre());
    await sobre(intrusa, invitacion.k, `ll-${"0".repeat(32)}`);
    await sobre({ ...intrusa, s: "otra" });
    await sobre({ ...intrusa, meta: { ...meta("a", 0), nombre: "Suplente" } });
    for (const x of [null, 7, { t: "llc.pres", s: "s1", meta: null }, { t: "llc.senal", s: "s1", senal: { tipo: "senal" } }]) await sobre(x);
    b.enviar(texto("b", "fin")); // va detrás de todo lo anterior
    await hasta(() => expect(enA).toEqual([texto("b", "fin")]));
    expect(a.presencia().map((p) => p.nombre)).toEqual(["Persona a", "Persona b", "Persona c"]);
  });

  it("una foto que no cabe en el sobre no impide verse", async () => {
    const [a, b] = [abrir("a"), abrir("b")];
    a.publicar({ ...meta("a", 0), avatar: `data:image/png;base64,${"A".repeat(90_000)}` });
    b.publicar(meta("b", 1));
    await hasta(() => expect(b.presencia()[0]).toMatchObject({ id: "a", nombre: "Persona a", avatar: null }));
  });
});

describe("conexión", () => {
  it("un cierre 1008 es el final: estado de error y ningún reintento", async () => {
    NodoFalso.modo = "rechaza";
    const a = abrir("a");
    const estados: string[] = [];
    a.onEstado((e) => estados.push(e));
    await tic();
    expect([a.estado(), a.suscrito()]).toEqual(["denegado", false]);
    expect(reloj.pendientes()).toBe(0);
    reloj.avanzar(120_000);
    await tic();
    expect(estados).toEqual(["denegado"]);
    expect(NodoFalso.todos).toHaveLength(1);
  });

  it("una caída de red reintenta a 1, 2 y 4 s, y al volver repite el saludo y la presencia", async () => {
    const [a, b] = await tres();
    NodoFalso.modo = "sin-red";
    NodoFalso.todos[0].caer(1006);
    expect(a.estado()).toBe("reconectando");
    a.publicar({ ...meta("a", 0), camara: true }); // sin conexión: solo lo sabrán si se repite al volver
    for (const [i, s] of [1, 2, 4].entries()) {
      if (s === 4) NodoFalso.modo = "bien";
      reloj.avanzar(s * 1000 - 1);
      expect(NodoFalso.todos).toHaveLength(3 + i);
      reloj.avanzar(1);
      expect(NodoFalso.todos).toHaveLength(4 + i);
      await tic();
    }
    expect([a.estado(), a.suscrito()]).toEqual(["dentro", true]);
    expect(NodoFalso.cable.filter((t) => t.includes('"hola"'))).toHaveLength(4);
    await hasta(() => expect(b.presencia()[0]).toMatchObject({ id: "a", camara: true }));
  });

  it("si el nodo no contesta «listo» en 10 s, no se da por conectado y se reintenta", async () => {
    const a = abrir("a");
    NodoFalso.todos[0].onopen = null;
    await tic();
    expect(a.estado()).toBe("conectando");
    reloj.avanzar(10_000);
    expect(a.estado()).toBe("reconectando");
    reloj.avanzar(1_000);
    await tic();
    expect(a.estado()).toBe("dentro");
  });

  it("lo enviado antes de conectar sale en orden al entrar, 64 como mucho", async () => {
    const enB = oir(abrir("b"));
    await tic();
    const a = abrir("a");
    for (let i = 0; i < 70; i++) a.enviar(texto("a", `n${i}`));
    await hasta(() => expect(enB).toHaveLength(64));
    expect(enB).toEqual(Array.from({ length: 64 }, (_, i) => texto("a", `n${i + 6}`)));
  });

  it("sin WebSocket, con una invitación rota o soltando a medias, nunca lanza", async () => {
    for (const mas of [{ WebSocketImpl: null }, { invitacion: { ...invitacion, u: "http://nodo.example" } }]) {
      const c = abrir("a", mas);
      c.publicar(meta("a", 0));
      c.enviar(texto("a", "x"));
      expect(c.estado()).toBe("denegado");
      c.soltar();
    }
    const c = abrir("a");
    c.soltar();
    c.soltar();
    await hasta(() => expect(NodoFalso.todos[0].readyState).toBe(3));
    expect(reloj.pendientes()).toBe(0);
  });
});
