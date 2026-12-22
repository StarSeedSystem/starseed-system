// @vitest-environment node
/** REP1222A · reparto de modelos entre procesadores, almacenes y nodos (architecture/reparto-modelos-malla-1222.md). */
import { describe, expect, it } from "vitest";

import { catalogoRecursos } from "../catalogo";
import { modeloDeNombre } from "../deteccion";
import {
    ambitoDe, capasLigeras, memoriaPrestable, nodosDeInventario, planConjunto, planificarReparto, sugerirPorEntidad,
    type EntidadIA, type NodoReparto,
} from "../reparto";
import type { InventarioRecursos, MedioAlmacen, Procesador, RequisitosModelo } from "../tipos";

const cpu = (id: string, extra: Partial<Procesador> = {}): Procesador => ({
    id: `${id}:cpu`, tipo: "cpu", nombre: `CPU ${id}`, neuronaId: id, via: "local", disponible: true, so: "Linux", arquitectura: "x86_64",
    aceleradores: ["avx2"], nucleos: 8, ramGb: 16, fuente: "detectado", ...extra,
} as Procesador);
const disco = (id: string, libreGb: number, lecturaMBs = 500): MedioAlmacen => ({
    id: `${id}:interno`, tipo: "neurona-local", etiqueta: "Disco", neuronaId: id, libreGb, totalGb: 500, lecturaMBs, tipoDisco: "ssd",
    via: "local", persistente: true, privado: true, disponible: true, fuente: "detectado",
} as MedioAlmacen);
const nodo = (id: string, memoriaGb: number, extra: Partial<NodoReparto> = {}): NodoReparto => ({
    id, nombre: id, esEsta: false, propio: true, publico: false, grupos: [], memoriaGb, vramGb: 0, memoriaEstimada: false, cpu: cpu(id),
    almacenes: [disco(id, 200)], via: "malla-local", latenciaMs: 5, modelos: [], puedeRepartir: true, puedeMagnitude: true, ...extra,
});
const modelo = (id: string, gb: number, extra: Partial<RequisitosModelo> = {}): RequisitosModelo => ({
    id, nombre: id, familia: id, capacidades: ["texto"], bits: 4, formato: "gguf", runtime: "llama-cpp", parametrosB: gb * 1.7, disco: { gb, verificado: true },
    ramMinGb: gb, almacenamiento: { modo: "mmap", soloLocal: true }, medios: ["nativo"], licencia: "MIT", upstream: "https://x.test/m", estado: "recomendado", origen: "biblioteca", ...extra,
});
const PRIVADA = { ambito: "privada" as const };

