/**
 * Tests del elector único de caminos (puro, sin red).
 * Contrato: architecture/autoenrutamiento-directo-primero.md
 */
import { describe, expect, it } from "vitest";
import {
  crearSelectorFragmentacionVideo,
  elegirCarrilesParaControl,
  generarRegistroSesion,
  reevaluarConHistesis,
  type CarrilesConMetricas,
  type EleccionCarriles,
  type EstadoElector,
  type FuncionControl,
  type MetricasCarril,
  estadoElectorInicial,
  actualizarEstadoElector,
  esSinRouter,
  lanaReal,
  penalizarRouter,
  CONFIG_DEFECTO,
} from "@/lib/malla/elector-caminos";
import type { EnlaceDisponible, DestinoTransporte } from "@/lib/malla/eleccion-enlace";

function enlace(p: Partial<EnlaceDisponible> & Pick<EnlaceDisponible, "id" | "tipo">): EnlaceDisponible {
  return {
    etiqueta: p.id,
    alcanza: { syncDeviceId: "B" },
    abierto: true,
    sinInternet: false,
    admite: { mensaje: true, archivo: true, flujo: false },
    ...p,
  };
}

function metricas(p: Partial<MetricasCarril> = {}): MetricasCarril {
  return {
    rttMs: 20,
    caudalKbps: 10000,
    perdidaPct: 0,
    medidoEn: Date.now(),
    directo: true,
    lana: "wifi-direct",
    ...p,
  };
}

function carril(id: string, tipo: EnlaceDisponible["tipo"], m: MetricasCarril, directo = true): CarrilesConMetricas {
  return {
    enlace: enlace({ id, tipo, sinInternet: directo }),
    metricas: { ...m, directo },
  };
}

const destino: DestinoTransporte = { syncDeviceId: "B" };

