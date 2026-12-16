import { describe, it, expect } from "vitest";
import { APP_CATALOG } from "../app-catalog";
import { comoAbrir } from "@/lib/recursos/modos-app";
import type { OfertaNeurona } from "@/lib/recursos/oferta";
import type { ResultadoPlanificacion } from "@/lib/recursos/bolsa";
import type { ModoEjecucion } from "../launcher-types";

const NEURONA_LOCAL_DEBIL: OfertaNeurona = {
    nodoId: "local-neurona",
    cuentaId: "test-cuenta",
    medio: "web",
    computo: { nucleos: 4, ramLibreMb: 256, gpu: false, motores: ["wasm"] },
    almacen: { prestaMb: 1024, volumenes: [] },
    apps: [],
    enlaces: { subidaKbps: 10000, bajadaKbps: 10000, latenciaMs: {} },
    energia: { bateriaPct: 100, cargando: true, enUso: false },
    presta: {
        cuenta: true,
        grupos: [],
        publico: true,
        topes: { cpuPct: 100, ramMb: 256, discoMb: 1024, soloCargando: false },
    },
    t: Date.now(),
};

const NEURONA_REMOTA_POTENTE: OfertaNeurona = {
    nodoId: "neurona-potente",
    cuentaId: "test-cuenta",
    medio: "native",
    computo: { nucleos: 32, ramLibreMb: 32768, gpu: true, vramMb: 24576, motores: ["bitnet", "cuda", "wasm"] },
    almacen: { prestaMb: 102400, volumenes: ["filee-volumen", "models-volumen"] },
    apps: [],
    enlaces: { subidaKbps: 100000, bajadaKbps: 100000, latenciaMs: { "local-neurona": 20 } },
    energia: { bateriaPct: 100, cargando: true, enUso: false },
    presta: {
        cuenta: true,
        grupos: [],
        publico: true,
        topes: { cpuPct: 100, ramMb: 32768, discoMb: 102400, soloCargando: false },
    },
    t: Date.now(),
};

const PLAN_CON_VENTANA: ResultadoPlanificacion = {
    porParte: {
        ventana: [{ destino: "neurona-potente", motivo: "GPU y RAM disponibles" }],
        computo: [{ destino: "neurona-potente", motivo: "Cálculo pesado en remoto" }],
        bytes: [{ destino: "neurona-potente", motivo: "Volumen por bandas" }],
    },
};

const PLAN_SIN_VENTANA: ResultadoPlanificacion = { porParte: {} };

describe("app-catalog: ejecución y requisitos", () => {
    it("todos los ids del catálogo son únicos", () => {
        const ids = APP_CATALOG.map((a) => a.id);
        expect(new Set(ids).size).toBe(ids.length);
    });

    it("al menos 8 apps declaran ejecucion", () => {
        const conEjecucion = APP_CATALOG.filter((a) => a.ejecucion && a.ejecucion.length > 0);
        expect(conEjecucion.length).toBeGreaterThanOrEqual(8);
    });

    it("apps con ejecucion siempre incluyen 'local' o lo que comoAbrir considere base", () => {
        const appsConEjecucion = APP_CATALOG.filter((a) => a.ejecucion && a.ejecucion.length > 0);
        for (const app of appsConEjecucion) {
            const modos = app.ejecucion as ModoEjecucion[];
            expect(modos).toContain("local");
        }
    });

    it("todos los requisitos.ramMb son enteros positivos ≤ 65536", () => {
        for (const app of APP_CATALOG) {
            if (app.requisitos?.ramMb !== undefined) {
                expect(Number.isInteger(app.requisitos.ramMb)).toBe(true);
                expect(app.requisitos.ramMb).toBeGreaterThan(0);
                expect(app.requisitos.ramMb).toBeLessThanOrEqual(65536);
            }
        }
    });

    it("comoAbrir devuelve opción remota para 'juego' con neurona local débil y plan con neurona potente", () => {
        const juego = APP_CATALOG.find((a) => a.id === "juego");
        expect(juego).toBeDefined();
        expect(juego!.ejecucion).toBeDefined();

        const resultado = comoAbrir(
            { id: "juego", ejecucion: juego!.ejecucion, requisitos: juego!.requisitos },
            NEURONA_LOCAL_DEBIL,
            PLAN_CON_VENTANA
        );
        expect(["transmitida", "ramificada", "por-bandas", "montada"]).toContain(resultado.modo);
        expect(resultado.destino).not.toBe("local-neurona");
    });

    it("comoAbrir devuelve solo 'local' para 'mensajes'", () => {
        const mensajes = APP_CATALOG.find((a) => a.id === "messages");
        expect(mensajes).toBeDefined();

        const resultado = comoAbrir(
            { id: "messages", ejecucion: mensajes!.ejecucion, requisitos: mensajes!.requisitos },
            NEURONA_REMOTA_POTENTE,
            PLAN_CON_VENTANA
        );
        expect(resultado.modo).toBe("local");
        expect(resultado.destino).toBe("neurona-potente");
    });
});