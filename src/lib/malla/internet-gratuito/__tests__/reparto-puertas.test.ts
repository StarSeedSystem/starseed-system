import { afterEach, describe, expect, it } from "vitest";
import { AJUSTES_PUERTA_POR_DEFECTO, type AjustesPuerta, type EstadoPropio } from "@/lib/malla/puerta/politica";
import { TablaPuertas, crearAnuncioPropio } from "@/lib/malla/puerta/tabla";
import { crearGestorPuerta, type GestorPuerta, type MetaVecino, type SocketSalida, type Trama, type TunelCliente } from "@/lib/malla/puerta/tunel";
import { GRATUITO_APAGADO, encender } from "../ajustes";
import { MEMORIA_SITIO_MS, crearRepartoPuertas, sitioDe, type PuertaDisponible } from "../reparto-puertas";

const puerta = (id: string, o: Partial<PuertaDisponible> = {}): PuertaDisponible => ({ id, antenaKbps: 8000, puertaKbps: 4000, saltos: 0, medida: false, enUso: 0, fallos: 0, ...o });

describe("sitioDe", () => {
  it("junta los subdominios de un mismo sitio, y solo esos", () => {
    expect(sitioDe("img.noticias.ejemplo.org")).toBe("ejemplo.org");
    expect(sitioDe("www.ejemplo.com.mx")).toBe("ejemplo.com.mx");
    expect(sitioDe("otro.com.mx")).toBe("otro.com.mx");
    expect(sitioDe("Ejemplo.ORG.")).toBe("ejemplo.org");
    expect(sitioDe("10.0.0.7")).toBe("10.0.0.7");
    expect(sitioDe("2001:db8::1")).toBe("2001:db8::1");
  });
});

describe("crearRepartoPuertas", () => {
  /** Abre un sitio tras otro sin cerrar ninguno y cuenta cuántos salen por cada puerta. */
  const abrir = (n: number, puertas: PuertaDisponible[]) => {
    const r = crearRepartoPuertas();
    const uso: Record<string, number> = Object.fromEntries(puertas.map((p) => [p.id, p.enUso]));
    for (let i = 0; i < n; i++) uso[r.elegir(`sitio${i}.org`, puertas.map((p) => ({ ...p, enUso: uso[p.id] }))) as string]++;
    return uso;
  };
  it("reparte los sitios nuevos según lo que da cada puerta", () => {
    expect(abrir(12, [puerta("a"), puerta("b"), puerta("c")])).toEqual({ a: 4, b: 4, c: 4 });
    expect(abrir(12, [puerta("rapida", { puertaKbps: 8000 }), puerta("lenta", { puertaKbps: 4000 })])).toEqual({ rapida: 8, lenta: 4 });
  });
  it("cuenta lo que da mi antena, los saltos y los fallos, no solo lo que promete la puerta", () => {
    expect(abrir(10, [puerta("wifi"), puerta("bluetooth", { antenaKbps: 100, puertaKbps: 9000 })])).toEqual({ wifi: 10, bluetooth: 0 });
    expect(abrir(9, [puerta("cerca"), puerta("lejos", { saltos: 1 })])).toEqual({ cerca: 6, lejos: 3 });
    expect(abrir(9, [puerta("bien"), puerta("falla", { fallos: 1 })])).toEqual({ bien: 6, falla: 3 });
  });
  it("no gasta datos contados si hay otra puerta; si no la hay, sí", () => {
    expect(abrir(10, [puerta("movil", { medida: true, puertaKbps: 9000 }), puerta("casa", { puertaKbps: 500 })])).toEqual({ movil: 0, casa: 10 });
    expect(abrir(2, [puerta("movil", { medida: true })])).toEqual({ movil: 2 });
  });
  it("un sitio sigue por su puerta mientras se usa, cambia si la puerta se va y se olvida tras un rato", () => {
    let t = 0;
    const r = crearRepartoPuertas({ ahora: () => t });
    const llena = [puerta("a", { enUso: 9 }), puerta("b")];
    expect(r.elegir("banco.org", [puerta("a"), puerta("b", { enUso: 1 })])).toBe("a");
    t += MEMORIA_SITIO_MS;
    expect(r.elegir("api.banco.org", llena)).toBe("a");
    t += MEMORIA_SITIO_MS + 1;
    expect(r.elegir("banco.org", llena)).toBe("b");
    expect(r.elegir("banco.org", [puerta("a")])).toBe("a");
    expect(r.elegir("banco.org", [])).toBeNull();
  });
  it("los trozos de un archivo van a la más libre y no mueven el resto del sitio (INT1222-K)", () => {
    const r = crearRepartoPuertas();
    expect(r.elegir("banco.org", [puerta("a"), puerta("b")])).toBe("a");
    expect(r.elegir("banco.org", [puerta("a", { enUso: 1 }), puerta("b")], true)).toBe("b");
    expect(r.elegir("banco.org", [puerta("a", { enUso: 1 }), puerta("movil", { medida: true })], true)).toBe("a");
    expect(r.elegir("banco.org", [puerta("a", { enUso: 1 }), puerta("b")])).toBe("a");
  });
});

