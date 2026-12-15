import { describe, it, expect } from "vitest";
import { APP_CATALOG, getApp } from "../app-catalog";
import type { StarseedApp, ModoEjecucion } from "../launcher-types";
import { comoAbrir } from "@/lib/recursos/modos-app";

describe("App Catalog - Ejecucion y Requisitos", () => {
    describe("Apps con ejecucion remota", () => {
        it("debe tener al menos 8 apps con ejecucion definido", () => {
            const appsConEjecucion = APP_CATALOG.filter(
                (app) => app.ejecucion !== undefined
            );
            expect(appsConEjecucion.length).toBeGreaterThanOrEqual(8);
        });

        it("debe incluir siempre 'local' o el modo base de comoAbrir", () => {
            const appsConEjecucion = APP_CATALOG.filter(
                (app) => app.ejecucion !== undefined
            );
            for (const app of appsConEjecucion) {
                const modos = app.ejecucion!;
                expect(modos).toContain("local");
            }
        });

        it("los ids deben ser únicos", () => {
            const ids = APP_CATALOG.map((a) => a.id);
            const idsUnicos = new Set(ids);
            expect(idsUnicos.size).toBe(ids.length);
        });

        it("los requisitos.ramMb deben ser enteros positivos <= 65536", () => {
            for (const app of APP_CATALOG) {
                if (app.requisitos?.ramMb !== undefined) {
                    expect(app.requisitos.ramMb).toBeGreaterThanOrEqual(1);
                    expect(app.requisitos.ramMb).toBeLessThanOrEqual(65536);
                    expect(Number.isInteger(app.requisitos.ramMb)).toBe(true);
                }
            }
        });
    });

    describe("Tipos de apps con ejecucion remota", () => {
        const appsPesadas: string[] = [
            "juego",
            "programa",
            "escena",
            "sala-xr",
            "mundo-avatares",
            "laboratorio",
            "imaginacion",
            "poligenesis",
            "astraura-158",
            "convertir",
        ];

        it.each(appsPesadas)(
            "la app '%s' debe tener ejecucion con modos remotos",
            (id) => {
                const app = getApp(id);
                expect(app).toBeDefined();
                if (app) {
                    const modosRemotos: ModoEjecucion[] = [
                        "por-bandas",
                        "montada",
                        "transmitida",
                        "ramificada",
                    ];
                    const tieneRemoto = app.ejecucion?.some((m) =>
                        modosRemotos.includes(m)
                    );
                    expect(tieneRemoto).toBe(true);
                }
            },
        );
    });

    describe("funcion comoAbrir", () => {
        it("debe devolver un modo remoto para 'juego' cuando hay ventana disponible", () => {
            const app = getApp("juego");
            expect(app).toBeDefined();
            if (app) {
                const resultado = comoAbrir(
                    {
                        id: app.id,
                        ejecucion: app.ejecucion,
                        requisitos: app.requisitos,
                    },
                    {
                        nodoId: "neurona-local",
                        cuentaId: "cuenta-test",
                        medio: "local",
                        computo: {
                            nucleos: 4,
                            ramLibreMb: 64,
                            gpu: true,
                            motores: [],
                        },
                        almacen: { prestaMb: 1024, volumenes: [] },
                        apps: [],
                        enlaces: { subidaKbps: 100, bajadaKbps: 1000 },
                        energia: { enUso: false, bateriaPct: 80 },
                        presta: {
                            cuenta: true,
                            grupos: [],
                            publico: false,
                            topes: { cpuPct: 50, ramMb: 64, discoMb: 1024, soloCargando: false },
                        },
                        t: Date.now(),
                    },
                    {
                        porParte: {
                            ventana: [
                                {
                                    destino: "neurona-remota-1",
                                    motivo:
                                        "La app llega por WebRTC a la neurona remota.",
                                },
                            ],
                        },
                    },
                );
                expect(
                    ["por-bandas", "transmitida", "ramificada"].includes(
                        resultado.modo,
                    ),
                ).toBe(true);
            }
        });

        it('debe devolver solo "local" para "mensajes"', () => {
            const app = getApp("messages");
            expect(app).toBeDefined();
            if (app) {
                const resultado = comoAbrir(
                    {
                        id: app.id,
                        ejecucion: app.ejecucion,
                        requisitos: app.requisitos,
                    },
                    {
                        nodoId: "neurona-local",
                        cuentaId: "cuenta-test",
                        medio: "local",
                        computo: {
                            nucleos: 4,
                            ramLibreMb: 8192,
                            gpu: true,
                            motores: [],
                        },
                        almacen: { prestaMb: 1024, volumenes: [] },
                        apps: [],
                        enlaces: { subidaKbps: 100, bajadaKbps: 1000 },
                        energia: { enUso: false, bateriaPct: 80 },
                        presta: {
                            cuenta: true,
                            grupos: [],
                            publico: false,
                            topes: { cpuPct: 50, ramMb: 8192, discoMb: 1024, soloCargando: false },
                        },
                        t: Date.now(),
                    },
                    { porParte: {} },
                );
                expect(resultado.modo).toBe("local");
            }
        });
    });

    describe("Apps ligeras sin cambios", () => {
        const appsLigero = [
            "messages",
            "contactos",
            "documentos",
            "tabla",
            "dashboard-compartido",
            "clima",
            "musica",
            "radio",
            "camara",
            "galeria",
            "bots-astral",
            "enjambre",
            "red-mesh",
            "network",
            "library",
            "agent",
            "voces",
            "mando",
            "senales",
            "canales",
            "estaciones",
            "fundamento",
            "nexus",
            "cafe",
            "audiomorphic",
            "omnifrecuencias",
            "protomolecula",
        ];

        it.each(appsLigero)(
            "la app '%s' debe tener ejecucion = ['local'] o indefinido",
            (id) => {
                const app = getApp(id);
                expect(app).toBeDefined();
                if (app) {
                    expect(
                        app.ejecucion === undefined ||
                            (app.ejecucion.length === 1 &&
                                app.ejecucion[0] === "local"),
                    ).toBe(true);
                }
            },
        );
    });
});