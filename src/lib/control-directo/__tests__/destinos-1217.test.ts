// @vitest-environment jsdom
/**
 * CDA1217G · Pruebas de destinos y permisos del control directo (Freefall).
 * Prueba comportamiento por la interfaz pública, solo en costuras acordadas.
 */
import { describe, it, expect } from "vitest";
import {
    type Destino,
    type NeuronaCuenta,
    type NodoPublico,
    type NodoPrivado,
    type ServidorPublico,
    type ServidorPrivado,
    type EstaNeurona,
    type PermisoFuncion,
    PERMISOS,
    permisoANivel,
    nivelConcedePermiso,
    permisosDeNivel,
    permisoEfectivo,
    type MedioControlDirecto,
    MEDIOS_CONTROL_DIRECTO,
    medioAutomatico,
    medioDisponible,
    planDeOrdenes,
    type ContextoDestinos,
    construirDestinos,
    destinosPorTipo,
    destinosDisponibles,
    destinoPorId,
    calcularPermisosDestino,
    destinoPermiteFuncion,
} from "../destinos";
import { Nivel, NIVELES, capacidadesDeNivel } from "@/lib/control-remoto/niveles";
import { planOrdenes, type ContextoMedio, type CandidatoMedio } from "@/lib/control-remoto/medio";

// ── Helpers ────────────────────────────────────────────────────────────────────────────────

const cand = (enlaceId: string, medio: CandidatoMedio["medio"], extra: Partial<CandidatoMedio> = {}): CandidatoMedio => ({
    enlaceId,
    medio,
    etiqueta: enlaceId,
    abierto: true,
    llega: true,
    rttMs: null,
    ruta: null,
    ...extra,
});

const ctxMedio = (c: CandidatoMedio[], extra: Partial<ContextoMedio> = {}): ContextoMedio => ({
    candidatos: c,
    relevoPorNodo: false,
    hayTurn: true,
    wifiDirecto: null,
    ...extra,
});

const neuronaCuenta = (overrides: Partial<NeuronaCuenta> = {}): NeuronaCuenta => ({
    id: "neurona-1",
    nombre: "Neurona de prueba",
    tipo: "neurona-cuenta",
    color: "#00f0ff",
    disponible: true,
    nivelMaximo: "controlar",
    capacidades: capacidadesDeNivel("controlar"),
    ...overrides,
});

const nodoPublico = (overrides: Partial<NodoPublico> = {}): NodoPublico => ({
    id: "nodo-publico-1",
    nombre: "Nodo público",
    tipo: "nodo-publico",
    color: "#10b981",
    disponible: true,
    soloContenedor: true,
    funciones: ["ver", "actuar"],
    ...overrides,
});

const nodoPrivado = (overrides: Partial<NodoPrivado> = {}): NodoPrivado => ({
    id: "nodo-privado-1",
    nombre: "Nodo privado",
    tipo: "nodo-privado",
    color: "#ffbf00",
    disponible: true,
    idManual: true,
    nivel: "controlar",
    ...overrides,
});

const servidorPublico = (overrides: Partial<ServidorPublico> = {}): ServidorPublico => ({
    id: "servidor-publico-1",
    nombre: "Servidor público",
    tipo: "servidor-publico",
    disponible: true,
    proveedor: "OpenRouter",
    modelo: "nemotron-3-ultra",
    ...overrides,
});

const servidorPrivado = (overrides: Partial<ServidorPrivado> = {}): ServidorPrivado => ({
    id: "servidor-privado-1",
    nombre: "Servidor privado",
    tipo: "servidor-privado",
    disponible: true,
    idManual: true,
    permisos: ["ver", "guiar"],
    ...overrides,
});

const contextoBase = (): ContextoDestinos => ({
    neuronasCuenta: [neuronaCuenta()],
    nodosPublicos: [nodoPublico()],
    nodosPrivados: [nodoPrivado()],
    servidoresPublicos: [servidorPublico()],
    servidoresPrivados: [servidorPrivado()],
});

// ── Tests ────────────────────────────────────────────────────────────────────────────────

