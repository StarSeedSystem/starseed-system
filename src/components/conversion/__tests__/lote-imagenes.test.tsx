import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Conversor } from "@/components/conversion/conversor";

const params = new URLSearchParams();
const descargar = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useSearchParams: () => params }));
vi.mock("@/lib/conversion/cliente", () => ({
    consultarDestinos: async () => ({ disponible: false, version: null, motivo: "sin Filee" }),
    convertirBlob: vi.fn(),
    descargarBlob: descargar,
}));
vi.mock("@/lib/files/comprimir-imagen", () => ({
    comprimirImagen: async (f: File) => new File(["x"], f.name.replace(".png", ".webp")),
}));

describe("/convertir · comprimir varias imágenes", () => {
    it("dice cuánto ocupa, comprime el lote y enseña el ahorro de cada una", async () => {
        render(<Conversor />);
        const imagenes = ["a.png", "b.png"].map((n) => new File(["0123456789"], n, { type: "image/png" }));
        fireEvent.change(screen.getByLabelText("Elegir imágenes para comprimir"), { target: { files: imagenes } });

        expect(screen.getByText(/2 imágenes.*No se sube ni se descarga nada/)).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Comprimir" }));

        expect(await screen.findByText(/a\.webp .* ahorra 90 %/)).toBeTruthy();
        expect(screen.getByText(/b\.webp .* ahorra 90 %/)).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Descargar a.webp" }));
        expect(descargar).toHaveBeenCalledWith(expect.any(File), "a.webp");
    });
});
