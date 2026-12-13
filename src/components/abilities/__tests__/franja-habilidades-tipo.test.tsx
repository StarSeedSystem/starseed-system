import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { FranjaHabilidadesTipo } from "../franja-habilidades-tipo";

const base = { clase: "codigo" as const, mostradas: 3, total: 10, filtroAplicado: true, onVerTodas: () => {}, onFiltrar: () => {} };

describe("FranjaHabilidadesTipo", () => {
    afterEach(cleanup);

    it("muestra título, recuento, filtro y Volver al canal", () => {
        render(<FranjaHabilidadesTipo {...base} nombre="state.md" hrefCanal="/metagenesis?canal=principal" />);
        expect(screen.getByRole("heading", { name: "Habilidades para state.md (código)" })).toBeInTheDocument();
        expect(screen.getByRole("status")).toHaveTextContent("3 de 10 habilidades");
        expect(screen.getByTestId("franja-filtro")).toHaveTextContent(/Filtro aplicado/);
        expect(screen.getByText("Volver al canal").closest("a")).toHaveAttribute("href", "/metagenesis?canal=principal");
    });
    it("sin canal y ruta no hay enlace de vuelta", () => {
        render(<FranjaHabilidadesTipo {...base} />);
        expect(screen.queryByText("Volver al canal")).toBeNull();
        expect(screen.getByRole("heading")).toHaveTextContent("Habilidades para archivos de este tipo (código)");
    });
    it("Ver todas llama al callback; sin filtro ofrece volver a filtrar y muestra el motivo", () => {
        const onVerTodas = vi.fn();
        const { rerender } = render(<FranjaHabilidadesTipo {...base} onVerTodas={onVerTodas} />);
        fireEvent.click(screen.getByText("Ver todas"));
        expect(onVerTodas).toHaveBeenCalledOnce();
        const onFiltrar = vi.fn();
        rerender(<FranjaHabilidadesTipo {...base} filtroAplicado={false} motivo="El catálogo no declara etiquetas." onFiltrar={onFiltrar} />);
        expect(screen.queryByText("Ver todas")).toBeNull();
        expect(screen.getByTestId("franja-filtro")).toHaveTextContent("Sin filtro: se muestran todas las habilidades. El catálogo no declara etiquetas.");
        fireEvent.click(screen.getByText("Filtrar por tipo"));
        expect(onFiltrar).toHaveBeenCalledOnce();
    });
    it("muestra que está cargando", () => {
        render(<FranjaHabilidadesTipo {...base} cargando mostradas={0} total={0} />);
        expect(screen.getByRole("status")).toHaveTextContent("Cargando el catálogo");
    });
});
