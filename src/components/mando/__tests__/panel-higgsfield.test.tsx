import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import {
    calcularPorcentaje,
    estadoPresupuesto,
    formatearCreditos,
    resumirPanelHiggsfield,
    type CrudoHiggsfield,
    type PanelHiggsfieldDatos,
} from "@/lib/mando/acciones-alex";
import { PanelHiggsfield } from "../panel-higgsfield";

const fetchOriginal = globalThis.fetch;
const pedidos: Array<{ url: string; metodo?: string; cuerpo?: Record<string, unknown> }> = [];

afterEach(() => {
    cleanup();
    globalThis.fetch = fetchOriginal;
    pedidos.length = 0;
});

const crudo: CrudoHiggsfield = {
    cuenta: { plan: "Plus", creditos_mes: 1000, creditos: 800, saldo: 999 },
    proyectos: {
        proyectos: {
            alpha: {
                nombre: "Proyecto Alpha",
                color: "cyan",
                emoji: "🎬",
                descripcion: "Fase Semilla",
                carpetas: ["00 Guion", "01 Storyboard"],
                estado: "activo",
            },
        },
    },
    propuestas: {
        propuestas: [
            {
                id: "p2",
                proyecto: "Proyecto Alpha",
                pieza: "plano_semilla",
                modelo: "magi_2",
                prompt: "semilla de luz",
                creditos_estimados: 12.5,
                fotograma_blender: "/Users/alguien/bocetos/alpha_inicio.png",
                fecha: "2026-11-20",
            },
            {
                id: "p1",
                proyecto: "Proyecto Alpha",
                pieza: "plano_semilla",
                modelo: "magi_2",
                prompt: "semilla de luz",
                creditos_estimados: 12.5,
                fecha: "2026-11-18",
            },
            {
                id: "p3",
                proyecto: "Proyecto Beta",
                pieza: "plano_fruto",
                modelo: "seedance_2_0_mini",
                prompt: "fruto dorado",
                creditos_estimados: 5,
                fecha: "2026-11-19",
            },
            {
                id: "p4",
                proyecto: "Proyecto Alpha",
                pieza: "plano_aprobado",
                modelo: "magi_2",
                prompt: "ya aprobado",
                creditos_estimados: 12.5,
                fecha: "2026-11-17",
            },
        ],
    },
    aprobaciones: { p4: { estado: "aprobada", por: "Maggasukha" } },
    presupuestos: { proyectos: { "Proyecto Alpha": { creditos: 500 }, "Proyecto Beta": 300 } },
    gastos: [
        { proyecto: "Proyecto Alpha", creditos: 100, cuando: "2026-11-10T10:00:00Z" },
        { proyecto: "Proyecto Beta", creditos: 50, cuando: "2026-11-20T10:00:00Z" },
        { proyecto: "Proyecto Alpha", creditos: 999, cuando: "2026-10-31T10:00:00Z" },
    ],
    catalogo: {
        costos_estimar: {
            video_5s_1080p_audio: { modelo: "magi_2", costo: 12.5, costo_por_segundo: 2.5 },
        },
    },
    paquetes: {
        alpha: {
            proyecto: "Proyecto Alpha",
            etapas: {
                "0": { nombre: "Idea", estado: "aprobado" },
                "1": { nombre: "Guion profesional", estado: "en revisión" },
            },
        },
    },
};

const datosFalsos: PanelHiggsfieldDatos = resumirPanelHiggsfield(crudo, new Date("2026-11-29T12:00:00Z"));

function servir(datos: PanelHiggsfieldDatos = datosFalsos) {
    globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
        let cuerpo: Record<string, unknown> | undefined;
        if (init?.body) {
            try {
                cuerpo = JSON.parse(String(init.body)) as Record<string, unknown>;
            } catch {
                cuerpo = undefined;
            }
        }
        pedidos.push({ url: String(url), metodo: init?.method, cuerpo });
        if (init?.method === "POST") {
            return new Response(JSON.stringify({ ok: true, por: "Maggasukha (MetaGenesis)" }), { status: 200 });
        }
        return new Response(JSON.stringify(datos), { status: 200 });
    }) as typeof fetch;
}

