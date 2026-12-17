import { beforeAll, describe, expect, it } from "vitest";
import { crearClaveContenido, type ClaveContenido } from "@/lib/malla/cifrado-archivo";
import {
  firmadorEcdsa, paresDeElecciones, planificarFraccionado, reensamblar, trozosQueLlegan, type Firmador, type ParAntenaCanal,
} from "../fraccionado";

let clave: ClaveContenido;
let otraClave: ClaveContenido;
let firmador: Firmador;
let firmadorAjeno: Firmador;

async function parEcdsa() {
  return globalThis.crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as Promise<CryptoKeyPair>;
}

beforeAll(async () => {
  clave = (await crearClaveContenido("flujo-prueba"))!;
  otraClave = (await crearClaveContenido("flujo-prueba"))!;
  firmador = firmadorEcdsa(await parEcdsa());
  firmadorAjeno = firmadorEcdsa(await parEcdsa());
});

function contenido(n: number): Uint8Array {
  const b = new Uint8Array(n);
  let x = 123456789;
  for (let i = 0; i < n; i++) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; b[i] = x >>> 24; }
  return b;
}
const par = (id: string, kbps: number, extra: Partial<ParAntenaCanal> = {}): ParAntenaCanal => ({ id, antenaId: id.split("/")[0], canalId: id.split("/")[1] ?? "c", capacidadKbps: kbps, ...extra });
const PARES = [par("wifi/c1", 4000), par("ble/c2", 1000), par("lora/c3", 1000), par("lora2/c4", 2000)];
const iguales = (a: Uint8Array | null, b: Uint8Array) => !!a && a.length === b.length && a.every((v, i) => v === b[i]);

describe("distribución proporcional a la capacidad medida", () => {
  it("reparte más bytes a quien tiene más capacidad y se acerca a la fracción ideal", async () => {
    const plan = await planificarFraccionado(contenido(80_000), PARES, { idFlujo: "f1", capa: "publica", tamTrozo: 512 }, { firmador });
    expect(plan.ok).toBe(true);
    for (const p of PARES) expect(Math.abs(plan.repartoReal[p.id] - plan.repartoIdeal[p.id])).toBeLessThan(0.03);
    expect(plan.repartoBytes["wifi/c1"]).toBeGreaterThan(plan.repartoBytes["ble/c2"] * 3);
    expect(Object.keys(plan.segundosPorPar)).toHaveLength(4);
  });
  it("todos los pares terminan en tiempos parecidos (el reparto iguala los tiempos)", async () => {
    const plan = await planificarFraccionado(contenido(80_000), PARES, { idFlujo: "f2", capa: "publica", tamTrozo: 512 }, { firmador });
    const t = Object.values(plan.segundosPorPar);
    expect(Math.max(...t) - Math.min(...t)).toBeLessThan(Math.max(...t) * 0.1);
  });
  it("no usa pares sin capacidad medida y lo avisa", async () => {
    const plan = await planificarFraccionado(contenido(5000), [...PARES, par("x/c9", 0)], { idFlujo: "f3", capa: "publica" }, { firmador });
    expect(plan.ok).toBe(true);
    expect(plan.repartoBytes["x/c9"]).toBeUndefined();
    expect(plan.avisos.join()).toMatch(/sin capacidad medida/);
  });
  it("sin pares, sin contenido, pares repetidos o sin credenciales: falla con motivo y no lanza", async () => {
    expect((await planificarFraccionado(contenido(10), [], { idFlujo: "e", capa: "publica" }, { firmador })).error).toMatch(/ningún par/);
    expect((await planificarFraccionado(new Uint8Array(0), PARES, { idFlujo: "e", capa: "publica" }, { firmador })).error).toMatch(/nada que enviar/);
    expect((await planificarFraccionado(contenido(10), [PARES[0], PARES[0]], { idFlujo: "e", capa: "publica" }, { firmador })).error).toMatch(/repetido/);
    expect((await planificarFraccionado(contenido(10), PARES, { idFlujo: "e", capa: "publica" })).error).toMatch(/firmador/);
    expect((await planificarFraccionado(contenido(10), PARES, { idFlujo: "e", capa: "privada" })).error).toMatch(/clave/);
  });
});

