import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import React from "react";

import { AppearanceProvider } from "@/context/appearance-context";
import { LineaVersionesCapas as Base } from "../linea-versiones-capas";

const LineaVersionesCapas = () => (
    <AppearanceProvider>
        <Base />
    </AppearanceProvider>
);
import { reunirCapas, parsearRegistro } from "@/lib/mando/versiones-capas";

const fetchOriginal = globalThis.fetch;
const pedidos: { url: string; metodo?: string; cuerpo?: Record<string, unknown> }[] = [];
afterEach(() => {
    cleanup();
    globalThis.fetch = fetchOriginal;
    pedidos.length = 0;
});

const SHA = "d".repeat(40);
const registro = parsearRegistro([
    JSON.stringify({ t: new Date(Date.now() - 3 * 3600_000).toISOString(), capa: "servicios", medio: "los servicios de MetaGenesis", sha: SHA, n_commits: 4, resumen: "cuatro arreglos", cambios: ["Director de pruebas", "Autopublicar"], estado: "aplicada", canal: "contactos", tareas: ["T1"], quien: "director" }),
    JSON.stringify({ t: new Date().toISOString(), capa: "nativa", sha: "e".repeat(40), n_commits: 2, estado: "en-lista", canal: "general" }),
]);

function datos(lista?: unknown) {
    return reunirCapas({ registro, lista, pantalla: { build_servido: "B7", estado: "al-dia", t: 1_765_000_000 } });
}

function servir(respuesta: unknown, postRespuesta: { status?: number; cuerpo?: unknown } = {}) {
    globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
        pedidos.push({ url: String(url), metodo: init?.method, cuerpo: init?.body ? JSON.parse(String(init.body)) : undefined });
        if (init?.method === "POST") return new Response(JSON.stringify(postRespuesta.cuerpo ?? { ok: true }), { status: postRespuesta.status ?? 200 });
        return new Response(JSON.stringify(respuesta), { status: 200 });
    }) as typeof fetch;
}

const LISTA = { id: "g1", estado: "esperando-aprobacion", n_peticiones: 3, cambios: ["Botón nuevo", "Icono de la app"], commit: SHA, abierto_en: new Date(Date.now() - 600_000).toISOString(), hoy: { lanzadas: 1, tope: 2 } };

describe("LineaVersionesCapas", () => {
    it("pinta una tarjeta por capa con medio, última versión y enlaces al canal y al commit", async () => {
        servir(datos());
        render(<LineaVersionesCapas />);
        const serv = await screen.findByTestId("capa-servicios");
        expect(within(serv).getByText("Servicios")).toBeInTheDocument();
        expect(within(serv).getByText(/Llega por los servicios de MetaGenesis/)).toBeInTheDocument();
        expect(within(serv).getByText(/dddddd/)).toBeInTheDocument();
        expect(within(serv).getByText(/No hace falta reinstalar nada/)).toBeInTheDocument();
        for (const n of ["Datos", "Modelos", "Caché sin conexión", "Interfaz (web)", "Apps instaladas"]) expect(screen.getByText(n)).toBeInTheDocument();
        expect(within(screen.getByTestId("capa-nativa")).getByText(/Hace falta compilar/)).toBeInTheDocument();
        expect(within(screen.getByTestId("capa-datos")).getByText(/Sin dato/)).toBeInTheDocument();
        expect(within(screen.getByTestId("capa-interfaz")).getByText(/Pantalla de MetaGenesis: build B7/)).toBeInTheDocument();

        fireEvent.click(within(serv).getByRole("button", { name: /Ver la línea de tiempo/ }));
        expect(within(serv).getByText("Director de pruebas")).toBeInTheDocument();
        expect(within(serv).getByRole("link", { name: /Ver canal/ })).toHaveAttribute("href", "/genesis?pestana=director&canal=contactos");
        expect(within(serv).getByRole("link", { name: /Ver commit/ })).toHaveAttribute("href", `https://github.com/StarSeedSystem/starseed-system/commit/${SHA}`);
    });

    it("sin grupo dice «No hay compilaciones en espera»", async () => {
        servir(datos());
        render(<LineaVersionesCapas />);
        expect(await screen.findByText("No hay compilaciones en espera.")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Aprobar" })).toBeNull();
    });

    it("con grupo en espera enseña sus cambios y Aprobar manda la orden con el cuerpo exacto", async () => {
        servir(datos(LISTA));
        render(<LineaVersionesCapas />);
        const seccion = await screen.findByTestId("compilaciones-en-lista");
        expect(within(seccion).getByText("Botón nuevo")).toBeInTheDocument();
        expect(within(seccion).getByText(/3 peticiones juntas/)).toBeInTheDocument();
        expect(within(seccion).getByText(/hoy van 1 de 2 compilaciones/)).toBeInTheDocument();
        fireEvent.click(within(seccion).getByRole("button", { name: "Aprobar" }));
        await waitFor(() => expect(pedidos.find((p) => p.metodo === "POST")).toBeTruthy());
        const p = pedidos.find((x) => x.metodo === "POST")!;
        expect(p.url).toBe("/api/mando/lanzamientos/pruebas/control");
        expect(p.cuerpo).toEqual({ accion: "aprobar-compilacion", grupo: "g1" });
        expect(await within(seccion).findByRole("status")).toHaveTextContent(/Aprobada/);
    });

    it("Rechazar manda rechazar-compilacion y un error del servidor se dice en llano", async () => {
        servir(datos(LISTA), { status: 409, cuerpo: { error: "El director no corre." } });
        render(<LineaVersionesCapas />);
        const seccion = await screen.findByTestId("compilaciones-en-lista");
        fireEvent.click(within(seccion).getByRole("button", { name: "Rechazar" }));
        expect(await within(seccion).findByRole("alert")).toHaveTextContent("El director no corre.");
        expect(pedidos.find((x) => x.metodo === "POST")!.cuerpo).toEqual({ accion: "rechazar-compilacion", grupo: "g1" });
    });

    it("si la lectura falla lo dice y no inventa nada", async () => {
        globalThis.fetch = (async () => new Response(JSON.stringify({ error: "No se pudo leer la línea de versiones." }), { status: 500 })) as typeof fetch;
        render(<LineaVersionesCapas />);
        expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo leer la línea de versiones.");
        expect(screen.queryByTestId("capa-servicios")).toBeNull();
    });
});
