// @vitest-environment jsdom
/** REP1222A · la sección enseña nodos, sugerencias por entidad y el plan del modelo elegido. */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ALCANCE_PROPIO } from "../piezas";
import { SeccionReparto } from "../seccion-reparto";
import { catalogoRecursos } from "@/lib/recursos-ia/catalogo";
import type { InventarioRecursos } from "@/lib/recursos-ia/tipos";

vi.mock("@/lib/consumo/usuario", () => ({ uidActual: async () => null }));

const nodo = (id: string, nombre: string, esEsta: boolean) => ({
    id, nombre, online: true, esEsta, vias: [esEsta ? "local" : "malla-local"],
    procesadores: [{ id: `${id}:cpu`, tipo: "cpu", nombre, neuronaId: id, via: "local", disponible: true, so: "Linux", arquitectura: "x86_64", aceleradores: ["avx2"], nucleos: 8, ramGb: 16, ramLibreGb: 6, fuente: "detectado" }],
    almacenes: [{ id: `${id}:interno`, tipo: "neurona-local", etiqueta: "Disco", neuronaId: id, libreGb: 200, totalGb: 400, lecturaMBs: 500, via: "local", persistente: true, privado: true, disponible: true, fuente: "detectado" }],
});
const INV = { generado: "2026-12-22T00:00:00Z", estaNeuronaId: "a", neuronas: [nodo("a", "Taller", true), nodo("b", "Salón", false)], almacenesSueltos: [], procesadoresSueltos: [], avisos: [] } as unknown as InventarioRecursos;

afterEach(cleanup);

describe("SeccionReparto", () => {
    it("sugiere para Astraura y sus bots, y reparte entre dos nodos lo que no cabe en uno", async () => {
        const alElegir = vi.fn();
        render(<SeccionReparto inv={INV} catalogo={catalogoRecursos()} alcance={ALCANCE_PROPIO} tamanos={{}} alElegir={alElegir} />);
        expect(screen.getByLabelText("Memoria que presta cada nodo")).toHaveTextContent("Taller");
        await waitFor(() => expect(screen.getAllByTestId("sugerencia-entidad").length).toBeGreaterThan(1));
        expect(screen.getAllByTestId("sugerencia-entidad")[0]).toHaveTextContent("Astraura");

        fireEvent.change(screen.getByRole("combobox"), { target: { value: "gemma-4-12b-qat-q4" } });
        const plan = screen.getByTestId("plan-reparto");
        expect(plan).toHaveAttribute("data-modo", "repartido");
        expect(plan).toHaveTextContent("Taller");
        expect(plan).toHaveTextContent("Salón");
        fireEvent.click(plan.querySelector("button")!);
        expect(alElegir).toHaveBeenCalledWith(expect.objectContaining({ modeloId: "gemma-4-12b-qat-q4", almacen: expect.objectContaining({ id: "a:interno" }) }));
    });
});
