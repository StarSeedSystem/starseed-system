import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import {
    FASES_PRODUCCION,
    PanelProduccion,
    PanelProduccionCasos,
    agruparCasosProduccion,
    normalizarCasosProduccion,
    normalizarEstado,
} from "../panel-produccion";

const fetchOriginal = globalThis.fetch;
const pedidos: { url: string; cuerpo?: unknown; metodo?: string }[] = [];

afterEach(() => {
    cleanup();
    globalThis.fetch = fetchOriginal;
    pedidos.length = 0;
});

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
});

const casosCrudos = [
    { id: 2, nombre: "Guion del caso 2", estado: "decides", fase: 2, hay: "guion v1", falta: "tu sí" },
    { id: 1, nombre: "Storyboard del caso 1", estado: "trabajo", fase: 1, hay: "bocetos", falta: "pasar a 3D" },
    { id: 3, nombre: "Caso en pausa", estado: "pausa", fase: 4 },
    { id: 4, nombre: "Caso listo", estado: "listo", fase: 5, enlace: "https://drive.google.com/doc/4" },
    { id: 5, nombre: "Caso descartado", estado: "descartado", fase: 0 },
    { id: 0, nombre: "sin id" },
    { nombre: "sin id tampoco" },
];

describe("normalizarCasosProduccion (pura)", () => {
    it("ordena, clampa la fase y descarta lo que no tiene número", () => {
        const casos = normalizarCasosProduccion({ casos: casosCrudos });
        expect(casos.map((c) => c.id)).toEqual([1, 2, 3, 4, 5]);
        expect(casos.find((c) => c.id === 2)?.fase).toBe(2);
        expect(normalizarCasosProduccion([{ id: 6, fase: 99 }])[0].fase).toBe(FASES_PRODUCCION.length - 1);
        expect(normalizarCasosProduccion([{ id: 7, fase: -2 }])[0].fase).toBe(0);
        expect(normalizarCasosProduccion("no-json")).toEqual([]);
    });

    it("normaliza estado e historial y conserva enlace", () => {
        const [caso] = normalizarCasosProduccion([
            { id: 8, estado: "DESCONOCIDO", historial: [{ fecha: "hoy", que: "avanzó" }, "basura"] },
        ]);
        expect(caso.estado).toBe("trabajo");
        expect(caso.historial).toEqual([{ fecha: "hoy", que: "avanzó", de: "", prueba: "" }]);
        expect(caso.enlace).toBe("");
    });
});

describe("agruparCasosProduccion (pura)", () => {
    it("respeta el orden, manda pausa a espera y excluye descartado", () => {
        const grupos = agruparCasosProduccion(normalizarCasosProduccion(casosCrudos));
        expect(grupos.map((g) => g.clave)).toEqual(["decides", "trabajo", "espera", "listo"]);
        expect(grupos[0].casos.map((c) => c.id)).toEqual([2]);
        expect(grupos[1].casos.map((c) => c.id)).toEqual([1]);
        expect(grupos[2].casos.map((c) => c.id)).toEqual([3]);
        expect(grupos[3].casos.map((c) => c.id)).toEqual([4]);
    });
});

function servirCasos(casos: unknown, estadoHttp = 200) {
    globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
        const u = String(url);
        pedidos.push({ url: u, cuerpo: init?.body ? JSON.parse(String(init.body)) : undefined, metodo: init?.method });
        if (init?.method === "POST") return new Response(JSON.stringify({ ok: true }), { status: 200 });
        return new Response(JSON.stringify({ casos }), { status: estadoHttp });
    }) as typeof fetch;
}

describe("PanelProduccionCasos", () => {
    it("pinta los grupos, las tarjetas y la barra de fases", async () => {
        servirCasos(casosCrudos);
        render(<PanelProduccionCasos />);
        expect(await screen.findByText("Guion del caso 2")).toBeInTheDocument();
        expect(screen.getByRole("region", { name: "Producción audiovisual" })).toBeInTheDocument();
        for (const titulo of ["Te toca decidir", "En trabajo", "En espera de tu pedido", "Listo"]) {
            expect(screen.getByRole("heading", { level: 4, name: new RegExp(titulo) })).toBeInTheDocument();
        }
        expect(screen.getByText("Fase 3 de 6 · Storyboard")).toBeInTheDocument();
        expect(screen.getAllByTestId("barra-fases-produccion")).toHaveLength(4);
        expect(screen.queryByText("Caso descartado")).not.toBeInTheDocument();
    });

    it("Adelante manda el caso y la acción si a la API de casos", async () => {
        servirCasos(casosCrudos);
        render(<PanelProduccionCasos />);
        fireEvent.click(await screen.findByRole("button", { name: /Adelante/ }));
        expect(await screen.findByText("Guion del caso 2")).toBeInTheDocument();
        const post = pedidos.find((p) => p.metodo === "POST");
        expect(post?.url).toBe("/api/mando/casos");
        expect(post?.cuerpo).toEqual({ caso: 2, accion: "si" });
    });

    it("Cambiar abre el formulario y envía el texto del cambio", async () => {
        servirCasos(casosCrudos);
        render(<PanelProduccionCasos />);
        fireEvent.click(await screen.findByRole("button", { name: /Cambiar/ }));
        fireEvent.change(screen.getByLabelText(/Qué quieres cambiar/), { target: { value: "más corto" } });
        fireEvent.click(screen.getByRole("button", { name: /Enviar cambios/ }));
        const post = pedidos.find((p) => p.metodo === "POST");
        expect(post?.cuerpo).toEqual({ caso: 2, accion: "cambios", texto: "más corto" });
    });

    it("un 404 avisa de que el panel solo existe en local", async () => {
        servirCasos([], 404);
        render(<PanelProduccionCasos />);
        expect(await screen.findByRole("alert")).toHaveTextContent(/solo existe en local/);
    });

    it("sin casos muestra el vacío sin romper", async () => {
        servirCasos([]);
        render(<PanelProduccionCasos />);
        expect(await screen.findByText("Sin casos de producción todavía.")).toBeInTheDocument();
    });
});