describe("elegirCarrilesParaControl — asigna cada función a su mejor carril", () => {
  it("con carril directo más rápido gana el directo para entrada/órdenes", async () => {
    const directo = enlace({ id: "local:1", tipo: "local", sinInternet: true, rttMs: 2, capacidadKbps: 20000 });
    const router = enlace({ id: "rele", tipo: "rele", alcanza: { difusion: true }, rttMs: 80, capacidadKbps: 300 });

    const medir = async (e: EnlaceDisponible): Promise<MetricasCarril> => ({
      rttMs: e.rttMs ?? null,
      caudalKbps: e.capacidadKbps ?? null,
      perdidaPct: 0,
      medidoEn: Date.now(),
      directo: e.sinInternet,
      lana: e.tipo === "local" ? "lan-tcp" : null,
    });

    const eleccion = await elegirCarrilesParaControl([router, directo], destino, medir);

    expect(eleccion.asignacion.entrada).toBe("local:1");
    expect(eleccion.asignacion.ordenes).toBe("local:1");
    expect(eleccion.motivos.entrada).toContain("directo");
    expect(eleccion.motivos.entrada).toContain("RTT 2 ms");
  });

  it("con router mucho mejor gana el router y lo dice en el motivo", async () => {
    const directo = enlace({ id: "ble:1", tipo: "ble", sinInternet: true, rttMs: 200, capacidadKbps: 120 });
    const router = enlace({ id: "cuenta:B", tipo: "cuenta", ruta: "misma-red-local", rttMs: 4, capacidadKbps: 50000 });

    const medir = async (e: EnlaceDisponible): Promise<MetricasCarril> => ({
      rttMs: e.rttMs ?? null,
      caudalKbps: e.capacidadKbps ?? null,
      perdidaPct: 0,
      medidoEn: Date.now(),
      directo: e.sinInternet,
      lana: e.tipo === "ble" ? "ble-gatt" : e.tipo === "cuenta" ? "lan-tcp" : null,
    });

    const eleccion = await elegirCarrilesParaControl([directo, router], destino, medir);

    expect(eleccion.asignacion.entrada).toBe("cuenta:B");
    expect(eleccion.asignacion.ordenes).toBe("cuenta:B");
    expect(eleccion.motivos.entrada).toContain("cuenta:B");
    expect(eleccion.motivos.entrada).toContain("RTT 4 ms");
  });

  it("vídeo va al carril de más caudal", async () => {
    const bajo = enlace({ id: "ble:1", tipo: "ble", sinInternet: true, capacidadKbps: 120 });
    const alto = enlace({ id: "cuenta:B", tipo: "cuenta", ruta: "misma-red-local", capacidadKbps: 50000 });

    const medir = async (e: EnlaceDisponible): Promise<MetricasCarril> => ({
      rttMs: e.rttMs ?? 10,
      caudalKbps: e.capacidadKbps ?? null,
      perdidaPct: 0,
      medidoEn: Date.now(),
      directo: e.sinInternet,
      lana: null,
    });

    const eleccion = await elegirCarrilesParaControl([bajo, alto], destino, medir);

    expect(eleccion.asignacion.video).toBe("cuenta:B");
    expect(eleccion.motivos.video).toContain("caudal 50000 kbps");
  });

  it("un carril que cae no corta la sesión: se reevalúa y cambia al siguiente", async () => {
    const directo = enlace({ id: "local:1", tipo: "local", sinInternet: true, rttMs: 5, capacidadKbps: 20000 });
    const router = enlace({ id: "rele", tipo: "rele", alcanza: { difusion: true }, rttMs: 50, capacidadKbps: 300 });
    const destinoConRele: DestinoTransporte = { syncDeviceId: "B", identidadRele: "fp" };

    let caido = false;
    const medir = async (e: EnlaceDisponible): Promise<MetricasCarril> => {
      if (e.id === "local:1" && caido) throw new Error("enlace caído");
      return {
        rttMs: e.rttMs ?? null,
        caudalKbps: e.capacidadKbps ?? null,
        perdidaPct: 0,
        medidoEn: Date.now(),
        directo: e.sinInternet,
        lana: null,
      };
    };

    // Primera elección: directo gana
    const eleccion1 = await elegirCarrilesParaControl([router, directo], destinoConRele, medir);
    expect(eleccion1.asignacion.entrada).toBe("local:1");

    // Simula caída del directo
    caido = true;
    const eleccion2 = await elegirCarrilesParaControl([router, directo], destinoConRele, medir);
    expect(eleccion2.asignacion.entrada).toBe("rele");
    expect(eleccion2.motivos.entrada).toContain("rele");
  });

  it("fragmentado por dos carriles reensambla bien (selector ponderado)", async () => {
    const c1 = carril("local:1", "local", metricas({ caudalKbps: 30000, directo: true }));
    const c2 = carril("cuenta:B", "cuenta", metricas({ caudalKbps: 10000, directo: false }));

    const selector = crearSelectorFragmentacionVideo([c1, c2]);
    const orden: string[] = [];
    for (let i = 0; i < 40; i++) {
      const id = selector.siguiente();
      if (id) orden.push(id);
    }

    // Proporción 3:1 → 30 de c1, 10 de c2
    expect(orden.filter((x) => x === "local:1")).toHaveLength(30);
    expect(orden.filter((x) => x === "cuenta:B")).toHaveLength(10);
    // Intercalado: c2 aparece antes de agotar c1
    expect(orden.slice(0, 4)).toContain("cuenta:B");
  });

  it("registro honesto incluye carriles, métricas, asignación y fragmentación", async () => {
    const directo = enlace({ id: "local:1", tipo: "local", sinInternet: true, rttMs: 3, capacidadKbps: 25000 });
    const router = enlace({ id: "rele", tipo: "rele", alcanza: { difusion: true }, rttMs: 60, capacidadKbps: 300 });
    const destinoConRele: DestinoTransporte = { syncDeviceId: "B", identidadRele: "fp" };

    const medir = async (e: EnlaceDisponible): Promise<MetricasCarril> => ({
      rttMs: e.rttMs ?? null,
      caudalKbps: e.capacidadKbps ?? null,
      perdidaPct: 0,
      medidoEn: Date.now(),
      directo: e.sinInternet,
      lana: e.tipo === "local" ? "lan-tcp" : null,
    });

    const eleccion = await elegirCarrilesParaControl([router, directo], destinoConRele, medir, {
      umbralFragmentacionKbps: 10000,
    });

    const registro = generarRegistroSesion(eleccion, 120_000);

    expect(registro).toContain("REGISTRO HONESTO DE SESIÓN DE CONTROL");
    expect(registro).toContain("local:1");
    expect(registro).toContain("rele");
    expect(registro).toContain("directo");
    expect(registro).toContain("entrada:");
    expect(registro).toContain("video:");
    expect(registro).toContain("ordenes:");
    expect(registro).toContain("telemetria:");
  });
});

