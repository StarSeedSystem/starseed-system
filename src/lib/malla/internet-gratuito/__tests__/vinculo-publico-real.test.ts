import { afterEach, describe, expect, it, vi } from "vitest";
import { unwrapSigned } from "@/ai/astraura/mesh/mesh-identity";
import { crearRegistroBlePublico } from "../bluetooth-publico";
import { crearVinculoVivo, type EntornoVinculo, type NecesidadVinculo, type VinculoVivo } from "../vinculo-publico-real";

/** Dos o más apps con los comandos nativos de siempre: red local por IP y Bluetooth por enlace. */
function mundo() {
  const reloj = { t: 5_000_000 };
  type App = { nombre: string; ip: string | null; radio: boolean; v?: VinculoVivo; enlaces: Array<{ id: string; rol: "central" | "periferico"; otro: App; vecino: string | null; desde: number }>; oye: App[]; cambio?: (x: unknown) => void; registro: ReturnType<typeof crearRegistroBlePublico>; comandos: string[]; privadas: Set<string> };
  const apps: App[] = [];
  const cola: Array<Promise<unknown>> = [];
  let n = 0;
  const idVecino = (a: App) => `v${apps.indexOf(a).toString(16).padStart(8, "0")}`;
  const foto = (a: App) => ({
    disponible: true,
    activo: true,
    radio: a.radio ? "encendida" : "apagada",
    roles: ["central", "periferico"],
    vecinos: a.oye.map((o) => ({ id: idVecino(o), rssi: -60, propia: false, neurona: null, servidor: true, visto_hace_ms: 500, enlace: a.enlaces.find((e) => e.otro === o && e.rol === "central")?.id ?? null })),
    enlaces: a.enlaces.map((e) => ({ id: e.id, rol: e.rol, vecino: e.vecino, neurona: null, abierto_hace_ms: reloj.t - e.desde })),
    max_cuerpo: 8 * 1024,
    limite_mensajes: 400,
    limite_ventana_ms: 10_000,
  });
  const cerrar = (a: App, id: string) => {
    const e = a.enlaces.find((x) => x.id === id);
    if (!e) return;
    a.enlaces = a.enlaces.filter((x) => x !== e);
    e.otro.enlaces = e.otro.enlaces.filter((x) => x.otro !== a);
  };
  const app = (nombre: string, o: Partial<NecesidadVinculo> & { ip?: string; radio?: boolean; enLlamada?: () => boolean } = {}): App => {
    const a: App = { nombre, ip: o.ip ?? null, radio: o.radio ?? true, enlaces: [], oye: [], registro: crearRegistroBlePublico(), comandos: [], privadas: new Set() };
    apps.push(a);
    const env: EntornoVinculo = {
      registro: a.registro,
      ahora: () => reloj.t,
      dormir: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 5))),
      esPrivada: (_t, d) => a.privadas.has(d),
      enLlamada: o.enLlamada,
      escuchar: async (_e, cb) => {
        a.cambio = cb;
        return () => (a.cambio = undefined);
      },
      verificar: async (s) => {
        const r = await unwrapSigned(s);
        return r.verified && r.fp ? { cuerpo: r.body, huella: r.fp } : null;
      },
      async llamar<T>(comando: string, args?: Record<string, unknown>) {
        a.comandos.push(comando);
        const ok = (valor: unknown) => ({ ok: true as const, valor: valor as T });
        const no = (motivo: string) => ({ ok: false as const, motivo });
        if (comando === "malla_local_estado") return ok({ vecinos: apps.filter((x) => x !== a && x.ip && a.ip).map((x) => ({ ip: x.ip, neurona: null, puerto: 47071, canal: true })), max_cuerpo: 64 * 1024 });
        if (comando === "malla_local_enviar") {
          const b = apps.find((x) => x.ip === args?.ip);
          if (!b || !a.ip) return no("no está");
          cola.push(Promise.resolve().then(() => b.v?.recibir("nativo", a.ip as string, String(args?.json))));
          return ok({ ms: 2 });
        }
        if (comando === "ble_estado") return ok(foto(a));
        if (comando === "ble_abrir") {
          const b = apps.find((x) => idVecino(x) === args?.vecino);
          if (!b?.radio) return no("no contesta");
          a.enlaces.push({ id: `b${++n}`, rol: "central", otro: b, vecino: idVecino(b), desde: reloj.t });
          b.enlaces.push({ id: `b${++n}`, rol: "periferico", otro: a, vecino: null, desde: reloj.t });
          a.cambio?.(foto(a));
          b.cambio?.(foto(b));
          return ok(true);
        }
        if (comando === "ble_cerrar") {
          cerrar(a, String(args?.enlace));
          return ok(true);
        }
        if (comando === "ble_enviar") {
          const e = a.enlaces.find((x) => x.id === args?.enlace);
          const suyo = e?.otro.enlaces.find((x) => x.otro === a);
          if (!e || !suyo) return no("cerrado");
          cola.push(Promise.resolve().then(() => e.otro.v?.recibir("ble", suyo.id, String(args?.json))));
          return ok({ ms: 9 });
        }
        return no(`orden inesperada: ${comando}`);
      },
    };
    a.v = crearVinculoVivo({ activo: () => true, terminos: () => 1, conInternet: () => false, hayPuertas: () => false, ...o }, env);
    return a;
  };
  const asentar = async () => {
    for (let i = 0; i < 40; i++) {
      await Promise.all(cola.splice(0));
      await new Promise((r) => setTimeout(r, 1));
    }
  };
  return { app, asentar, reloj, apps, cerrar };
}

