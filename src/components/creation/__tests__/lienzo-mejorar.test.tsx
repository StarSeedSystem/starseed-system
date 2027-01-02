/** @vitest-environment jsdom */
// «Mejorar resolución» en el bloque Imagen del Lienzo: la imagen mejorada sustituye a la original.
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({ subir: vi.fn(), convertir: vi.fn(), toast: vi.fn() }));
vi.mock("@/lib/files/os-files", () => ({ uploadFile: h.subir }));
vi.mock("@/lib/conversion/cliente", () => ({ convertirDesdeUrl: h.convertir }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock("@/lib/os-social", () => ({ createPost: vi.fn() }));
vi.mock("@/lib/library/entity-library", () => ({ saveItemSecure: vi.fn() }));
vi.mock("@/components/creation/creation-fields", () => ({ DestSelector: () => null, TagSelector: () => null }));
vi.mock("@/components/creation/library-location-picker", () => ({ LibraryLocationPicker: () => null }));
vi.mock("@/components/creation/creation-blocks", () => ({ NEW_BLOCK_DEFS: [], RichBlockEditor: () => null }));
vi.mock("@/components/creation/marco-de-medio", () => ({ MarcoDeMedio: () => null }));
vi.mock("@/components/contenido-vivo/boton-hacerla-viva", () => ({ BotonHacerlaViva: () => null }));
vi.mock("@/components/creation/social-crosspost", () => ({ SocialCrosspost: () => null }));
vi.mock("@/components/ui/button", () => ({
    Button: ({ children, onClick, disabled }: ComponentProps<"button">) => <button type="button" onClick={onClick} disabled={disabled}>{children}</button>,
}));
import { LienzoComposer } from "../lienzo-composer";

afterEach(() => { cleanup(); vi.resetAllMocks(); });

async function conImagen(nombre: string) {
    h.subir.mockResolvedValueOnce({ ok: true, file: { url: "https://nube/original" } });
    const { container } = render(<LienzoComposer />);
    fireEvent.click(screen.getByRole("button", { name: "Imagen" }));
    const entrada = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    await waitFor(() => expect(entrada.dataset.blockId).toBeTruthy());
    fireEvent.change(entrada, { target: { files: [new File(["x"], nombre)] } });
    return screen.findByRole("img", { name: `Imagen adjunta: ${nombre}` });
}

describe("Lienzo · Mejorar resolución", () => {
    it("no hace nada hasta pulsar; luego pone la imagen mejorada en el sitio de la original", async () => {
        await conImagen("foto.jpg");
        expect(h.convertir).not.toHaveBeenCalled();
        h.convertir.mockResolvedValue({ blob: new Blob(["y"], { type: "image/png" }), nombre: "foto (4x).png", motor: "upscayl", salidas: 1, ms: 1 });
        h.subir.mockResolvedValueOnce({ ok: true, file: { url: "https://nube/mejorada" } });
        fireEvent.click(screen.getByRole("button", { name: "Mejorar resolución" }));
        const img = await screen.findByRole("img", { name: "Imagen adjunta: foto (4x).png" });
        expect(img.getAttribute("src")).toBe("https://nube/mejorada");
        expect(h.convertir).toHaveBeenCalledWith("https://nube/original", "foto.jpg", "mejorar-4x");
    });

    it("si ningún aparato puede, lo explica y conserva la original", async () => {
        await conImagen("dibujo.png");
        h.convertir.mockRejectedValue(new Error("Hace falta Upscayl."));
        fireEvent.click(screen.getByRole("button", { name: "Mejorar resolución (dibujo)" }));
        await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ description: "Hace falta Upscayl." })));
        expect(h.convertir).toHaveBeenCalledWith("https://nube/original", "dibujo.png", "mejorar-arte-4x");
        expect(screen.getByRole("img").getAttribute("src")).toBe("https://nube/original");
    });

    it("no se ofrece para un formato que Upscayl no lee", async () => {
        await conImagen("logo.svg");
        expect(screen.queryByRole("button", { name: /Mejorar resolución/ })).toBeNull();
    });
});
