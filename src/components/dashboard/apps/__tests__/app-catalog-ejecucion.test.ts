import { describe, it, expect } from "vitest";
import { APP_CATALOG, getApp } from "../app-catalog";
import { comoAbrir, AppApertura } from "@/lib/recursos/modos-app";
import { OfertaNeurona } from "@/lib/recursos/oferta";

const baseOferta = (o: Partial<OfertaNeurona> = {}): OfertaNeurona => ({
  nodoId: "n1",
  cuentaId: "cuentaA",
  medio: "wifi",
  computo: { nucleos: 4, ramLibreMb: 2048, gpu: true, vramMb: 4096, motores: [] },
  almacen: { prestaMb: 1024, volumenes: [] },
  apps: [{ id: "app", version: "1" }],
  enlaces: { subidaKbps: 100, bajadaKbps: 200, latenciaMs: {} },
  energia: { bateriaPct: 80, cargando: false, enUso: false },
  presta: { cuenta: true, grupos: [], publico: false, topes: { cpuPct: 50, ramMb: 1024, discoMb: 512, soloCargando: false } },
  t: Date.parse("2026-10-30T12:00:00Z"),
  ...o,
});

const basePlan = {
  porParte: {
    ventana: [{ destino: "n-remoto", motivo: "App disponible en neurona remota" }],
  },
};

describe("App Catalog Ejecucion y Requisitos", () => {
  it("las apps pesadas declaran ejecucion con modos remotos validos", () => {
    const pesadas = ["juego", "programa", "escena", "sala-xr", "immersive", "mundo-avatares", "laboratorio", "imaginacion", "convertir", "poligenesis", "astraura-158", "protomolecula", "enjambre", "red-mesh", "senales", "estaciones", "omnifrecuencias", "audiomorphic"];
    
    const appsConEjecucion = APP_CATALOG.filter((app) => pesadas.includes(app.id) && app.ejecucion !== undefined);
    expect(appsConEjecucion.length).toBeGreaterThanOrEqual(8);

    for (const app of appsConEjecucion) {
      expect(app.ejecucion).toBeDefined();
      expect(Array.isArray(app.ejecucion)).toBe(true);
      expect(app.ejecucion!.length).toBeGreaterThan(0);
      
      if (app.requisitos?.ramMb !== undefined) {
        expect(Number.isInteger(app.requisitos.ramMb)).toBe(true);
        expect(app.requisitos.ramMb).toBeGreaterThan(0);
        expect(app.requisitos.ramMb).toBeLessThanOrEqual(65536);
      }
    }
  });

  it("requisitos.ramMb son numeros positivos <= 65536", () => {
    const appsConRequisitos = APP_CATALOG.filter((a) => a.requisitos?.ramMb !== undefined);
    for (const app of appsConRequisitos) {
      expect(typeof app.requisitos!.ramMb).toBe("number");
      expect(Number.isInteger(app.requisitos!.ramMb!)).toBe(true);
      expect(app.requisitos!.ramMb!).toBeGreaterThan(0);
      expect(app.requisitos!.ramMb!).toBeLessThanOrEqual(65536);
    }
  });

  it("los ids del catalogo siguen unicos", () => {
    const ids = APP_CATALOG.map((a) => a.id);
    const unicos = new Set(ids);
    expect(unicos.size).toBe(ids.length);
  });

  it("comoAbrir con juego incluye modo remoto", () => {
    const juegoApp = getApp("juego");
    expect(juegoApp).toBeDefined();
    expect(juegoApp?.ejecucion).toBeDefined();
    
    const { id, ejecucion, requisitos } = juegoApp!;
    // Usar ejecucion sin "local" para que el función intente otros modos
    const appSinLocal: AppApertura = {
        id,
        ejecucion: ejecucion!.filter((m: string) => m !== "local"),
        requisitos,
    };
    
    const res = comoAbrir(appSinLocal, baseOferta(), basePlan);
    // Debería devolver un modo que no sea "local" (transmitida, por-bandas o ramificada)
    expect(res.modo).not.toBe("local");
  });

  it("comoAbrir con mensajes devuelve solo local", () => {
    const mensajesApp = getApp("messages");
    expect(mensajesApp).toBeDefined();
    
    const { id } = mensajesApp!;
    const res = comoAbrir(
      { id, ejecucion: ["local"] },
      baseOferta(),
      basePlan
    );
    expect(res.modo).toBe("local");
  });

  it("apps con ejecucion incluyen siempre local o modo compatible", () => {
    const appsConEjecucion = APP_CATALOG.filter((app) => app.ejecucion !== undefined);
    for (const app of appsConEjecucion) {
      // Cada modo en ejecucion debe ser válido según ModoEjecucion
      for (const modo of app.ejecucion!) {
        expect(["local", "por-bandas", "montada", "transmitida", "ramificada"]).toContain(modo);
      }
    }
  });
});