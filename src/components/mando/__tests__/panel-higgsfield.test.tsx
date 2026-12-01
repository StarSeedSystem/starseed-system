import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import { PanelHiggsfield } from "../panel-higgsfield";
import { calcularPorcentaje, estadoPresupuesto, formatearCreditos, hash_comando, obtenerColorProyecto } from "@/lib/mando/higgsfield-utils";

const fetchOriginal = globalThis.fetch;
const pedidos: { url: string; cuerpo?: unknown; metodo?: string }[] = [];

afterEach(() => {
    cleanup();
    globalThis.fetch = fetchOriginal;
    pedidos.length = 0;
});

const datosMock = {
    cuenta: {
        plan: "Plus",
        creditos_mes: 1000,
        creditos_usados_mes: 250,
        porcentaje_mes: 25,
        aviso_mes: false,
    },
    gasto_por_proyecto: {
        "Proyecto Alpha": 100,
        "Proyecto Beta": 150,
    },
    presupuesto_por_proyecto: {
        "Proyecto Alpha": 500,
        "Proyecto Beta": 300,
    },
    propuestas_pendientes: [
        {
            id: "hgf-001",
            proyecto: "Proyecto Alpha",
            pieza: "video_5s_1080p_audio",
            modelo: "magi_2",
            creditos_estimados: 12.5,
            fotograma_blender: "alpha_escena_01_end.png",
            etapa_paquete: "06 Higgsfield",
            creado: "2026-11-29T10:00:00Z",
        },
        {
            id: "hgf-002",
            proyecto: "Proyecto Beta",
            pieza: "video_5s_720p",
            modelo: "seedance_2_0_mini",
            creditos_estimados: 5,
            fotograma_blender: null,
            etapa_paquete: "05 Referencias",
            creado: "2026-11-29T11:00:00Z",
        },
    ],
    etapas_por_proyecto: {
        "Proyecto Alpha": "06 Higgsfield",
        "Proyecto Beta": "05 Referencias",
    },
    modelos_sugeridos: [
        {
            clave: "video_5s_1080p_audio",
            modelo: "magi_2",
            costo: 12.5,
            costo_por_segundo: 2.5,
        },
        {
            clave: "video_5s_720p",
            modelo: "seedance_2_0_mini",
            costo: 5,
            costo_por_segundo: 1.0,
        },
    ],
    catalogo_modelos: [
        {
            id: "magi_2",
            nombre: "MAGI-2",
            calidad: 9,
            resoluciones: ["1080p"],
            soporta_audio: true,
            duracion_max_s: 30,
            start_end_frame: true,
        },
    ],
    proyectos: [
        {
            project_id: "proj_alpha_123",
            nombre: "Proyecto Alpha",
            color: "cyan",
            emoji: "🎨",
            descripcion: "Fase Semilla · Carpeta de Drive: ... · Reglas de marca: Sí",
            carpetas: ["01 Referencias", "02 Pruebas", "03 Aprobados", "04 Finales"],
            estado: "activo",
        },
    ],
    actualizadoEn: "2026-11-29T12:00:00Z",
};

function servir(config?: { propuestas?: typeof datosMock.propuestas_pendientes }) {
    globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
        const u = String(url);
        let cuerpo: unknown = undefined;
        if (init?.body) {
            try {
                cuerpo = JSON.parse(String(init.body));
            } catch {
                cuerpo = String(init.body);
            }
        }
        pedidos.push({ url: u, cuerpo, metodo: init?.method });
        if (init?.method === "POST") {
            return new Response(JSON.stringify({ ok: true, aprobacion: { id: (cuerpo as any)?.id } }), { status: 200 });
        }
        return new Response(
            JSON.stringify({
                ...datosMock,
                propuestas_pendientes: config?.propuestas ?? datosMock.propuestas_pendientes,
            }),
            { status: 200 },
        );
    }) as typeof fetch;
}

