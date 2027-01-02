// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CreationCenter } from "@/components/creacion/centro-creacion";
import { ESCENAS_GUIADAS, rutaEscena } from "@/lib/creacion/escenas-guiadas";

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), area: "" }));
vi.mock("next/navigation", () => ({
    useRouter: () => nav,
    useSearchParams: () => new URLSearchParams({ area: nav.area }),
}));

const abrir = (area: string) => { nav.area = area; render(<CreationCenter />); };
const nombres = (texto: boolean) => ESCENAS_GUIADAS.filter((e) => (e.medio === "texto") === texto).map((e) => e.nombre);
const visibles = () => ESCENAS_GUIADAS.map((e) => e.nombre).filter((n) => screen.queryByRole("button", { name: n }));

afterEach(() => { cleanup(); nav.push.mockClear(); });

describe("guías de Astraura en el Centro de Creación", () => {
    it("«Escenas 3D» enseña las de escena y cada botón abre su petición", () => {
        abrir("escena");
        expect(visibles()).toEqual(nombres(false));
        fireEvent.click(screen.getByRole("button", { name: "Consola retro en 3D" }));
        expect(nav.push).toHaveBeenCalledWith(rutaEscena("consola-retro"));
    });

    it("«Documentos» enseña las de texto", () => {
        abrir("documentos");
        expect(visibles()).toEqual(nombres(true));
    });

    it("una pestaña sin guías no enseña el apartado", () => {
        abrir("tablas");
        expect(visibles()).toEqual([]);
        expect(screen.queryByText(/guía de Astraura/)).toBeNull();
    });
});
