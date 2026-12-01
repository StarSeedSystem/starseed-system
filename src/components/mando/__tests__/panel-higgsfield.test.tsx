import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import { PanelHiggsfield } from "../panel-higgsfield";
import {
    construirVistaHiggsfield,
    creditosDelMes,
    cuerpoDecisionHiggsfield,
    etapasDePaquetes,
    formatearCreditos,
    gastosPorProyecto,
    mesDeFecha,
    modelosSugeridosDeCatalogo,
    propuestasHiggsfield,
    resumenCreditos,
    type AccionAlex,
    type DatosHiggsfield,
} from "@/lib/mando/acciones-alex";

const ahoraFijo = new Date("2026-11-15T12:00:00Z");

const accionesFalsas: AccionAlex[] = [
    {
        id: "higgsfield-p1",
        propuesta_id: "p1",
        categoria: "higgsfield",
        titulo: "Higgsfield · Fase Semilla: plano de apertura (magi_2)",
        por_que: "Plano final desde el fotograma de Blender",
        urgencia: "media",
        por_que_no_lo_hago_yo: "solo Maggasukha puede aprobar o rechazar gastos de Higgsfield",
        proyecto: "Fase Semilla",
        pieza: "plano de apertura",
        modelo: "magi_2",
        tomas: 2,
        fecha: "2026-11-29",
        creditos_estimados: 12.5,
        motivo: "Plano final del paquete aprobado",
        prompt: "higgsfield generate create magi_2 --start-image fotograma.png",
        fotograma_blender: "fotograma-inicio-01.png",
        etapa_paquete: "6 · Aprobación",
    },
    {
        id: "higgsfield-p1",
        propuesta_id: "p1",
        categoria: "higgsfield",
        titulo: "duplicada",
        por_que: "duplicada",
        urgencia: "media",
        por_que_no_lo_hago_yo: "duplicada",
    },
    {
        id: "pasarela-github",
        titulo: "GitHub",
        por_que: "falta un permiso",
        urgencia: "alta",
        por_que_no_lo_hago_yo: "es tu cuenta",
    },
];

const datosFalsos: DatosHiggsfield = {
    cuenta: { plan: "Plus", creditos_mes: 1000 },
    gastos: [
        { cuando: "2026-11-29T10:00:00Z", proyecto: "Fase Semilla", creditos: 12.5 },
        { cuando: "2026-11-30T10:00:00Z", proyecto: "Manifiesto", creditos: 5 },
        { cuando: "2026-11-01T10:00:00Z", proyecto: "Fase Semilla", creditos: 2.5 },
        { cuando: "2026-10-31T23:00:00Z", proyecto: "Mes viejo", creditos: 99 },
    ],
    paquetes: [
        {
            proyecto: "Fase Semilla",
            etapas: [
                { etapa: 0, nombre: "Idea", estado: "aprobado", aprobador: "Maggasukha" },
                { etapa: 1, nombre: "Guion profesional", estado: "en revisión" },
            ],
        },
    ],
    catalogo: {
        modelos: { video: [{ id: "magi_2", nombre: "MAGI-2" }] },
        costos_estimar: {
            video_5s_1080p_audio: { modelo: "magi_2", costo: 12.5, costo_por_segundo: 2.5 },
        },
    },
    sugerencias: [
        {
            proyecto: "Fase Semilla",
            escena: "apertura",
            modelo_actual: "cinema_studio_4_0",
            modelo_sugerido: "magi_2",
            ahorro_creditos: 67.5,
            razon: "calidad 9/10 · 2.5 créditos/s",
        },
    ],
};

const fetchOriginal = globalThis.fetch;
const pedidos: { url: string; cuerpo?: unknown; metodo?: string }[] = [];

afterEach(() => {
    cleanup();
    globalThis.fetch = fetchOriginal;
    pedidos.length = 0;
});

