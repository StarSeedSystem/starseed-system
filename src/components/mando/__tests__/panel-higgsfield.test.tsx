import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import {
    calcularPorcentaje,
    estadoPresupuesto,
    formatearCreditos,
    normalizarPanelHiggsfield,
    type PanelHiggsfieldVista,
} from "@/lib/mando/acciones-alex";
import { PanelHiggsfield } from "../panel-higgsfield";

const fetchOriginal = globalThis.fetch;
const pedidos: { url: string; cuerpo?: unknown; metodo?: string }[] = [];

afterEach(() => {
    cleanup();
    globalThis.fetch = fetchOriginal;
    pedidos.length = 0;
});

const crudo = {
    cuenta: { plan: "Plus", creditos_mes: 1000, saldo: 742.5 },
    proyectos: {
        "fase-semilla": { nombre: "Fase Semilla", estado: "activo" },
        "redes": { nombre: "Redes", estado: "activo" },
    },
    propuestas: [
        {
            id: "hgf-001",
            proyecto: "Fase Semilla",
            pieza: "video_5s_1080p_audio",
            modelo: "magi_2",
            creditos_estimados: 12.5,
            fotograma_blender: "/Users/alguien/03 Bocetos Blender/alpha_inicio.png",
            etapa_paquete: "06 Higgsfield",
            fecha: "2026-11-29T10:00:00Z",
            motivo: "Plano final desde el fotograma de Blender",
        },
        {
            id: "hgf-002",
            proyecto: "Redes",
            pieza: "video_5s_720p",
            modelo: "seedance_2_0_mini",
            creditos_estimados: 5,
            fecha: "2026-11-29T11:00:00Z",
        },
        {
            id: "hgf-003",
            proyecto: "Redes",
            pieza: "video_5s_720p",
            modelo: "grok_lite",
            creditos_estimados: 5,
        },
    ],
    aprobaciones: {
        "hgf-003": { estado: "rechazada", por: "Maggasukha", cuando: "2026-11-29T12:00:00Z" },
    },
    gastos: [
        { proyecto: "Fase Semilla", creditos: 100, cuando: "2026-11-02T10:00:00Z" },
        { proyecto: "Redes", creditos: 50, cuando: "2026-11-03T10:00:00Z" },
        { proyecto: "Fase Semilla", creditos: 25, cuando: "2026-10-20T10:00:00Z" },
    ],
    presupuestos: { proyectos: { "Fase Semilla": { creditos: 500 }, Redes: 300 } },
    catalogo: {
        costos_estimar: {
            video_5s_1080p_audio: { modelo: "magi_2", costo: 12.5, costo_por_segundo: 2.5 },
            video_5s_720p: { modelo: "seedance_2_0_mini", costo: 5, costo_por_segundo: 1 },
        },
    },
    paquetes: {
        "fase-semilla": {
            proyecto: "Fase Semilla",
            etapas: {
                "1": { nombre: "Guion profesional", estado: "aprobado" },
                "2": { nombre: "Storyboard", estado: "aprobado" },
                "3": { nombre: "Plan de escenas", estado: "en revisión" },
            },
        },
        redes: {
            proyecto: "Redes",
            etapas: { "1": { nombre: "Guion profesional", estado: "aprobado" } },
        },
    },
};

const vista: PanelHiggsfieldVista = normalizarPanelHiggsfield(crudo, new Date("2026-11-30T00:00:00Z"));

function servir(datos: PanelHiggsfieldVista = vista) {
    globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
        let cuerpo: unknown = undefined;
        if (init?.body) {
            try {
                cuerpo = JSON.parse(String(init.body));
            } catch {
                cuerpo = String(init.body);
            }
        }
        pedidos.push({ url: String(url), cuerpo, metodo: init?.method });
        if (init?.method === "POST") {
            return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        return new Response(JSON.stringify({ generado: "2026-11-30 00:00", acciones: [], higgsfield: datos }), {
            status: 200,
        });
    }) as typeof fetch;
}

