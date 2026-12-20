/**
 * MGX1220P1 · Cabecera más ligera: «MetaGenesis autónoma», «Reactivar directores» y el «Chat de la
 * dirección» van juntos en la franja plegable «Dirección ahora». Abierta la primera vez y recordada
 * después; plegar OCULTA (no desmonta: el chat y la autónoma siguen vivos).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { useEffect } from "react";
import { AppearanceProvider } from "@/context/appearance-context";
import { CLAVE_FRANJA_DIRECCION, EnFranjaDireccion, FranjaDireccionAhora, ProveedorFranjaDireccion } from "../franja-direccion";

vi.mock("@/components/mando/EspaciosNodos", () => ({
    EspaciosNodos: () => <div data-testid="espacios-nodos-mock" />,
}));
vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
        throw new Error("sin red en las pruebas");
    }),
);
const { CentroMando } = await import("../centro-mando");

afterEach(() => {
    cleanup();
    window.localStorage.clear();
});

const montajes = vi.fn();
function Vivo({ nombre }: { nombre: string }) {
    useEffect(() => {
        montajes(nombre);
    }, [nombre]);
    return <p>{nombre}</p>;
}

function Pagina() {
    return (
        <ProveedorFranjaDireccion>
            <FranjaDireccionAhora>
                <Vivo nombre="autónoma" />
            </FranjaDireccionAhora>
            <div data-testid="consola">
                <EnFranjaDireccion lugar="reactivador">
                    <Vivo nombre="reactivador" />
                </EnFranjaDireccion>
                <EnFranjaDireccion lugar="chat">
                    <Vivo nombre="chat" />
                </EnFranjaDireccion>
            </div>
        </ProveedorFranjaDireccion>
    );
}

describe("P1 · Franja «Dirección ahora»", () => {
    it("reúne autónoma, reactivador y chat, en ese orden, abierta la primera vez", async () => {
        render(<Pagina />);
        const franja = screen.getByRole("region", { name: "Dirección ahora" });
        const contenido = await within(franja).findByText("chat");
        expect(contenido).toBeVisible();
        expect(within(franja).getAllByText(/^(autónoma|reactivador|chat)$/).map((p) => p.textContent)).toEqual([
            "autónoma",
            "reactivador",
            "chat",
        ]);
        expect(within(screen.getByTestId("consola")).queryByText("chat")).toBeNull();
        expect(screen.getByRole("button", { name: /Plegar «Dirección ahora»/ })).toHaveAttribute("aria-expanded", "true");
    });

    it("plegar oculta sin desmontar y se recuerda al volver", async () => {
        montajes.mockClear();
        render(<Pagina />);
        await screen.findByText("chat");
        const boton = screen.getByRole("button", { name: /Plegar «Dirección ahora»/ });
        fireEvent.click(boton);
        expect(boton).toHaveAttribute("aria-expanded", "false");
        expect(screen.getByText("chat")).not.toBeVisible();
        expect(screen.getByText("autónoma")).not.toBeVisible();
        expect(montajes.mock.calls.filter(([n]) => n === "chat")).toHaveLength(1);
        expect(window.localStorage.getItem(CLAVE_FRANJA_DIRECCION)).toBe("0");

        cleanup();
        render(<Pagina />);
        expect(await screen.findByRole("button", { name: /Desplegar «Dirección ahora»/ })).toHaveAttribute("aria-expanded", "false");
    });

    it("sin franja (otros usos), cada pieza sale donde estaba", () => {
        render(
            <div data-testid="suelta">
                <EnFranjaDireccion lugar="chat">
                    <p>chat</p>
                </EnFranjaDireccion>
            </div>,
        );
        expect(within(screen.getByTestId("suelta")).getByText("chat")).toBeInTheDocument();
    });

    it("en la consola de verdad, «Reactivar directores» se pinta dentro de la franja", async () => {
        render(
            <AppearanceProvider>
                <ProveedorFranjaDireccion>
                    <FranjaDireccionAhora>
                        <p>autónoma</p>
                    </FranjaDireccionAhora>
                    <CentroMando />
                </ProveedorFranjaDireccion>
            </AppearanceProvider>,
        );
        const franja = screen.getByRole("region", { name: "Dirección ahora" });
        expect(await within(franja).findByRole("region", { name: "Reactivador de directores" })).toBeInTheDocument();
    });
});
