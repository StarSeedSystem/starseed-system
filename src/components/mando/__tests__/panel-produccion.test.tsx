import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import { PanelProduccion, normalizarEstado } from "../panel-produccion";

const fetchOriginal = globalThis.fetch;
const pedidos: { url: string; cuerpo?: unknown; metodo?: string }[] = [];

afterEach(() => {
    cleanup();
    globalThis.fetch = fetchOriginal;
    pedidos.length = 0;
    vi.unstubAllGlobals();
});

function respuesta(cuerpo: unknown, status = 200) {
    return Promise.resolve(new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } }));
}

function promesaPendiente() {
    return new Promise<Response>(() => {});
}

const estadoCrudo = {
    actualizadoEn: "2026-10-05T12:00:00Z",
    candidatos: [
        {
            tid: "ZX1",
            sha: "abc12345def",
            titulo: "Puente del chat",
            puertas: {
                elegibilidad: "ok",
                seguridad: { estado: "ok", detalle: "sin secretos" },
                coherencia: "corriendo",
                pruebas: "omitida",
                publicar: "falla",
            },
        },
    ],
    medios: { web: { sha: "abc12345def" }, mando: "def67890abc" },
    ultimas: [
        { sha: "111aaa", cuando: "2026-10-04 10:00", revertida: false },
        { sha: "222bbb", cuando: "2026-10-05 09:00", resultado: "revertida" },
    ],
};

function servir(config?: { pausada?: boolean }) {
    globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
        const u = String(url);
        pedidos.push({ url: u, cuerpo: init?.body ? JSON.parse(String(init.body)) : undefined, metodo: init?.method });
        if (init?.method === "POST") return new Response(JSON.stringify({ ok: true }), { status: 200 });
        return new Response(
            JSON.stringify({
                estado: estadoCrudo,
                config: { modo: "seco" },
                pausada: config?.pausada === true,
                vetos: 2,
                actualizadoEn: "2026-10-05T12:00:01Z",
            }),
            { status: 200 },
        );
    }) as typeof fetch;
}

describe("normalizarEstado (pura)", () => {
    it("devuelve un estado vacío coherente cuando no hay archivo", () => {
        expect(normalizarEstado(null)).toEqual({ actualizadoEn: null, candidatos: [], medios: [], publicaciones: [] });
        expect(normalizarEstado("no-json")).toEqual({ actualizadoEn: null, candidatos: [], medios: [], publicaciones: [] });
    });

    it("normaliza puertas como string u objeto, medios como objeto y recorta a 10 publicaciones", () => {
        const visto = normalizarEstado({
            ...estadoCrudo,
            ultimas: Array.from({ length: 14 }, (_, i) => ({ sha: `s${i}`, cuando: `c${i}` })),
        });
        const c = visto.candidatos[0];
        expect(c.tid).toBe("ZX1");
        expect(c.sha).toBe("abc12345");
        expect(c.puertas.map((p) => p.estado)).toEqual(["ok", "ok", "corriendo", "omitida", "falla"]);
        expect(c.puertas[1].detalle).toBe("sin secretos");
        expect(visto.medios).toEqual([
            { nombre: "web", sha: "abc12345" },
            { nombre: "mando", sha: "def67890" },
        ]);
        expect(visto.publicaciones).toHaveLength(10);
        expect(visto.publicaciones[0].sha).toBe("s13");
    });

    it("marca la reversión por bandera o por resultado", () => {
        const visto = normalizarEstado(estadoCrudo);
        expect(visto.publicaciones[0]).toMatchObject({ sha: "222bbb", revertida: true });
        expect(visto.publicaciones[1]).toMatchObject({ sha: "111aaa", revertida: false });
    });

    it("normaliza candidatos con tid, sha recortado, título y puertas", () => {
        const crudo = {
            candidatos: [
                { tid: "TG1", sha: "sha-largo-123", titulo: "Tarea uno", puertas: { a: "ok", b: "falla" } },
                { tarea: "TG2", sha: "corto", titulo: "Tarea dos" },
            ],
        };
        const visto = normalizarEstado(crudo);
        expect(visto.candidatos).toHaveLength(2);
        expect(visto.candidatos[0]).toMatchObject({ tid: "TG1", sha: "sha-larg", titulo: "Tarea uno" });
        expect(visto.candidatos[0].puertas.map((p) => p.estado)).toEqual(["ok", "falla"]);
        expect(visto.candidatos[1]).toMatchObject({ tid: "TG2", sha: "corto", titulo: "Tarea dos" });
    });

    it("normaliza medios desde array y objeto", () => {
        const crudo = { medios: [{ nombre: "web", sha: "abc123" }, { medio: "mando", sha: "def456" }] };
        const visto = normalizarEstado(crudo);
        expect(visto.medios).toEqual([{ nombre: "web", sha: "abc123" }, { nombre: "mando", sha: "def456" }]);

        const crudoObj = { medios: { web: { sha: "aaa" }, mando: "bbb" } };
        const visto2 = normalizarEstado(crudoObj);
        expect(visto2.medios).toEqual([{ nombre: "web", sha: "aaa" }, { nombre: "mando", sha: "bbb" }]);
    });

    it("normaliza publicaciones con fecha desde varios campos y límite 10", () => {
        const crudo = {
            ultimas: [
                { sha: "1", cuando: "2026-01-01", revertida: false },
                { sha: "2", fecha: "2026-01-02", resultado: "revertida" },
                { sha: "3", hora: "2026-01-03" },
            ],
        };
        const visto = normalizarEstado(crudo);
        expect(visto.publicaciones).toHaveLength(3);
        expect(visto.publicaciones[0]).toMatchObject({ sha: "3", cuando: "2026-01-03", revertida: false });
        expect(visto.publicaciones[1]).toMatchObject({ sha: "2", cuando: "2026-01-02", revertida: true });
        expect(visto.publicaciones[2]).toMatchObject({ sha: "1", cuando: "2026-01-01", revertida: false });
    });

    it("ignora entradas no objeto en arrays", () => {
        const crudo = { candidatos: ["no-objeto", { tid: "OK", sha: "123" }], medios: [null, { nombre: "web", sha: "1" }] };
        const visto = normalizarEstado(crudo);
        expect(visto.candidatos).toHaveLength(1);
        expect(visto.medios).toHaveLength(1);
    });
});

