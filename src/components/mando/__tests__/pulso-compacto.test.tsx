/**
 * MGX1220P2 · El pulso compacto en pantalla: cada familia enseña solo lo que pide atención y
 * cuántas van bien; «Ver los N medidores» despliega la vista entera y la elección se recuerda.
 */
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { BotonVerMedidores, FamiliaPulso, usePulsoCompacto } from "../pulso-compacto";
import { CLAVE_PULSO_COMPACTO } from "@/lib/mando/pulso-compacto";

afterEach(() => {
    cleanup();
    window.localStorage.clear();
});

const ITEMS = [
    { llave: "Agentes", tono: "ok", nodo: <span>Agentes</span> },
    { llave: "Bloqueadas", tono: "peligro", nodo: <span>Bloqueadas</span> },
    { llave: "Listas", tono: "normal", nodo: <span>Listas</span> },
    { llave: "Fallidas", tono: "aviso", nodo: <span>Fallidas</span> },
];

function Pulso() {
    const [compacto, alternar] = usePulsoCompacto();
    return (
        <div>
            <BotonVerMedidores compacto={compacto} total={5} alAlternar={alternar} controla="familias" />
            <div id="familias">
                <FamiliaPulso
                    id="trabajo"
                    titulo="El trabajo ahora"
                    items={ITEMS}
                    extra={{ nodo: <span>IDEs</span>, abierto: false }}
                    compacto={compacto}
                />
            </div>
        </div>
    );
}

describe("P2 · Pulso compacto", () => {
    it("por defecto solo se ven avisos y peligros, con el recuento de lo que va bien", async () => {
        render(<Pulso />);
        const familia = screen.getByRole("region", { name: "El trabajo ahora" });
        expect(within(familia).getByText("Bloqueadas")).toBeInTheDocument();
        expect(within(familia).getByText("Fallidas")).toBeInTheDocument();
        expect(within(familia).queryByText("Agentes")).toBeNull();
        expect(within(familia).queryByText("IDEs")).toBeNull();
        expect(screen.getByTestId("pulso-bien-trabajo")).toHaveTextContent("2 van bien");
        const boton = screen.getByRole("button", { name: "Ver los 5 medidores" });
        expect(boton).toHaveAttribute("aria-expanded", "false");
        expect(boton).toHaveAttribute("aria-controls", "familias");
    });

    it("«Ver los N medidores» despliega la vista entera, sin recuento, y se recuerda", () => {
        render(<Pulso />);
        fireEvent.click(screen.getByRole("button", { name: "Ver los 5 medidores" }));
        const familia = screen.getByRole("region", { name: "El trabajo ahora" });
        expect(within(familia).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
            "Agentes",
            "Bloqueadas",
            "Listas",
            "Fallidas",
            "IDEs",
        ]);
        expect(screen.queryByTestId("pulso-bien-trabajo")).toBeNull();
        expect(window.localStorage.getItem(CLAVE_PULSO_COMPACTO)).toBe("0");
        const volver = screen.getByRole("button", { name: "Ver solo los avisos" });
        expect(volver).toHaveAttribute("aria-expanded", "true");

        cleanup();
        render(<Pulso />);
        expect(screen.getByRole("button", { name: "Ver solo los avisos" })).toBeInTheDocument();
    });

    it("una pastilla abierta sigue a la vista aunque vaya bien", async () => {
        render(
            <FamiliaPulso
                id="maquina"
                titulo="Esta Mac y los nodos"
                items={[{ llave: "Memoria", tono: "ok", abierto: true, nodo: <span>Memoria</span> }]}
                extra={{ nodo: <span>IDEs</span>, abierto: true }}
                panel={<p>detalle</p>}
                compacto
            />,
        );
        await act(async () => {});
        expect(screen.getByText("Memoria")).toBeInTheDocument();
        expect(screen.getByText("IDEs")).toBeInTheDocument();
        expect(screen.getByText("detalle")).toBeInTheDocument();
    });
});
