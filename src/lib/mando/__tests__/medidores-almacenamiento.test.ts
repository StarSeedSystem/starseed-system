import { describe, expect, it } from "vitest";

import {
    detalleDeMedidor,
    filasDeAlmacenamiento,
    leerAlmacenamientoNodos,
    leerNodosAlmacenamiento,
    nombreDeNodoAlmacenamiento,
} from "@/lib/mando/medidores";

describe("leerNodosAlmacenamiento", () => {
    it("lee los tres nodos con disco y ordena Mac, Maggabox, A1", () => {
        const nodos = leerNodosAlmacenamiento({
            nodos: [
                { nodoId: "a1-oracle", medio: "nube", discoLibreGb: 80 },
                { nodoId: "maggabox", medio: "linux", discoLibreGb: 120.5 },
                { nodoId: "mac-local", medio: "mac", discoLibreGb: 42 },
            ],
        });
        expect(nodos.map((n) => n.nombre)).toEqual(["Mac", "Maggabox", "A1"]);
        expect(nodos[1].discoLibreGb).toBe(120.5);
    });

    it("acepta el array directo y las variantes de nombre de la medida", () => {
        const nodos = leerNodosAlmacenamiento([
            { id: "mac-1", medio: "mac", disco_libre_gb: 10 },
            { id: "a1", medio: "nube", discoLibreGB: 20 },
        ]);
        expect(nodos.map((n) => [n.id, n.discoLibreGb])).toEqual([
            ["mac-1", 10],
            ["a1", 20],
        ]);
    });

    it("descarta lo que no trae disco medido y no inventa ceros", () => {
        const nodos = leerNodosAlmacenamiento({
            nodos: [
                { nodoId: "sin-disco", medio: "mac" },
                { nodoId: "roto", medio: "linux", discoLibreGb: "mucho" },
                { nodoId: "", medio: "mac", discoLibreGb: 3 },
                null,
                "no-es-nodo",
            ],
        });
        expect(nodos).toEqual([]);
        expect(leerNodosAlmacenamiento(null)).toEqual([]);
        expect(leerNodosAlmacenamiento({ nodos: "no-es-lista" })).toEqual([]);
    });

    it("conserva el cero medido: un disco sin espacio no es «sin dato»", () => {
        const [nodo] = leerNodosAlmacenamiento([{ nodoId: "mac-local", medio: "mac", discoLibreGb: 0 }]);
        expect(nodo.discoLibreGb).toBe(0);
    });
});

describe("nombreDeNodoAlmacenamiento", () => {
    it("traduce los ids reales y deja los desconocidos tal cual", () => {
        expect(nombreDeNodoAlmacenamiento("mac-local")).toBe("Mac");
        expect(nombreDeNodoAlmacenamiento("maggabox")).toBe("Maggabox");
        expect(nombreDeNodoAlmacenamiento("a1-oracle")).toBe("A1");
        expect(nombreDeNodoAlmacenamiento("nodo-x", "linux")).toBe("Linux");
        expect(nombreDeNodoAlmacenamiento("nodo-x", "nube")).toBe("Nube");
        expect(nombreDeNodoAlmacenamiento("nodo-x", "otro")).toBe("nodo-x");
    });
});

describe("detalleDeMedidor · almacenamiento", () => {
    it("resume los discos libres con sus nombres y ofrece el mapa de medios", () => {
        const d = detalleDeMedidor("almacenamiento", {
            almacenamiento: {
                nodos: [
                    { id: "mac-local", nombre: "Mac", medio: "mac", discoLibreGb: 42, almacen: [] },
                    { id: "maggabox", nombre: "Maggabox", medio: "linux", discoLibreGb: 120, almacen: [] },
                    { id: "a1-oracle", nombre: "A1", medio: "nube", discoLibreGb: 80, almacen: [] },
                ],
            },
        });
        expect(d.titulo).toBe("Almacenamiento");
        expect(d.resumen).toBe("Nodos con disco libre: Mac (42 GB), Maggabox (120 GB), A1 (80 GB)");
        expect(d.filas.map((f) => f.id)).toEqual(["mac-local", "maggabox", "a1-oracle"]);
        expect(d.filas[0].detalle).toEqual({ discoLibres: 42, origen: "mac", almacen: [] });
        expect(d.acciones).toEqual([
            { clase: "ir-a", texto: "Ver mapa de medios", destino: "mapa-medios", destructiva: false },
        ]);
    });

    it("avisa de medio único cuando solo un nodo declara disco", () => {
        const d = detalleDeMedidor("almacenamiento", {
            almacenamiento: {
                nodos: [{ id: "mac-local", nombre: "Mac", medio: "mac", discoLibreGb: 8, almacen: [] }],
            },
        });
        expect(d.aviso).toContain("Medio único");
        expect(d.filas[0].estado).toBe("bajo");
    });

    it("sin nodos no inventa cifras y explica de dónde saldrían", () => {
        const d = detalleDeMedidor("almacenamiento", {});
        expect(d.resumen).toBe("sin dato");
        expect(d.filas).toEqual([]);
        expect(d.vacio).toBeTruthy();
        expect(d.aviso).toBeUndefined();
    });
});

