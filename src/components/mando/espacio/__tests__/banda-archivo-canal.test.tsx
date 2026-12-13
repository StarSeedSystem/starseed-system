import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { BandaArchivoCanal, VisorArchivoCanal, useArchivoDeCanal } from "../banda-archivo-canal";
import type { RefArchivoCanal } from "@/lib/canales/archivo-en-herramienta";

const ref: RefArchivoCanal = { canal: "principal", ruta: "memory/state.md" };

function respuesta(status: number, cuerpo: unknown) {
    return Promise.resolve({ status, json: () => Promise.resolve(cuerpo) } as Response);
}

describe("useArchivoDeCanal", () => {
    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
    });
    it("devuelve null sin referencia y no pide nada", () => {
        const f = vi.fn();
        vi.stubGlobal("fetch", f);
        const { result } = renderHook(() => useArchivoDeCanal(null));
        expect(result.current).toBeNull();
        expect(f).not.toHaveBeenCalled();
    });
    it("carga el texto del archivo", async () => {
        vi.stubGlobal("fetch", vi.fn(() => respuesta(200, { ok: true, nombre: "state.md", clase: "texto", binario: false, texto: "hola" })));
        const { result } = renderHook(() => useArchivoDeCanal(ref));
        await waitFor(() => expect(result.current?.estado).toBe("texto"));
    });
    it("dice el error si falla la red", async () => {
        vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("x"))));
        const { result } = renderHook(() => useArchivoDeCanal(ref));
        await waitFor(() => expect(result.current?.estado).toBe("error"));
    });
    it("no actualiza tras desmontar", async () => {
        let soltar: (r: Response) => void = () => {};
        vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((r) => { soltar = r; })));
        const { result, unmount } = renderHook(() => useArchivoDeCanal(ref));
        unmount();
        soltar({ status: 200, json: () => Promise.resolve({ ok: true, binario: false, texto: "x" }) } as Response);
        await Promise.resolve();
        expect(result.current?.estado).toBe("cargando");
    });
});

describe("BandaArchivoCanal", () => {
    afterEach(cleanup);
    it("muestra canal, nombre, enlace de vuelta y el estado cargando", () => {
        render(<BandaArchivoCanal refArchivo={ref} archivo={null}><button>Acción</button></BandaArchivoCanal>);
        expect(screen.getByText("principal")).toBeInTheDocument();
        expect(screen.getByText("state.md")).toBeInTheDocument();
        expect(screen.getByText(/Cargando el archivo/)).toBeInTheDocument();
        expect(screen.getByRole("link", { name: /Volver al canal/ })).toHaveAttribute("href", "/metagenesis?canal=principal");
        expect(screen.getByText("Acción")).toBeInTheDocument();
    });
    it("cuenta caracteres y avisa del recorte", () => {
        render(<BandaArchivoCanal refArchivo={ref} archivo={{ estado: "texto", nombre: "state.md", clase: "texto", texto: "abcde", recortado: true }} />);
        expect(screen.getByText(/Texto con 5 caracteres/)).toHaveTextContent("recortado");
    });
    it("muestra miniatura, binario y error", () => {
        const { rerender } = render(<BandaArchivoCanal refArchivo={ref} archivo={{ estado: "imagen", nombre: "a.png", url: "/x" }} />);
        expect(screen.getByAltText("Miniatura de a.png")).toHaveAttribute("src", "/x");
        rerender(<BandaArchivoCanal refArchivo={ref} archivo={{ estado: "binario", nombre: "a.xyz", clase: "otro", motivo: "Motivo B" }} />);
        expect(screen.getByText(/No se abre aquí/)).toHaveTextContent("Motivo B");
        rerender(<BandaArchivoCanal refArchivo={ref} archivo={{ estado: "error", nombre: "a", motivo: "Motivo E" }} />);
        expect(screen.getByRole("alert")).toHaveTextContent("Motivo E");
    });
});

describe("VisorArchivoCanal", () => {
    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
    });
    it("copia el texto al portapapeles", async () => {
        const escribir = vi.fn(() => Promise.resolve());
        vi.stubGlobal("navigator", { clipboard: { writeText: escribir } });
        render(<VisorArchivoCanal aviso="Aviso honesto" archivo={{ estado: "texto", nombre: "n.md", clase: "texto", texto: "contenido", recortado: false }} />);
        expect(screen.getByText("Aviso honesto")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: /Copiar/ }));
        await waitFor(() => expect(escribir).toHaveBeenCalledWith("contenido"));
        expect(await screen.findByText(/Copiado al portapapeles/)).toBeInTheDocument();
    });
    it("ofrece abrir la imagen y no pinta nada para otros estados", () => {
        const { container, rerender } = render(<VisorArchivoCanal aviso="x" archivo={{ estado: "imagen", nombre: "a.png", url: "/img" }} />);
        expect(screen.getByRole("link", { name: /Abrir imagen/ })).toHaveAttribute("href", "/img");
        rerender(<VisorArchivoCanal aviso="x" archivo={{ estado: "error", nombre: "a", motivo: "m" }} />);
        expect(container).toBeEmptyDOMElement();
    });
});
