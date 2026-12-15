import { describe, it, expect } from "vitest";
import { APP_CATALOG, getApp } from "../app-catalog";
import { comoAbrir } from "../../../../lib/recursos/modos-app";
import type { OfertaNeurona, ResultadoPlanificacion } from "../../../../lib/recursos/oferta";
import type { ModoEjecucion } from "../launcher-types";

const neuronaLocalPotente: OfertaNeurona = {
    nodoId: "neurona-local",
    cuentaId: "cuenta-test",
    medio: "local",
    computo: { nucleos: 16, ramLibreMb: 32768, gpu: true, vramMb: 8192, motores: ["bitnet", "llama", "whisper"] },
    almacen: { prestaMb: 102400, volumenes: ["vol-juegos", "vol-modelos", "vol-assets"] },
    apps: [{ id: "juego", version: "1.0" }, { id: "programa", version: "1.0" }, { id: "escena", version: "1.0" }, { id: "sala-xr", version: "1.0" }, { id: "immersive", version: "1.0" }, { id: "mundo-avatares", version: "1.0" }, { id: "laboratorio", version: "1.0" }, { id: "imaginacion", version: "1.0" }, { id: "convertir", version: "1.0" }, { id: "poligenesis", version: "1.0" }, { id: "astraura-158", version: "1.0" }, { id: "messages", version: "1.0" }],
    enlaces: { subidaKbps: 10000, bajadaKbps: 50000, latenciaMs: { "neurona-remota": 15 } },
    energia: { bateriaPct: 100, cargando: true, enUso: false },
    presta: { cuenta: true, grupos: [], publico: true, topes: { cpuPct: 80, ramMb: 16384, discoMb: 51200, soloCargando: false }, },
    t: Date.now(),
};

const neuronaLocalDebil: OfertaNeurona = {
    nodoId: "neurona-local",
    cuentaId: "cuenta-test",
    medio: "local",
    computo: { nucleos: 2, ramLibreMb: 256, gpu: false, vramMb: undefined, motores: [] },
    almacen: { prestaMb: 1024, volumenes: [] },
    apps: [],
    enlaces: { subidaKbps: 1000, bajadaKbps: 5000, latenciaMs: { "neurona-remota": 15 } },
    energia: { bateriaPct: 50, cargando: false, enUso: false },
    presta: { cuenta: true, grupos: [], publico: false, topes: { cpuPct: 50, ramMb: 128, discoMb: 512, soloCargando: false }, },
    t: Date.now(),
};

const neuronaRemotaPotente: OfertaNeurona = {
    nodoId: "neurona-remota",
    cuentaId: "cuenta-test",
    medio: "nube",
    computo: { nucleos: 64, ramLibreMb: 131072, gpu: true, vramMb: 49152, motores: ["bitnet", "llama", "whisper", "stable-diffusion"] },
    almacen: { prestaMb: 512000, volumenes: ["vol-juegos", "vol-modelos", "vol-assets", "vol-xr"] },
    apps: [{ id: "juego", version: "1.0" }, { id: "escena", version: "1.0" }, { id: "sala-xr", version: "1.0" }, { id: "immersive", version: "1.0" }, { id: "mundo-avatares", version: "1.0" }, { id: "laboratorio", version: "1.0" }],
    enlaces: { subidaKbps: 50000, bajadaKbps: 100000, latenciaMs: { "neurona-local": 15 } },
    energia: { bateriaPct: 100, cargando: true, enUso: false },
    presta: { cuenta: false, grupos: [], publico: true, topes: { cpuPct: 50, ramMb: 65536, discoMb: 256000, soloCargando: false }, },
    t: Date.now(),
};

const planConVentanaRemota: ResultadoPlanificacion = {
    porParte: {
        ventana: [{ destino: "neurona-remota", fuentes: ["neurona-remota"], enlace: "nube", motivo: "La oferta de neurona-remota (nube) cubre ventana dentro de lo que presta." }],
        computo: [{ destino: "neurona-remota", fuentes: ["neurona-remota"], enlace: "nube", motivo: "La oferta de neurona-remota (nube) cubre computo dentro de lo que presta." }],
        bytes: [{ destino: "neurona-remota", fuentes: ["neurona-remota"], enlace: "nube", motivo: "La oferta de neurona-remota (nube) cubre bytes dentro de lo que presta." }],
    },
};