describe("filasDeAlmacenamiento", () => {
    it("marca bajo y crítico según el disco que queda", () => {
        const filas = filasDeAlmacenamiento([
            { id: "a", nombre: "A", medio: "mac", discoLibreGb: 3, almacen: [] },
            { id: "b", nombre: "B", medio: "linux", discoLibreGb: 10, almacen: [] },
            { id: "c", nombre: "C", medio: "nube", discoLibreGb: 30, almacen: [] },
        ]);
        expect(filas.map((f) => f.estado)).toEqual(["crítico", "bajo", "libre"]);
    });
});

describe("leerAlmacenamientoNodos", () => {
    it("lee el JSON del colector y devuelve nodos con discos", () => {
        const crudo = {
            nodos: [
                {
                    nodoId: "mac-local",
                    medio: "mac",
                    discoLibreGb: 10.6,
                    discoTotalGb: 228.3,
                    rol: "neurona de desarrollo",
                    discos: [
                        { rol: "principal", punto: "/", libreGb: 10.6, totalGb: 228.3, estado: "ok", montado: true },
                    ],
                },
                {
                    nodoId: "maggabox",
                    medio: "linux",
                    discoLibreGb: 397,
                    discoTotalGb: 453,
                    rol: "neurona nodo: espejo y respaldos",
                    almacen: ["/srv/starseed-almacen"],
                    discos: [
                        { rol: "principal", punto: "/", libreGb: 397, totalGb: 453, estado: "ok", montado: true },
                        { rol: "secundario", punto: "/srv/starseed-almacen", libreGb: 150, totalGb: 500, estado: "ok", montado: true, smart: "PASSED" },
                    ],
                },
            ],
        };
        const nodos = leerAlmacenamientoNodos(crudo);
        expect(nodos.length).toBe(2);
        expect(nodos[0].nombre).toBe("Mac");
        expect(nodos[1].nombre).toBe("Maggabox");
        expect(nodos[1].discos?.length).toBe(2);
        expect(nodos[1].discos?.[0].rol).toBe("principal");
        expect(nodos[1].discos?.[1].rol).toBe("secundario");
        expect(nodos[1].discos?.[1].punto).toBe("/srv/starseed-almacen");
    });

    it("devuelve array vacío si el JSON es inválido", () => {
        expect(leerAlmacenamientoNodos(null)).toEqual([]);
        expect(leerAlmacenamientoNodos({})).toEqual([]);
        expect(leerAlmacenamientoNodos({ nodos: "no-es-array" })).toEqual([]);
    });
});

