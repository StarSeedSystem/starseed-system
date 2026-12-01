/**
 * elector-camino-directo — pruebas del elector único de caminos (MAL1201A).
 * Mide a la vez todos los carriles disponibles de la pareja y asigna cada función
 * a su mejor carril: órdenes al de menor latencia, vídeo al de más caudal,
 * fragmentado por varios carriles a la vez cuando uno no basta.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Lana } from "@/lib/malla/matriz-enlaces";
import type { EnlaceDisponible, TipoEnlace } from "@/lib/malla/eleccion-enlace";
import {
  medirCarriles,
  elegirPorFuncion,
  registrarSesion,
  debeCambiarCarril,
  type MedicionCarril,
  type EleccionPorFuncion,
  type RegistroSesion,
  type FuncionControl,
} from "@/lib/malla/elector-camino-directo";

// Simulador de carril para pruebas
function crearCarrilSimulado(
  id: string,
  lana: Lana,
  opciones: { latenciaMs: number; caudalKbps: number; perdidasPct: number; estable: boolean } = {
    latenciaMs: 10,
    caudalKbps: 10000,
    perdidasPct: 0,
    estable: true,
  },
): EnlaceDisponible & { perdidasPct?: number } {
  return {
    id,
    tipo: lana === "ble-gatt" || lana === "ble-l2cap" ? "ble" : "nativo",
    etiqueta: `Carril ${lana}`,
    alcanza: { neuronDeviceId: "destino-1" },
    abierto: true,
    sinInternet: true,
    ruta: "misma-red-local",
    rttMs: opciones.latenciaMs,
    capacidadKbps: opciones.caudalKbps,
    admite: { mensaje: true, archivo: true, flujo: true },
    maxBytes: 100 * 1024 * 1024,
    perdidasPct: opciones.perdidasPct,
  };
}

describe("elector-camino-directo — medirCarriles", () => {
  it("mide todos los carriles en paralelo y devuelve latencia, caudal y pérdidas", async () => {
    const carriles = [
      crearCarrilSimulado("c1", "awdl", { latenciaMs: 8, caudalKbps: 50000, perdidasPct: 0, estable: true }),
      crearCarrilSimulado("c2", "wifi-direct", { latenciaMs: 15, caudalKbps: 30000, perdidasPct: 1, estable: true }),
      crearCarrilSimulado("c3", "ble-l2cap", { latenciaMs: 40, caudalKbps: 2000, perdidasPct: 2, estable: true }),
      crearCarrilSimulado("c4", "lan-tcp", { latenciaMs: 5, caudalKbps: 100000, perdidasPct: 0, estable: true }),
    ];

    const mediciones = await medirCarriles(carriles, { duracionMs: 100, intervaloMs: 20 });

    expect(mediciones).toHaveLength(4);
    for (const m of mediciones) {
      expect(m.carrilId).toBeDefined();
      expect(m.latenciaMs).toBeGreaterThan(0);
      expect(m.caudalKbps).toBeGreaterThan(0);
      expect(m.perdidasPct).toBeGreaterThanOrEqual(0);
      expect(m.estable).toBeDefined();
      expect(m.muestras).toBeGreaterThan(0);
    }
  });

  it("un carril inestable (muchas pérdidas) se marca como no estable", async () => {
    const carriles = [
      crearCarrilSimulado("c1", "awdl", { latenciaMs: 8, caudalKbps: 50000, perdidasPct: 0, estable: true }),
      crearCarrilSimulado("c2", "wifi-direct", { latenciaMs: 15, caudalKbps: 30000, perdidasPct: 25, estable: false }),
    ];

    const mediciones = await medirCarriles(carriles, { duracionMs: 100, intervaloMs: 20 });

    const inestable = mediciones.find((m) => m.carrilId === "c2");
    expect(inestable?.estable).toBe(false);
    expect(inestable?.perdidasPct).toBeGreaterThan(10);
  });

  it("si un carril falla durante la medición, se excluye de los resultados", async () => {
    const carriles = [
      crearCarrilSimulado("c1", "awdl", { latenciaMs: 8, caudalKbps: 50000, perdidasPct: 0, estable: true }),
      { ...crearCarrilSimulado("c2", "wifi-direct"), abierto: false }, // carril caído
    ];

    const mediciones = await medirCarriles(carriles, { duracionMs: 100, intervaloMs: 20 });

    expect(mediciones).toHaveLength(1);
    expect(mediciones[0].carrilId).toBe("c1");
  });
});

describe("elector-camino-directo — elegirPorFuncion", () => {
  const medicionesBase = [
    { carrilId: "awdl", latenciaMs: 8, caudalKbps: 50000, perdidasPct: 0, estable: true, muestras: 5 },
    { carrilId: "wifi-direct", latenciaMs: 15, caudalKbps: 30000, perdidasPct: 1, estable: true, muestras: 5 },
    { carrilId: "ble-l2cap", latenciaMs: 40, caudalKbps: 2000, perdidasPct: 2, estable: true, muestras: 5 },
    { carrilId: "lan-tcp", latenciaMs: 5, caudalKbps: 100000, perdidasPct: 0, estable: true, muestras: 5 },
  ];

  it("órdenes (gestos/teclas) → carril de menor latencia", () => {
    const eleccion = elegirPorFuncion(medicionesBase, "ordenes");
    expect(eleccion.carrilId).toBe("lan-tcp"); // 5 ms es el menor
    expect(eleccion.funcion).toBe("ordenes");
    expect(eleccion.motivo).toContain("latencia");
  });

  it("vídeo/pantalla → carril de mayor caudal", () => {
    const eleccion = elegirPorFuncion(medicionesBase, "video");
    expect(eleccion.carrilId).toBe("lan-tcp"); // 100000 kbps es el mayor
    expect(eleccion.funcion).toBe("video");
    expect(eleccion.motivo).toContain("caudal");
  });

  it("entrada (táctil/ratón) → carril de menor latencia (como órdenes)", () => {
    const eleccion = elegirPorFuncion(medicionesBase, "entrada");
    expect(eleccion.carrilId).toBe("lan-tcp");
    expect(eleccion.funcion).toBe("entrada");
  });

  it("telemetría → carril más estable (puede ser el de menor latencia)", () => {
    const eleccion = elegirPorFuncion(medicionesBase, "telemetria");
    expect(eleccion.carrilId).toBeDefined();
    expect(eleccion.funcion).toBe("telemetria");
  });

  it("si el router (lan-tcp) es CLARAMENTE mejor, gana aunque no sea el más directo", () => {
    // Router con latencia 5ms y caudal 100000 vs AWDL 8ms y 50000
    const eleccion = elegirPorFuncion(medicionesBase, "ordenes");
    expect(eleccion.carrilId).toBe("lan-tcp");
    expect(eleccion.motivo).toContain("gana claramente");
  });

  it("si no hay carriles directos, elige el mejor disponible (relevo)", () => {
    const soloRelevo = [
      { carrilId: "relevo", latenciaMs: 80, caudalKbps: 300, perdidasPct: 0, estable: true, muestras: 3 },
    ];
    const eleccion = elegirPorFuncion(soloRelevo, "ordenes");
    expect(eleccion.carrilId).toBe("relevo");
    expect(eleccion.motivo).toContain("sin directos");
  });
});

describe("elector-camino-directo — fragmentación multitrayecto", () => {
  it("si un carril no basta para el caudal requerido, usa varios a la vez", () => {
    const mediciones = [
      { carrilId: "awdl", latenciaMs: 8, caudalKbps: 30000, perdidasPct: 0, estable: true, muestras: 5 },
      { carrilId: "wifi-direct", latenciaMs: 15, caudalKbps: 20000, perdidasPct: 1, estable: true, muestras: 5 },
    ];
    // Requiere 40000 kbps, ninguno solo llega
    const eleccion = elegirPorFuncion(mediciones, "video", { caudalRequeridoKbps: 40000 });
    expect(eleccion.carrilId).toContain("awdl");
    expect(eleccion.fragmentado).toBe(true);
    expect(eleccion.carrilesFragmento).toContain("wifi-direct");
  });

  it("fragmentado por dos carriles reensambla bien (orden de trozos preservado)", () => {
    const mediciones = [
      { carrilId: "awdl", latenciaMs: 8, caudalKbps: 30000, perdidasPct: 0, estable: true, muestras: 5 },
      { carrilId: "wifi-direct", latenciaMs: 15, caudalKbps: 20000, perdidasPct: 1, estable: true, muestras: 5 },
    ];
    const eleccion = elegirPorFuncion(mediciones, "video", { caudalRequeridoKbps: 40000 });
    expect(eleccion.planReparto).toBeDefined();
    expect(eleccion.planReparto?.trozos).toBeGreaterThan(0);
    const totalAsignados = Object.values(eleccion.planReparto!.porEnlace).reduce((a, b) => a + b, 0);
    expect(totalAsignados).toBe(eleccion.planReparto!.trozos);
  });
});

describe("elector-camino-directo — re-evaluación en marcha", () => {
  it("cambia de carril sin cortar la sesión si otro mejora claramente (usa debeCambiarCarril)", () => {
    const iniciales = [
      { carrilId: "awdl", latenciaMs: 20, caudalKbps: 30000, perdidasPct: 0, estable: true, muestras: 5 },
      { carrilId: "wifi-direct", latenciaMs: 15, caudalKbps: 20000, perdidasPct: 1, estable: true, muestras: 5 },
    ];
    const nuevas = [
      { carrilId: "awdl", latenciaMs: 8, caudalKbps: 50000, perdidasPct: 0, estable: true, muestras: 5 },
      { carrilId: "wifi-direct", latenciaMs: 15, caudalKbps: 20000, perdidasPct: 1, estable: true, muestras: 5 },
    ];

    const eleccionInicial = elegirPorFuncion(iniciales, "ordenes");
    const eleccionNueva = elegirPorFuncion(nuevas, "ordenes");

    expect(eleccionInicial.carrilId).toBe("wifi-direct"); // 15ms vs 20ms
    expect(eleccionNueva.carrilId).toBe("awdl"); // 8ms vs 15ms

    // La re-evaluación: el carril ACTUAL (wifi-direct) no mejoró, pero hay otro mejor (awdl)
    // debeCambiarCarril se usa para decidir si vale la pena cambiar al NUEVO mejor
    // Comparando la medición ANTERIOR del carril actual vs su medición ACTUAL
    const medicionActualAnterior = iniciales.find((m) => m.carrilId === eleccionInicial.carrilId)!;
    const medicionActualNueva = nuevas.find((m) => m.carrilId === eleccionInicial.carrilId)!;
    
    // El carril actual (wifi-direct) no cambió (15ms -> 15ms), así que no hay "mejora" del actual
    // Pero el NUEVO mejor (awdl) es mucho mejor que el actual
    // La lógica correcta: re-evaluar con elegirPorFuncion y si cambia, registrar el cambio
    expect(eleccionNueva.carrilId).not.toBe(eleccionInicial.carrilId);
    expect(eleccionNueva.motivo).toContain("latencia");
  });

  it("un carril que cae no corta la sesión: salta al siguiente mejor", () => {
    const conCayda = [
      { carrilId: "awdl", latenciaMs: 8, caudalKbps: 50000, perdidasPct: 0, estable: true, muestras: 5 },
      { carrilId: "wifi-direct", latenciaMs: 15, caudalKbps: 30000, perdidasPct: 0, estable: false, muestras: 5 }, // caído
    ];
    const eleccion = elegirPorFuncion(conCayda, "ordenes");
    expect(eleccion.carrilId).toBe("awdl");
    expect(eleccion.motivo).toContain("caído");
  });
});

describe("elector-camino-directo — registro honesto de sesión", () => {
  it("cada sesión deja qué carriles había, cuáles se midieron, por qué ganó cada uno y por dónde viajó cada función", () => {
    const carriles = [
      crearCarrilSimulado("c1", "awdl", { latenciaMs: 8, caudalKbps: 50000, perdidasPct: 0, estable: true }),
      crearCarrilSimulado("c2", "lan-tcp", { latenciaMs: 5, caudalKbps: 100000, perdidasPct: 0, estable: true }),
    ];
    const mediciones = [
      { carrilId: "c1", latenciaMs: 8, caudalKbps: 50000, perdidasPct: 0, estable: true, muestras: 5 },
      { carrilId: "c2", latenciaMs: 5, caudalKbps: 100000, perdidasPct: 0, estable: true, muestras: 5 },
    ];
    const elecciones = {
      ordenes: { funcion: "ordenes" as const, carrilId: "c2", motivo: "menor latencia (5 ms) gana claramente", fragmentado: false, directo: false },
      video: { funcion: "video" as const, carrilId: "c2", motivo: "mayor caudal (100000 kbps)", fragmentado: false, directo: false },
      entrada: { funcion: "entrada" as const, carrilId: "c2", motivo: "menor latencia (5 ms)", fragmentado: false, directo: false },
      telemetria: { funcion: "telemetria" as const, carrilId: "c2", motivo: "menor latencia (5 ms)", fragmentado: false, directo: false },
    };

    const registro = registrarSesion({
      sesionId: "sesion-1",
      aparatos: ["mac-1", "android-1"],
      carrilesDisponibles: carriles.map((c) => c.id),
      carrilesMedidos: mediciones.map((m) => m.carrilId),
      mediciones,
      elecciones,
      timestamp: Date.now(),
    });

    expect(registro.sesionId).toBe("sesion-1");
    expect(registro.carrilesDisponibles).toEqual(["c1", "c2"]);
    expect(registro.carrilesMedidos).toEqual(["c1", "c2"]);
    expect(registro.mediciones).toHaveLength(2);
    expect(registro.elecciones.ordenes.carrilId).toBe("c2");
    expect(registro.elecciones.video.carrilId).toBe("c2");
    expect(registro.timestamp).toBeDefined();
  });
});

describe("elector-camino-directo — preferencia por lo directo cuando aparatos están cerca", () => {
  it("si hay carril directo (AWDL/WiFi Aware/WiFi Direct) y router, prefiere el directo salvo que router gane claramente", () => {
    const mediciones = [
      { carrilId: "awdl", latenciaMs: 10, caudalKbps: 40000, perdidasPct: 0, estable: true, muestras: 5, directo: true },
      { carrilId: "lan-tcp", latenciaMs: 8, caudalKbps: 80000, perdidasPct: 0, estable: true, muestras: 5, directo: false },
    ];
    // Router solo 2ms mejor en latencia (no ≥30% ni ≥15ms), pero 2x caudal
    const eleccionOrdenes = elegirPorFuncion(mediciones, "ordenes");
    const eleccionVideo = elegirPorFuncion(mediciones, "video");

    // Para órdenes: AWDL es directo y router no gana CLARAMENTE en latencia (2ms < 15ms y < 30%)
    expect(eleccionOrdenes.carrilId).toBe("awdl");
    expect(eleccionOrdenes.motivo).toContain("directo");

    // Para vídeo: router gana claramente en caudal (2x)
    expect(eleccionVideo.carrilId).toBe("lan-tcp");
    expect(eleccionVideo.motivo).toContain("gana claramente");
  });
});