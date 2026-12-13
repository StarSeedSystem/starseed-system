import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { MemoriasCanal } from "@/components/mando/espacio/memorias-canal";

const NIVELES = [
    { n: 1, nombre: "Regla permanente" }, { n: 2, nombre: "Contrato del canal" }, { n: 3, nombre: "Memoria de trabajo" },
    { n: 4, nombre: "Recuerdo reciente" }, { n: 5, nombre: "Archivo" },
];
const datos = {
    ok: true,
    integrantes: [
        { id: "director:diseno", nombre: "Director de diseño", tipo: "director" },
        { id: "agente:guionista", nombre: "guionista", tipo: "agente" },
    ],
    niveles: NIVELES.map((x) => ({
        nivel: x.n, nombre: x.nombre, ayuda: "ayuda",
        elementos:
            x.n === 1 ? [{ id: "regla:metagenesis.md:5", titulo: "Nombre · regla permanente", origen: "regla", ruta: "metagenesis.md", linea: 5, enRepo: true, porque: "Es regla.", resumen: "r" }]
            : x.n === 3 ? [
                { id: "trabajo:memory/diseno/a.md", titulo: "Identidad", origen: "trabajo", ruta: "memory/diseno/a.md", enRepo: true, de: { id: "agente:guionista", nombre: "guionista" }, modificado: "2026-12-01T00:00:00Z", porque: "Nivel 3.", resumen: "x" },
                { id: "trabajo:memory/diseno/b.md", titulo: "Otra", origen: "trabajo", ruta: "memory/diseno/b.md", enRepo: true, fijada: true, porque: "Fijada por ti.", resumen: "y" },
            ] : [],
    })),
    generadoEn: "2026-12-13T00:00:00Z",
};

function simular(extra?: (u: string, i?: RequestInit) => Response | undefined) {
    const llamadas: { url: string; init?: RequestInit }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: RequestInfo | URL, init?: RequestInit) => {
        llamadas.push({ url: String(u), init });
        return extra?.(String(u), init) ?? Response.json(datos);
    }));
    return llamadas;
}

describe("MemoriasCanal", () => {
    afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

    it("muestra integrantes y cinco niveles; 1 y 2 abiertas, el resto plegadas; vacío en llano", async () => {
        simular();
        render(<MemoriasCanal canal="audiovisual" />);
        expect(screen.getByRole("status")).toHaveTextContent("Leyendo");
        await screen.findByText("Director de diseño");
        expect(screen.getByRole("button", { name: /1 · Regla permanente/ })).toHaveAttribute("aria-expanded", "true");
        expect(screen.getByRole("button", { name: /2 · Contrato del canal/ })).toHaveAttribute("aria-expanded", "true");
        expect(screen.getByRole("button", { name: /3 · Memoria de trabajo/ })).toHaveAttribute("aria-expanded", "false");
        expect(screen.getByText("Este canal aún no tiene memorias en este nivel.")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: /3 · Memoria de trabajo/ }));
        expect(screen.getAllByTestId("memoria-elemento")).toHaveLength(3);
        expect(screen.getByText("Fijada por ti.")).toBeInTheDocument();
    });

    it("filtra por integrante", async () => {
        simular();
        render(<MemoriasCanal canal="audiovisual" />);
        await screen.findByText("Director de diseño");
        fireEvent.click(screen.getByRole("button", { name: /3 · Memoria de trabajo/ }));
        fireEvent.click(screen.getByRole("button", { name: /guionista/ }));
        const items = screen.getAllByTestId("memoria-elemento");
        expect(items).toHaveLength(1);
        expect(within(items[0]).getByText("Identidad")).toBeInTheDocument();
    });

    it("fijar un nivel llama al POST y vuelve a leer; quitar manda null", async () => {
        const llamadas = simular((u, i) => (i?.method === "POST" ? Response.json({ ok: true }) : undefined));
        render(<MemoriasCanal canal="audiovisual" />);
        await screen.findByText("Director de diseño");
        fireEvent.click(screen.getByRole("button", { name: /3 · Memoria de trabajo/ }));
        fireEvent.change(screen.getByLabelText("Fijar el nivel de «Identidad»"), { target: { value: "2" } });
        await waitFor(() => expect(llamadas.some((l) => l.init?.method === "POST")).toBe(true));
        const post = llamadas.find((l) => l.init?.method === "POST")!;
        expect(JSON.parse(String(post.init!.body))).toEqual({ canal: "audiovisual", id: "trabajo:memory/diseno/a.md", nivel: 2 });
        await waitFor(() => expect(llamadas.filter((l) => !l.init?.method || l.init.method === "GET").length).toBeGreaterThan(1));
        fireEvent.change(screen.getByLabelText("Fijar el nivel de «Otra»"), { target: { value: "quitar" } });
        await waitFor(() => expect(llamadas.filter((l) => l.init?.method === "POST")).toHaveLength(2));
        expect(JSON.parse(String(llamadas.filter((l) => l.init?.method === "POST")[1].init!.body)).nivel).toBeNull();
    });

    it("«Pedir un cambio» rellena el cuadro con la ruta; «Abrir» va a GitHub", async () => {
        simular();
        const onPedirCambio = vi.fn();
        render(<MemoriasCanal canal="audiovisual" onPedirCambio={onPedirCambio} />);
        await screen.findByText("Director de diseño");
        fireEvent.click(screen.getByRole("button", { name: /Pedir un cambio/ }));
        expect(onPedirCambio).toHaveBeenCalledWith("Actualiza la memoria `metagenesis.md`: ");
        const abrir = screen.getAllByRole("link", { name: /Abrir/ })[0];
        expect(abrir).toHaveAttribute("href", "https://github.com/StarSeedSystem/starseed-system/blob/main/metagenesis.md");
    });

    it("error en llano", async () => {
        simular(() => Response.json({ ok: false, error: "Esa ruta no está disponible." }, { status: 500 }));
        render(<MemoriasCanal canal="general" />);
        expect(await screen.findByRole("alert")).toHaveTextContent("Esa ruta no está disponible.");
    });
});