describe("capa pública: contenido en claro, manifiesto firmado", () => {
  it("reensambla intacto sin pérdidas", async () => {
    const dato = contenido(10_000);
    const plan = await planificarFraccionado(dato, PARES, { idFlujo: "p1", capa: "publica", tamTrozo: 700 }, { firmador });
    const r = await reensamblar(plan.manifiesto!, trozosQueLlegan(plan), { firmador });
    expect(r.ok).toBe(true);
    expect(iguales(r.contenido, dato)).toBe(true);
    expect(plan.manifiesto!.sha256).toBeTruthy();
    expect(plan.manifiesto!.firma).toBeTruthy();
  });
  it("sin FEC, perder un trozo hace fallar y dice cuáles faltan", async () => {
    const plan = await planificarFraccionado(contenido(5000), PARES, { idFlujo: "p2", capa: "publica", tamTrozo: 500 }, { firmador });
    const r = await reensamblar(plan.manifiesto!, trozosQueLlegan(plan, [], [3]), { firmador });
    expect(r.ok).toBe(false);
    expect(r.faltantes).toEqual([3]);
    expect(r.motivo).toMatch(/faltan 1/);
  });
  it("una firma ajena, un manifiesto alterado o un trozo alterado se rechazan", async () => {
    const dato = contenido(3000);
    const plan = await planificarFraccionado(dato, PARES, { idFlujo: "p3", capa: "publica", tamTrozo: 500 }, { firmador });
    const llegan = trozosQueLlegan(plan);
    expect((await reensamblar(plan.manifiesto!, llegan, { firmador: firmadorAjeno })).motivo).toMatch(/firma/);
    expect((await reensamblar({ ...plan.manifiesto!, bytesTotales: 1 }, llegan, { firmador })).motivo).toMatch(/firma/);
    const alterado = new Map(llegan);
    const t0 = new Uint8Array(alterado.get(0)!); t0[0] ^= 1; alterado.set(0, t0);
    const r = await reensamblar(plan.manifiesto!, alterado, { firmador });
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/SHA-256/);
    expect((await reensamblar(plan.manifiesto!, llegan, {})).ok).toBe(false);
  });
});