describe("permisos por función ↔ niveles de control remoto", () => {
    it("permisoANivel mapea cada permiso al nivel correcto", () => {
        expect(permisoANivel("ver")).toBe("ver");
        expect(permisoANivel("guiar")).toBe("controlar");
        expect(permisoANivel("actuar")).toBe("controlar");
        expect(permisoANivel("terminal")).toBe("modificar");
        expect(permisoANivel("ajustes")).toBe("administrar");
    });

    it("nivelConcedePermiso: nivel mayor o igual concede el permiso", () => {
        expect(nivelConcedePermiso("administrar", "ajustes")).toBe(true);
        expect(nivelConcedePermiso("modificar", "terminal")).toBe(true);
        expect(nivelConcedePermiso("controlar", "actuar")).toBe(true);
        expect(nivelConcedePermiso("controlar", "guiar")).toBe(true);
        expect(nivelConcedePermiso("ver", "ver")).toBe(true);
        // Nivel menor NO concede
        expect(nivelConcedePermiso("ver", "actuar")).toBe(false);
        expect(nivelConcedePermiso("controlar", "terminal")).toBe(false);
        expect(nivelConcedePermiso("modificar", "ajustes")).toBe(false);
    });

    it("permisosDeNivel devuelve el subconjunto correcto", () => {
        expect(permisosDeNivel("ver")).toEqual(["ver"]);
        expect(permisosDeNivel("controlar")).toEqual(["ver", "guiar", "actuar"]);
        expect(permisosDeNivel("modificar")).toEqual(["ver", "guiar", "actuar", "terminal"]);
        expect(permisosDeNivel("administrar")).toEqual(["ver", "guiar", "actuar", "terminal", "ajustes"]);
    });

    it("permisoEfectivo devuelve el menor de los dos", () => {
        expect(permisoEfectivo("ajustes", "actuar")).toBe("actuar");
        expect(permisoEfectivo("actuar", "ajustes")).toBe("actuar");
        expect(permisoEfectivo("terminal", "ver")).toBe("ver");
        expect(permisoEfectivo("ver", "terminal")).toBe("ver");
    });
});

describe("medios de control directo (misma lógica multiantena)", () => {
    it("MEDIOS_CONTROL_DIRECTO incluye las seis opciones", () => {
        expect(MEDIOS_CONTROL_DIRECTO).toEqual(["auto", "bluetooth", "wifi-directo", "wifi-router", "malla", "nodos"]);
    });

    const links = [
        cand("ble:1", "bluetooth", { rttMs: 80 }),
        cand("nativo:10.0.0.5", "local", { rttMs: 5 }),
        cand("cuenta:z", "p2p-internet", { ruta: "internet-directo", rttMs: 30 }),
    ];

    it("medioAutomatico elige el primero disponible en orden de preferencia", () => {
        expect(medioAutomatico(ctxMedio(links))).toBe("bluetooth"); // bluetooth está disponible
        expect(medioAutomatico(ctxMedio(links.filter((l) => l.medio !== "bluetooth")))).toBe("wifi-directo");
        expect(medioAutomatico(ctxMedio(links.filter((l) => l.medio !== "bluetooth" && l.medio !== "local")))).toBe("malla");
        expect(medioAutomatico(ctxMedio([]))).toBe("auto");
    });

    it("medioDisponible verifica si hay enlaces para ese medio", () => {
        expect(medioDisponible("bluetooth", ctxMedio(links))).toBe(true);
        expect(medioDisponible("wifi-directo", ctxMedio(links))).toBe(true);
        expect(medioDisponible("wifi-router", ctxMedio(links))).toBe(true);
        expect(medioDisponible("malla", ctxMedio(links))).toBe(true);
        expect(medioDisponible("nodos", ctxMedio(links))).toBe(false); // sin relevoPorNodo
        expect(medioDisponible("nodos", ctxMedio(links, { relevoPorNodo: true }))).toBe(true);
        expect(medioDisponible("auto", ctxMedio([]))).toBe(true);
    });

    it("planDeOrdenes delega a planOrdenes del control remoto", () => {
        const plan = planDeOrdenes("bluetooth", ctxMedio(links));
        expect(plan.automatico).toBe(false);
        expect(plan.pasos.map((p) => p.enlaceId)).toEqual(["ble:1"]);
        expect(plan.porNodo).toBe(false);

        const planMalla = planDeOrdenes("malla", ctxMedio(links));
        expect(planMalla.pasos.length).toBe(3);
    });
});

