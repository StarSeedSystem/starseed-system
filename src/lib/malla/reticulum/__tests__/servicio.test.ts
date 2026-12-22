/** DSM1222D · El servicio que enciende y apaga la red Reticulum, con un motor falso y un reloj a mano. */
import { afterEach, describe, expect, it } from "vitest";
import { FALLOS_PARA_APAGAR } from "@/lib/malla/conectores/conector-reticulum";
import type { MotorReticulum } from "@/lib/malla/conectores/motor-reticulum";
import { __vaciarConectores, conectorPorId } from "@/lib/malla/conectores/registro";
import { iniciarServicioReticulum } from "../servicio";

const N1 = "wss://uno.ejemplo", N2 = "wss://dos.ejemplo";
const ok = async () => ({ tag: "Succeeded" as const, data: { tag: "Hecho" } });
const tic = () => new Promise((r) => setTimeout(r, 5));

/** Aparato de mentira: ajustes que cambian, nodos que caen y un reloj que solo avanza si se le pide. */
function banco(ajustes: unknown) {
  const b = {
    ajustes, cargas: 0, parados: 0,
    caidos: new Set<string>(),
    intentos: [] as string[], esperas: [] as number[],
    pendientes: new Set<() => void>(),
    cargar: async (): Promise<MotorReticulum> => motor,
    veces: (url: string): number => b.intentos.filter((u) => u === url).length,
    async avanzar(): Promise<void> {
      const ya = Array.from(b.pendientes);
      b.pendientes.clear();
      ya.forEach((f) => f());
      await tic();
    },
  };
  const motor: MotorReticulum = {
    registerSingleDestination: () => ({ tag: "Registered", data: new Uint8Array(16).fill(1) }),
    attachInterface: async (cfg) => {
      const url = (cfg.data as { target: string }).target;
      b.intentos.push(url);
      return b.caidos.has(url) ? { tag: "Failed", data: { tag: "ConnectionFailed" } } : ok();
    },
    announce: ok, requestPath: ok, sendSinglePacket: ok, establishLink: ok, sendResource: ok, closeLink: ok, setDestinationResourceStrategy: ok,
    claimEvents: () => ({ tag: "AlreadyClaimed", data: undefined }),
    hostSnapshot: () => ({ tag: "Captured", data: { routes: [] } }),
    stop: async () => { b.parados++; },
  };
  const servicio = iniciarServicioReticulum({
    leerAjustes: () => b.ajustes,
    crearMotor: () => { b.cargas++; return b.cargar(); },
    vinculos: () => ({}),
    programar: (fn, ms) => { b.esperas.push(ms); b.pendientes.add(fn); return () => { b.pendientes.delete(fn); }; },
  });
  const poner = async (nuevos: unknown) => { b.ajustes = nuevos; servicio.aplicar(); await tic(); };
  return { b, servicio, poner };
}

afterEach(() => __vaciarConectores());

describe("servicio Reticulum", () => {
  it("apagada, o con ajustes rotos, no carga el motor ni registra nada", async () => {
    for (const ajustes of [{ encendida: false, nodos: [N1] }, null, "roto"]) {
      const { b, servicio } = banco(ajustes);
      await tic();
      expect([b.cargas, b.pendientes.size, servicio.conector(), conectorPorId("reticulum")]).toEqual([0, 0, null, undefined]);
    }
  });

  it("encendida registra el conector y conecta los nodos; apagar lo retira y para el motor", async () => {
    const { b, servicio } = banco({ encendida: true, nodos: [N1, N2] });
    await tic();
    expect(conectorPorId("reticulum")).toBe(servicio.conector());
    expect(servicio.conector()?.medios().map((m) => m.conectado)).toEqual([true, true]);
    await servicio.apagar();
    expect([b.parados, b.pendientes.size, servicio.conector(), conectorPorId("reticulum")]).toEqual([1, 0, null, undefined]);
  });

  it("si el motor no carga, dice por qué y espera de 5 s a 5 min; cuando carga, sigue", async () => {
    const { b, servicio, poner } = banco(null);
    const bueno = b.cargar;
    b.cargar = async () => { throw new Error("sin WebAssembly"); };
    await poner({ encendida: true, nodos: [N1] });
    expect([servicio.fallo(), conectorPorId("reticulum")]).toEqual(["sin WebAssembly", undefined]);
    for (let i = 0; i < 7; i++) await b.avanzar();
    expect(b.esperas).toEqual([5_000, 10_000, 20_000, 40_000, 80_000, 160_000, 300_000, 300_000]);
    b.cargar = bueno;
    await b.avanzar();
    expect(servicio.fallo()).toBeNull();
    expect(servicio.conector()?.medios()).toMatchObject([{ url: N1, conectado: true }]);
  });

  it("un nodo caído se reintenta sin tocar al otro; si el conector lo apaga, solo la persona lo despierta", async () => {
    const { b, servicio, poner } = banco(null);
    b.caidos.add(N1);
    await poner({ encendida: true, nodos: [N1, N2] });
    for (let i = 0; i < 5; i++) await b.avanzar();
    expect([b.veces(N1), b.veces(N2), b.esperas, b.pendientes.size]).toEqual([FALLOS_PARA_APAGAR, 1, [5_000, 10_000], 0]);
    await poner(b.ajustes); // releer lo mismo no lo despierta
    expect(b.veces(N1)).toBe(FALLOS_PARA_APAGAR);
    await servicio.apagar();
    await poner(b.ajustes);
    expect([b.veces(N1), b.pendientes.size]).toEqual([FALLOS_PARA_APAGAR + 1, 1]);
    await servicio.apagar(); // apagar cancela el reintento pendiente
    expect(b.pendientes.size).toBe(0);
  });

  it("apagar mientras el motor carga: al llegar se para y no se registra", async () => {
    const { b, servicio, poner } = banco(null);
    const bueno = b.cargar;
    let soltar = () => {};
    b.cargar = async () => { await new Promise<void>((r) => { soltar = r; }); return bueno(); };
    await poner({ encendida: true, nodos: [N1] });
    await servicio.apagar();
    await (soltar(), tic());
    expect([b.cargas, b.parados, b.intentos, conectorPorId("reticulum")]).toEqual([1, 1, [], undefined]);
  });

  it("añadir un nodo no reinicia el motor, quitarlo sí, y apagar en los ajustes lo para", async () => {
    const { b, servicio, poner } = banco({ encendida: true, nodos: [N1] });
    await tic();
    await poner({ encendida: true, nodos: [N1, N2] });
    expect([b.cargas, b.intentos]).toEqual([1, [N1, N2]]);
    await poner({ encendida: true, nodos: [N2] });
    expect([b.cargas, b.parados, servicio.conector()?.medios().map((m) => m.url)]).toEqual([2, 1, [N2]]);
    await poner({ encendida: false, nodos: [N2] });
    expect([b.parados, conectorPorId("reticulum")]).toEqual([2, undefined]);
  });
});
