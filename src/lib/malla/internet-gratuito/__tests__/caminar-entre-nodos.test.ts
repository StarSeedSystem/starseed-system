import { describe, expect, it, vi } from "vitest";
import { ancladosDeNft, crearDirecciones, flujosDeNft, ipDeInvitado, leerFlujos, POR_MENSAJE } from "../../../../../deploy/internet-gratuito/direcciones.mjs";
import { crearItinerancia } from "../../../../../deploy/internet-gratuito/itinerancia.mjs";

const mac = (n: number) => `02:00:00:00:00:${n.toString(16).padStart(2, "0")}`;

describe("INT1222-H · registro de direcciones entre nodos", () => {
  it("solo admite direcciones de invitado", () => {
    expect(ipDeInvitado("10.83.1.5")).toBe(true);
    for (const ip of ["10.83.0.1", "10.83.255.4", "10.84.1.5", "10.83.1.999", "10.83.1", 5, null]) expect(ipDeInvitado(ip as string)).toBe(false);
  });

  it("si dos aparatos dicen tener la misma, es de quien la recibió antes", () => {
    const d = crearDirecciones();
    d.anotar(mac(1), "10.83.4.4", 2000);
    d.anotar(mac(2), "10.83.4.4", 1000);
    d.anotar(mac(3), "10.83.4.5", 1500);
    expect(d.reservas()).toBe(`${mac(2)},10.83.4.4\n${mac(3)},10.83.4.5`);
  });

  it("volver a contarla no le quita la antigüedad, y caduca si nadie la ve", () => {
    let t = 1000;
    const d = crearDirecciones({ ahora: () => t, vidaMs: 500 });
    d.anotar(mac(1), "10.83.4.4", 100);
    d.anotar(mac(1), "10.83.4.4", 900);
    expect(d.contar([mac(1)])).toEqual([[[mac(1), "10.83.4.4", 100]]]);
    t = 1600;
    d.caducar();
    expect(d.ipDe(mac(1))).toBeNull();
  });

  it("rechaza lo que llega mal de otro nodo y parte la lista en paquetes", () => {
    const d = crearDirecciones();
    expect(d.anotar("no", "10.83.4.4", 1)).toBe(false);
    expect(d.anotar(mac(1), "192.168.1.2", 1)).toBe(false);
    expect(d.anotar(mac(1), "10.83.4.4", Number.NaN)).toBe(false);
    for (let i = 1; i <= POR_MENSAJE + 1; i++) d.anotar(mac(i), `10.83.9.${i}`, i);
    expect(d.contar(Array.from({ length: POR_MENSAJE + 1 }, (_, i) => mac(i + 1))).map((x: unknown[]) => x.length)).toEqual([POR_MENSAJE, 1]);
  });
});

describe("INT1222-H · conexiones abiertas", () => {
  const val = (...c: unknown[]) => ({ elem: { val: { concat: c }, expires: 5 } });

  it("lee de nftables solo las de ese aparato", () => {
    const json = { nftables: [{ metainfo: {} }, { set: { elem: [val("10.83.1.5", "tcp", 4000, "45.0.0.10", 443), val("10.83.1.6", "udp", 5, "45.0.0.10", 6)] } }] };
    expect(flujosDeNft(json, "10.83.1.5")).toEqual([["tcp", 4000, "45.0.0.10", 443]]);
    expect(flujosDeNft({ nftables: [{ set: {} }] }, "10.83.1.5")).toEqual([]);
  });

  it("al caer un nodo solo avisa a las TCP que salían por él", () => {
    const json = { nftables: [{ map: { elem: [
      [val("10.83.1.5", "tcp", 4000, "45.0.0.10", 443), 0x5301], [val("10.83.1.5", "udp", 4001, "45.0.0.10", 443), 0x5301], [val("10.83.1.7", "tcp", 4002, "45.0.0.10", 443), 0x5302],
    ] } }] };
    expect(ancladosDeNft(json, 0x5301)).toEqual([["10.83.1.5", 4000, "45.0.0.10", 443]]);
  });

  it("lo que manda otro nodo no puede colar órdenes en las reglas", () => {
    expect(leerFlujos([["tcp", 1, "1.1.1.1; flush ruleset", 2], ["icmp", 1, "1.1.1.1", 2], ["tcp", "1", "1.1.1.1", 2], ["udp", 1, "1.1.1.1", 70000], ["udp", 1, "1.1.1.1", 53]])).toEqual([["udp", 1, "1.1.1.1", 53]]);
  });
});

describe("INT1222-H · ceder un aparato a otro nodo", () => {
  function nodo() {
    const ordenes: string[] = [];
    const sesiones = new Map([[mac(1), { ip: "10.83.1.5" }]]);
    const flujos = { nftables: [{ set: { elem: [{ elem: { val: { concat: ["10.83.1.5", "tcp", 4000, "45.0.0.10", 443] } } }] } }] };
    const orden = async (p: string, a: string[]) => {
      ordenes.push([p, ...a].join(" "));
      return { stdout: a.includes("-j") ? JSON.stringify(flujos) : "" };
    };
    const cerrarPaso = vi.fn();
    const n = crearItinerancia({
      cfg: { malla: { interfaz: "mesh" }, tabla: "t", interfaz: "g", radio: "r", graciaMs: 1000, puertoMalla: 1 }, orden, cerrarPaso, vecinos: new Map(), direcciones: crearDirecciones(),
      sesiones: { de: (m: string) => sesiones.get(m), olvidar: (m: string) => sesiones.delete(m) }, admitir: async () => true, estaPausado: () => false, log: () => undefined,
    });
    return { n, ordenes, sesiones, cerrarPaso };
  }

  it("lo suelta, cuenta lo que tenía abierto y manda su vuelta al nodo nuevo", async () => {
    const { n, ordenes, sesiones } = nodo();
    expect(await n.ceder(mac(1), "10.83.1.5", "10.84.0.2")).toEqual({ acepto: true, flujos: [["tcp", 4000, "45.0.0.10", 443]] });
    expect(sesiones.size).toBe(0);
    expect(ordenes).toContain("ip route replace 10.83.1.5/32 via 10.84.0.2 dev mesh proto 183");
  });

  it("consta como cedido desde el primer instante: la vuelta periódica no lo reclama a mitad", async () => {
    const { n, cerrarPaso, sesiones } = nodo();
    let visto: { sesion: boolean; cedido: number | null } | null = null;
    cerrarPaso.mockImplementation(async () => { visto = { sesion: sesiones.has(mac(1)), cedido: n.cedidoEn(mac(1)) }; });
    await n.ceder(mac(1), "10.83.1.5", "10.84.0.2");
    expect(visto).toEqual({ sesion: false, cedido: Infinity });
    expect(n.cedidoEn(mac(1))).toBeLessThanOrEqual(Date.now());
  });

  it("de quien no conoce no dice nada", async () => {
    expect(await nodo().n.ceder(mac(9), "10.83.1.9", "10.84.0.2")).toEqual({ acepto: false, flujos: [] });
  });
});