/** Neuronas sin internet unidas a varias que ofrecen el suyo. `mias`: las que son de la misma cuenta que quien navega. */
function malla(clientes: string[], vecinas: string[], mias: string[] = []) {
  const oyentes = new Map<string, (v: string, t: Trama, m: MetaVecino) => void>();
  const salidas: { puerta: string; host: string }[] = [];
  const rotas = new Set<string>();
  const aj: AjustesPuerta = encender(GRATUITO_APAGADO, AJUSTES_PUERTA_POR_DEFECTO, 1).puerta;
  const nodo = (id: string, conInternet: boolean): GestorPuerta => {
    const reparto = crearRepartoPuertas();
    const est: EstadoPropio = { conInternet, bateria: null, cargando: true, medida: false, prestaPublica: true };
    const uid = mias.includes(id) ? clientes[0] : id;
    return crearGestorPuerta({
      transporte: {
        yo: () => id,
        vecinos: () => (conInternet ? clientes : vecinas),
        tamTrozo: () => 4096,
        enviar: async (v, t) => (queueMicrotask(() => oyentes.get(v)?.(id, t, { mismaCuenta: mias.includes(id) || mias.includes(v), tipoEnlace: "local", etiqueta: "local" })), true),
        alRecibir: (cb) => (oyentes.set(id, cb), () => oyentes.delete(id)),
      },
      tabla: new TablaPuertas(() => Date.now(), id),
      ajustes: () => aj,
      estado: () => est,
      miCuenta: () => uid,
      anuncioPropio: () => (conInternet ? crearAnuncioPropio({ id, uid, capas: ["internet"], latenciaMs: 5, estado: est, op: true, ahora: Date.now() }) : null),
      repartirPublica: (host, c, uso, trozo) => {
        const elegida = reparto.elegir(host, c.map((x) => puerta(x.anuncio.id, { enUso: uso(x.anuncio.id), fallos: x.fallos })), trozo);
        return c.find((x) => x.anuncio.id === elegida) ?? null;
      },
      abrirTcp: async (host): Promise<SocketSalida> => {
        if (rotas.has(id)) throw new Error("sin salida");
        salidas.push({ puerta: id, host });
        return { escribir: async () => undefined, alDatos: () => undefined, alCerrar: () => undefined, cerrar: () => undefined };
      },
    });
  };
  return { clientes: clientes.map((c) => nodo(c, false)), puertas: vecinas.map((v) => nodo(v, true)), salidas, rotas };
}

const vivos: GestorPuerta[] = [];
afterEach(() => vivos.splice(0).forEach((g) => g.detener()));

async function preparar(clientes: string[], vecinas: string[], mias?: string[]) {
  const m = malla(clientes, vecinas, mias);
  const todos = [...m.clientes, ...m.puertas];
  vivos.push(...todos);
  todos.forEach((g) => g.iniciar());
  m.puertas.forEach((g) => g.anunciar());
  await new Promise((r) => setTimeout(r, 20));
  const abrir = async (host: string, cliente = 0): Promise<TunelCliente> => {
    const t = await m.clientes[cliente].abrirTunel(host, 443);
    if ("error" in t) throw new Error(t.error);
    return t;
  };
  return { ...m, abrir };
}