describe("funciones puras del panel de Higgsfield", () => {
    it("mesDeFecha entiende ISO, fecha con espacio y descarta lo que no es fecha", () => {
        expect(mesDeFecha("2026-11-29T10:00:00Z")).toBe("2026-11");
        expect(mesDeFecha("2026-11-29 10:00")).toBe("2026-11");
        expect(mesDeFecha("no es una fecha")).toBe("");
        expect(mesDeFecha(undefined)).toBe("");
    });

    it("creditosDelMes suma solo el mes pedido y redondea a dos decimales", () => {
        expect(creditosDelMes(datosFalsos.gastos ?? [], ahoraFijo)).toBe(20);
        expect(creditosDelMes([], ahoraFijo)).toBe(0);
    });

    it("resumenCreditos calcula restante, porcentaje y estado con aviso al 80 %", () => {
        expect(resumenCreditos({ creditos_mes: 1000 }, [{ cuando: "2026-11-02", creditos: 250 }], ahoraFijo)).toMatchObject({
            limite: 1000,
            usado: 250,
            restante: 750,
            porcentaje: 25,
            estado: "ok",
        });
        expect(resumenCreditos({ creditos_mes: 1000 }, [{ cuando: "2026-11-02", creditos: 850 }], ahoraFijo).estado).toBe("aviso");
        expect(resumenCreditos({ creditos_mes: 1000 }, [{ cuando: "2026-11-02", creditos: 1000 }], ahoraFijo).estado).toBe("agotado");
        expect(resumenCreditos({ creditos_mes: 1000 }, [{ cuando: "2026-11-02", creditos: 1200 }], ahoraFijo).restante).toBe(0);
    });

    it("resumenCreditos no inventa límite si no hay cuenta", () => {
        expect(resumenCreditos(undefined, [], ahoraFijo)).toMatchObject({ limite: 0, usado: 0, restante: 0, porcentaje: 0, estado: "ok" });
    });

    it("gastosPorProyecto agrupa el mes y ordena de mayor a menor", () => {
        expect(gastosPorProyecto(datosFalsos.gastos ?? [], ahoraFijo)).toEqual([
            { proyecto: "Fase Semilla", creditos: 15 },
            { proyecto: "Manifiesto", creditos: 5 },
        ]);
    });

    it("propuestasHiggsfield normaliza, rellena huecos y no duplica por acción", () => {
        const propuestas = propuestasHiggsfield(accionesFalsas);
        expect(propuestas).toHaveLength(1);
        expect(propuestas[0]).toMatchObject({
            id: "p1",
            accionId: "higgsfield-p1",
            proyecto: "Fase Semilla",
            pieza: "plano de apertura",
            modelo: "magi_2",
            tomas: 2,
            creditos: 12.5,
            fotograma: "fotograma-inicio-01.png",
            etapa: "6 · Aprobación",
        });
    });

    it("etapasDePaquetes elige la primera sin aprobar y conserva quién aprobó", () => {
        const etapas = etapasDePaquetes(datosFalsos.paquetes ?? []);
        expect(etapas).toEqual([
            { proyecto: "Fase Semilla", etapa: "1 · Guion profesional", estado: "en revisión", aprobador: "" },
        ]);
    });

    it("modelosSugeridosDeCatalogo une el nombre del catálogo y ordena por coste", () => {
        const modelos = modelosSugeridosDeCatalogo(datosFalsos.catalogo);
        expect(modelos).toEqual([
            { clave: "video_5s_1080p_audio", modelo: "magi_2", nombre: "MAGI-2", costo: 12.5, costoPorSegundo: 2.5 },
        ]);
        expect(modelosSugeridosDeCatalogo(undefined)).toEqual([]);
    });

    it("construirVistaHiggsfield junta cuenta, gastos, propuestas, paquetes y modelos", () => {
        const vista = construirVistaHiggsfield(datosFalsos, accionesFalsas, ahoraFijo);
        expect(vista.resumen).toMatchObject({ limite: 1000, usado: 20, porcentaje: 2, estado: "ok" });
        expect(vista.gastos).toHaveLength(2);
        expect(vista.propuestas).toHaveLength(1);
        expect(vista.etapas[0].etapa).toBe("1 · Guion profesional");
        expect(vista.sugerencias).toHaveLength(1);
        expect(vista.modelosSugeridos[0].nombre).toBe("MAGI-2");
    });

    it("construirVistaHiggsfield usa las propuestas del puente si no vienen en los datos", () => {
        const vista = construirVistaHiggsfield(undefined, accionesFalsas, ahoraFijo);
        expect(vista.propuestas).toHaveLength(1);
        expect(vista.resumen.limite).toBe(0);
        expect(vista.gastos).toEqual([]);
    });

    it("formatearCreditos no añade decimales a los enteros y redondea a un decimal", () => {
        expect(formatearCreditos(10)).toBe("10");
        expect(formatearCreditos(12.5)).toBe("12.5");
        expect(formatearCreditos(12.55)).toBe("12.6");
        expect(formatearCreditos(Number.NaN)).toBe("0");
    });

    it("cuerpoDecisionHiggsfield devuelve el cuerpo exacto que entiende el puente", () => {
        expect(cuerpoDecisionHiggsfield("higgsfield-p1", "aprobar")).toEqual({ id: "higgsfield-p1", accion: "aprobar" });
        expect(cuerpoDecisionHiggsfield("higgsfield-p1", "rechazar")).toEqual({ id: "higgsfield-p1", accion: "rechazar" });
    });
});