describe("reevaluarConHistesis — histéresis para no flaquear", () => {
  const ahora = Date.now();

  function eleccionBase(
    asignacion: Record<FuncionControl, string | null>,
    rttLocal: number,
    rttRele: number
  ): EleccionCarriles {
    return {
      asignacion,
      principalVideo: asignacion.video,
      fragmentacionVideo: [],
      motivos: {} as Record<FuncionControl, string>,
      medidos: [
        carril("local:1", "local", metricas({ rttMs: rttLocal, caudalKbps: 20000, directo: true })),
        carril("rele", "rele", metricas({ rttMs: rttRele, caudalKbps: 300, directo: false })),
      ],
      noMedidos: [],
    };
  }

  it("mantiene el carril actual si la mejora no supera la histéresis (30% / 15ms)", () => {
    const estado: EstadoElector = {
      ultimaEleccion: eleccionBase({ video: "local:1", entrada: "local:1", ordenes: "local:1", telemetria: "local:1" }, 50, 80),
      ultimaEvaluacion: ahora - 10000,
      asignacionActual: { video: "local:1", entrada: "local:1", ordenes: "local:1", telemetria: "local:1" },
    };

    // Nueva elección con router ligeramente mejor (mejora 20% en latencia, < 30%): 50ms → 40ms
    const nueva = eleccionBase({ video: "local:1", entrada: "rele", ordenes: "rele", telemetria: "rele" }, 50, 40);

    const resultado = reevaluarConHistesis(estado, nueva, ahora, {
      funciones: ["video", "entrada", "ordenes", "telemetria"],
      umbralFragmentacionKbps: 5000,
      factorDirecto: 1.5,
      ventanaReevaluacionMs: 5000,
      histesisMejoraRelativa: 0.3,
      histesisMs: 15,
    });

    expect(resultado).toBeNull(); // No cambia por histéresis
  });

  it("cambia cuando la mejora supera la histéresis relativa y absoluta", () => {
    const estado: EstadoElector = {
      ultimaEleccion: eleccionBase({ video: "local:1", entrada: "local:1", ordenes: "local:1", telemetria: "local:1" }, 50, 80),
      ultimaEvaluacion: ahora - 10000,
      asignacionActual: { video: "local:1", entrada: "local:1", ordenes: "local:1", telemetria: "local:1" },
    };

    // Router mucho mejor: 50ms → 10ms = 80% mejora, 40ms absoluta (> 15ms)
    const nueva = eleccionBase({ video: "local:1", entrada: "rele", ordenes: "rele", telemetria: "rele" }, 50, 10);

    const resultado = reevaluarConHistesis(estado, nueva, ahora, {
      funciones: ["video", "entrada", "ordenes", "telemetria"],
      umbralFragmentacionKbps: 5000,
      factorDirecto: 1.5,
      ventanaReevaluacionMs: 5000,
      histesisMejoraRelativa: 0.3,
      histesisMs: 15,
    });

    expect(resultado).not.toBeNull();
    expect(resultado!.asignacion.entrada).toBe("rele");
    expect(resultado!.motivos.entrada).toContain("CAMBIO");
  });

  it("no reevalúa antes de la ventana a menos que haya fallo", () => {
    const estado: EstadoElector = {
      ultimaEleccion: eleccionBase({ video: "local:1", entrada: "local:1", ordenes: "local:1", telemetria: "local:1" }, 50, 80),
      ultimaEvaluacion: ahora - 1000, // Hace 1s, ventana es 5s
      asignacionActual: { video: "local:1", entrada: "local:1", ordenes: "local:1", telemetria: "local:1" },
    };

    const nueva = eleccionBase({ video: "local:1", entrada: "rele", ordenes: "rele", telemetria: "rele" }, 50, 10);

    const resultado = reevaluarConHistesis(estado, nueva, ahora, {
      funciones: ["video", "entrada", "ordenes", "telemetria"],
      umbralFragmentacionKbps: 5000,
      factorDirecto: 1.5,
      ventanaReevaluacionMs: 5000,
      histesisMejoraRelativa: 0.3,
      histesisMs: 15,
    });

    expect(resultado).toBeNull(); // Ventana no cumplida
  });
});