describe("funciones puras del panel de Higgsfield", () => {
    it("calcula el porcentaje del mes con un decimal y tolera límites vacíos", () => {
        expect(calcularPorcentaje(250, 1000)).toBe(25);
        expect(calcularPorcentaje(333, 1000)).toBe(33.3);
        expect(calcularPorcentaje(0, 1000)).toBe(0);
        expect(calcularPorcentaje(100, 0)).toBe(0);
    });

    it("marca aviso desde el 80 % y agotado al llegar al 100 %", () => {
        expect(estadoPresupuesto(500, 1000)).toBe("ok");
        expect(estadoPresupuesto(799, 1000)).toBe("ok");
        expect(estadoPresupuesto(800, 1000)).toBe("aviso");
        expect(estadoPresupuesto(999, 1000)).toBe("aviso");
        expect(estadoPresupuesto(1000, 1000)).toBe("agotado");
        expect(estadoPresupuesto(1200, 1000)).toBe("agotado");
        expect(estadoPresupuesto(0, 0)).toBe("ok");
    });

    it("formatea créditos enteros y con un decimal", () => {
        expect(formatearCreditos(10)).toBe("10");
        expect(formatearCreditos(12.5)).toBe("12.5");
        expect(formatearCreditos(12.55)).toBe("12.6");
        expect(formatearCreditos(Number.NaN)).toBe("0");
    });

    it("resume créditos, gasto del mes, presupuestos y proyectos", () => {
        expect(datosFalsos.plan).toBe("Plus");
        expect(datosFalsos.creditos_mes).toBe(1000);
        expect(datosFalsos.creditos_usados_mes).toBe(150);
        expect(datosFalsos.porcentaje_mes).toBe(15);
        expect(datosFalsos.aviso_mes).toBe(false);
        expect(datosFalsos.saldo).toBe(800);
        expect(datosFalsos.gasto_por_proyecto).toEqual({ "Proyecto Alpha": 100, "Proyecto Beta": 50 });
        expect(datosFalsos.presupuesto_por_proyecto).toEqual({ "Proyecto Alpha": 500, "Proyecto Beta": 300 });
        expect(datosFalsos.proyectos).toHaveLength(1);
        expect(datosFalsos.proyectos[0]).toMatchObject({ nombre: "Proyecto Alpha", color: "cyan", emoji: "🎬" });
    });

    it("agrupa la misma pieza, descarta las ya decididas y recorta el fotograma a su nombre", () => {
        const propuestas = datosFalsos.propuestas_pendientes;
        expect(propuestas).toHaveLength(2);
        const semilla = propuestas.find((p) => p.pieza === "plano_semilla");
        expect(semilla?.ids).toEqual(["p2", "p1"]);
        expect(semilla?.veces).toBe(2);
        expect(semilla?.fecha).toBe("2026-11-18");
        expect(semilla?.fotograma_blender).toBe("alpha_inicio.png");
        expect(semilla?.etapa_paquete).toBe("1 · Guion profesional");
        expect(propuestas.some((p) => p.id === "p4")).toBe(false);
    });

    it("propone modelos y marca el aviso mensual al 80 %", () => {
        expect(datosFalsos.modelos_sugeridos).toEqual([
            { clave: "video_5s_1080p_audio", modelo: "magi_2", costo: 12.5, costo_por_segundo: 2.5 },
        ]);
        const apretado = resumirPanelHiggsfield(
            {
                ...crudo,
                gastos: [{ proyecto: "Proyecto Alpha", creditos: 850, cuando: "2026-11-10T10:00:00Z" }],
            },
            new Date("2026-11-29T12:00:00Z"),
        );
        expect(apretado.porcentaje_mes).toBe(85);
        expect(apretado.aviso_mes).toBe(true);
    });
});