describe("planificarReparto", () => {
    it("si cabe en un nodo no lo parte, aunque haya más", () => {
        const p = planificarReparto(modelo("m", 4), [nodo("a", 6), nodo("b", 6)], PRIVADA);
        expect(p.modo).toBe("entero");
        expect(p.partes).toHaveLength(1);
        expect(p.partes[0].fraccion).toBe(1);
    });

    it("si no cabe en ninguno lo reparte entre los menos nodos propios posibles y las partes suman el modelo", () => {
        const m = modelo("m", 8);
        const p = planificarReparto(m, [nodo("a", 6), nodo("b", 6), nodo("c", 3)], PRIVADA);
        expect(p.modo).toBe("repartido");
        expect(p.partes.map((x) => x.nodoId)).toEqual(["a", "b"]);
        expect(p.partes[0].papel).toBe("principal");
        expect(p.partes.reduce((s, x) => s + x.gb, 0)).toBeCloseTo(8, 1);
        // Nadie recibe más de lo que presta, con la caché incluida.
        for (const x of p.partes) expect(x.gb * 1.1 + 0.4).toBeLessThanOrEqual(6.05);
    });

    it("el principal es quien tiene disco para el archivo", () => {
        const p = planificarReparto(modelo("m", 8), [nodo("a", 7, { almacenes: [disco("a", 2)] }), nodo("b", 6)], PRIVADA);
        expect(p.modo).toBe("repartido");
        expect(p.partes[0].nodoId).toBe("b");
        expect(p.almacenId).toBe("b:interno");
    });

    it("nunca manda trozos a un nodo público, de grupo, sin motor o que solo llega por antena", () => {
        const m = modelo("m", 8);
        const ajeno = nodo("x", 6, { propio: false, publico: true, grupos: ["g"] });
        for (const ambito of ["privada", "compartida", "publica"] as const) {
            expect(planificarReparto(m, [nodo("a", 6), ajeno], { ambito, grupoId: "g" }).modo).toBe("ninguno");
        }
        expect(planificarReparto(m, [nodo("a", 6), nodo("tel", 6, { puedeRepartir: false })], PRIVADA).modo).toBe("ninguno");
        expect(planificarReparto(m, [nodo("a", 6), nodo("lora", 6, { via: "antena", latenciaMs: 1500 })], PRIVADA).modo).toBe("ninguno");
    });

    it("una solicitud entera sí puede ir a un nodo público, solo si es pública", () => {
        const m = modelo("m", 4);
        const publico = nodo("x", 8, { propio: false, publico: true });
        expect(planificarReparto(m, [publico], { ambito: "publica" }).modo).toBe("entero");
        const p = planificarReparto(m, [publico], PRIVADA);
        expect(p.modo).toBe("ninguno");
        expect(p.descartados[0].motivo).toMatch(/no es tuyo/);
    });

    it("un modelo de expertos que no cabe usa la memoria y el SSD de un nodo con Magnitude", () => {
        const moe = modelo("moe", 22, { parametrosB: 35, activosB: 3 });
        const rapido = nodo("a", 10, { almacenes: [disco("a", 200, 3000)] });
        const p = planificarReparto(moe, [rapido], PRIVADA);
        expect(p).toMatchObject({ modo: "expertos-disco", motor: "magnitude" });
        expect(planificarReparto(moe, [nodo("a", 10, { almacenes: [disco("a", 200, 120)] })], PRIVADA).modo).toBe("ninguno");
        expect(planificarReparto(moe, [{ ...rapido, puedeMagnitude: false }], PRIVADA).modo).toBe("ninguno");
        // Un modelo denso leería todo el disco en cada palabra: no se propone.
        expect(planificarReparto(modelo("denso", 22), [rapido], PRIVADA).modo).toBe("ninguno");
    });

    it("la latencia cuenta: con idas y vueltas largas rechaza el reparto", () => {
        const lejos = nodo("b", 6, { via: "red-starseed", latenciaMs: 1200 });
        expect(planificarReparto(modelo("m", 8), [nodo("a", 6), lejos], PRIVADA).modo).toBe("ninguno");
    });

    it("sin tamaño conocido pregunta en vez de asumir, y respeta la memoria reservada", () => {
        const m = modelo("m", 4, { disco: { gb: null, verificado: false } });
        expect(planificarReparto(m, [nodo("a", 9)], PRIVADA).motivo).toMatch(/confirma su tamaño/);
        expect(planificarReparto(m, [nodo("a", 9)], { ...PRIVADA, tamanoGb: 4 }).modo).toBe("entero");
        expect(planificarReparto(modelo("m", 4), [nodo("a", 6)], { ...PRIVADA, reservado: { a: 4 } }).modo).toBe("ninguno");
    });
});

describe("nodosDeInventario", () => {
    const inv: InventarioRecursos = {
        generado: "2026-12-22T00:00:00Z", estaNeuronaId: "mac",
        neuronas: [
            { id: "mac", nombre: "Mac", online: true, esEsta: true, vias: ["local"], almacenes: [disco("mac", 7)], procesadores: [cpu("mac", { so: "macOS 26.3", arquitectura: "arm64", ramGb: 8, ramLibreGb: 2 })] },
            { id: "tel", nombre: "Teléfono", online: true, esEsta: false, vias: ["malla-local"], almacenes: [], procesadores: [cpu("tel", { so: "Android 16", arquitectura: "arm64", ramGb: 8 })] },
            { id: "off", nombre: "Apagada", online: false, esEsta: false, vias: ["red-starseed"], almacenes: [], procesadores: [cpu("off")] },
        ],
        almacenesSueltos: [], procesadoresSueltos: [cpu("pub", { propio: false, prestable: true, neuronaId: "pub" } as Partial<Procesador>)],
        modelosInstalados: [{ modeloId: "bonsai", procesadorId: "mac:cpu" }], avisos: [],
    };
    it("deja fuera los apagados, resta el margen y sabe qué motor admite cada uno", () => {
        const n = nodosDeInventario(inv);
        expect(n.map((x) => x.id)).toEqual(["mac", "tel", "pub"]);
        expect(n[0]).toMatchObject({ memoriaGb: memoriaPrestable(2), memoriaEstimada: false, puedeMagnitude: true, puedeRepartir: true, modelos: ["bonsai"] });
        expect(n[1]).toMatchObject({ puedeMagnitude: false, puedeRepartir: false, memoriaEstimada: true });
        expect(n[2]).toMatchObject({ propio: false, publico: true });
    });
    it("el ámbito sale del alcance", () => {
        expect(ambitoDe({ tipo: "perfil", visibilidad: "privada" })).toBe("privada");
        expect(ambitoDe({ tipo: "grupo", visibilidad: "privada" })).toBe("compartida");
        expect(ambitoDe({ tipo: "perfil", visibilidad: "publica" })).toBe("publica");
    });
});

