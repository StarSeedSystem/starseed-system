import { describe, expect, it } from "vitest";

import {
    clasificarProveedor,
    proveedoresDisponibles,
    PROVEEDORES_CATALOGO,
    type ClaveProveedor,
    type SaludProvEntrada,
    type FotoProveedorBus,
} from "../proveedores-catalogo";

const AHORA = Date.UTC(2026, 8, 24, 12, 0, 0); // 24 Sept 2026 12:00 UTC

describe("proveedores-disponibles", () => {
    it("devuelve todos los proveedores cuando no hay salud ni claves", () => {
        const resultados = proveedoresDisponibles({ salud: {}, ahora: AHORA });
        expect(resultados).toHaveLength(PROVEEDORES_CATALOGO.length);
        for (const p of resultados) {
            expect(p.estado === "sinClave" || p.estado === "porConseguir").toBe(true);
        }
    });

    it("aplica clasificación con salud del supervisor", () => {
        const salud: Record<string, SaludProvEntrada> = {
            xkiro: {
                estado: "activo",
                t: "2026-09-24 11:55:00",
                claves: {
                    claves: [
                        { var: "XKIRO_API_KEY", medio: "~/.hermes/.env", huella: "sk-xk-" },
                    ],
                    activa: "XKIRO_API_KEY",
                },
            },
            nim: {
                estado: "caido",
                t: "2026-09-24 11:50:00",
                claves: {
                    claves: [{ var: "NVIDIA_API_KEY", medio: "~/.starseed/env", huella: "nvapi-" }],
                },
            },
        };
        const resultados = proveedoresDisponibles({ salud, ahora: AHORA });
        const xkiro = resultados.find((p) => p.id === "xkiro");
        const nim = resultados.find((p) => p.id === "nim");

        expect(xkiro?.estado).toBe("activo");
        expect(xkiro?.activa).toBe("XKIRO_API_KEY");
        expect(xkiro?.claves).toHaveLength(1);

        expect(nim?.estado).toBe("enfriandose");
    });

    it("marca como 'dato antiguo' cuando la salud tiene más de 30 min", () => {
        const salud: Record<string, SaludProvEntrada> = {
            xkiro: {
                t: "2026-09-24 11:00:00",
            },
        };
        const resultados = proveedoresDisponibles({ salud, ahora: AHORA });
        const xkiro = resultados.find((p) => p.id === "xkiro");

        expect(xkiro?.datoAntiguo).toBe(true);
    });

    it("usa foto del bus cuando la salud está vieja", () => {
        const salud: Record<string, SaludProvEntrada> = {
            nim: {
                estado: "caido",
                t: "2026-09-24 11:00:00",
                claves: {
                    claves: [{ var: "NVIDIA_API_KEY", medio: "~/.starseed/env", huella: "nvapi-" }],
                },
            },
        };
        const foto: Record<string, FotoProveedorBus> = {
            nim: {
                estado: "activo",
                t: "2026-09-24 11:50:00",
            },
        };
        const resultados = proveedoresDisponibles({ salud, foto, ahora: AHORA });
        const nim = resultados.find((p) => p.id === "nim");

        expect(nim).toBeDefined();
        expect(nim?.datoAntiguo).toBe(true);
        expect(nim?.estado).toBe("activo");
    });

    it("considera 'sinCupoOk' para proveedores sin clave", () => {
        const catalogo = [
            { id: "free", nombre: "Proveedor Gratis", base: "https://free.example.com", panelClaves: "https://free.example.com/keys", docs: "https://free.example.com/docs", gratis: "Sin clave", requiereCuenta: false, variables: [] },
            { id: "paid", nombre: "Proveedor Pagado", base: "https://paid.example.com", panelClaves: "https://paid.example.com/keys", docs: "https://paid.example.com/docs", gratis: "Sin clave", requiereCuenta: true, dePago: true, variables: [] },
        ];

        const resultados = proveedoresDisponibles({ salud: {}, ahora: AHORA }, catalogo);

        expect(resultados[0].estado).toBe("sinClave");
        expect(resultados[1].estado).toBe("porConseguir");
    });

    it("clasifica sinCupo cuando hay cupo futuro", () => {
        const salud: Record<string, SaludProvEntrada> = {
            xkiro: {
                t: "2026-09-24 11:55:00",
                claves: {
                    claves: [{ var: "XKIRO_API_KEY", medio: "~/.hermes/.env", huella: "sk-xk-" }],
                    sin_cupo_hasta: "2026-09-24 13:30:00",
                },
            },
        };
        const resultados = proveedoresDisponibles({ salud, ahora: AHORA });
        const xkiro = resultados.find((p) => p.id === "xkiro");

        expect(xkiro?.estado).toBe("sinCupo");
        expect(xkiro?.sinCupoHasta).toBe("2026-09-24 13:30:00");
    });
});

