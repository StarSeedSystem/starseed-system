import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { SincroniaCanal } from "../sincronia-canal";

const datos = {
    ok: true,
    canal: "audiovisual",
    generadoEn: "2026-12-12T10:00:00Z",
    raices: [{
        raizId: "entregas", nombre: "Producción StarSeed", ruta: "produccion-starseed",
        servidores: [
            { servidor: "mac", nombre: "Esta Mac", papel: "almacenamiento", estado: "al-dia", detalle: "2 de 2 elementos en esta Mac." },
            { servidor: "github", nombre: "GitHub", papel: "almacenamiento", estado: "sin-copia", detalle: "Sin copia aquí: la capa no está en GitHub." },
            { servidor: "oracle", nombre: "Oracle A1", papel: "almacenamiento", estado: "sin-dato", detalle: "Sin dato: no hay lectura." },
            { servidor: "drive", nombre: "Google Drive", papel: "almacenamiento", estado: "atrasado", detalle: "Espejo en pausa desde el 12-12; última copia anotada 2026-12-10.", cuando: "2026-12-10T08:00:00Z", enlace: "https://drive.example/x" },
        ],
    }],
    proceso: [
        { servidor: "colab", nombre: "Google Colab", papel: "proceso", estado: "usable", capacidad: "GPU T4", detalle: "Hay suscripción.", usoPrevisto: "Generación y render con GPU." },
        { servidor: "cloudroom", nombre: "Cloudroom", papel: "proceso", estado: "sin-dato", capacidad: "", detalle: "Sin dato: el sondeo no lo devolvió." },
    ],
};

describe("SincroniaCanal", () => {
    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it("muestra carga y luego las tarjetas con estados en texto", async () => {
        const f = vi.fn(async () => Response.json(datos));
        vi.stubGlobal("fetch", f);
        render(<SincroniaCanal canal="audiovisual" />);
        expect(screen.getByRole("status")).toHaveTextContent(/Midiendo/);
        await waitFor(() => expect(screen.getByText("Producción StarSeed")).toBeInTheDocument());
        expect(String((f.mock.calls as unknown as unknown[][])[0][0])).toContain("canal=audiovisual");
        expect(screen.getAllByText("Al día").length).toBeGreaterThan(0);
        expect(screen.getByText(/en pausa desde el 12-12/)).toBeInTheDocument();
        expect(screen.getByLabelText("Abrir Google Drive")).toHaveAttribute("href", "https://drive.example/x");
        expect(screen.getByText("Lo usa este canal")).toBeInTheDocument();
        expect(screen.getByText(/Uso previsto \(no medido\)/)).toBeInTheDocument();
        expect(screen.getByLabelText("Leyenda de estados")).toBeInTheDocument();
    });

    it("Actualizar vuelve a pedir y conserva lo mostrado", async () => {
        const f = vi.fn(async () => Response.json(datos));
        vi.stubGlobal("fetch", f);
        render(<SincroniaCanal canal="audiovisual" />);
        await waitFor(() => screen.getByText("Producción StarSeed"));
        fireEvent.click(screen.getByRole("button", { name: /Actualizar/ }));
        expect(screen.getByText("Producción StarSeed")).toBeInTheDocument();
        await waitFor(() => expect(f).toHaveBeenCalledTimes(2));
    });

    it("refresca cada 60 s", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        const f = vi.fn(async () => Response.json(datos));
        vi.stubGlobal("fetch", f);
        render(<SincroniaCanal canal="audiovisual" />);
        await waitFor(() => expect(f).toHaveBeenCalledTimes(1));
        await vi.advanceTimersByTimeAsync(60_000);
        await waitFor(() => expect(f.mock.calls.length).toBeGreaterThanOrEqual(2));
    });

    it("error en llano", async () => {
        vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ok: false, error: "No se pudo medir la sincronía ahora." }, { status: 500 })));
        render(<SincroniaCanal canal="general" />);
        await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/No se pudo medir/));
    });

    it("sin carpetas: vacío en llano", async () => {
        vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ...datos, raices: [], proceso: [] })));
        render(<SincroniaCanal canal="general" />);
        await waitFor(() => expect(screen.getByText(/aún no tiene carpetas/)).toBeInTheDocument());
    });
});
