import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";

const brains = vi.hoisted(() => ({
    listarCerebros: vi.fn(async () => ({ ok: false, brains: [] as unknown[] })),
    listMemoryFiles: vi.fn(async () => [] as unknown[]),
}));
vi.mock("@/lib/brains/brains", () => ({ listarCerebros: brains.listarCerebros }));
vi.mock("@/lib/cerebro/memory-files", () => ({ listMemoryFiles: brains.listMemoryFiles }));
vi.mock("@/components/ramas4d/escena-ramas", () => ({
    default: ({ grafo, onSeleccionar }: { grafo: { nodos: Map<string, { titulo: string }> }; onSeleccionar: (id: string | null) => void }) => (
        <div data-testid="escena-simulada">
            {[...grafo.nodos.entries()].map(([id, n]) => (
                <button key={id} type="button" onClick={() => onSeleccionar(id)}>{`3d:${n.titulo}`}</button>
            ))}
        </div>
    ),
}));

import { ArbolCanal } from "@/components/mando/espacio/arbol-canal";

const respuesta = {
    ok: true, ver: "arbol", profundidad: 3, total: 4, recortado: false, faltan: {},
    raices: [
        {
            id: "memorias", nombre: "Memorias", ruta: "memory", descripcion: "x", profundidad: 3,
            nodos: [
                { raizId: "memorias", ruta: "memory/diseno", nombre: "diseno", esCarpeta: true, tipo: "carpeta", cargada: true },
                { raizId: "memorias", ruta: "memory/diseno/reglas.md", nombre: "reglas.md", esCarpeta: false, tipo: "texto" },
                { raizId: "memorias", ruta: "memory/state.md", nombre: "state.md", esCarpeta: false, tipo: "texto" },
                { raizId: "memorias", ruta: "memory/foto.png", nombre: "foto.png", esCarpeta: false, tipo: "imagen" },
            ],
        },
    ],
};

function simular(cuerpo: unknown = respuesta, status = 200) {
    const llamadas: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL) => {
        llamadas.push(String(entrada));
        return Response.json(cuerpo, { status });
    }));
    return llamadas;
}