describe("filasDeAlmacenamiento · Maggabox con disco interno y externo", () => {
    it("crea dos filas: interno (principal) y externo (secundario: respaldos y datos no fundamentales)", () => {
        const nodos = leerAlmacenamientoNodos({
            nodos: [
                {
                    nodoId: "maggabox",
                    medio: "linux",
                    discoLibreGb: 397,
                    discoTotalGb: 453,
                    rol: "neurona nodo: espejo y respaldos",
                    almacen: ["/srv/starseed-almacen"],
                    discos: [
                        { rol: "principal", punto: "/", libreGb: 397, totalGb: 453, estado: "ok", montado: true },
                        { rol: "secundario", punto: "/srv/starseed-almacen", libreGb: 150, totalGb: 500, estado: "ok", montado: true, smart: "PASSED" },
                    ],
                },
            ],
        });
        const filas = filasDeAlmacenamiento(nodos);
        expect(filas.length).toBe(2);
        expect(filas[0].titulo).toBe("Maggabox · interno (principal)");
        expect(filas[1].titulo).toBe("Maggabox · almacén USB (btrfs)");
        expect(filas[0].detalle?.rol).toBe("principal");
        expect(filas[1].detalle?.rol).toBe("secundario: respaldos y datos no fundamentales");
    });

    it("marca el disco externo en ámbar si no está montado y no lo usa como destino", () => {
        const nodos = leerAlmacenamientoNodos({
            nodos: [
                {
                    nodoId: "maggabox",
                    medio: "linux",
                    discoLibreGb: 397,
                    discoTotalGb: 453,
                    almacen: ["/srv/starseed-almacen"],
                    discos: [
                        { rol: "principal", punto: "/", libreGb: 397, totalGb: 453, estado: "ok", montado: true },
                        { rol: "secundario", punto: "/srv/starseed-almacen", libreGb: 0, totalGb: 500, estado: "aviso", montado: false, desde: "2026-11-20" },
                    ],
                },
            ],
        });
        const filas = filasDeAlmacenamiento(nodos);
        const externa = filas.find((f) => f.titulo === "Maggabox · almacén USB (btrfs)");
        expect(externa).toBeDefined();
        expect(externa!.estado).toBe("aviso");
        expect(externa!.porque).toContain("desconectado");
        expect(externa!.usableComoDestino).toBe(false);
    });

    it("marca el disco externo en rojo si tiene errores de E/S y no lo usa como destino", () => {
        const nodos = leerAlmacenamientoNodos({
            nodos: [
                {
                    nodoId: "maggabox",
                    medio: "linux",
                    discoLibreGb: 397,
                    discoTotalGb: 453,
                    almacen: ["/srv/starseed-almacen"],
                    discos: [
                        { rol: "principal", punto: "/", libreGb: 397, totalGb: 453, estado: "ok", montado: true },
                        { rol: "secundario", punto: "/srv/starseed-almacen", libreGb: 100, totalGb: 500, estado: "error", montado: true, errores: 5, smart: "FAILED" },
                    ],
                },
            ],
        });
        const filas = filasDeAlmacenamiento(nodos);
        const externa = filas.find((f) => f.titulo === "Maggabox · almacén USB (btrfs)");
        expect(externa).toBeDefined();
        expect(externa!.estado).toBe("error");
        expect(externa!.porque).toContain("5 errores");
        expect(externa!.porque).toContain("SMART FAILED");
        expect(externa!.usableComoDestino).toBe(false);
    });

    it("usa el disco externo como destino solo si está montado, ok y con espacio > 5 GB", () => {
        const nodos = leerAlmacenamientoNodos({
            nodos: [
                {
                    nodoId: "maggabox",
                    medio: "linux",
                    discoLibreGb: 397,
                    discoTotalGb: 453,
                    almacen: ["/srv/starseed-almacen"],
                    discos: [
                        { rol: "principal", punto: "/", libreGb: 397, totalGb: 453, estado: "ok", montado: true },
                        { rol: "secundario", punto: "/srv/starseed-almacen", libreGb: 150, totalGb: 500, estado: "ok", montado: true },
                    ],
                },
            ],
        });
        const filas = filasDeAlmacenamiento(nodos);
        const externa = filas.find((f) => f.titulo === "Maggabox · almacén USB (btrfs)");
        expect(externa!.usableComoDestino).toBe(true);

        // Con 3 GB libres (crítico) no se usa como destino
        const nodosCritico = leerAlmacenamientoNodos({
            nodos: [
                {
                    nodoId: "maggabox",
                    medio: "linux",
                    discoLibreGb: 397,
                    discoTotalGb: 453,
                    almacen: ["/srv/starseed-almacen"],
                    discos: [
                        { rol: "principal", punto: "/", libreGb: 397, totalGb: 453, estado: "ok", montado: true },
                        { rol: "secundario", punto: "/srv/starseed-almacen", libreGb: 3, totalGb: 500, estado: "ok", montado: true },
                    ],
                },
            ],
        });
        const filasCritico = filasDeAlmacenamiento(nodosCritico);
        const externaCritico = filasCritico.find((f) => f.titulo === "Maggabox · almacén USB (btrfs)");
        expect(externaCritico!.usableComoDestino).toBe(false);
        expect(externaCritico!.porque).toContain("no se usa como destino");
    });
});
