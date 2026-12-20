/**
 * MGX1220P3 · «Crear enjambre» deja de ir fijo al final de la página: es la sección `crear-enjambre`
 * de «Enjambre y agentes» y, en su sitio de antes, queda un enlace que la abre.
 * Se monta la consola entera sin red (como en centro-mando-plegable.test.tsx).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { AppearanceProvider } from "@/context/appearance-context";

vi.mock("@/components/mando/EspaciosNodos", () => ({
    EspaciosNodos: () => <div data-testid="espacios-nodos-mock" />,
}));

vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
        throw new Error("sin red en las pruebas");
    }),
);
// jsdom no implementa scrollIntoView y el «ir a» baja a las pestañas con él.
Element.prototype.scrollIntoView = vi.fn();
const { CentroMando } = await import("../centro-mando");

afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.unstubAllEnvs();
});

function Consola() {
    return (
        <AppearanceProvider>
            <CentroMando />
        </AppearanceProvider>
    );
}

describe("P3 · Crear enjambre como sección", () => {
    it("el enlace «Crear enjambre →» abre la sección con el asistente dentro", async () => {
        vi.stubEnv("NEXT_PUBLIC_STARSEED_MANDO_TODOS", "1");
        render(<Consola />);
        expect(screen.queryByRole("region", { name: /crear un enjambre/i })).toBeNull();
        fireEvent.click(screen.getByTestId("enlace-crear-enjambre"));
        expect(await screen.findByRole("region", { name: "Asistente para crear un enjambre de Genesis" })).toBeInTheDocument();
        expect(screen.getByRole("tab", { name: "Crear enjambre" })).toHaveAttribute("data-state", "active");
    });

    it("con el asistente apagado no hay enlace y la sección lo explica", async () => {
        vi.stubEnv("NEXT_PUBLIC_STARSEED_MANDO_TODOS", "");
        window.localStorage.setItem("starseed.mando.pestana", "crear-enjambre");
        render(<Consola />);
        expect(screen.queryByTestId("enlace-crear-enjambre")).toBeNull();
        expect(await screen.findByTestId("crear-enjambre-apagado")).toBeInTheDocument();
    });
});
