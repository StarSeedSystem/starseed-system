import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { ArchivosCanal } from "@/components/mando/archivos-canal";

const montadas: string[] = [];
const ultimasProps: Record<string, Record<string, unknown>> = {};

vi.mock("@/components/mando/espacio/arbol-canal", () => ({
    ArbolCanal: (p: { onAbrir?: (r: string, ruta: string) => void }) => {
        montadas.push("arbol");
        return <button type="button" onClick={() => p.onAbrir?.("memorias", "memory/state.md")}>abrir desde el árbol</button>;
    },
}));
vi.mock("@/components/mando/espacio/memorias-canal", () => ({
    MemoriasCanal: (p: { onPedirCambio?: (t: string) => void }) => {
        montadas.push("memorias");
        return <button type="button" onClick={() => p.onPedirCambio?.("texto de memorias")}>pedir desde memorias</button>;
    },
}));
vi.mock("@/components/mando/espacio/sincronia-canal", () => ({
    SincroniaCanal: () => { montadas.push("sincronia"); return <p>panel sincronía</p>; },
}));
vi.mock("@/components/mando/espacio/generar-canal", () => ({
    GenerarCanal: (p: { archivo?: unknown; onPedir?: (t: string) => void }) => {
        montadas.push("generar");
        ultimasProps.generar = p as Record<string, unknown>;
        return <button type="button" onClick={() => p.onPedir?.("texto de generar")}>pedir desde generar</button>;
    },
}));

function simular() {
    vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL) => {
        const url = new URL(String(entrada), "http://localhost");
        if (url.pathname.endsWith("/propuesta")) return Response.json({ ok: true, propuestas: [] });
        const ruta = url.searchParams.get("ruta") ?? "";
        const ver = url.searchParams.get("ver");
        const medios = [{ id: "mac", nombre: "Esta Mac" }];
        if (ver === "lista") return Response.json({ ok: true, ver, ruta, truncado: false, medios, entradas: [{ nombre: "state.md", ruta: "memory/state.md", tipo: "archivo", clase: "texto", tamano: 5 }] });
        if (ver === "archivo") return Response.json({ ok: true, ver, ruta, nombre: "state.md", clase: "texto", binario: false, recortado: ruta.includes("grande"), texto: "# Estado\nuno", medios });
        return Response.json({ ok: true, ver, ruta, versiones: [] });
    }));
}

async function abrir() {
    fireEvent.click(screen.getByRole("button", { name: /Carpetas y archivos del canal/ }));
}