describe("planConjunto", () => {
    it("combina solo lo instalado, de familias distintas, y el más capaz une", () => {
        const cat = [modelo("grande", 4, { familia: "q" }), modelo("gemelo", 3, { familia: "q" }), modelo("chico", 1, { familia: "g" }), modelo("sin", 2, { familia: "z" })];
        const nodos = [nodo("a", 6, { modelos: ["grande", "gemelo"] }), nodo("b", 6, { modelos: ["chico"] })];
        const p = planConjunto(cat, nodos, PRIVADA)!;
        expect(p.miembros.map((m) => m.modeloId)).toEqual(["grande", "chico"]);
        expect(p.sintetizador).toBe("grande");
        expect(planConjunto(cat, [nodos[0]], PRIVADA)).toBeNull();
    });
});

describe("sugerirPorEntidad", () => {
    const E = (id: string, papel: EntidadIA["papel"], ambito: EntidadIA["ambito"] = "privada"): EntidadIA => ({ id, nombre: id, papel, ambito });

    it("con el catálogo real, comparte modelo y nunca promete más memoria de la que hay", () => {
        const nodos = [nodo("a", 4.5, { esEsta: true, via: "local", latenciaMs: 0 }), nodo("b", 1.2)];
        const s = sugerirPorEntidad([E("astraura", "astraura"), E("b1", "bot"), E("a1", "agente"), E("a2", "agente")], catalogoRecursos(), nodos);
        expect(s.every((x) => x.modelo)).toBe(true);
        const usado: Record<string, number> = {};
        for (const x of s) if (!x.compartido) for (const p of x.plan.partes) usado[p.nodoId] = (usado[p.nodoId] ?? 0) + p.gb * 1.1 + 0.4;
        for (const n of nodos) expect(usado[n.id] ?? 0).toBeLessThanOrEqual(n.memoriaGb + 0.05);
        expect(s.some((x) => x.compartido)).toBe(true);
    });

    it("lo cargado en un nodo público no se reutiliza para lo privado", () => {
        const nodos = [nodo("x", 8, { propio: false, publico: true })];
        const s = sugerirPorEntidad([E("pub", "astraura", "publica"), E("priv", "agente")], [modelo("m", 1)], nodos);
        expect(s[0].modelo?.id).toBe("m");
        expect(s[1].modelo).toBeNull();
        expect(s[1].plan.motivo).toMatch(/fuentes gratuitas/);
    });
});

describe("modeloDeNombre", () => {
    it("reconoce los nombres de los servidores y no confunde 1-bit con ternario", () => {
        expect(modeloDeNombre("hf.co/prism-ml/Ternary-Bonsai-8B-gguf:Q2_0")).toBe("ternary-bonsai-8b");
        expect(modeloDeNombre("Bonsai-27B-Q1_0.gguf")).toBe("bonsai-1bit-27b");
        expect(modeloDeNombre("qwen3.5:4b")).toBe("qwen3.5-4b-q4");
        expect(modeloDeNombre("qwen2.5:0.5b")).toBeNull();
        const ids = new Set(catalogoRecursos().map((m) => m.id));
        for (const n of ["ternary-bonsai-2.5-27b", "ternary-bonsai-2-9b", "gemma-4-12b", "qwen3.6-35b"]) expect(ids.has(modeloDeNombre(n)!)).toBe(true);
    });
});

describe("capasLigeras", () => {
    const capas = (gb: number, modelos: string[] = []) => capasLigeras(nodo("x", gb, { modelos }), catalogoRecursos()).map((c) => `${c.capa}:${c.modelo.id}`);
    it("da más capas y mayores cuanta más memoria presta el nodo", () => {
        expect(capas(0.1)).toEqual([]);
        expect(capas(8)).toEqual([expect.stringMatching(/^reflejo:needle/), "palabra:ternary-bonsai-4b", "razon:ternary-bonsai-8b"]);
        expect(capas(2).length).toBeLessThan(3);
    });
    it("prefiere lo que ya está instalado", () => expect(capas(8, ["bitnet-b1.58-2b-4t"])).toContain("razon:bitnet-b1.58-2b-4t"));
});
