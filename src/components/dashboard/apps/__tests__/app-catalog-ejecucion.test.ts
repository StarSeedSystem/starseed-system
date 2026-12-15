import { describe, it, expect } from "vitest";
import { APP_CATALOG, getApp } from "../app-catalog";
import { comoAbrir } from "@/lib/recursos/modos-app";

const APPS_CON_EJECUCION_IDS = [
    "juego",
    "programa",
    "escena",
    "sala-xr",
    "mundo-avatares",
    "laboratorio",
    "imaginacion",
    "convertir",
    "poligenesis",
    "astraura-158",
    "protomolecula",
];

describe("app-catalog · ejecucion y requisitos", () => {
    it("tods las apps con ejecucion incluyen 'local' o el modo base de comoAbrir", () => {
        const appsConEjecucion = APP_CATALOG.filter(
            (a) => a.ejecucion !== undefined
        );

        expect(appsConEjecucion.length).toBeGreaterThanOrEqual(8);

        appsConEjecucion.forEach((app) => {
            expect(app.id).not.toMatch(/^(mensajes|contactos|documentos|tabla|clima|musica|radio|camara|galeria|nexus|cafe|audiomorphic|red-mesh|senales|canales|estaciones|fundamento|network|library|nexus)$/);

            const modos = app.ejecucion!;
            const incluyeLocal = modos.includes("local");
            expect(incluyeLocal).toBe(true);
        });
    });

    it("todos los requisitos.ramMb son enteros positivos <= 65536", () => {
        APP_CATALOG.forEach((app) => {
            if (app.requisitos?.ramMb !== undefined) {
                expect(app.requisitos.ramMb).toBeGreaterThanOrEqual(1);
                expect(app.requisitos.ramMb).toBeLessThanOrEqual(65536);
                expect(Number.isInteger(app.requisitos.ramMb)).toBe(true);
            }
        });
    });

    it("los ids de apps con ejecucion son unicos", () => {
        const idsConEjecucion = APP_CATALOG
            .filter((a) => a.ejecucion !== undefined)
            .map((a) => a.id);
        const idsUnicos = new Set(idsConEjecucion);
        expect(idsUnicos.size).toBe(idsConEjecucion.length);
    });

    it("comoAbrir devuelve modo remoto para apps con ejecucion adecuada", () => {
        const neuronaMock = {
            nodoId: "neurona-test",
            cuentaId: "cuenta-1",
            medio: "wifi",
            computo: { nucleos: 8, ramLibreMb: 256, gpu: false, motores: [] },
            almacen: { prestaMb: 102400, volumenes: [] },
            apps: [],
            enlaces: { subidaKbps: 100, bajadaKbps: 100, latenciaMs: {} },
            energia: { enUso: false },
            presta: { cuenta: true, grupos: [], publico: true, topes: { cpuPct: 80, ramMb: 256, discoMb: 102400, soloCargando: false } },
            t: Date.now(),
        };

        const planMock = {
            porParte: {
                ventana: [{ destino: "neurona-remota-1", motivo: "Latencia baja" }],
                computo: [{ destino: "neurona-remota-2", motivo: "Sobrecarga local" }],
                bytes: [{ destino: "neurona-remota-3", motivo: "Volumen por bandas" }],
            },
        };

        const appJuego = getApp("juego");
        expect(appJuego).toBeDefined();
        expect(appJuego?.ejecucion).toBeDefined();
        expect(appJuego?.ejecucion).toContain("local");

        const resultadoJuego = comoAbrir({ id: "juego", ejecucion: appJuego!.ejecucion, requisitos: appJuego!.requisitos }, neuronaMock, planMock);
        expect(resultadoJuego.modo).toBe("transmitida");

        const appMensajes = getApp("messages");
        const resultadoMensajes = comoAbrir({ id: "messages", ejecucion: appMensajes?.ejecucion, requisitos: appMensajes?.requisitos }, neuronaMock, planMock);
        expect(resultadoMensajes.modo).toBe("local", "messages no tiene ejecucion definida y usa local por defecto");
    });
});