const vivos: VinculoVivo[] = [];
afterEach(() => {
  for (const v of vivos.splice(0)) v.detener();
});

describe("el enlace público con los comandos de la app", () => {
  it("dos cuentas en la misma red se unen sin tocar el Bluetooth de quien tiene internet", async () => {
    const m = mundo();
    const a = m.app("a", { ip: "192.168.1.10", conInternet: () => true });
    const b = m.app("b", { ip: "192.168.1.11", conInternet: () => true });
    vivos.push(a.v!, b.v!);
    a.oye.push(b);
    await a.v!.vuelta();
    await m.asentar();
    expect(a.v!.vinculo.vecinos().map((x) => x.id)).toEqual([b.v!.vinculo.miId()]);
    expect(b.v!.vinculo.vecinos()).toHaveLength(1);
    expect(a.comandos).not.toContain("ble_abrir");
  });

  it("INT1222-L · sin internet y sin nadie mira a menudo, pero solo un rato; con internet, a su ritmo de siempre", async () => {
    vi.useFakeTimers();
    try {
      const m = mundo();
      const sola = m.app("a", { ip: "192.168.1.10" });
      const puerta = m.app("b", { conInternet: () => true });
      vivos.push(sola.v!, puerta.v!);
      const miradas = (a: { comandos: string[] }) => a.comandos.filter((c) => c === "malla_local_estado").length;
      const pasar = async (s: number) => {
        for (let i = 0; i < s; i++) {
          m.reloj.t += 1000;
          await vi.advanceTimersByTimeAsync(1000);
        }
      };
      await pasar(24);
      expect([miradas(sola), miradas(puerta)]).toEqual([8, 2]);
      await pasar(36);
      const antes = miradas(sola);
      await pasar(120);
      expect(miradas(sola) - antes).toBe(10);
    } finally {
      vi.useRealTimers();
    }
  });

  it("sin red ni internet, abre Bluetooth con quien oye y se unen al momento", async () => {
    const m = mundo();
    const a = m.app("a");
    const b = m.app("b", { conInternet: () => true });
    vivos.push(a.v!, b.v!);
    a.oye.push(b);
    await a.v!.vuelta();
    await m.asentar();
    expect(a.v!.vinculo.vecinos()).toHaveLength(1);
    expect(b.v!.vinculo.vecinos()).toHaveLength(1);
    // En los dos lados el motor privado calla: ninguno dice quién es.
    for (const x of [a, b]) for (const e of x.enlaces) expect(x.registro.reservado({ ...e, neurona: null, abierto_hace_ms: 60_000 }, true, m.reloj.t)).toBe(true);
    const de: unknown[] = [];
    b.v!.vinculo.alTrama((_, t) => de.push(t));
    expect(await a.v!.vinculo.enviar(b.v!.vinculo.miId()!, { k: "fin", s: "1" })).toBe(true);
    await m.asentar();
    expect(de).toEqual([{ k: "fin", s: "1" }]);
  });

  it("con internet propio o una puerta conocida no gasta Bluetooth en desconocidos", async () => {
    const m = mundo();
    const a = m.app("a", { hayPuertas: () => true });
    const b = m.app("b");
    vivos.push(a.v!, b.v!);
    a.oye.push(b);
    await a.v!.vuelta();
    expect(a.enlaces).toHaveLength(0);
  });

  it("si el otro no usa el internet gratuito, suelta el enlace y no vuelve a molestarle", async () => {
    const m = mundo();
    const a = m.app("a");
    const b = m.app("b", { activo: () => false });
    vivos.push(a.v!, b.v!);
    a.oye.push(b);
    await a.v!.vuelta();
    await m.asentar();
    expect(a.enlaces).toHaveLength(1);
    expect(a.v!.vinculo.vecinos()).toHaveLength(0);
    m.reloj.t += 50_000;
    await a.v!.vuelta();
    expect(a.enlaces).toHaveLength(0);
    m.reloj.t += 5 * 60_000;
    await a.v!.vuelta();
    expect(a.comandos.filter((c) => c === "ble_abrir")).toHaveLength(1);
  });

  it("apagado no toca ni la red ni la radio, y al apagarlo suelta lo que abrió", async () => {
    const m = mundo();
    let activo = false;
    const a = m.app("a", { activo: () => activo });
    const b = m.app("b", { conInternet: () => true });
    vivos.push(a.v!, b.v!);
    a.oye.push(b);
    await a.v!.vuelta();
    expect(a.comandos).toEqual([]);
    activo = true;
    await a.v!.vuelta();
    await m.asentar();
    expect(b.v!.vinculo.vecinos()).toHaveLength(1);
    activo = false;
    await a.v!.vuelta();
    await m.asentar();
    expect(a.enlaces).toHaveLength(0);
    expect(a.v!.vinculo.vecinos()).toHaveLength(0);
  });

  it("lo que ya es mío o está vinculado no se toca aunque llegue algo público por ahí", async () => {
    const m = mundo();
    const a = m.app("a", { ip: "192.168.1.10" });
    const b = m.app("b", { ip: "192.168.1.11" });
    vivos.push(a.v!, b.v!);
    b.privadas.add("192.168.1.10");
    await a.v!.vuelta();
    await m.asentar();
    expect(a.v!.vinculo.vecinos()).toHaveLength(0);
    expect(b.v!.vinculo.vecinos()).toHaveLength(0);
  });
});
