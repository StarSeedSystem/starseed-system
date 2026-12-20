/**
 * MGX1220P2 · En la consola de verdad: el pulso abre compacto (solo avisos y peligros, con «N van
 * bien» por familia) y «Ver los N medidores» despliega las cuatro familias enteras, como antes.
 * La red solo contesta `/api/mando/estado` con un estado vacío; todo lo demás cae.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { AppearanceProvider } from "@/context/appearance-context";

vi.mock("@/components/mando/EspaciosNodos", () => ({
    EspaciosNodos: () => <div data-testid="espacios-nodos-mock" />,
}));

/** Un `EstadoMando` sin trabajo: todo vacío, nada inventado. */
const ESTADO_VACIO = {
    generadoEn: new Date(0).toISOString(),
    mandoActivo: true,
    relevo: { eventos: [] },
    olas: [],
    tareas: [],
    latidos: [],
    agentes: { activos: 0, orquestadores: 0, capacidad: 3, memoriaLibreMb: null, holgado: true },
    enjambres: [],
    fila: [],
    enjambreEnMarcha: false,
    informes: [],
    uso: [],
    revisiones: [],
    repo: null,
    veredictos: [],
};

vi.stubGlobal(
    "fetch",
    vi.fn(async (entrada: RequestInfo | URL) => {
        const url = String(entrada);
        if (url.startsWith("/api/mando/estado")) {
            return new Response(JSON.stringify(ESTADO_VACIO), { status: 200, headers: { "content-type": "application/json" } });
        }
        throw new Error("sin red en las pruebas");
    }),
);
Element.prototype.scrollIntoView = vi.fn();
const { CentroMando } = await import("../centro-mando");

afterEach(() => {
    cleanup();
    window.localStorage.clear();
});

describe("P2 · Pulso compacto en la consola", () => {
    it("abre compacto y «Ver los N medidores» despliega las 4 familias enteras", async () => {
        render(
            <AppearanceProvider>
                <CentroMando />
            </AppearanceProvider>,
        );
        const boton = await screen.findByTestId("boton-ver-medidores", undefined, { timeout: 4000 });
        const total = Number(/Ver los (\d+) medidores/.exec(boton.textContent ?? "")?.[1]);
        expect(total).toBeGreaterThan(10);
        expect(boton).toHaveAttribute("aria-expanded", "false");
        const familias = document.getElementById("mando-familias-pulso");
        expect(familias).not.toBeNull();
        const compactas = within(familias as HTMLElement).queryAllByRole("listitem").length;
        expect(compactas).toBeLessThan(total);

        fireEvent.click(boton);
        expect(boton).toHaveAttribute("aria-expanded", "true");
        expect(within(familias as HTMLElement).getAllByRole("listitem")).toHaveLength(total);
        for (const titulo of ["El trabajo ahora", "Lo que sale", "Modelos y créditos", "Esta Mac y los nodos"]) {
            expect(within(familias as HTMLElement).getByRole("region", { name: titulo })).toBeInTheDocument();
        }
    });
});