describe("INT1222-G · navegar por varias neuronas a la vez", () => {
  it("sitios distintos salen por vecinas distintas; el mismo sitio, por la misma", async () => {
    const { abrir } = await preparar(["cli"], ["n1", "n2", "n3"]);
    const cuenta: Record<string, number> = {};
    for (let i = 0; i < 9; i++) {
      const { puerta: p } = await abrir(`sitio${i}.org`);
      cuenta[p] = (cuenta[p] ?? 0) + 1;
    }
    expect(cuenta).toEqual({ n1: 3, n2: 3, n3: 3 });
    const antes = (await abrir("sitio4.org")).puerta;
    for (let i = 0; i < 4; i++) expect((await abrir(`img${i}.sitio4.org`)).puerta).toBe(antes);
  });
  it("si una vecina deja de dar salida, lo suyo sigue por las demás", async () => {
    const { abrir, rotas } = await preparar(["cli"], ["n1", "n2"]);
    const primera = (await abrir("a.org")).puerta;
    rotas.add(primera);
    expect((await abrir("www.a.org")).puerta).not.toBe(primera);
    expect((await abrir("b.org")).puerta).not.toBe(primera);
  });
  it("con una neurona mía con internet no se reparte: todo va por la mía", async () => {
    const { abrir } = await preparar(["cli"], ["n1", "mia", "n2"], ["mia"]);
    for (let i = 0; i < 5; i++) expect((await abrir(`sitio${i}.org`)).puerta).toBe("mia");
  });
});

describe("INT1222-D · nadie llena la puerta de los demás", () => {
  it("una vecina sola llega a la mitad de los túneles y siempre queda sitio para la siguiente", async () => {
    const { abrir, salidas } = await preparar(["ansiosa", "nueva"], ["p"]);
    const pedidos = Array.from({ length: 50 }, (_, i) => abrir(`s${i}.org`).catch(() => null));
    await new Promise((r) => setTimeout(r, 100));
    expect(salidas.length).toBe(20);
    for (let i = 0; i < 5; i++) expect((await abrir(`n${i}.org`, 1)).puerta).toBe("p");
    void pedidos;
  });
  it("con la puerta llena, espera a que se libere un hueco y la puerta sigue valiendo", async () => {
    const { abrir } = await preparar(["cli"], ["p"]);
    const abiertos = await Promise.all(Array.from({ length: 20 }, (_, i) => abrir(`s${i}.org`)));
    const espera = abrir("otro.org");
    setTimeout(() => abiertos[0].cerrar(), 200);
    expect((await espera).puerta).toBe("p");
  });
});

describe("INT1222-K · un archivo a trozos por varias neuronas", () => {
  const trozo = async (g: GestorPuerta, host = "archivos.org"): Promise<TunelCliente> => {
    const t = await g.abrirTunel(host, 443, { trozo: true });
    if ("error" in t) throw new Error(t.error);
    return t;
  };
  it("cada trozo sale por una vecina distinta, aunque el sitio vaya por otra", async () => {
    const { abrir, clientes } = await preparar(["cli"], ["n1", "n2", "n3"]);
    const g = clientes[0];
    expect(g.caminos("archivos.org", 443)).toBe(3);
    const primera = (await abrir("archivos.org")).puerta;
    const otras = [(await trozo(g)).puerta, (await trozo(g)).puerta];
    expect(new Set([primera, ...otras]).size).toBe(3);
    expect((await abrir("archivos.org")).puerta).toBe(primera);
  });
  it("también entre mis neuronas, sin mezclarlas con las de otros", async () => {
    const { clientes } = await preparar(["cli"], ["n1", "mia1", "mia2"], ["mia1", "mia2"]);
    expect(clientes[0].caminos("archivos.org", 443)).toBe(2);
    expect(new Set([(await trozo(clientes[0])).puerta, (await trozo(clientes[0])).puerta])).toEqual(new Set(["mia1", "mia2"]));
  });
  it("pausar, reanudar o parar un trozo vale para toda la descarga, y lo parado no se retoma solo", async () => {
    const { abrir, clientes } = await preparar(["cli"], ["n1", "n2"]);
    const g = clientes[0];
    await trozo(g);
    await trozo(g);
    await abrir("otro.org");
    const partes = () => g.actividad().filter((a) => a.host === "archivos.org");
    expect(g.permisoTrozos("archivos.org")).toBe("si");
    g.pausar(partes()[0].id);
    expect(partes().map((a) => a.pausada)).toEqual([true, true]);
    expect(g.permisoTrozos("archivos.org")).toBe("espera");
    g.reanudar(partes()[1].id);
    expect(partes().map((a) => a.pausada)).toEqual([false, false]);
    g.cancelar(partes()[0].id);
    expect(partes()).toEqual([]);
    expect(g.permisoTrozos("archivos.org")).toBe("no");
    expect(g.permisoTrozos("otro.org")).toBe("si");
    expect(g.actividad().map((a) => a.host)).toEqual(["otro.org"]);
  });
});