describe("directo primero: sin router de verdad", () => {
  it("la red local pasa por el router; Wi‑Fi directo, AWDL y Bluetooth no", () => {
    expect(lanaReal("nativo:192.168.1.5", "nativo")).toBe("lan-tcp");
    expect(esSinRouter(lanaReal("nativo:192.168.1.5", "nativo"))).toBe(false);
    expect(lanaReal("nativo:192.168.49.1", "nativo", () => true)).toBe("wifi-direct");
    expect(esSinRouter("wifi-direct")).toBe(true);
    expect(esSinRouter(lanaReal("nativo:awdl:x", "nativo"))).toBe(true);
    expect(esSinRouter(lanaReal("ble:1", "ble"))).toBe(true);
    expect(esSinRouter(lanaReal("cuenta:B", "cuenta"))).toBe(false);
  });

  it("penaliza al router solo para comparar y no toca lo no medido", () => {
    const lista = [
      { enlaceId: "nativo:10.0.0.5", rttMs: 20 },
      { enlaceId: "ble:1", rttMs: 25 },
      { enlaceId: "nativo:10.0.0.6", rttMs: null },
    ];
    const r = penalizarRouter(lista, (id) => id.startsWith("ble:"));
    expect(r.map((x) => x.rttMs)).toEqual([30, 25, null]);
    expect(lista[0].rttMs).toBe(20);
  });

  it("sin medida de pérdidas no se castiga al carril ni se inventa un 0", async () => {
    const d = enlace({ id: "ble:1", tipo: "ble" });
    const r = enlace({ id: "cuenta:B", tipo: "cuenta" });
    const e = await elegirCarrilesParaControl([r, d], destino, async (x) =>
      metricas({ perdidaPct: null, directo: x.id === "ble:1", rttMs: 10 }),
    );
    expect(e.asignacion.entrada).toBe("ble:1");
    expect(generarRegistroSesion(e)).toContain("pérdida=sin medir");
  });

  it("mide todos los carriles a la vez", async () => {
    let enVuelo = 0;
    let maximo = 0;
    const dos = [enlace({ id: "a", tipo: "local" }), enlace({ id: "b", tipo: "local" })];
    await elegirCarrilesParaControl(dos, destino, async () => {
      maximo = Math.max(maximo, ++enVuelo);
      await Promise.resolve();
      enVuelo--;
      return metricas();
    });
    expect(maximo).toBe(2);
  });
});