describe("Utilidades puras (higgsfield-utils)", () => {
    it("hash_comando genera hash determinista y cambia si cambia el argv", () => {
        const h1 = hash_comando(["higgsfield", "generate", "create", "--model", "magi_2"]);
        const h2 = hash_comando(["higgsfield", "generate", "create", "--model", "magi_2"]);
        const h3 = hash_comando(["higgsfield", "generate", "create", "--model", "seedance_2_0_mini"]);
        expect(h1).toBe(h2);
        expect(h1).not.toBe(h3);
        expect(h1).toHaveLength(64);
    });

    it("hash_comando acepta string y usa shlexSplit", () => {
        const h1 = hash_comando('higgsfield generate create --model magi_2');
        const h2 = hash_comando(["higgsfield", "generate", "create", "--model", "magi_2"]);
        expect(h1).toBe(h2);
    });

    it("calcularPorcentaje redondea a 1 decimal", () => {
        expect(calcularPorcentaje(250, 1000)).toBe(25);
        expect(calcularPorcentaje(333, 1000)).toBe(33.3);
        expect(calcularPorcentaje(0, 1000)).toBe(0);
        expect(calcularPorcentaje(100, 0)).toBe(0);
    });

    it("estadoPresupuesto clasifica correctamente", () => {
        expect(estadoPresupuesto(500, 1000)).toBe("ok");
        expect(estadoPresupuesto(800, 1000)).toBe("aviso");
        expect(estadoPresupuesto(950, 1000)).toBe("aviso");
        expect(estadoPresupuesto(1000, 1000)).toBe("agotado");
        expect(estadoPresupuesto(1200, 1000)).toBe("agotado");
        expect(estadoPresupuesto(0, 0)).toBe("ok");
    });

    it("formatearCreditos muestra entero sin decimales y decimal con 1 decimal", () => {
        expect(formatearCreditos(10)).toBe("10");
        expect(formatearCreditos(12.5)).toBe("12.5");
        expect(formatearCreditos(12.55)).toBe("12.6");
    });

    it("obtenerColorProyecto devuelve clases Tailwind para colores válidos", () => {
        expect(obtenerColorProyecto("cyan")).toContain("text-cyan-300");
        expect(obtenerColorProyecto("violet")).toContain("text-violet-300");
        expect(obtenerColorProyecto("invalido")).toContain("text-slate-300");
    });
});