describe("clasificarProveedor", () => {
    const infoBase = {
        id: "test-provider",
        nombre: "Test Provider",
        base: "https://test.example.com",
        panelClaves: "https://test.example.com/keys",
        docs: "https://test.example.com/docs",
        gratis: "100 tokens/día",
        requiereCuenta: true,
        variables: ["TEST_API_KEY"],
    };

    it("devuelve 'porConseguir' cuando no hay clave y requiereCuenta es true", () => {
        const clasificacion = clasificarProveedor(infoBase, null, [], null, AHORA);
        expect(clasificacion.estado).toBe("porConseguir");
    });

    it("devuelve 'sinClave' cuando no hay clave pero sinClaveOk es true", () => {
        const info = { ...infoBase, sinClaveOk: true };
        const clasificacion = clasificarProveedor(info, null, [], null, AHORA);
        expect(clasificacion.estado).toBe("sinClave");
    });

    it("devuelve 'activo' cuando hay clave presente", () => {
        const clave: ClaveProveedor = {
            var: "TEST_API_KEY",
            medio: "~/.hermes/.env",
            huella: "test-key-123",
            agotadaHasta: null,
        };
        const clasificacion = clasificarProveedor(infoBase, null, [clave], null, AHORA);
        expect(clasificacion.estado).toBe("activo");
    });

    it("marca como 'dato antiguo' cuando la salud tiene más de 30 minutos", () => {
        const salud: SaludProvEntrada = {
            t: "2026-09-24 11:00:00",
        };
        const clasificacion = clasificarProveedor(infoBase, salud, [], null, AHORA);
        expect(clasificacion.datoAntiguo).toBe(true);
        expect(clasificacion.edadSaludMin).toBe(60);
    });

    it("considera foto del bus más reciente que salud vieja", () => {
        const salud: SaludProvEntrada = {
            t: "2026-09-24 11:00:00",
            estado: "caido",
        };
        const foto: FotoProveedorBus = {
            estado: "activo",
            t: "2026-09-24T11:50:00Z",
        };
        const clave: ClaveProveedor = {
            var: "TEST_API_KEY",
            medio: "~/.hermes/.env",
            huella: "test-key-123",
            agotadaHasta: null,
        };
        const clasificacion = clasificarProveedor(infoBase, salud, [clave], foto, AHORA);
        expect(clasificacion.datoAntiguo).toBe(true);
        expect(clasificacion.estado).toBe("activo");
    });
});

describe("catálogo de proveedores", () => {
    it("incluir proveedores gratuitos en la rotación", () => {
        const gratuitos = PROVEEDORES_CATALOGO.filter((p) => !p.dePago);
        expect(gratuitos.length).toBeGreaterThan(0);

        expect(gratuitos.some((p) => p.id === "xkiro")).toBe(true);
        expect(gratuitos.some((p) => p.id === "nim")).toBe(true);
    });

    it("tener exactamente los proveedores esperados", () => {
        const ids = PROVEEDORES_CATALOGO.map((p) => p.id);
        expect(ids).toContain("nim");
        expect(ids).toContain("xkiro");
        expect(ids).toContain("aihubmix");
        expect(ids).toContain("claude");
        expect(ids).toContain("openai");
    });

    it("tener propiedades obligatorias en cada proveedor", () => {
        for (const p of PROVEEDORES_CATALOGO) {
            expect(p.id).toBeTruthy();
            expect(p.nombre).toBeTruthy();
            expect(p.base).toContain("http");
            expect(p.gratis).toBeTruthy();
            expect(typeof p.requiereCuenta).toBe("boolean");
        }
    });
});