const planSoloLocal: ResultadoPlanificacion = {
    porParte: {},
};

describe("app-catalog: ejecución y requisitos", () => {
    it("los IDs del catálogo son únicos", () => {
        const ids = APP_CATALOG.map((a) => a.id);
        const unicos = new Set(ids);
        expect(unicos.size).toBe(ids.length);
    });

    it("al menos 8 apps declaran ejecución", () => {
        const conEjecucion = APP_CATALOG.filter((a) => a.ejecucion && a.ejecucion.length > 0);
        expect(conEjecucion.length).toBeGreaterThanOrEqual(8);
    });

    it("todas las apps con ejecución incluyen 'local' en sus modos", () => {
        const conEjecucion = APP_CATALOG.filter((a) => a.ejecucion && a.ejecucion.length > 0);
        for (const app of conEjecucion) {
            expect(app.ejecucion).toContain("local");
        }
    });

    it("todos los requisitos.ramMb son enteros positivos ≤ 65536", () => {
        for (const app of APP_CATALOG) {
            if (app.requisitos?.ramMb !== undefined) {
                const ram = app.requisitos.ramMb;
                expect(Number.isInteger(ram)).toBe(true);
                expect(ram).toBeGreaterThan(0);
                expect(ram).toBeLessThanOrEqual(65536);
            }
        }
    });

    it("comoAbrir devuelve opción remota para 'juego' con neurona remota potente", () => {
        const appJuego = getApp("juego");
        expect(appJuego).toBeDefined();
        if (!appJuego) return;

        const resultado = comoAbrir(appJuego, neuronaLocalDebil, planConVentanaRemota);
        expect(resultado.modo).toBe("transmitida");
        expect(resultado.destino).toBe("neurona-remota");
    });

    it("comoAbrir devuelve solo 'local' para 'mensajes' (app ligera)", () => {
        const appMensajes = getApp("messages");
        expect(appMensajes).toBeDefined();
        if (!appMensajes) return;

        const resultado = comoAbrir(appMensajes, neuronaLocalPotente, planConVentanaRemota);
        expect(resultado.modo).toBe("local");
        expect(resultado.destino).toBe("neurona-local");
    });

    it("apps pesadas tienen requisitos definidos", () => {
        const appsPesadas = ["juego", "programa", "escena", "sala-xr", "immersive", "mundo-avatares", "laboratorio", "imaginacion", "convertir", "poligenesis", "astraura-158"];
        for (const id of appsPesadas) {
            const app = getApp(id);
            expect(app).toBeDefined();
            if (!app) continue;
            expect(app.ejecucion).toBeDefined();
            expect(app.ejecucion!.length).toBeGreaterThan(0);
            expect(app.requisitos).toBeDefined();
            expect(app.requisitos!.ramMb).toBeDefined();
        }
    });

    it("apps ligeras no tienen ejecución ni requisitos (usan defaults)", () => {
        const appsLigeras = ["messages", "contactos", "documentos", "tabla", "canales", "radio", "musica", "clima", "dashboard-compartido", "network", "library", "agent", "enjambre", "voces", "mando", "bots-astral", "camara", "galeria", "fundamento", "estaciones", "red-mesh", "senales", "nexus", "cafe", "audiomorphic", "omnifrecuencias", "protomolecula"];
        for (const id of appsLigeras) {
            const app = getApp(id);
            expect(app).toBeDefined();
            if (!app) continue;
            if (app.ejecucion !== undefined) {
                expect(app.ejecucion).toEqual(["local"]);
            }
            expect(app.requisitos).toBeUndefined();
        }
    });

    it("ejecucion usa solo valores válidos de ModoEjecucion", () => {
        const modosValidos: ModoEjecucion[] = ["local", "por-bandas", "montada", "transmitida", "ramificada"];
        for (const app of APP_CATALOG) {
            if (app.ejecucion) {
                for (const modo of app.ejecucion) {
                    expect(modosValidos).toContain(modo);
                }
            }
        }
    });
});