describe("PanelProduccion", () => {
    it("pinta lote, medios, publicaciones y el modo", async () => {
        servir();
        render(<PanelProduccion />);
        expect(await screen.findByText("Puente del chat")).toBeInTheDocument();
        expect(screen.getByRole("region", { name: "Producción" })).toBeInTheDocument();
        expect(screen.getByText("modo seco")).toBeInTheDocument();
        expect(screen.getByText("sin secretos")).toBeInTheDocument();
        expect(screen.getByText("web")).toBeInTheDocument();
        expect(screen.getByText("revertida")).toBeInTheDocument();
    });

    it("muestra estado de carga mientras no hay datos", async () => {
        let resolver: (value: Response) => void;
        const promesa = new Promise<Response>((r) => { resolver = r; });
        globalThis.fetch = vi.fn(() => promesa);
        render(<PanelProduccion />);
        expect(screen.getByText("Leyendo el estado del director…")).toBeInTheDocument();
        const respuesta_ = await respuesta({ estado: estadoCrudo, config: { modo: "seco" }, pausada: false, vetos: 0 });
        resolver!(respuesta_);
        await waitFor(() => expect(screen.queryByText("Leyendo el estado del director…")).toBeNull());
    });

    it("muestra error cuando la API falla con 404", async () => {
        globalThis.fetch = vi.fn(() => respuesta({ error: "No encontrado" }, 404));
        render(<PanelProduccion />);
        expect(await screen.findByText("El director de producción solo existe en local.")).toBeInTheDocument();
    });

    it("muestra error 401 con mensaje genérico", async () => {
        globalThis.fetch = vi.fn(() => respuesta({ error: "No autorizado" }, 401));
        render(<PanelProduccion />);
        expect(await screen.findByText("No se pudo leer la producción (HTTP 401).")).toBeInTheDocument();
    });

    it("muestra error 500 con mensaje genérico", async () => {
        globalThis.fetch = vi.fn(() => respuesta({ error: "Error interno" }, 500));
        render(<PanelProduccion />);
        expect(await screen.findByText("No se pudo leer la producción (HTTP 500).")).toBeInTheDocument();
    });

    it("muestra mensaje cuando no hay candidatas", async () => {
        globalThis.fetch = vi.fn(() => respuesta({ estado: { candidatos: [] }, config: { modo: "seco" }, pausada: false, vetos: 0 }));
        render(<PanelProduccion />);
        expect(await screen.findByText("Sin candidatas a la espera de puertas.")).toBeInTheDocument();
    });

    it("muestra mensaje cuando no hay medios", async () => {
        globalThis.fetch = vi.fn(() => respuesta({ estado: { medios: [] }, config: { modo: "seco" }, pausada: false, vetos: 0 }));
        render(<PanelProduccion />);
        expect(await screen.findByText("Todavía no hay ningún medio confirmado.")).toBeInTheDocument();
    });

    it("muestra mensaje cuando no hay publicaciones", async () => {
        globalThis.fetch = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => respuesta({ estado: { ultimas: [] }, config: { modo: "seco" }, pausada: false, vetos: 0 }));
        render(<PanelProduccion />);
        expect(await screen.findByText("Nada publicado aún por este director.")).toBeInTheDocument();
    });

    it("Pausar manda {accion: pausar} y con pausa activa el botón ofrece Reanudar", async () => {
        servir({ pausada: true });
        render(<PanelProduccion />);
        const boton = await screen.findByRole("button", { name: /Reanudar/ });
        expect(boton).toHaveAttribute("aria-pressed", "true");
        expect(screen.getByText("pausada")).toBeInTheDocument();
        fireEvent.click(boton);
        const post = pedidos.find((p) => p.metodo === "POST");
        expect(post?.cuerpo).toEqual({ accion: "reanudar" });
    });

    it("Pausar manda {accion: pausar} cuando no está pausado", async () => {
        servir();
        render(<PanelProduccion />);
        const boton = await screen.findByRole("button", { name: /Pausar/ });
        expect(boton).toHaveAttribute("aria-pressed", "false");
        fireEvent.click(boton);
        const post = pedidos.find((p) => p.metodo === "POST");
        expect(post?.cuerpo).toEqual({ accion: "pausar" });
    });

    it("Vetar abre el formulario y manda clave y motivo", async () => {
        servir();
        render(<PanelProduccion />);
        fireEvent.click(await screen.findByRole("button", { name: /Vetar/ }));
        fireEvent.change(screen.getByLabelText(/Sha o tarea a vetar/), { target: { value: "abc12345" } });
        fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: "rompe el chat" } });
        fireEvent.click(screen.getByRole("button", { name: /Confirmar veto/ }));
        expect(await screen.findByText("Puente del chat")).toBeInTheDocument();
        const post = pedidos.find((p) => p.metodo === "POST");
        expect(post?.cuerpo).toEqual({ accion: "vetar", clave: "abc12345", motivo: "rompe el chat" });
    });

    it("Vetar: botón Confirmar veto deshabilitado sin clave", async () => {
        servir();
        render(<PanelProduccion />);
        fireEvent.click(await screen.findByRole("button", { name: /Vetar/ }));
        const boton = screen.getByRole("button", { name: /Confirmar veto/ });
        expect(boton).toBeDisabled();
        fireEvent.change(screen.getByLabelText(/Sha o tarea a vetar/), { target: { value: "algo" } });
        expect(boton).not.toBeDisabled();
    });

    it("Vetar: cerrar formulario con segundo clic en Vetar", async () => {
        servir();
        render(<PanelProduccion />);
        fireEvent.click(await screen.findByRole("button", { name: /Vetar/ }));
        expect(screen.getByLabelText(/Sha o tarea a vetar/)).toBeInTheDocument();
        fireEvent.click(await screen.findByRole("button", { name: /Vetar/ }));
        expect(screen.queryByLabelText(/Sha o tarea a vetar/)).toBeNull();
    });

    it("renderiza InterruptorAutopublicacion en modo compacto", async () => {
        servir();
        render(<PanelProduccion />);
        expect(await screen.findByText("Autopublicación")).toBeInTheDocument();
        expect(screen.getByTestId("interruptor-autopublicacion")).toBeInTheDocument();
    });

    it("deshabilita botones cuando no hay datos", async () => {
        globalThis.fetch = vi.fn(() => promesaPendiente());
        render(<PanelProduccion />);
        expect(screen.getByRole("button", { name: /Pausar/ })).toBeDisabled();
        expect(screen.getByRole("button", { name: /Vetar/ })).toBeDisabled();
    });

    it("deshabilita botones mientras hay acción en curso", async () => {
        servir();
        render(<PanelProduccion />);
        const botonPausar = await screen.findByRole("button", { name: /Pausar/ });
        fireEvent.click(botonPausar);
        expect(botonPausar).toBeDisabled();
    });
});