describe("ArchivosCanal como anfitrión con pestañas", () => {
    beforeEach(() => { montadas.length = 0; try { window.sessionStorage.clear(); } catch { /* */ } });
    afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

    it("tiene las cinco pestañas, navegables con flechas, y carga las nuevas solo al abrirlas", async () => {
        simular();
        render(<ArchivosCanal canal="principal" onPedirCambio={() => {}} />);
        await abrir();
        const barra = screen.getByRole("tablist", { name: "Secciones del espacio de trabajo" });
        expect(within(barra).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Archivos", "Árbol", "Memorias", "Sincronía", "Generar"]);
        expect(within(barra).getByRole("tab", { name: "Archivos" })).toHaveAttribute("aria-selected", "true");
        expect(montadas).toEqual([]);
        fireEvent.keyDown(within(barra).getByRole("tab", { name: "Archivos" }), { key: "ArrowRight" });
        expect(within(barra).getByRole("tab", { name: "Árbol" })).toHaveAttribute("aria-selected", "true");
        expect(await screen.findByRole("button", { name: "abrir desde el árbol" })).toBeInTheDocument();
        expect(montadas).toContain("arbol");
        expect(montadas).not.toContain("memorias");
        fireEvent.keyDown(within(barra).getByRole("tab", { name: "Árbol" }), { key: "End" });
        expect(within(barra).getByRole("tab", { name: "Generar" })).toHaveAttribute("aria-selected", "true");
        fireEvent.keyDown(within(barra).getByRole("tab", { name: "Generar" }), { key: "Home" });
        expect(within(barra).getByRole("tab", { name: "Archivos" })).toHaveAttribute("aria-selected", "true");
    });

    it("ArbolCanal.onAbrir cambia a «Archivos» y abre ese archivo", async () => {
        simular();
        render(<ArchivosCanal canal="principal" onPedirCambio={() => {}} />);
        await abrir();
        fireEvent.click(screen.getByRole("tab", { name: "Árbol" }));
        fireEvent.click(await screen.findByRole("button", { name: "abrir desde el árbol" }));
        expect(screen.getByRole("tab", { name: "Archivos" })).toHaveAttribute("aria-selected", "true");
        expect(await screen.findByTestId("archivo-texto")).toHaveTextContent("# Estado");
        expect(screen.getByRole("navigation", { name: "Dónde estás" })).toHaveTextContent("state.md");
    });

    it("onPedirCambio de Memorias y onPedir de Generar rellenan el cuadro del canal; Generar recibe el archivo abierto", async () => {
        simular();
        const pedir = vi.fn();
        render(<ArchivosCanal canal="principal" onPedirCambio={pedir} />);
        await abrir();
        fireEvent.click(await screen.findByRole("button", { name: /state\.md/ }));
        await screen.findByTestId("archivo-texto");
        fireEvent.click(screen.getByRole("tab", { name: "Generar" }));
        fireEvent.click(await screen.findByRole("button", { name: "pedir desde generar" }));
        expect(pedir).toHaveBeenLastCalledWith("texto de generar");
        expect(ultimasProps.generar.archivo).toEqual({ raizId: "memorias", ruta: "memory/state.md" });
        fireEvent.click(screen.getByRole("tab", { name: "Memorias" }));
        fireEvent.click(await screen.findByRole("button", { name: "pedir desde memorias" }));
        expect(pedir).toHaveBeenLastCalledWith("texto de memorias");
        fireEvent.click(screen.getByRole("tab", { name: "Sincronía" }));
        expect(await screen.findByText("panel sincronía")).toBeInTheDocument();
    });

    it("recuerda la pestaña activa por canal en sessionStorage", async () => {
        simular();
        const { unmount } = render(<ArchivosCanal canal="principal" onPedirCambio={() => {}} />);
        await abrir();
        fireEvent.click(screen.getByRole("tab", { name: "Sincronía" }));
        expect(window.sessionStorage.getItem("starseed.canal.pestana.principal")).toBe("sincronia");
        unmount();
        render(<ArchivosCanal canal="principal" onPedirCambio={() => {}} />);
        await abrir();
        await waitFor(() => expect(screen.getByRole("tab", { name: "Sincronía" })).toHaveAttribute("aria-selected", "true"));
        cleanup();
        render(<ArchivosCanal canal="general" onPedirCambio={() => {}} />);
        await abrir();
        expect(screen.getByRole("tab", { name: "Archivos" })).toHaveAttribute("aria-selected", "true");
    });

    it("«Editar» abre el editor del archivo y vuelve a la vista; archivo recortado no se edita", async () => {
        simular();
        render(<ArchivosCanal canal="principal" onPedirCambio={() => {}} />);
        await abrir();
        fireEvent.click(await screen.findByRole("button", { name: /state\.md/ }));
        fireEvent.click(await screen.findByRole("button", { name: "Editar" }));
        expect(await screen.findByLabelText("Contenido del archivo")).toHaveValue("# Estado\nuno");
        expect(screen.getByText("Propuestas de este archivo")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Cerrar el editor" }));
        expect(await screen.findByTestId("archivo-texto")).toBeInTheDocument();
        // «Abrir con…» dice la verdad de cada herramienta
        const abrirCon = screen.getByText("Abrir con…").closest("details")!;
        expect(within(abrirCon).getByRole("link", { name: /Protomolécula con este archivo a la vista/ })).toHaveAttribute(
            "href",
            "/protomolecula?canal=principal&ruta=" + encodeURIComponent("memory/state.md"),
        );
    });
});
