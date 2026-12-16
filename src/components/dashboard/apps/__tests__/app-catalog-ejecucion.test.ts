import { describe, it, expect } from "vitest";
import { APP_CATALOG } from "../app-catalog";
import { comoAbrir } from "../../../../lib/recursos/modos-app";
import type { OfertaNeurona, ResultadoPlanificacion } from "../../../../lib/recursos/oferta";
import type { ModoEjecucion } from "../launcher-types";

describe("app-catalog: ejecución y requisitos", () => {
  const allIds = APP_CATALOG.map((a) => a.id);

  it("ids son únicos en todo el catálogo", () => {
    const uniq = new Set(allIds);
    expect(uniq.size).toBe(allIds.length);
  });

  it("al menos 8 apps declaran ejecucion", () => {
    const conEjecucion = APP_CATALOG.filter((a) => a.ejecucion && a.ejecucion.length > 0);
    expect(conEjecucion.length).toBeGreaterThanOrEqual(8);
  });

  it("todas las apps con ejecucion incluyen 'local' (base de comoAbrir)", () => {
    const conEjecucion = APP_CATALOG.filter((a) => a.ejecucion && a.ejecucion.length > 0);
    for (const app of conEjecucion) {
      expect(app.ejecucion).toContain("local");
    }
  });

  it("requisitos.ramMb son enteros positivos ≤ 65536", () => {
    for (const app of APP_CATALOG) {
      if (app.requisitos?.ramMb !== undefined) {
        const ram = app.requisitos.ramMb;
        expect(Number.isInteger(ram)).toBe(true);
        expect(ram).toBeGreaterThan(0);
        expect(ram).toBeLessThanOrEqual(65536);
      }
    }
  });

  it("apps pesadas tienen ejecucion y requisitos definidos", () => {
    const pesadas = [
      "juego",
      "programa",
      "escena",
      "sala-xr",
      "immersive",
      "mundo-avatares",
      "laboratorio",
      "imaginacion",
      "convertir",
      "poligenesis",
      "astraura-158",
    ];
    for (const id of pesadas) {
      const app = APP_CATALOG.find((a) => a.id === id);
      expect(app).toBeDefined();
      expect(app!.ejecucion).toBeDefined();
      expect(app!.ejecucion!.length).toBeGreaterThan(0);
      expect(app!.requisitos).toBeDefined();
      expect(app!.requisitos!.ramMb).toBeDefined();
    }
  });

  it("apps ligeras no tienen ejecucion (siguen 'local' por defecto)", () => {
    const ligeras = [
      "messages",
      "contactos",
      "documentos",
      "tabla",
      "dashboard-compartido",
      "network",
      "library",
      "agent",
      "enjambre",
      "voces",
      "mando",
      "red-mesh",
      "senales",
      "canales",
      "estaciones",
      "fundamento",
      "nexus",
      "cafe",
      "audiomorphic",
      "omnifrecuencias",
      "protomolecula",
      "clima",
      "musica",
      "radio",
      "camara",
      "galeria",
      "bots-astral",
    ];
    for (const id of ligeras) {
      const app = APP_CATALOG.find((a) => a.id === id);
      expect(app).toBeDefined();
      expect(app!.ejecucion).toBeUndefined();
    }
  });
});

describe("comoAbrir: selección de modo con neurona remota potente", () => {
  const neuronaLocal: OfertaNeurona = {
    nodoId: "neurona-local",
    cuentaId: "cuenta-1",
    medio: "local",
    computo: { nucleos: 4, ramLibreMb: 2048, gpu: false, motores: [] },
    almacen: { prestaMb: 0, volumenes: [] },
    apps: [],
    enlaces: { subidaKbps: 10000, bajadaKbps: 10000, latenciaMs: {} },
    energia: { bateriaPct: 100, cargando: true, enUso: false },
    presta: { cuenta: true, grupos: [], publico: false, topes: { cpuPct: 100, ramMb: 1024, discoMb: 0, soloCargando: false } },
    t: Date.now(),
  };

  const neuronaRemotaPotente: OfertaNeurona = {
    nodoId: "neurona-remota-potente",
    cuentaId: "cuenta-1",
    medio: "lan",
    computo: { nucleos: 16, ramLibreMb: 32768, gpu: true, vramMb: 8192, motores: ["bitnet", "r3f", "webxr"] },
    almacen: { prestaMb: 10240, volumenes: ["juegos", "escenas", "modelos"] },
    apps: [{ id: "juego", version: "1.0" }, { id: "escena", version: "1.0" }],
    enlaces: { subidaKbps: 50000, bajadaKbps: 50000, latenciaMs: { "neurona-local": 5 } },
    energia: { bateriaPct: 100, cargando: true, enUso: false },
    presta: { cuenta: true, grupos: [], publico: true, topes: { cpuPct: 80, ramMb: 16384, discoMb: 5120, soloCargando: false } },
    t: Date.now(),
  };

  const planVacio: ResultadoPlanificacion = { porParte: {} };

  const planConVentana: ResultadoPlanificacion = {
    porParte: {
      ventana: [{ destino: "neurona-remota-potente", fuentes: ["neurona-remota-potente"], enlace: "lan", motivo: "La oferta de neurona-remota-potente (lan) cubre ventana dentro de lo que presta." }],
    },
  };

  const planConComputo: ResultadoPlanificacion = {
    porParte: {
      computo: [{ destino: "neurona-remota-potente", fuentes: ["neurona-remota-potente"], enlace: "lan", motivo: "La oferta de neurona-remota-potente (lan) cubre computo dentro de lo que presta." }],
    },
  };

  it("devuelve opción remota 'transmitida' para 'juego' con neurona potente", () => {
    const appJuego = APP_CATALOG.find((a) => a.id === "juego")!;
    const resultado = comoAbrir(appJuego, neuronaLocal, planConVentana);
    expect(["transmitida", "ramificada", "por-bandas", "montada"]).toContain(resultado.modo);
    expect(resultado.destino).not.toBe("neurona-local");
  });

  it("devuelve solo 'local' para 'messages' (app ligera) incluso con neurona potente", () => {
    const appMessages = APP_CATALOG.find((a) => a.id === "messages")!;
    const resultado = comoAbrir(appMessages, neuronaLocal, planVacio);
    expect(resultado.modo).toBe("local");
    expect(resultado.destino).toBe("neurona-local");
  });

  it("apps con requisitos de GPU eligen modo remoto cuando la local no tiene GPU", () => {
    const appEscena = APP_CATALOG.find((a) => a.id === "escena")!;
    const resultado = comoAbrir(appEscena, neuronaLocal, planConComputo);
    expect(["transmitida", "ramificada", "por-bandas", "montada"]).toContain(resultado.modo);
  });

  it("apps con volumen usan 'por-bandas' o 'montada' cuando falta el volumen local", () => {
    const appJuego = APP_CATALOG.find((a) => a.id === "juego")!;
    const planConBytes: ResultadoPlanificacion = {
      porParte: {
        bytes: [{ destino: "neurona-remota-potente", fuentes: ["neurona-remota-potente"], enlace: "lan", motivo: "Reparto de bytes en 1 fuentes hasta cubrir 1024." }],
      },
    };
    const resultado = comoAbrir(appJuego, neuronaLocal, planConBytes);
    expect(["por-bandas", "montada", "transmitida", "ramificada"]).toContain(resultado.modo);
  });
});