describe("reevaluarConHistesis: la sesión no se corta", () => {
  const ids = (id: string) => ({ video: id, entrada: id, ordenes: id, telemetria: id });
  const deUno = (id: string, directo: boolean): EleccionCarriles => ({
    asignacion: ids(id),
    principalVideo: id,
    fragmentacionVideo: [],
    motivos: ids(id),
    medidos: [carril(id, "local", metricas(), directo)],
    noMedidos: [],
  });
  const opciones = {
    funciones: ["video", "entrada", "ordenes", "telemetria"] as FuncionControl[],
    umbralFragmentacionKbps: 5000,
    factorDirecto: 1.5,
    ventanaReevaluacionMs: 5000,
    histesisMejoraRelativa: 0.3,
    histesisMs: 15,
  };

  it("si el carril en uso cae, cambia aunque la ventana no haya pasado", () => {
    const estado = estadoElectorInicial();
    actualizarEstadoElector(estado, deUno("a", true), 1000);
    const r = reevaluarConHistesis(estado, deUno("b", false), 1001, opciones);
    expect(r?.asignacion).toEqual(ids("b"));
  });

  it("vuelve a lo directo cuando el elector lo puntúa por encima del router", () => {
    const estado = estadoElectorInicial();
    actualizarEstadoElector(estado, deUno("router", false), 0);
    const nueva = deUno("directo", true);
    nueva.medidos.push(carril("router", "cuenta", metricas(), false));
    expect(reevaluarConHistesis(estado, nueva, 6000, opciones)?.asignacion.entrada).toBe("directo");
  });
});

describe("estadoElectorInicial / actualizarEstadoElector", () => {
  it("inicializa vacío y actualiza tras elección", () => {
    const estado = estadoElectorInicial();
    expect(estado.ultimaEleccion).toBeNull();
    expect(estado.asignacionActual.video).toBeNull();

    const eleccion: EleccionCarriles = {
      asignacion: { video: "a", entrada: "a", ordenes: "a", telemetria: "a" },
      principalVideo: "a",
      fragmentacionVideo: [],
      motivos: {} as Record<FuncionControl, string>,
      medidos: [],
      noMedidos: [],
    };

    actualizarEstadoElector(estado, eleccion, Date.now());
    expect(estado.ultimaEleccion).toBe(eleccion);
    expect(estado.asignacionActual.video).toBe("a");
  });
});
describe("LoRa (radio Meshtastic) como carril", () => {
  const enlace = (id: string, tipo: "lora" | "cuenta") => ({ id, tipo, etiqueta: id, abierto: true, alcanza: { difusion: true, syncDeviceId: "B" } });
  const medir = async (e: { id: string }) => ({
    rttMs: null, caudalKbps: e.id === "lora" ? 5 : 4000, perdidaPct: null, medidoEn: 1, directo: false, lana: null,
  });
  const elegir = (ids: Array<"lora" | "cuenta">) =>
    elegirCarrilesParaControl(ids.map((i) => enlace(i, i)) as never, { syncDeviceId: "B", nodoLora: 1 } as never, medir);

  it("solo: lleva órdenes y telemetría, nunca vídeo ni gestos", async () => {
    const r = await elegir(["lora"]);
    expect(r.asignacion).toEqual({ video: null, entrada: null, ordenes: "lora", telemetria: "lora" });
    expect(r.motivos.video).toMatch(/LoRa solo lleva/);
  });

  it("con otro carril queda de reserva y no fragmenta vídeo", async () => {
    const r = await elegir(["lora", "cuenta"]);
    expect(Object.values(r.asignacion)).toEqual(["cuenta", "cuenta", "cuenta", "cuenta"]);
    expect(r.fragmentacionVideo).toEqual([]);
  });

  it("al aparecer otro carril se sale de LoRa sin esperar", async () => {
    const estado = estadoElectorInicial();
    actualizarEstadoElector(estado, await elegir(["lora"]), 0);
    const r = reevaluarConHistesis(estado, await elegir(["lora", "cuenta"]), 1, CONFIG_DEFECTO);
    expect(r?.asignacion.telemetria).toBe("cuenta");
    expect(r?.asignacion.ordenes).toBe("cuenta");
  });
});