describe("ArbolCanal", () => {
    beforeEach(() => {
        brains.listarCerebros.mockResolvedValue({ ok: false, brains: [] });
        brains.listMemoryFiles.mockResolvedValue([]);
    });
    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("pinta el 2D con los datos reales, por defecto, y pide ver=arbol", async () => {
        const llamadas = simular();
        render(<ArbolCanal canal="principal" onAbrir={() => {}} />);
        expect(await screen.findByRole("button", { name: /^diseno, carpeta/ })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "state.md" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "2D" })).toHaveAttribute("aria-pressed", "true");
        expect(llamadas[0]).toContain("canal=principal");
        expect(llamadas[0]).toContain("ver=arbol");
    });

    it("pulsar un archivo llama a onAbrir con su raíz y ruta", async () => {
        simular();
        const onAbrir = vi.fn();
        render(<ArbolCanal canal="principal" onAbrir={onAbrir} />);
        fireEvent.click(await screen.findByRole("button", { name: "state.md" }));
        expect(onAbrir).toHaveBeenCalledWith("memorias", "memory/state.md");
    });

    it("pulsar una carpeta la pliega y la despliega, y «Abrir aquí» llama a onAbrir", async () => {
        simular();
        const onAbrir = vi.fn();
        render(<ArbolCanal canal="principal" onAbrir={onAbrir} />);
        const carpeta = await screen.findByRole("button", { name: /^diseno, carpeta/ });
        expect(screen.getByRole("button", { name: "reglas.md" })).toBeInTheDocument();
        fireEvent.click(carpeta);
        expect(screen.queryByRole("button", { name: "reglas.md" })).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: /^diseno, carpeta, plegada con 1 elementos/ })).toHaveAttribute("aria-expanded", "false");
        expect(onAbrir).not.toHaveBeenCalled();
        fireEvent.click(within(screen.getByRole("region", { name: "Lo seleccionado" })).getByRole("button", { name: "Abrir aquí" }));
        expect(onAbrir).toHaveBeenCalledWith("memorias", "memory/diseno");
        fireEvent.click(screen.getByRole("button", { name: /^diseno, carpeta/ }));
        expect(screen.getByRole("button", { name: "reglas.md" })).toBeInTheDocument();
    });

    it("conmutar a 3D con WebGL monta el visor y pulsar un nodo abre el archivo", async () => {
        simular();
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as never);
        const onAbrir = vi.fn();
        render(<ArbolCanal canal="principal" onAbrir={onAbrir} />);
        await screen.findByRole("button", { name: "state.md" });
        fireEvent.click(screen.getByRole("button", { name: "3D" }));
        expect(await screen.findByTestId("escena-simulada")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "3d:state.md" }));
        expect(onAbrir).toHaveBeenCalledWith("memorias", "memory/state.md");
        fireEvent.click(screen.getByRole("button", { name: "2D" }));
        expect(await screen.findByRole("button", { name: "state.md" })).toBeInTheDocument();
    });

    it("sin WebGL se queda en 2D y lo explica", async () => {
        simular();
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
        render(<ArbolCanal canal="principal" />);
        await screen.findByRole("button", { name: "state.md" });
        fireEvent.click(screen.getByRole("button", { name: "3D" }));
        expect(await screen.findByText(/no puede dibujar en 3D/)).toBeInTheDocument();
        expect(screen.queryByTestId("escena-simulada")).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "2D" })).toHaveAttribute("aria-pressed", "true");
    });

    it("con «reducir movimiento» se queda en 2D y lo explica", async () => {
        simular();
        vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
        render(<ArbolCanal canal="principal" />);
        await screen.findByRole("button", { name: "state.md" });
        fireEvent.click(screen.getByRole("button", { name: "3D" }));
        expect(await screen.findByText(/reducir el movimiento/)).toBeInTheDocument();
        expect(screen.queryByTestId("escena-simulada")).not.toBeInTheDocument();
    });

    it("sin sesión dice cómo ver los cerebros y no inventa nada", async () => {
        simular();
        render(<ArbolCanal canal="principal" />);
        expect(await screen.findByText("Inicia sesión en StarSeed OS para ver aquí tus cerebros.")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /Cerebros de StarSeed OS/ })).not.toBeInTheDocument();
    });

    it("con sesión añade una raíz de cerebros con sus archivos de memoria", async () => {
        simular();
        brains.listarCerebros.mockResolvedValue({ ok: true, brains: [{ id: "c1", name: "Cerebro uno" }] });
        brains.listMemoryFiles.mockResolvedValue([{ id: "m1", name: "notas.md", content: "SECRETO" }]);
        render(<ArbolCanal canal="principal" />);
        expect(await screen.findByRole("button", { name: "Cerebro uno, carpeta" })).toBeInTheDocument();
        const nota = screen.getByRole("button", { name: "notas.md" });
        fireEvent.click(nota);
        expect(screen.getByRole("link", { name: /Abrir en StarSeed OS/ })).toHaveAttribute("href", "/memorias?recuerdo=m1");
        expect(screen.queryByText(/SECRETO/)).not.toBeInTheDocument();
    });

    it("si los cerebros fallan el árbol de carpetas sigue", async () => {
        simular();
        brains.listarCerebros.mockRejectedValue(new Error("boom"));
        render(<ArbolCanal canal="principal" />);
        expect(await screen.findByText(/No pude leer tus cerebros/)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "state.md" })).toBeInTheDocument();
    });

    it("avisa cuando se recorta, con cuántos hay de verdad", async () => {
        simular({ ...respuesta, total: 400, recortado: true, faltan: { "memory/diseno": 25, "memory": 5 } });
        render(<ArbolCanal canal="principal" />);
        expect(await screen.findByText(/Se muestran 400 de 430 elementos/)).toBeInTheDocument();
    });

    it("muestra el error en llano y permite reintentar", async () => {
        simular({ ok: false, error: "Canal desconocido." }, 400);
        render(<ArbolCanal canal="principal" />);
        const alerta = await screen.findByRole("alert");
        expect(alerta).toHaveTextContent("Canal desconocido.");
        fireEvent.click(within(alerta).getByRole("button", { name: "Probar otra vez" }));
        await waitFor(() => expect(vi.mocked(fetch).mock.calls.length).toBe(2));
    });

    it("con muchos elementos empieza plegado desde el tercer nivel", async () => {
        const nodos = [{ raizId: "memorias", ruta: "memory/a", nombre: "a", esCarpeta: true, tipo: "carpeta", cargada: true },
            { raizId: "memorias", ruta: "memory/a/b", nombre: "b", esCarpeta: true, tipo: "carpeta", cargada: true },
            { raizId: "memorias", ruta: "memory/a/b/hondo.md", nombre: "hondo.md", esCarpeta: false, tipo: "texto" }];
        for (let i = 0; i < 90; i++) nodos.push({ raizId: "memorias", ruta: `memory/a/f${i}.md`, nombre: `f${i}.md`, esCarpeta: false, tipo: "texto" });
        simular({ ...respuesta, raices: [{ ...respuesta.raices[0], nodos }], total: nodos.length });
        render(<ArbolCanal canal="principal" />);
        expect(await screen.findByRole("button", { name: /^b, carpeta, plegada con 1 elementos/ })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "hondo.md" })).not.toBeInTheDocument();
    });

    it("con muchos elementos el plegado inicial pliega y un clic la despliega sin deshacerla", async () => {
        const nodos = [{ raizId: "memorias", ruta: "memory/a", nombre: "a", esCarpeta: true, tipo: "carpeta", cargada: true },
            { raizId: "memorias", ruta: "memory/a/b", nombre: "b", esCarpeta: true, tipo: "carpeta", cargada: true },
            { raizId: "memorias", ruta: "memory/a/b/hondo.md", nombre: "hondo.md", esCarpeta: false, tipo: "texto" }];
        for (let i = 0; i < 90; i++) nodos.push({ raizId: "memorias", ruta: `memory/a/f${i}.md`, nombre: `f${i}.md`, esCarpeta: false, tipo: "texto" });
        simular({ ...respuesta, raices: [{ ...respuesta.raices[0], nodos }], total: nodos.length });
        render(<ArbolCanal canal="principal" />);
        // El efecto de plegado inicial pliega «b» (nivel ≥ 3): hondo.md no se ve.
        expect(await screen.findByRole("button", { name: /^b, carpeta, plegada con 1 elementos/ })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "hondo.md" })).not.toBeInTheDocument();
        // Pulsar «b» la despliega: el efecto no deshace el clic (actualización funcional).
        fireEvent.click(screen.getByRole("button", { name: /^b, carpeta/ }));
        expect(screen.getByRole("button", { name: "hondo.md" })).toBeInTheDocument();
        // Volver a pulsar «b» la vuelve a plegar.
        fireEvent.click(screen.getByRole("button", { name: /^b, carpeta/ }));
        expect(screen.queryByRole("button", { name: "hondo.md" })).not.toBeInTheDocument();
    });
});