describe("construcción de la lista de destinos", () => {
    it("construirDestinos pone 'esta-neurona' primero con nivel administrar", () => {
        const destinos = construirDestinos(contextoBase());
        expect(destinos[0].tipo).toBe("esta-neurona");
        expect(destinos[0].id).toBe("esta-neurona");
        expect(destinos[0].nivelMaximo).toBe("administrar");
        expect(destinos[0].disponible).toBe(true);
    });

    it("incluye todos los tipos de destino en orden", () => {
        const destinos = construirDestinos(contextoBase());
        const tipos = destinos.map((d) => d.tipo);
        expect(tipos).toEqual([
            "esta-neurona",
            "neurona-cuenta",
            "nodo-publico",
            "nodo-privado",
            "servidor-publico",
            "servidor-privado",
        ]);
    });

    it("neurona-cuenta lleva su nivelMaximo y capacidades", () => {
        const destinos = construirDestinos(contextoBase());
        const n = destinos.find((d) => d.tipo === "neurona-cuenta") as NeuronaCuenta;
        expect(n.nivelMaximo).toBe("controlar");
        expect(n.capacidades).toEqual(capacidadesDeNivel("controlar"));
    });

    it("nodo-publico tiene soloContenedor: true y sus funciones", () => {
        const destinos = construirDestinos(contextoBase());
        const n = destinos.find((d) => d.tipo === "nodo-publico") as NodoPublico;
        expect(n.soloContenedor).toBe(true);
        expect(n.funciones).toEqual(["ver", "actuar"]);
    });

    it("nodo-privado tiene idManual: true y su nivel", () => {
        const destinos = construirDestinos(contextoBase());
        const n = destinos.find((d) => d.tipo === "nodo-privado") as NodoPrivado;
        expect(n.idManual).toBe(true);
        expect(n.nivel).toBe("controlar");
    });

    it("servidor-publico lleva proveedor y modelo", () => {
        const destinos = construirDestinos(contextoBase());
        const s = destinos.find((d) => d.tipo === "servidor-publico") as ServidorPublico;
        expect(s.proveedor).toBe("OpenRouter");
        expect(s.modelo).toBe("nemotron-3-ultra");
    });

    it("servidor-privado tiene idManual: true y sus permisos", () => {
        const destinos = construirDestinos(contextoBase());
        const s = destinos.find((d) => d.tipo === "servidor-privado") as ServidorPrivado;
        expect(s.idManual).toBe(true);
        expect(s.permisos).toEqual(["ver", "guiar"]);
    });

    it("respeta disponible=false y motivoNo", () => {
        const ctx = contextoBase();
        ctx.neuronasCuenta[0] = neuronaCuenta({ disponible: false, motivoNo: "Offline" });
        const destinos = construirDestinos(ctx);
        const n = destinos.find((d) => d.tipo === "neurona-cuenta")!;
        expect(n.disponible).toBe(false);
        expect(n.motivoNo).toBe("Offline");
    });
});

describe("filtros y búsqueda de destinos", () => {
    const destinos = construirDestinos(contextoBase());

    it("destinosPorTipo filtra correctamente", () => {
        expect(destinosPorTipo(destinos, "neurona-cuenta").length).toBe(1);
        expect(destinosPorTipo(destinos, "nodo-publico").length).toBe(1);
        expect(destinosPorTipo(destinos, "esta-neurona").length).toBe(1);
    });

    it("destinosDisponibles solo devuelve los disponibles", () => {
        const ctx = contextoBase();
        ctx.nodosPublicos[0] = nodoPublico({ disponible: false });
        const d = construirDestinos(ctx);
        expect(destinosDisponibles(d).length).toBe(5); // 6 total - 1 no disponible
    });

    it("destinoPorId encuentra el correcto", () => {
        expect(destinoPorId(destinos, "esta-neurona")?.tipo).toBe("esta-neurona");
        expect(destinoPorId(destinos, "neurona-1")?.tipo).toBe("neurona-cuenta");
        expect(destinoPorId(destinos, "no-existe")).toBeUndefined();
    });
});

