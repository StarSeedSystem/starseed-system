import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { MemoriasCanal } from "@/components/mando/espacio/memorias-canal";

const informe = {
    canal: "audiovisual",
    entradas: [
        { nivel: "alma", archivos: [{ ruta: "starseed_memory_root/soul/principios.md", titulo: "Principios", tamano: 2048, actualizado: "2026-11-15T08:00:00.000Z", resumen: "Resumen de principios", vinculos: [], etiquetas: [] }], total: 1, tamanoTotal: 2048 },
        { nivel: "ego", archivos: [{ ruta: "starseed_memory_root/ego/foco.md", titulo: "Foco", tamano: 512, actualizado: "2026-12-10T14:30:00.000Z", resumen: "Resumen de foco", vinculos: [], etiquetas: [] }], total: 1, tamanoTotal: 512 },
        { nivel: "memoria", archivos: [
            { ruta: "starseed_memory_root/memory/roadmap.md", titulo: "Roadmap", tamano: 4096, actualizado: "2026-12-05T09:00:00.000Z", resumen: "Roadmap del proyecto", vinculos: [], etiquetas: [] },
            { ruta: "starseed_memory_root/ola/O1212.md", titulo: "Ola 1212", tamano: 1536, actualizado: "2026-12-10T08:00:00.000Z", resumen: "Estado de la ola", vinculos: [], etiquetas: [] },
        ], total: 2, tamanoTotal: 5632 },
        { nivel: "tareas", archivos: [{ ruta: "starseed_memory_root/tasks/tarea-1212.md", titulo: "Tarea 1212", tamano: 256, actualizado: "2026-12-12T12:00:00.000Z", resumen: "Ejemplo de tarea", vinculos: [], etiquetas: [] }], total: 1, tamanoTotal: 256 },
        { nivel: "registros", archivos: [{ ruta: "starseed_memory_root/logs/actividad.log", titulo: "Actividad", tamano: 768, actualizado: "2026-12-11T16:00:00.000Z", resumen: "Log de actividad", vinculos: [], etiquetas: [] }], total: 1, tamanoTotal: 768 },
    ],
    archivos: [],
    totalArchivos: 6,
    tamanoTotal: 9216,
};

function simular(extra?: (u: string, i?: RequestInit) => Response | undefined) {
    const llamadas: { url: string; init?: RequestInit }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: RequestInfo | URL, init?: RequestInit) => {
        llamadas.push({ url: String(u), init });
        return extra?.(String(u), init) ?? Response.json(informe);
    }));
    return llamadas;
}

describe("MemoriasCanal", () => {
    afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

    it("muestra cinco niveles ordenados por prioridad; alma y ego abiertas, el resto plegadas", async () => {
        simular();
        render(<MemoriasCanal canal="audiovisual" />);
        expect(screen.getByRole("status")).toHaveTextContent("Leyendo");
        await screen.findByText("6 archivos");
        expect(screen.getByRole("button", { name: /alma · soul/ })).toHaveAttribute("aria-expanded", "true");
        expect(screen.getByRole("button", { name: /ego · ego/ })).toHaveAttribute("aria-expanded", "true");
        expect(screen.getByRole("button", { name: /memoria · memory/ })).toHaveAttribute("aria-expanded", "false");
        expect(screen.getByRole("button", { name: /tareas · tasks/ })).toHaveAttribute("aria-expanded", "false");
        expect(screen.getByRole("button", { name: /registros · logs/ })).toHaveAttribute("aria-expanded", "false");
    });

    it("al abrir memoria muestra dos archivos con título, tamaño y fecha", async () => {
        simular();
        render(<MemoriasCanal canal="audiovisual" />);
        await screen.findByText("6 archivos");
        const memoriaBtn = screen.getByRole("button", { name: /memoria · memory/ });
        fireEvent.click(memoriaBtn);
        const memoriaSection = within(memoriaBtn.closest("div")!);
        const items = memoriaSection.getAllByTestId("memoria-elemento");
        expect(items).toHaveLength(2);
        expect(memoriaSection.getByText("Roadmap")).toBeInTheDocument();
        expect(memoriaSection.getByText("Ola 1212")).toBeInTheDocument();
        expect(memoriaSection.getByText("4.0 KB")).toBeInTheDocument();
    });

    it("«Pedir un cambio» rellena el cuadro con la ruta del archivo correcto", async () => {
        simular();
        const onPedirCambio = vi.fn();
        render(<MemoriasCanal canal="audiovisual" onPedirCambio={onPedirCambio} />);
        await screen.findByText("6 archivos");
        const almaBtn = screen.getByRole("button", { name: /alma · soul/ });
        const almaSection = within(almaBtn.closest("div")!);
        fireEvent.click(almaSection.getByRole("button", { name: /Pedir un cambio/ }));
        expect(onPedirCambio).toHaveBeenCalledWith("Actualiza la memoria `starseed_memory_root/soul/principios.md`: ");
    });

    it("«Abrir en GitHub» genera enlace correcto", async () => {
        simular();
        render(<MemoriasCanal canal="audiovisual" />);
        await screen.findByText("6 archivos");
        const almaBtn = screen.getByRole("button", { name: /alma · soul/ });
        const almaSection = within(almaBtn.closest("div")!);
        const abrir = almaSection.getByRole("link", { name: /Abrir en GitHub/ });
        expect(abrir).toHaveAttribute("href", "https://github.com/StarSeedSystem/starseed-system/blob/main/starseed_memory_root/soul/principios.md");
    });

    it("error en carga muestra alerta con reintentar", async () => {
        simular(() => Response.json({ error: "Esa ruta no está disponible." }, { status: 500 }));
        render(<MemoriasCanal canal="general" />);
        expect(await screen.findByRole("alert")).toHaveTextContent("Esa ruta no está disponible.");
        expect(screen.getByRole("button", { name: /Reintentar/ })).toBeInTheDocument();
    });

    it("canal sin archivos muestra mensaje vacío", async () => {
        simular(() => Response.json({ ...informe, entradas: informe.entradas.map(e => ({ ...e, archivos: [], total: 0, tamanoTotal: 0 })), totalArchivos: 0, tamanoTotal: 0 }));
        render(<MemoriasCanal canal="contactos" />);
        await screen.findByText("Este canal no tiene archivos en el memory root.");
    });
});