describe("FEC: perder un canal entero se recupera", () => {
  it("los miembros de un grupo y su paridad van siempre a pares distintos", async () => {
    const plan = await planificarFraccionado(contenido(20_000), PARES, { idFlujo: "g1", capa: "publica", tamTrozo: 400, fecK: 3 }, { firmador });
    expect(plan.manifiesto!.fecK).toBe(3);
    const porGrupo = new Map<number, string[]>();
    for (const t of plan.trozos) porGrupo.set(t.grupo, [...(porGrupo.get(t.grupo) ?? []), t.parId]);
    for (const [g, ids] of porGrupo) expect(new Set(ids).size, `grupo ${g}`).toBe(ids.length);
  });
  it("pública: cada par perdido por separado se recupera con la paridad", async () => {
    const dato = contenido(20_000);
    const plan = await planificarFraccionado(dato, PARES, { idFlujo: "g2", capa: "publica", tamTrozo: 400, fecK: 3 }, { firmador });
    for (const p of PARES) {
      const r = await reensamblar(plan.manifiesto!, trozosQueLlegan(plan, [p.id]), { firmador });
      expect(r.ok, `perdido ${p.id}`).toBe(true);
      expect(iguales(r.contenido, dato), `perdido ${p.id}`).toBe(true);
    }
    const sinWifi = await reensamblar(plan.manifiesto!, trozosQueLlegan(plan, ["wifi/c1"]), { firmador });
    expect(sinWifi.recuperadosPorParidad.length).toBeGreaterThan(0);
  });
  it("privada: perder un canal entero también se recupera y el contenido sale intacto", async () => {
    const dato = contenido(15_000);
    const plan = await planificarFraccionado(dato, PARES, { idFlujo: "g3", capa: "privada", tamTrozo: 400, fecK: 3 }, { clave });
    for (const p of PARES) {
      const r = await reensamblar(plan.manifiesto!, trozosQueLlegan(plan, [p.id]), { clave });
      expect(r.ok, `perdido ${p.id}`).toBe(true);
      expect(iguales(r.contenido, dato)).toBe(true);
    }
  });
  it("perder dos canales supera la paridad: falla y dice por qué", async () => {
    const plan = await planificarFraccionado(contenido(20_000), PARES, { idFlujo: "g4", capa: "publica", tamTrozo: 400, fecK: 3 }, { firmador });
    const r = await reensamblar(plan.manifiesto!, trozosQueLlegan(plan, ["wifi/c1", "ble/c2"]), { firmador });
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/paridad no alcanza/);
  });
  it("con k mayor que pares−1 se reduce y avisa; con un solo par no hay FEC", async () => {
    const dos = await planificarFraccionado(contenido(5000), [PARES[0], PARES[1]], { idFlujo: "g5", capa: "publica", tamTrozo: 400, fecK: 5 }, { firmador });
    expect(dos.manifiesto!.fecK).toBe(1);
    expect(dos.avisos.join()).toMatch(/k se reduce/);
    const uno = await planificarFraccionado(contenido(5000), [PARES[0]], { idFlujo: "g6", capa: "publica", tamTrozo: 400, fecK: 3 }, { firmador });
    expect(uno.manifiesto!.fecK).toBe(0);
    expect(uno.avisos.join()).toMatch(/un solo par/);
  });
  it("el FEC obliga a pares distintos por grupo: con k = pares−1 el reparto se aplana y lo avisa; con k menor se acerca al ideal", async () => {
    const dato = contenido(60_000);
    const k3 = await planificarFraccionado(dato, PARES, { idFlujo: "g8", capa: "publica", tamTrozo: 400, fecK: 3 }, { firmador });
    const k1 = await planificarFraccionado(dato, PARES, { idFlujo: "g8", capa: "publica", tamTrozo: 400, fecK: 1 }, { firmador });
    const desvio = (p: typeof k1) => Math.max(...PARES.map((x) => Math.abs(p.repartoReal[x.id] - p.repartoIdeal[x.id])));
    expect(k3.avisos.join()).toMatch(/pares distintos/);
    expect(desvio(k1)).toBeLessThan(desvio(k3));
  });
  it("el FEC cuesta bytes extra y el plan lo refleja", async () => {
    const sin = await planificarFraccionado(contenido(20_000), PARES, { idFlujo: "g7", capa: "publica", tamTrozo: 400 }, { firmador });
    const con = await planificarFraccionado(contenido(20_000), PARES, { idFlujo: "g7", capa: "publica", tamTrozo: 400, fecK: 3 }, { firmador });
    const suma = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);
    expect(suma(con.repartoBytes)).toBeGreaterThan(suma(sin.repartoBytes));
  });
});

