import { describe, expect, it } from "vitest";
import { unwrapSigned } from "@/ai/astraura/mesh/mesh-identity";
import type { LimitesCanal } from "@/lib/malla/red-local-nativa";
import { crearIdentidadEfimera, esIdPublico } from "../identidad-efimera";
import { crearVinculoPublico, type CarrilPublico, type TipoCarril, type VinculoPublico } from "../vinculo-publico";

const LIM: LimitesCanal = { maxCuerpo: 64 * 1024, porVentana: 1000, ventanaMs: 1000 };

/** Aire compartido: cada aparato tiene una dirección por medio y oye a los demás que estén a su alcance. */
function aire() {
  const reloj = { t: 1_000_000 };
  const cajas = new Map<string, { v: VinculoPublico; tipo: TipoCarril }>();
  const oido: Array<{ de: string; a: string; json: string }> = [];
  const cortes = new Set<string>();
  const cola: Array<Promise<void>> = [];
  /** Lo que tarda cada envío y si se pierde; sin tocar, al instante y nunca. */
  const red = { tarda: (): number => 0, falla: (): boolean => false, aLaVez: 0, maximo: 0 };
  const asentar = async (): Promise<void> => {
    for (let i = 0; i < 40; i++) {
      await Promise.all(cola.splice(0));
      await new Promise((r) => setTimeout(r, 1));
    }
  };
  const aparato = (dirs: Partial<Record<TipoCarril, string>>, o: { activo?: () => boolean; privada?: (d: string) => boolean; lim?: LimitesCanal } = {}) => {
    const recibido: Array<{ de: string; t: unknown }> = [];
    const cambios: string[] = [];
    const carriles = (Object.entries(dirs) as Array<[TipoCarril, string]>).map(([tipo, mia]): CarrilPublico => ({
      tipo,
      candidatos: async () => [...cajas].filter(([d, c]) => c.tipo === tipo && d !== mia).map(([d]) => d),
      esPrivada: o.privada ?? (() => false),
      limites: () => o.lim ?? LIM,
      async enviar(d, json) {
        oido.push({ de: mia, a: d, json });
        const c = cajas.get(d);
        red.maximo = Math.max(red.maximo, ++red.aLaVez);
        const falla = red.falla();
        const ms = red.tarda();
        if (ms) await new Promise((r) => setTimeout(r, ms));
        red.aLaVez--;
        if (!c || falla || cortes.has(`${tipo}`) || cortes.has(d)) return { ok: false, motivo: "no está" };
        cola.push(Promise.resolve().then(() => c.v.recibir(tipo, mia, json)));
        return { ok: true, ms: 3 };
      },
    }));
    const v = crearVinculoPublico({
      ahora: () => reloj.t,
      dormir: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 5))),
      activo: o.activo ?? (() => true),
      terminos: () => 1,
      crearIdentidad: () => crearIdentidadEfimera(() => reloj.t),
      verificar: async (s) => {
        const r = await unwrapSigned(s);
        return r.verified && r.fp ? { cuerpo: r.body, huella: r.fp } : null;
      },
      carriles,
    });
    v.alTrama((de, t) => recibido.push({ de, t }));
    v.alCambio((q) => cambios.push(q));
    for (const [tipo, d] of Object.entries(dirs) as Array<[TipoCarril, string]>) cajas.set(d, { v, tipo });
    return { v, recibido, cambios };
  };
  return { aparato, reloj, oido, cortes, cajas, asentar, red };
}