describe("Utilidades puras de Higgsfield", () => {
    it("calcula el porcentaje del presupuesto con un decimal", () => {
        expect(calcularPorcentaje(250, 1000)).toBe(25);
        expect(calcularPorcentaje(333, 1000)).toBe(33.3);
        expect(calcularPorcentaje(0, 1000)).toBe(0);
        expect(calcularPorcentaje(100, 0)).toBe(0);
    });

    it("clasifica el presupuesto en verde, aviso al 80 % y agotado al 100 %", () => {
        expect(estadoPresupuesto(500, 1000)).toBe("ok");
        expect(estadoPresupuesto(800, 1000)).toBe("aviso");
        expect(estadoPresupuesto(999, 1000)).toBe("aviso");
        expect(estadoPresupuesto(1000, 1000)).toBe("agotado");
        expect(estadoPresupuesto(1200, 1000)).toBe("agotado");
        expect(estadoPresupuesto(0, 0)).toBe("ok");
    });

    it("formatea los créditos sin decimales cuando son enteros", () => {
        expect(formatearCreditos(10)).toBe("10");
        expect(formatearCreditos(12.5)).toBe("12.5");
        expect(formatearCreditos(12.55)).toBe("12.6");
    });
});

describe("normalizarPanelHiggsfield", () => {
    it("resume la cuenta del mes y avisa al 80 %", () => {
        expect(vista.cuenta).toMatchObject({
            plan: "Plus",
            creditosMes: 1000,
            saldo: 742.5,
            gastoMes: 150,
            porcentajeMes: 15,
            aviso: false,
        });
    });

    it("suma el gasto del mes por proyecto y respeta los presupuestos", () => {
        expect(vista.gastos).toEqual([
            { proyecto: "Fase Semilla", gasto: 100, presupuesto: 500 },
            { proyecto: "Redes", gasto: 50, presupuesto: 300 },
        ]);
    });

    it("deja solo las propuestas pendientes, con su fotograma y su etapa", () => {
        expect(vista.propuestas.map((p) => p.id)).toEqual(["higgsfield-hgf-001", "higgsfield-hgf-002"]);
        expect(vista.propuestas[0]).toMatchObject({
            propuestaId: "hgf-001",
            proyecto: "Fase Semilla",
            pieza: "video_5s_1080p_audio",
            modelo: "magi_2",
            creditos: 12.5,
            fotograma: "alpha_inicio.png",
            etapa: "06 Higgsfield",
        });
    });

    it("enseña la etapa en curso del paquete por proyecto", () => {
        expect(vista.etapas).toEqual([
            { proyecto: "Fase Semilla", numero: "3", nombre: "Plan de escenas", estado: "en revisión", aprobadas: 2 },
            { proyecto: "Redes", numero: "1", nombre: "Guion profesional", estado: "aprobado", aprobadas: 1 },
        ]);
    });

    it("sugiere modelos con su coste por pieza y por segundo", () => {
        expect(vista.modelos).toEqual([
            { clave: "video_5s_1080p_audio", modelo: "magi_2", costo: 12.5, costoPorSegundo: 2.5 },
            { clave: "video_5s_720p", modelo: "seedance_2_0_mini", costo: 5, costoPorSegundo: 1 },
        ]);
    });

    it("devuelve una vista vacía coherente sin datos", () => {
        expect(normalizarPanelHiggsfield(null)).toMatchObject({
            cuenta: { plan: "producción", creditosMes: 1000, saldo: null, gastoMes: 0, porcentajeMes: 0, aviso: false },
            gastos: [],
            propuestas: [],
            etapas: [],
            modelos: [],
        });
    });
});

