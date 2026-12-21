// CUR1221D — «En todo tu aparato»: el panel ofrece primero el sistema del aparato
// y descarga el ZIP armado en el navegador.
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const exito = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (...a: unknown[]) => exito(...a), error: vi.fn() } }));

import { CursorSistemaPanel } from "../cursor-sistema-panel";
import { leerZip } from "@/lib/desktop/cursores/sistema/escritores";

const falso = async (_svg: string, _ancho: number, _alto: number, lado: number) => new Uint8Array(lado * lado * 4).fill(200);

describe("CursorSistemaPanel", () => {
    it("pone primero el sistema del aparato y descarga su paquete", async () => {
        vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (X11; Linux x86_64)");
        let blob: Blob | null = null;
        const crear = vi.fn((b: Blob) => { blob = b; return "blob:prueba"; });
        Object.assign(URL, { createObjectURL: crear, revokeObjectURL: vi.fn() });
        const clic = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => { });

        render(<CursorSistemaPanel rasterizar={falso} />);
        const botones = await screen.findAllByRole("button", { name: /Descargar para/ });
        await waitFor(() => expect(screen.getAllByRole("button", { name: /Descargar para/ })[0].textContent).toContain("Linux · este aparato"));
        expect(botones).toHaveLength(3);

        fireEvent.click(screen.getByRole("button", { name: "Descargar para Linux" }));
        await waitFor(() => expect(exito).toHaveBeenCalled(), { timeout: 10000 });
        expect(clic).toHaveBeenCalled();
        const buf = await new Promise<ArrayBuffer>((ok) => {
            const r = new FileReader();
            r.onload = () => ok(r.result as ArrayBuffer);
            r.readAsArrayBuffer(blob!);
        });
        const zip = leerZip(new Uint8Array(buf));
        expect(zip.has("StarSeed/instalar.sh")).toBe(true);
        expect(zip.has("StarSeed/cursors/default")).toBe(true);
    }, 20000);
});
