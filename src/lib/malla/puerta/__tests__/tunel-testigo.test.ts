/**
 * LAB1220E · testigo en el túnel de la puerta (tableta → relé → Mac con internet). El relé y la puerta anotan solo tamaño y
 * huella de los bytes que pasan y comprueban que tienen forma de registros TLS (el cifrado del túnel es el TLS de punta a
 * punta de quien pide con el sitio). Un flujo que no es TLS se marca «en claro». Ningún byte del túnel queda guardado.
 */
import { afterEach, describe, expect, it } from "vitest";
import { AJUSTES_PUERTA_POR_DEFECTO, type EstadoPropio } from "@/lib/malla/puerta/politica";
import { TablaPuertas, crearAnuncioPropio } from "@/lib/malla/puerta/tabla";
import { crearGestorPuerta, type GestorPuerta, type MetaVecino, type SocketSalida, type Trama, type TransportePuerta } from "@/lib/malla/puerta/tunel";
import { comprobarTestigos, crearTestigo, type Testigo } from "@/lib/malla/testigo-trozos";

class Sock implements SocketSalida {
  escritos: Uint8Array[] = [];
  private cb: ((b: Uint8Array) => Promise<void> | void) | null = null;
  async escribir(b: Uint8Array): Promise<void> {
    this.escritos.push(b);
  }
  alDatos(cb: (b: Uint8Array) => Promise<void> | void): void {
    this.cb = cb;
  }
  alCerrar(): void {}
  cerrar(): void {}
  async manda(b: Uint8Array): Promise<void> {
    await this.cb?.(b);
  }
}

const conInternet: EstadoPropio = { conInternet: true, bateria: 0.9, cargando: false, medida: false };
const sin: EstadoPropio = { conInternet: false, bateria: 0.9, cargando: false, medida: false };
const pausa = (ms = 10) => new Promise((r) => setTimeout(r, ms));
const vivos: GestorPuerta[] = [];
afterEach(() => {
  for (const g of vivos.splice(0)) g.detener();
});

function red() {
  const oyentes = new Map<string, (v: string, t: Trama, m: MetaVecino) => void>();
  const enlaces = new Set<string>();
  const k = (a: string, b: string) => [a, b].sort().join("|");
  const sockets: Sock[] = [];
  return {
    sockets,
    enlazar: (a: string, b: string) => enlaces.add(k(a, b)),
    nodo(id: string, o: { tcp?: boolean; est?: EstadoPropio; testigo?: Testigo } = {}) {
      const tabla = new TablaPuertas(() => Date.now(), id);
      const est = o.est ?? sin;
      const transporte: TransportePuerta = {
        yo: () => id,
        vecinos: () => [...oyentes.keys()].filter((x) => x !== id && enlaces.has(k(id, x))),
        tamTrozo: () => 1024,
        async enviar(v, t) {
          if (!enlaces.has(k(id, v))) return false;
          queueMicrotask(() => oyentes.get(v)?.(id, JSON.parse(JSON.stringify(t)) as Trama, { mismaCuenta: true, tipoEnlace: "local", etiqueta: "local" }));
          return true;
        },
        alRecibir(cb) {
          oyentes.set(id, cb);
          return () => oyentes.delete(id);
        },
      };
      oyentes.set(id, () => undefined);
      const g = crearGestorPuerta({
        transporte,
        tabla,
        ajustes: () => AJUSTES_PUERTA_POR_DEFECTO,
        estado: () => est,
        miCuenta: () => "yo",
        anuncioPropio: () => (est.conInternet ? crearAnuncioPropio({ id, uid: "yo", capas: ["internet"], latenciaMs: 20, estado: est, ahora: Date.now() }) : null),
        abrirTcp: o.tcp
          ? async () => {
              const s = new Sock();
              sockets.push(s);
              return s;
            }
          : undefined,
        plazoAperturaMs: 400,
        plazoAckMs: 1500,
        ventana: 4,
        ...(o.testigo ? { testigo: o.testigo.paraTunel(id) } : {}),
      });
      g.iniciar();
      vivos.push(g);
      return { g, tabla };
    },
  };
}