describe("PanelHiggsfield", () => {
    it("anuncia el panel sin nombrar a Alex", async () => {
        servir();
        render(<PanelHiggsfield alCerrar={() => {}} alCambiar={() => {}} />);
        const panel = await screen.findByTestId("panel-higgsfield");
        expect(panel).toHaveAttribute("aria-label", "Panel de Higgsfield");
        expect(panel.getAttribute("aria-label")).not.toContain("Alex");
    });

    it("pinta los créditos del mes con su barra y el saldo", async () => {
        servir();
        render(<PanelHiggsfield alCerrar={() => {}} alCambiar={() => {}} />);
        expect(await screen.findByText("Créditos del mes")).toBeInTheDocument();
        expect(await screen.findByText("150 / 1000 créditos")).toBeInTheDocument();
        expect(await screen.findByText(/Saldo disponible: 742.5 créditos/)).toBeInTheDocument();
        const barra = screen.getByRole("progressbar", { name: /Créditos del mes:/ });
        expect(barra).toHaveAttribute("aria-valuenow", "15");
    });

    it("avisa cuando el mes llega al 80 %", async () => {
        const alLimite: PanelHiggsfieldVista = {
            ...vista,
            cuenta: { ...vista.cuenta, gastoMes: 850, porcentajeMes: 85, aviso: true },
        };
        servir(alLimite);
        render(<PanelHiggsfield alCerrar={() => {}} alCambiar={() => {}} />);
        expect(await screen.findByText(/Presupuesto mensual al 85 %/)).toBeInTheDocument();
        expect(await screen.findByText(/Quedan 150 créditos/)).toBeInTheDocument();
    });

    it("muestra el gasto por proyecto con sus presupuestos", async () => {
        servir();
        render(<PanelHiggsfield alCerrar={() => {}} alCambiar={() => {}} />);
        expect(await screen.findByText("Gasto por proyecto")).toBeInTheDocument();
        expect((await screen.findAllByText("Fase Semilla")).length).toBeGreaterThan(0);
        expect(await screen.findByText("100 créditos")).toBeInTheDocument();
        expect((await screen.findAllByText("Redes")).length).toBeGreaterThan(0);
        expect(await screen.findByText("50 créditos")).toBeInTheDocument();
    });

    it("lista las propuestas con proyecto, pieza, modelo, cotización y fotograma", async () => {
        servir();
        render(<PanelHiggsfield alCerrar={() => {}} alCambiar={() => {}} />);
        expect(await screen.findByText("Propuestas pendientes de aprobación")).toBeInTheDocument();
        expect(await screen.findByText("higgsfield-hgf-001")).toBeInTheDocument();
        expect((await screen.findAllByText("video_5s_1080p_audio")).length).toBeGreaterThan(0);
        expect((await screen.findAllByText("magi_2")).length).toBeGreaterThan(0);
        expect((await screen.findAllByText("12.5 créditos")).length).toBeGreaterThan(0);
        expect(await screen.findByText("alpha_inicio.png")).toBeInTheDocument();
        expect(await screen.findByText("06 Higgsfield")).toBeInTheDocument();
    });

    it("aprueba con la ruta del puente que usan los demás paneles", async () => {
        servir();
        render(<PanelHiggsfield alCerrar={() => {}} alCambiar={() => {}} />);
        fireEvent.click(await screen.findByTestId("aprobar-higgsfield-hgf-001"));
        await waitFor(() => {
            const post = pedidos.find((p) => p.metodo === "POST");
            expect(post?.url).toBe("/api/mando/acciones");
            expect(post?.cuerpo).toEqual({ id: "higgsfield-hgf-001", accion: "aprobar" });
        });
    });

    it("rechaza solo tras confirmar y avisa a quien lo monta", async () => {
        const alCambiar = vi.fn();
        servir();
        render(<PanelHiggsfield alCerrar={() => {}} alCambiar={alCambiar} />);
        fireEvent.click(await screen.findByTestId("rechazar-higgsfield-hgf-001"));
        expect(await screen.findByText("Confirmar rechazo")).toBeInTheDocument();
        fireEvent.click(screen.getByText("Confirmar rechazo"));
        await waitFor(() => {
            const post = pedidos.find((p) => p.metodo === "POST");
            expect(post?.cuerpo).toEqual({ id: "higgsfield-hgf-001", accion: "rechazar" });
        });
        await waitFor(() => expect(alCambiar).toHaveBeenCalled());
    });

    it("muestra la etapa del paquete por proyecto", async () => {
        servir();
        render(<PanelHiggsfield alCerrar={() => {}} alCambiar={() => {}} />);
        expect(await screen.findByText("Etapa del paquete por proyecto")).toBeInTheDocument();
        expect(await screen.findByText("Plan de escenas")).toBeInTheDocument();
        expect(await screen.findByText("Guion profesional")).toBeInTheDocument();
    });

    it("muestra los modelos sugeridos con su coste", async () => {
        servir();
        render(<PanelHiggsfield alCerrar={() => {}} alCambiar={() => {}} />);
        expect(await screen.findByText("Modelos sugeridos")).toBeInTheDocument();
        expect((await screen.findAllByText("video_5s_1080p_audio")).length).toBeGreaterThan(0);
        expect(await screen.findByText("2.5 créd/s")).toBeInTheDocument();
    });

    it("cierra con el botón Cerrar", async () => {
        const alCerrar = vi.fn();
        servir();
        render(<PanelHiggsfield alCerrar={alCerrar} alCambiar={() => {}} />);
        await screen.findByText("Créditos del mes");
        fireEvent.click(screen.getByRole("button", { name: /Cerrar/ }));
        expect(alCerrar).toHaveBeenCalledTimes(1);
    });
});