describe("capa privada: cifrado de extremo a extremo por trozo", () => {
  it("lo que viaja no contiene el texto original y reensambla con la clave", async () => {
    const dato = new TextEncoder().encode("TEXTO-SECRETO-DE-PRUEBA ".repeat(200));
    const plan = await planificarFraccionado(dato, PARES, { idFlujo: "k1", capa: "privada", tamTrozo: 300 }, { clave });
    expect(plan.ok).toBe(true);
    expect(plan.manifiesto!.sha256).toBeUndefined();
    const enCable = Buffer.concat(plan.trozos.map((t) => Buffer.from(t.bytes))).toString("latin1");
    expect(enCable).not.toContain("TEXTO-SECRETO");
    const r = await reensamblar(plan.manifiesto!, trozosQueLlegan(plan), { clave });
    expect(iguales(r.contenido, dato)).toBe(true);
  });
  it("cada trozo mide 16 bytes más (sello) y con otra clave no se abre", async () => {
    const plan = await planificarFraccionado(contenido(1000), PARES, { idFlujo: "k2", capa: "privada", tamTrozo: 500 }, { clave });
    expect(plan.manifiesto!.longitudes[0]).toBe(500 + 16);
    const r = await reensamblar(plan.manifiesto!, trozosQueLlegan(plan), { clave: otraClave });
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/integridad/);
  });
  it("un trozo manipulado en el camino se detecta, también al cambiar su sitio", async () => {
    const plan = await planificarFraccionado(contenido(2000), PARES, { idFlujo: "k3", capa: "privada", tamTrozo: 500 }, { clave });
    const llegan = trozosQueLlegan(plan);
    const t = new Uint8Array(llegan.get(1)!); t[5] ^= 0xff;
    expect((await reensamblar(plan.manifiesto!, new Map(llegan).set(1, t), { clave })).ok).toBe(false);
    const cambiado = new Map(llegan).set(0, llegan.get(1)!).set(1, llegan.get(0)!);
    expect((await reensamblar(plan.manifiesto!, cambiado, { clave })).ok).toBe(false);
  });
  it("sin clave no se reensambla", async () => {
    const plan = await planificarFraccionado(contenido(1000), PARES, { idFlujo: "k4", capa: "privada" }, { clave });
    expect((await reensamblar(plan.manifiesto!, trozosQueLlegan(plan), {})).motivo).toMatch(/clave/);
  });
  it("las antenas que no permiten cifrar (radioaficionado) quedan fuera de la capa privada, pero no de la pública", async () => {
    const ham = par("hf/c9", 5000, { cifradoPermitido: false });
    const priv = await planificarFraccionado(contenido(4000), [...PARES, ham], { idFlujo: "k5", capa: "privada", tamTrozo: 400 }, { clave });
    expect(priv.repartoBytes["hf/c9"]).toBeUndefined();
    expect(priv.avisos.join()).toMatch(/no permite cifrar/);
    const pub = await planificarFraccionado(contenido(4000), [...PARES, ham], { idFlujo: "k5", capa: "publica", tamTrozo: 400 }, { firmador });
    expect(pub.repartoBytes["hf/c9"]).toBeGreaterThan(0);
  });
  it("solo con pares de radioaficionado la capa privada no puede enviar nada", async () => {
    const r = await planificarFraccionado(contenido(100), [par("hf/c9", 50, { cifradoPermitido: false })], { idFlujo: "k6", capa: "privada" }, { clave });
    expect(r.ok).toBe(false);
  });
});

describe("pares desde las elecciones del detector", () => {
  it("usa la capacidad medida si existe y la nominal útil si no; excluye lo sin canal y marca radioaficionado", () => {
    const pares = paresDeElecciones(
      [
        { antenaId: "a", clase: "wifi-5g", canal: { id: "w36" }, kbpsUtiles: 100 },
        { antenaId: "b", clase: "lora-subghz", canal: { id: "s19" }, kbpsUtiles: 1 },
        { antenaId: "c", clase: "celular", canal: null, kbpsUtiles: null },
        { antenaId: "d", clase: "vhf", canal: { id: "v1" }, kbpsUtiles: 1 },
        { antenaId: "e", clase: "ble", canal: null, kbpsUtiles: 1000 },
      ],
      { a: 80 },
    );
    expect(pares.map((p) => p.id)).toEqual(["a/w36", "b/s19", "d/v1", "e/salto-adaptativo"]);
    expect(pares[0].capacidadKbps).toBe(80);
    expect(pares[1].capacidadKbps).toBe(1);
    expect(pares[2].cifradoPermitido).toBe(false);
    expect(pares[0].cifradoPermitido).toBe(true);
  });
});