describe("permisos efectivos sobre un destino", () => {
    const destinos = construirDestinos(contextoBase());
    const neurona = destinoPorId(destinos, "neurona-1")!;
    const nodoPub = destinoPorId(destinos, "nodo-publico-1")!;
    const nodoPriv = destinoPorId(destinos, "nodo-privado-1")!;
    const servPub = destinoPorId(destinos, "servidor-publico-1")!;
    const servPriv = destinoPorId(destinos, "servidor-privado-1")!;
    const esta = destinoPorId(destinos, "esta-neurona")!;

    it("esta-neurona: máximo 'ajustes', efectivo = concedido", () => {
        const p = calcularPermisosDestino(esta, "actuar");
        expect(p.maximo).toBe("ajustes");
        expect(p.efectivo).toBe("actuar");
        expect(p.funcionesPermitidas).toEqual(["ver", "guiar", "actuar"]);
    });

    it("neurona-cuenta: máximo según nivelMaximo", () => {
        const p = calcularPermisosDestino(neurona, "ajustes"); // pedimos ajustes pero nivelMaximo=controlar
        expect(p.maximo).toBe("actuar"); // permisoANivel("controlar") = "actuar"
        expect(p.efectivo).toBe("actuar"); // el menor
        expect(p.funcionesPermitidas).toEqual(["ver", "guiar", "actuar"]);
    });

    it("nodo-publico: máximo según funciones que presta (solo contenedor)", () => {
        const p = calcularPermisosDestino(nodoPub, "ajustes");
        expect(p.maximo).toBe("actuar"); // último de ["ver", "actuar"]
        expect(p.efectivo).toBe("actuar");
    });

    it("nodo-publico sin funciones más allá de 'ver' limita a 'ver'", () => {
        const nodoSoloVer = nodoPublico({ funciones: ["ver"] });
        const p = calcularPermisosDestino(nodoSoloVer, "actuar");
        expect(p.maximo).toBe("ver");
        expect(p.efectivo).toBe("ver");
    });

    it("nodo-privado: máximo según su nivel", () => {
        const p = calcularPermisosDestino(nodoPriv, "ajustes");
        expect(p.maximo).toBe("actuar"); // permisoANivel("controlar")
        expect(p.efectivo).toBe("actuar");
    });

    it("servidor-publico: máximo siempre 'ver' (solo modelos)", () => {
        const p = calcularPermisosDestino(servPub, "actuar");
        expect(p.maximo).toBe("ver");
        expect(p.efectivo).toBe("ver");
    });

    it("servidor-privado: máximo según sus permisos", () => {
        const p = calcularPermisosDestino(servPriv, "actuar");
        expect(p.maximo).toBe("guiar"); // último de ["ver", "guiar"]
        expect(p.efectivo).toBe("guiar");
    });

    it("destinoPermiteFuncion verifica función concreta", () => {
        expect(destinoPermiteFuncion(neurona, "actuar", "actuar")).toBe(true);
        expect(destinoPermiteFuncion(neurona, "actuar", "terminal")).toBe(false);
        expect(destinoPermiteFuncion(servPub, "ver", "ver")).toBe(true);
        expect(destinoPermiteFuncion(servPub, "ver", "actuar")).toBe(false);
        expect(destinoPermiteFuncion(esta, "ajustes", "ajustes")).toBe(true);
    });
});

describe("reglas de arquitectura §7 y §161-163", () => {
    it("nodo público solo presta en contenedor aislado (soloContenedor: true)", () => {
        const destinos = construirDestinos(contextoBase());
        const nodo = destinos.find((d) => d.tipo === "nodo-publico") as NodoPublico;
        expect(nodo.soloContenedor).toBe(true);
    });

    it("servidor público no permite control de equipo (máximo 'ver')", () => {
        const destinos = construirDestinos(contextoBase());
        const serv = destinos.find((d) => d.tipo === "servidor-publico") as ServidorPublico;
        const p = calcularPermisosDestino(serv, "ajustes");
        expect(p.maximo).toBe("ver");
    });

    it("nunca se escriben IDs salvo en privados (idManual: true)", () => {
        const destinos = construirDestinos(contextoBase());
        for (const d of destinos) {
            if (d.tipo === "nodo-privado" || d.tipo === "servidor-privado") {
                expect((d as NodoPrivado | ServidorPrivado).idManual).toBe(true);
            } else {
                // Públicos y de la cuenta vienen de listas, no se escriben a mano
                expect("idManual" in d).toBe(false);
            }
        }
    });
});