describe("vínculo público entre cuentas distintas", () => {
  it("dos desconocidos se unen solos, cifrados, y solo pasan tramas de la puerta", async () => {
    const r = aire();
    const a = r.aparato({ nativo: "10.0.0.1" });
    const b = r.aparato({ nativo: "10.0.0.2" });
    await a.v.refrescar();
    await r.asentar();
    expect(a.v.vecinos().map((x) => x.id)).toEqual([b.v.miId()]);
    expect(b.v.vecinos().map((x) => x.id)).toEqual([a.v.miId()]);
    expect(esIdPublico(a.v.miId())).toBe(true);

    r.oido.length = 0;
    expect(await a.v.enviar(b.v.miId()!, { k: "fin", s: "secreto-1" })).toBe(true);
    await r.asentar();
    expect(b.recibido).toEqual([{ de: a.v.miId(), t: { k: "fin", s: "secreto-1" } }]);
    expect(r.oido.every((x) => x.json.startsWith('{"t":"ig.cif"') && !x.json.includes("secreto"))).toBe(true);
  });

  it("si los dos saludan a la vez, también", async () => {
    const r = aire();
    const a = r.aparato({ nativo: "10.0.0.1" });
    const b = r.aparato({ nativo: "10.0.0.2" });
    await Promise.all([a.v.refrescar(), b.v.refrescar()]);
    await r.asentar();
    expect(await a.v.enviar(b.v.miId()!, { k: "a" })).toBe(true);
    expect(await b.v.enviar(a.v.miId()!, { k: "b" })).toBe(true);
    await r.asentar();
    expect(a.recibido.map((x) => x.t)).toEqual([{ k: "b" }]);
    expect(b.recibido.map((x) => x.t)).toEqual([{ k: "a" }]);
  });

  it("sin aceptar los términos ni saluda ni contesta; al apagarlo se despide", async () => {
    const r = aire();
    let encendido = true;
    const a = r.aparato({ nativo: "10.0.0.1" }, { activo: () => encendido });
    const b = r.aparato({ nativo: "10.0.0.2" });
    const c = r.aparato({ nativo: "10.0.0.3" }, { activo: () => false });
    await c.v.refrescar();
    expect(r.oido).toHaveLength(0);
    await b.v.refrescar();
    await r.asentar();
    expect(r.oido.filter((x) => x.de === "10.0.0.3")).toHaveLength(0);
    expect(b.v.vecinos()).toHaveLength(1);
    encendido = false;
    await a.v.refrescar();
    await r.asentar();
    expect(a.v.vecinos()).toHaveLength(0);
    expect(b.v.vecinos()).toHaveLength(0);
    expect(b.cambios).toContain("va");
  });

  it("un enlace que ya es mío o vinculado no se toca", async () => {
    const r = aire();
    const a = r.aparato({ nativo: "10.0.0.1" }, { privada: (d) => d === "10.0.0.2" });
    const b = r.aparato({ nativo: "10.0.0.2" });
    await a.v.refrescar();
    await b.v.refrescar();
    await r.asentar();
    expect(a.v.vecinos()).toHaveLength(0);
    expect(r.oido.filter((x) => x.de === "10.0.0.1")).toHaveLength(0);
  });

  it("repetir todo lo que dijo otro desde otra dirección no da nada ni desvía su tráfico", async () => {
    const r = aire();
    const a = r.aparato({ nativo: "10.0.0.1" });
    const b = r.aparato({ nativo: "10.0.0.2" });
    await b.v.refrescar();
    await a.v.refrescar();
    await r.asentar();
    const grabado = r.oido.filter((x) => x.de === "10.0.0.2" && x.a === "10.0.0.1").map((x) => x.json);
    expect(grabado.length).toBeGreaterThan(1);
    const recogido: string[] = [];
    r.cajas.set("10.0.0.66", { tipo: "nativo", v: { recibir: async (_t: string, _d: string, j: string) => void recogido.push(j) } as unknown as VinculoPublico });
    for (const j of [...grabado, ...grabado]) await a.v.recibir("nativo", "10.0.0.66", j);
    await r.asentar();
    recogido.length = 0;
    expect(await a.v.enviar(b.v.miId()!, { k: "x" })).toBe(true);
    await r.asentar();
    expect(recogido).toHaveLength(0);
    expect(b.recibido.at(-1)).toEqual({ de: a.v.miId(), t: { k: "x" } });
    expect(await b.v.enviar(a.v.miId()!, { k: "y" })).toBe(true);
    await r.asentar();
    expect(a.recibido.filter((x) => (x.t as { k: string }).k === "y")).toHaveLength(1);
  });

  it("basura sin fin desde la dirección del vecino no corta el enlace", async () => {
    const r = aire();
    const a = r.aparato({ nativo: "10.0.0.1" });
    const b = r.aparato({ nativo: "10.0.0.2" });
    await a.v.refrescar();
    await r.asentar();
    for (const j of ['{"t":"ig.cif","s":"zz","n":1,"c":"AAAA"}', '{"t":"ig.cif"', '{"t":"ig.hola","s":{"v":2}}', '{"t":"ig.cs","s":7}', '{"t":"ig.otra"}', '{"t":"nl.hola"}']) {
      for (let i = 0; i < 30; i++) await a.v.recibir("nativo", "10.0.0.2", j);
    }
    await r.asentar();
    expect(await b.v.enviar(a.v.miId()!, { k: "sigue" })).toBe(true);
    await r.asentar();
    expect(a.recibido.at(-1)?.t).toEqual({ k: "sigue" });
  });

  describe("INT1222-L · varios lotes de camino", () => {
    const LOTE = { maxCuerpo: 16 * 1024, porVentana: 10_000, ventanaMs: 1000 };
    const dat = (n: number) => ({ k: "dat", s: "s", n, b: "A".repeat(8000) });
    const unidos = async (tipo: TipoCarril) => {
      const r = aire();
      const a = r.aparato({ [tipo]: "d1" }, { lim: LOTE });
      const b = r.aparato({ [tipo]: "d2" }, { lim: LOTE });
      await a.v.refrescar();
      await r.asentar();
      r.red.maximo = 0;
      return { r, a, b, mandar: (t: unknown) => a.v.enviar(b.v.miId()!, t) };
    };

    it("por la red local van tres a la vez; por Bluetooth, uno", async () => {
      for (const [tipo, n] of [["nativo", 3], ["ble", 1]] as const) {
        const { r, b, mandar } = await unidos(tipo);
        r.red.tarda = () => 4;
        expect((await Promise.all(Array.from({ length: 12 }, (_, i) => mandar(dat(i))))).every(Boolean)).toBe(true);
        await r.asentar();
        expect(r.red.maximo).toBe(n);
        expect(b.recibido).toHaveLength(12);
      }
    });

    it("abrir, contestar y cerrar llegan en su orden aunque los datos se adelanten", async () => {
      const { r, b, mandar } = await unidos("nativo");
      let x = 0;
      r.red.tarda = () => [12, 1, 7, 2, 9, 3][x++ % 6];
      const orden = Array.from({ length: 24 }, (_, i) => (i % 4 === 0 ? { k: i % 8 ? "fin" : "abrir", s: `s${i}` } : dat(i)));
      await Promise.all(orden.map(mandar));
      await r.asentar();
      const conOrden = (l: unknown[]) => l.filter((t) => (t as { k: string }).k !== "dat");
      expect(conOrden(b.recibido.map((y) => y.t))).toEqual(conOrden(orden));
      expect(b.recibido).toHaveLength(24);
    });

    it("si fallan los tres a la vez cuenta como un fallo: no se pierde el vecino ni ningún dato", async () => {
      const { r, a, b, mandar } = await unidos("nativo");
      r.red.tarda = () => 4;
      let fallos = 4; // los tres de golpe y otro después
      r.red.falla = () => fallos-- > 0;
      expect((await Promise.all(Array.from({ length: 9 }, (_, i) => mandar(dat(i))))).every(Boolean)).toBe(true);
      await r.asentar();
      expect(a.cambios).not.toContain("va");
      expect(b.recibido.map((y) => (y.t as { n: number }).n).sort((p, q) => p - q)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    });
  });

  it("el mismo vecino por dos medios: usa la red local y, si cae, sigue por Bluetooth", async () => {
    const r = aire();
    const a = r.aparato({ nativo: "10.0.0.1", ble: "b1" });
    const b = r.aparato({ nativo: "10.0.0.2", ble: "b2" });
    await a.v.refrescar();
    await r.asentar();
    expect(a.v.vecinos()).toHaveLength(1);
    expect(a.v.vecinos()[0].tipo).toBe("nativo");
    r.cortes.add("nativo");
    expect(await a.v.enviar(b.v.miId()!, { k: "x" })).toBe(true);
    expect(a.v.vecinos()[0].tipo).toBe("ble");
    expect(a.cambios).not.toContain("va");
  });

  it("si el otro se reinicia se olvida el de antes y se une el nuevo", async () => {
    const r = aire();
    const a = r.aparato({ nativo: "10.0.0.1" });
    const b1 = r.aparato({ nativo: "10.0.0.2" });
    await a.v.refrescar();
    await r.asentar();
    const viejo = b1.v.miId();
    const b2 = r.aparato({ nativo: "10.0.0.2" });
    await b2.v.refrescar();
    await r.asentar();
    expect(b2.v.miId()).not.toBe(viejo);
    expect(a.v.vecinos().map((x) => x.id)).toEqual([b2.v.miId()]);
  });

  it("quien deja de contestar se suelta aunque su app siga dando acuse", async () => {
    const r = aire();
    const a = r.aparato({ nativo: "10.0.0.1" });
    const b = r.aparato({ nativo: "10.0.0.2" });
    await a.v.refrescar();
    await r.asentar();
    r.cajas.set("10.0.0.2", { tipo: "nativo", v: { recibir: async () => undefined } as unknown as VinculoPublico });
    for (let i = 0; i < 11; i++) {
      r.reloj.t += 30_000;
      await a.v.enviar(b.v.miId()!, { k: "x" });
      await a.v.refrescar();
      await r.asentar();
    }
    expect(a.v.vecinos()).toHaveLength(0);
  });

  it("a una app anterior, que no contesta, se la saluda poco", async () => {
    const r = aire();
    const a = r.aparato({ nativo: "10.0.0.1" });
    r.cajas.set("10.0.0.9", { tipo: "nativo", v: { recibir: async () => undefined } as unknown as VinculoPublico });
    for (let i = 0; i < 240; i++) {
      r.reloj.t += 15_000;
      await a.v.refrescar();
    }
    expect(r.oido.length).toBeLessThanOrEqual(16);
  });

  it("caben tramas de 4 KiB por Bluetooth y de 8 KiB por la red local, en orden y en lotes", async () => {
    const r = aire();
    const lim = { maxCuerpo: 16 * 1024, porVentana: 120, ventanaMs: 10_000 };
    const a = r.aparato({ ble: "b1" }, { lim });
    const b = r.aparato({ ble: "b2" }, { lim });
    await a.v.refrescar();
    await r.asentar();
    const dat = (n: number, bytes: number) => ({ k: "dat", s: "s", n, b: "A".repeat(Math.ceil(bytes / 3) * 4) });
    const oks = await Promise.all([dat(0, 4096), dat(1, 4096), dat(2, 8192), ...Array.from({ length: 40 }, (_, i) => dat(3 + i, 30))].map((t) => a.v.enviar(b.v.miId()!, t)));
    await r.asentar();
    expect(oks.every(Boolean)).toBe(true);
    expect(b.recibido.map((x) => (x.t as { n: number }).n)).toEqual(Array.from({ length: 43 }, (_, i) => i));
    expect(r.oido.every((x) => x.json.length <= lim.maxCuerpo)).toBe(true);
  });

  it("nunca pasa de ocho vecinos y libera el sitio cuando uno se va", async () => {
    const r = aire();
    const a = r.aparato({ nativo: "10.0.0.1" });
    const otros = Array.from({ length: 11 }, (_, i) => r.aparato({ nativo: `10.0.1.${i}` }));
    await a.v.refrescar();
    await r.asentar();
    expect(a.v.vecinos()).toHaveLength(8);
    const dentro = otros.find((o) => a.v.vecinos().some((v) => v.id === o.v.miId()))!;
    await dentro.v.cerrar();
    await r.asentar();
    expect(a.v.vecinos()).toHaveLength(7);
  });
});