describe("PanelHiggsfield", () => {
    it("anuncia el panel y no menciona a Alex", () => {
        render(<PanelHiggsfield acciones={accionesFalsas} datos={datosFalsos} ahora={ahoraFijo} />);
        const panel = screen.getByTestId("panel-higgsfield");
        expect(panel).toHaveAttribute("aria-label", "Panel de Higgsfield");
        expect(panel.getAttribute("aria-label")).not.toContain("Alex");
    });

    it("pinta créditos del mes, gasto por proyecto, etapa, propuesta y modelos sugeridos", () => {
        render(<PanelHiggsfield acciones={accionesFalsas} datos={datosFalsos} ahora={ahoraFijo} />);

        expect(screen.getByText("Créditos del mes")).toBeInTheDocument();
        expect(screen.getByText("20 / 1000 créditos")).toBeInTheDocument();
        const barra = screen.getByRole("progressbar", { name: /Mes actual:/ });
        expect(barra).toHaveAttribute("aria-valuenow", "2");

        expect(screen.getByText("Gasto por proyecto")).toBeInTheDocument();
        expect(screen.getByText("15 créditos")).toBeInTheDocument();
        expect(screen.getByText("5 créditos")).toBeInTheDocument();

        expect(screen.getByText("Etapa del paquete por proyecto")).toBeInTheDocument();
        expect(screen.getByText("1 · Guion profesional")).toBeInTheDocument();
        expect(screen.getByText("en revisión")).toBeInTheDocument();

        expect(screen.getByText("Propuestas pendientes de aprobación")).toBeInTheDocument();
        expect(screen.getByText("plano de apertura")).toBeInTheDocument();
        expect(screen.getByText("fotograma-inicio-01.png")).toBeInTheDocument();
        expect(screen.getByText("6 · Aprobación")).toBeInTheDocument();
        expect(screen.getByTestId("aprobar-p1")).toHaveTextContent("Aprobar");
        expect(screen.getByTestId("rechazar-p1")).toHaveTextContent("Rechazar");

        expect(screen.getByText("Modelos sugeridos")).toBeInTheDocument();
        expect(screen.getByText(/Fase Semilla \/ apertura/)).toBeInTheDocument();
        expect(screen.getByText(/Ahorro: 67.5 créditos/)).toBeInTheDocument();
    });

    it("avisa al llegar al 80 % del presupuesto mensual", () => {
        const datosAl80: DatosHiggsfield = {
            cuenta: { plan: "Plus", creditos_mes: 1000 },
            gastos: [{ cuando: "2026-11-10T10:00:00Z", proyecto: "Fase Semilla", creditos: 850 }],
        };
        render(<PanelHiggsfield acciones={[]} datos={datosAl80} ahora={ahoraFijo} />);
        expect(screen.getByText(/Presupuesto mensual al 85 %/)).toBeInTheDocument();
        expect(screen.getByText(/Aviso al 80 %: quedan 150 créditos/)).toBeInTheDocument();
    });

    it("Aprobar manda POST a /api/mando/acciones con la acción del puente", async () => {
        globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
            pedidos.push({
                url: String(url),
                cuerpo: init?.body ? JSON.parse(String(init.body)) : undefined,
                metodo: init?.method,
            });
            return new Response(
                JSON.stringify({ ok: true, por: "Maggasukha (MetaGenesis)", cuando: "2026-11-15T12:00:00Z" }),
                { status: 200 },
            );
        }) as typeof fetch;

        render(<PanelHiggsfield acciones={accionesFalsas} datos={datosFalsos} ahora={ahoraFijo} />);
        fireEvent.click(screen.getByTestId("aprobar-p1"));

        await waitFor(() => {
            const post = pedidos.find((p) => p.metodo === "POST");
            expect(post?.url).toBe("/api/mando/acciones");
            expect(post?.cuerpo).toEqual({ id: "higgsfield-p1", accion: "aprobar" });
        });
        expect(await screen.findByText(/Aprobada por Maggasukha/)).toBeInTheDocument();
    });

    it("Rechazar pide confirmación y manda POST con la acción del puente", async () => {
        globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
            pedidos.push({
                url: String(url),
                cuerpo: init?.body ? JSON.parse(String(init.body)) : undefined,
                metodo: init?.method,
            });
            return new Response(
                JSON.stringify({ ok: true, por: "Maggasukha (MetaGenesis)", cuando: "2026-11-15T12:00:00Z" }),
                { status: 200 },
            );
        }) as typeof fetch;

        render(<PanelHiggsfield acciones={accionesFalsas} datos={datosFalsos} ahora={ahoraFijo} />);
        fireEvent.click(screen.getByTestId("rechazar-p1"));
        expect(screen.getByText("Confirmar rechazo")).toBeInTheDocument();
        fireEvent.click(screen.getByTestId("confirmar-rechazar-p1"));

        await waitFor(() => {
            const post = pedidos.find((p) => p.metodo === "POST");
            expect(post?.url).toBe("/api/mando/acciones");
            expect(post?.cuerpo).toEqual({ id: "higgsfield-p1", accion: "rechazar" });
        });
    });

    it("Cerrar llama a alCerrar", () => {
        let cerrado = 0;
        render(<PanelHiggsfield acciones={[]} datos={datosFalsos} ahora={ahoraFijo} alCerrar={() => (cerrado += 1)} />);
        fireEvent.click(screen.getByRole("button", { name: /Cerrar/ }));
        expect(cerrado).toBe(1);
    });
});
