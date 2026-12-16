import { describe, it, expect } from "vitest";
import { APP_CATALOG } from "../app-catalog";
import { comoAbrir } from "../../lib/recursos/modos-app";
import type { OfertaNeurona, ResultadoPlanificacion } from "../../lib/recursos/oferta";
import type { ModoEjecucion } from "../launcher-types";

const neuronaLocal: OfertaNeurona = {
    nodoId: "neurona-local",
    cuentaId: "cuenta-1",
    medio: "local",
    computo: { nucleos: 8, ramLibreMb: 8192, gpu: true, vramMb: 4096, motores: ["webgpu", "wasm"] },
    almacen: { prestaMb: 10240, volumenes: ["vol-1"] },
    apps: [],
    enlaces: { subidaKbps: 10000, bajadaKbps: 50000, latenciaMs: {} },
    energia: { bateriaPct: 100, cargando: true, enUso: false },
    presta: { cuenta: true, grupos: [], publico: true, topes: { cpuPct: 100, ramMb: 8192, discoMb: 10240, soloCargando: false } },
    t: Date.now(),
};

const neuronaRemotaPotente: OfertaNeurona = {
    nodoId: "neurona-remota-potente",
    cuentaId: "cuenta-1",
    medio: "nube",
    computo: { nucleos: 32, ramLibreMb: 65536, gpu: true, vramMb: 24576, motores: ["webgpu", "wasm", "cuda"] },
    almacen: { prestaMb: 102400, volumenes: ["vol-1", "vol-2", "vol-3"] },
    apps: [{ id: "juego", version: "1.0" }],
    enlaces: { subidaKbps: 100000, bajadaKbps: 500000, latenciaMs: { "neurona-local": 20 } },
    energia: { bateriaPct: 100, cargando: true, enUso: false },
    presta: { cuenta: true, grupos: [], publico: true, topes: { cpuPct: 100, ramMb: 65536, discoMb: 102400, soloCargando: false } },
    t: Date.now(),
};

const planVacio: ResultadoPlanificacion = { porParte: {} };
const planConVentana: ResultadoPlanificacion = {
    porParte: {
        ventana: [{ destino: "neurona-remota-potente", fuentes: ["neurona-remota-potente"], enlace: "nube", motivo: "La oferta de neurona-remota-potente (nube) cubre ventana dentro de lo que presta." }],
    },
};

describe("app-catalog: ejecución y requisitos", () => {
    it("ids siguen únicos en todo el catálogo", () => {
        const ids = APP_CATALOG.map((a) => a.id);
        const unicos = new Set(ids);
        expect(unicos.size).toBe(ids.length);
    });

    it("al menos 8 apps declaran ejecucion", () => {
        const conEjecucion = APP_CATALOG.filter((a) => a.ejecucion && a.ejecucion.length > 0);
        expect(conEjecucion.length).toBeGreaterThanOrEqual(8);
    });

    it("todas las apps con ejecucion incluyen 'local' en sus modos", () => {
        const conEjecucion = APP_CATALOG.filter((a) => a.ejecucion && a.ejecucion.length > 0);
        for (const app of conEjecucion) {
            expect(app.ejecucion).toContain("local");
        }
    });

    it("requisitos.ramMb son enteros positivos ≤ 65536 cuando existen", () => {
        for (const app of APP_CATALOG) {
            if (app.requisitos?.ramMb !== undefined) {
                expect(Number.isInteger(app.requisitos.ramMb)).toBe(true);
                expect(app.requisitos.ramMb).toBeGreaterThan(0);
                expect(app.requisitos.ramMb).toBeLessThanOrEqual(65536);
            }
        }
    });

    it("apps pesadas tienen ejecucion y requisitos declarados", () => {
        const idsPesadas = [
            "juego", "programa", "escena", "sala-xr", "immersive",
            "mundo-avatares", "laboratorio", "imaginacion", "convertir", "poligenesis", "astraura-158",
        ];
        for (const id of idsPesadas) {
            const app = APP_CATALOG.find((a) => a.id === id);
            expect(app).toBeDefined();
            expect(app!.ejecucion).toBeDefined();
            expect(app!.ejecucion!.length).toBeGreaterThan(0);
            expect(app!.requisitos).toBeDefined();
        }
    });

    it("apps ligeras no tienen ejecucion ni requisitos (usan default 'local')", () => {
        const idsLigeras = ["messages", "contactos", "documentos", "tabla", "canales", "radio", "musica", "clima", "dashboard-compartido"];
        for (const id of idsLigeras) {
            const app = APP_CATALOG.find((a) => a.id === id);
            expect(app).toBeDefined();
            expect(app!.ejecucion).toBeUndefined();
            expect(app!.requisitos).toBeUndefined();
        }
    });

    it("comoAbrir devuelve opción remota para 'juego' con neurona remota potente", () => {
        const appJuego = APP_CATALOG.find((a) => a.id === "juego")!;
        const resultado = comoAbrir(appJuego, neuronaRemotaPotente, planConVentana);
        expect(resultado.modo).not.toBe("local");
        expect(["transmitida", "ramificada", "por-bandas", "montada"]).toContain(resultado.modo);
    });

    it("comoAbrir devuelve solo 'local' para 'messages' (app ligera)", () => {
        const appMensajes = APP_CATALOG.find((a) => a.id === "messages")!;
        const resultado = comoAbrir(appMensajes, neuronaRemotaPotente, planConVentana);
        expect(resultado.modo).toBe("local");
    });
});