describe("PanelHiggsfield", () => {
    it("anuncia el panel de Higgsfield, no menciona Alex", async () => {
        servir();
        render(<PanelHiggsfield onClose={() => {}} onChange={() => {}} />);
        const panel = await screen.findByTestId("panel-higgsfield");
        expect(panel).toHaveAttribute("aria-label", "Panel de Higgsfield");
        expect(panel.getAttribute("aria-label")).not.toContain("Alex");
    });

    it("pinta créditos del mes con barra de progreso y porcentaje", async () => {
        servir();
        render(<PanelHiggsfield onClose={() => {}} onChange={() => {}} />);
        expect(await screen.findByText("Créditos del mes")).toBeInTheDocument();
        expect(await screen.findByText("250 / 1000 créditos")).toBeInTheDocument();
        const barra = screen.getByRole("progressbar", { name: /Mes actual:/ });
        expect(barra).toHaveAttribute("aria-valuenow", "25");
    });

    it("muestra aviso cuando el mes está al 80 % o más", async () => {
        servir({
            propuestas: [],
        });
        // Simular datos con aviso_mes true
        globalThis.fetch = (async () =>
            new Response(
                JSON.stringify({
                    ...datosMock,
                    cuenta: { ...datosMock.cuenta, creditos_usados_mes: 850, porcentaje_mes: 85, aviso_mes: true },
                }),
                { status: 200 },
            )
        ) as typeof fetch;

        render(<PanelHiggsfield onClose={() => {}} onChange={() => {}} />);
        expect(await screen.findByText(/Presupuesto mensual al 85 %/)).toBeInTheDocument();
        expect(await screen.findByText(/Quedan 150 créditos/)).toBeInTheDocument();
    });

    it("pinta gasto por proyecto con barras de presupuesto", async () => {
        servir();
        render(<PanelHiggsfield onClose={() => {}} onChange={() => {}} />);
        expect(await screen.findByText("Gasto por proyecto")).toBeInTheDocument();
        expect(await screen.findByText("Proyecto Alpha")).toBeInTheDocument();
        expect(await screen.findByText("100 créditos")).toBeInTheDocument();
        expect(await screen.findByText("Proyecto Beta")).toBeInTheDocument();
        expect(await screen.findByText("150 créditos")).toBeInTheDocument();
    });

    it("lista propuestas pendientes con proyecto, pieza, modelo, créditos y fotograma", async () => {
        servir();
        render(<PanelHiggsfield onClose={() => {}} onChange={() => {}} />);
        expect(await screen.findByText("Propuestas pendientes de aprobación")).toBeInTheDocument();
        expect(await screen.findByText("hgf-001")).toBeInTheDocument();
        // Usar getAllByText para "Proyecto Alpha" que aparece varias veces
        const proyectosAlpha = await screen.findAllByText("Proyecto Alpha");
        expect(proyectosAlpha.length).toBeGreaterThanOrEqual(2);
        expect(await screen.findByText("video_5s_1080p_audio")).toBeInTheDocument();
        expect(await screen.findByText("magi_2")).toBeInTheDocument();
        expect(await screen.findByText("12.5 créditos")).toBeInTheDocument();
        expect(await screen.findByText("alpha_escena_01_end.png")).toBeInTheDocument();
        expect(await screen.findByText("06 Higgsfield")).toBeInTheDocument();
    });

    it("muestra botones Aprobar y Rechazar en cada propuesta", async () => {
        servir();
        render(<PanelHiggsfield onClose={() => {}} onChange={() => {}} />);
        const aprobar1 = await screen.findByTestId("aprobar-hgf-001");
        const rechazar1 = await screen.findByTestId("rechazar-hgf-001");
        expect(aprobar1).toBeInTheDocument();
        expect(rechazar1).toBeInTheDocument();
        expect(aprobar1).toHaveTextContent("Aprobar");
        expect(rechazar1).toHaveTextContent("Rechazar");
    });

    it("Aprobar manda POST con accion=aprobar y recarga", async () => {
        servir();
        render(<PanelHiggsfield onClose={() => {}} onChange={() => {}} />);
        fireEvent.click(await screen.findByTestId("aprobar-hgf-001"));
        await waitFor(() => {
            const post = pedidos.find((p) => p.metodo === "POST");
            expect(post).toBeDefined();
            expect(post?.cuerpo).toMatchObject({ id: "hgf-001", accion: "aprobar" });
        });
    });

    it("Rechazar abre confirmación y al confirmar manda POST con accion=rechazar", async () => {
        servir();
        render(<PanelHiggsfield onClose={() => {}} onChange={() => {}} />);
        fireEvent.click(await screen.findByTestId("rechazar-hgf-001"));
        // Debe mostrar "Confirmar rechazo"
        expect(await screen.findByText("Confirmar rechazo")).toBeInTheDocument();
        fireEvent.click(screen.getByText("Confirmar rechazo"));
        await waitFor(() => {
            const post = pedidos.find((p) => p.metodo === "POST");
            expect(post).toBeDefined();
            expect(post?.cuerpo).toMatchObject({ id: "hgf-001", accion: "rechazar" });
        });
    });

    it("muestra modelos sugeridos con clave, modelo, costo y costo/seg", async () => {
        servir();
        render(<PanelHiggsfield onClose={() => {}} onChange={() => {}} />);
        expect(await screen.findByText("Modelos sugeridos (catálogo vivo)")).toBeInTheDocument();
        const magi2Elements = await screen.findAllByText("magi_2");
        expect(magi2Elements.length).toBeGreaterThanOrEqual(2);
        expect(await screen.findByText("12.5 créditos")).toBeInTheDocument();
        expect(await screen.findByText("2.5 créd/s")).toBeInTheDocument();
    });

    it("muestra proyectos con emoji, color, descripción, etapa y carpetas", async () => {
        servir();
        render(<PanelHiggsfield onClose={() => {}} onChange={() => {}} />);
        expect(await screen.findByText("Proyectos en Higgsfield")).toBeInTheDocument();
        expect(await screen.findByText("🎨")).toBeInTheDocument();
        const proyectosAlpha = await screen.findAllByText("Proyecto Alpha");
        expect(proyectosAlpha.length).toBeGreaterThanOrEqual(2);
        const etapaElements = await screen.findAllByText("06 Higgsfield");
        expect(etapaElements.length).toBeGreaterThanOrEqual(2);
        expect(await screen.findByText("01 Referencias")).toBeInTheDocument();
        expect(await screen.findByText("04 Finales")).toBeInTheDocument();
    });

    it("botón Cerrar llama a onClose", async () => {
        const onClose = vi.fn();
        servir();
        render(<PanelHiggsfield onClose={onClose} onChange={() => {}} />);
        // Esperar a que el panel cargue completamente
        await screen.findByText("Créditos del mes");
        fireEvent.click(screen.getByRole("button", { name: /Cerrar/ }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});