describe("PanelHiggsfield", () => {
    it("se anuncia como panel de Higgsfield y no menciona a Alex", async () => {
        servir();
        render(<PanelHiggsfield alCerrar={() => {}} alCambiar={() => {}} />);
        const panel = await screen.findByTestId("panel-higgsfield");
        expect(panel).toHaveAttribute("aria-label", "Panel de Higgsfield");
        expect(panel.getAttribute("aria-label")).not.toContain("Alex");
    });

    it("pinta créditos del mes, gasto por proyecto, propuestas, etapas y modelos sugeridos", async () => {
        servir();
        render(<PanelHiggsfield alCerrar={() => {}} alCambiar={() => {}} />);

        expect(await screen.findByText("Créditos del mes")).toBeInTheDocument();
        expect(screen.getByTestId("barra-mes")).toBeInTheDocument();
        expect(screen.getByText("Gasto del mes por proyecto")).toBeInTheDocument();
        expect(screen.getByText("150 / 1000 créditos")).toBeInTheDocument();
        expect(screen.getByText("Propuestas pendientes de aprobación")).toBeInTheDocument();
        expect(screen.getByTestId("propuesta-p2")).toBeInTheDocument();
        expect(screen.getByText("alpha_inicio.png")).toBeInTheDocument();
        expect(screen.getByText("Etapa del paquete por proyecto")).toBeInTheDocument();
        expect(screen.getAllByText("1 · Guion profesional").length).toBeGreaterThan(0);
        expect(screen.getByText("Modelos sugeridos (catálogo vivo)")).toBeInTheDocument();
        expect(screen.getAllByText("magi_2").length).toBeGreaterThan(0);
    });

    it("muestra el aviso cuando el mes pasa del 80 %", async () => {
        const apretado = resumirPanelHiggsfield(
            {
                ...crudo,
                gastos: [{ proyecto: "Proyecto Alpha", creditos: 850, cuando: "2026-11-10T10:00:00Z" }],
            },
            new Date("2026-11-29T12:00:00Z"),
        );
        servir(apretado);
        render(<PanelHiggsfield alCerrar={() => {}} alCambiar={() => {}} />);
        expect(await screen.findByText(/Presupuesto mensual al 85 %/)).toBeInTheDocument();
    });

    it("Aprobar manda la decisión a /api/mando/higgsfield con el id de la propuesta", async () => {
        servir();
        render(<PanelHiggsfield alCerrar={() => {}} alCambiar={() => {}} />);
        fireEvent.click(await screen.findByTestId("aprobar-p2"));
        expect(pedidos.some((p) => p.metodo === "POST")).toBe(true);
        const post = pedidos.find((p) => p.metodo === "POST");
        expect(post?.url).toBe("/api/mando/higgsfield");
        expect(post?.cuerpo).toEqual({ accion: "aprobar", id: "p2" });
        expect(await screen.findByText(/Propuesta aprobada/)).toBeInTheDocument();
    });

    it("Rechazar pide confirmación antes de mandar la decisión", async () => {
        servir();
        render(<PanelHiggsfield alCerrar={() => {}} alCambiar={() => {}} />);
        fireEvent.click(await screen.findByTestId("rechazar-p2"));
        expect(pedidos.some((p) => p.metodo === "POST")).toBe(false);
        fireEvent.click(screen.getByTestId("confirmar-rechazar-p2"));
        const post = pedidos.find((p) => p.metodo === "POST");
        expect(post?.cuerpo).toEqual({ accion: "rechazar", id: "p2" });
        expect(await screen.findByText(/Propuesta rechazada/)).toBeInTheDocument();
    });

    it("si la ruta responde 404 lo dice y no inventa datos", async () => {
        globalThis.fetch = (async () => new Response("Not Found", { status: 404 })) as typeof fetch;
        render(<PanelHiggsfield alCerrar={() => {}} alCambiar={() => {}} />);
        expect(await screen.findByRole("alert")).toHaveTextContent("solo existe en local");
    });
});