/** Registros con forma TLS (cabecera 5 bytes + cuerpo) con un cuerpo que contiene la marca: lo que se manda «cifrado». */
function registrosTls(n: number, tipo: number, marca: string): Uint8Array {
  const partes: number[] = [];
  for (let i = 0; i < n; i++) {
    const cuerpo = Array.from(new TextEncoder().encode(`${marca}-${i}-`.repeat(20)));
    partes.push(tipo, 3, 3, cuerpo.length >> 8, cuerpo.length & 255, ...cuerpo);
  }
  return new Uint8Array(partes);
}

async function montar() {
  const r = red();
  const tRele = crearTestigo();
  const tMac = crearTestigo();
  const tab = r.nodo("tablet");
  r.nodo("rele", { testigo: tRele });
  const mac = r.nodo("mac", { tcp: true, est: conInternet, testigo: tMac });
  r.enlazar("tablet", "rele");
  r.enlazar("rele", "mac");
  mac.g.anunciar();
  await pausa(80);
  for (const t of [tRele, tMac]) expect(t.armar({ orden: "LAB-E-i1", hastaMs: Date.now() + 60_000, privada: true })).toBe(true);
  const tun = await tab.g.abrirTunel("starseed-os.vercel.app", 443);
  if ("error" in tun) throw new Error(tun.error);
  return { r, tRele, tMac, tun };
}

describe("LAB1220E · testigo en el túnel de la puerta (relé y puerta)", () => {
  it("TLS de punta a punta: relé y puerta anotan tamaños y huellas en los dos sentidos, todo con forma TLS y los bytes cuadran", async () => {
    const { r, tRele, tMac, tun } = await montar();
    const recibido: number[] = [];
    tun.alDatos((b) => void recibido.push(...b));
    const subida = new Uint8Array([...registrosTls(1, 22, "HOLA-CLIENTE"), ...registrosTls(6, 23, "PETICION-SECRETA")]);
    expect(await tun.escribir(subida)).toBe(true);
    await pausa(200);
    const bajada = registrosTls(8, 23, "RESPUESTA-SECRETA");
    await r.sockets[0].manda(bajada);
    await pausa(300);
    expect(recibido.length).toBe(bajada.length);
    const iR = await tRele.informe("LAB-E-i1");
    const iM = await tMac.informe("LAB-E-i1");
    const tunelR = iR!.trozos.filter((t) => t.clase === "tunel");
    expect(tunelR.some((t) => t.sentido === "ida")).toBe(true);
    expect(tunelR.some((t) => t.sentido === "vuelta")).toBe(true);
    expect(tunelR.every((t) => t.sellado === true && /^[0-9a-f]{64}$/.test(t.huella ?? ""))).toBe(true);
    const suma = (i: typeof iR, s: string) => i!.trozos.filter((t) => t.sentido === s).reduce((a, t) => a + t.bytes, 0);
    expect(suma(iR, "ida")).toBe(subida.length);
    expect(suma(iM, "ida")).toBe(subida.length);
    expect(suma(iR, "vuelta")).toBe(bajada.length);
    expect(suma(iM, "vuelta")).toBe(bajada.length);
    const b = comprobarTestigos({ privada: true, testigos: [iR, iM], destino: null });
    expect(b).toMatchObject({ estado: "ok", claro: 0, perdidos: 0, relevoSinClave: "sin medir" });
    expect(b.porTramo.length).toBe(2);
    const v = tRele.volcado() + tMac.volcado();
    for (const m of ["HOLA-CLIENTE", "PETICION-SECRETA", "RESPUESTA-SECRETA"]) {
      expect(v).not.toContain(m);
      expect(v).not.toContain(Buffer.from(`${m}-0-${m}`).toString("base64").slice(0, 16));
    }
  });

  it("un flujo que no es TLS (HTTP en claro) se marca «en claro» y la orden privada falla", async () => {
    const { tRele, tMac, tun } = await montar();
    await tun.escribir(new TextEncoder().encode("GET /favicon-48.png HTTP/1.1\r\nHost: starseed-os.vercel.app\r\n\r\n"));
    await pausa(200);
    const b = comprobarTestigos({ privada: true, testigos: [await tRele.informe("LAB-E-i1"), await tMac.informe("LAB-E-i1")], destino: null });
    expect(b.claro).toBeGreaterThanOrEqual(1);
    expect(b.estado).toBe("fallo");
    expect(b.motivo).toBe("en-claro");
    expect(tRele.volcado()).not.toContain("favicon");
  });
});
