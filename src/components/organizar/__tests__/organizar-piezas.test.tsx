/** CTL1128 · piezas de organizar: secciones desplegables y reordenables, listas, filas de ajuste y tarjetas uniformes. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";

import { SeccionesAcomodables, type SeccionAcomodable } from "../secciones-acomodables";
import { ListaOrdenable } from "../lista-ordenable";
import { ControlSegmentado, FilaAjuste } from "../fila-ajuste";
import { TarjetaAparato } from "../tarjeta-aparato";
import type { Almacen } from "@/lib/organizar/orden";

function almacenDePrueba(): Almacen & { datos: Map<string, string> } {
    const datos = new Map<string, string>();
    return { datos, getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
}

const SECCIONES: SeccionAcomodable[] = [
    { id: "uno", titulo: "Uno", contenido: <p>contenido uno</p> },
    { id: "dos", titulo: "Dos", contenido: <p>contenido dos</p> },
    { id: "tres", titulo: "Tres", abiertaPorDefecto: false, contenido: <p>contenido tres</p> },
];

// CTLD1129: cada sección tiene su cabecera-botón y, aparte, su botón «Plegar/Desplegar» (ambos con aria-expanded).
const titulos = () => screen.getAllByRole("button", { expanded: true }).concat(screen.getAllByRole("button", { expanded: false })).filter((b) => !/^(Plegar|Desplegar) /.test(b.getAttribute("aria-label") ?? "")).length;
const ordenVisible = () => within(screen.getByRole("list", { name: "Mis secciones" })).getAllByRole("listitem").map((li) => li.getAttribute("data-testid"));

afterEach(cleanup);

describe("CTL1128 · SeccionesAcomodables", () => {
    let almacen: ReturnType<typeof almacenDePrueba>;
    beforeEach(() => {
        almacen = almacenDePrueba();
    });

    it("cada cabecera es un acordeón accesible y lo plegado sigue montado pero oculto", async () => {
        render(<SeccionesAcomodables clave="k" etiqueta="Mis secciones" secciones={SECCIONES} almacen={almacen} />);
        expect(titulos()).toBe(3);
        const uno = screen.getByRole("button", { name: "Uno" });
        expect(uno).toHaveAttribute("aria-expanded", "true");
        const region = document.getElementById(uno.getAttribute("aria-controls") ?? "");
        expect(region).toHaveAttribute("role", "region");
        expect(region).toBeVisible();
        expect(screen.getByRole("button", { name: "Tres" })).toHaveAttribute("aria-expanded", "false");
        expect(screen.getByText("contenido tres")).not.toBeVisible();
        await userEvent.click(uno);
        expect(uno).toHaveAttribute("aria-expanded", "false");
        expect(screen.getByText("contenido uno")).not.toBeVisible();
        expect(JSON.parse(almacen.datos.get("k") ?? "{}").abiertas).toEqual({ uno: false });
    });

    it("subir, bajar y Alt+flecha cambian el orden, se guarda y se recupera al volver a montar", async () => {
        const { unmount } = render(<SeccionesAcomodables clave="k" etiqueta="Mis secciones" secciones={SECCIONES} almacen={almacen} />);
        expect(ordenVisible()).toEqual(["seccion-uno", "seccion-dos", "seccion-tres"]);
        expect(screen.getByRole("button", { name: "Subir «Uno»" })).toBeDisabled();
        await userEvent.click(screen.getByRole("button", { name: "Bajar «Uno»" }));
        expect(ordenVisible()).toEqual(["seccion-dos", "seccion-uno", "seccion-tres"]);
        fireEvent.keyDown(screen.getByRole("button", { name: "Tres" }), { key: "ArrowUp", altKey: true });
        expect(ordenVisible()).toEqual(["seccion-dos", "seccion-tres", "seccion-uno"]);
        expect(JSON.parse(almacen.datos.get("k") ?? "{}").orden).toEqual(["dos", "tres", "uno"]);
        unmount();
        render(<SeccionesAcomodables clave="k" etiqueta="Mis secciones" secciones={SECCIONES} almacen={almacen} />);
        expect(ordenVisible()).toEqual(["seccion-dos", "seccion-tres", "seccion-uno"]);
    });

    it("los controles de cada sección tienen icono y nombre propios: Subir, Bajar y Plegar/Desplegar", async () => {
        render(<SeccionesAcomodables clave="k" etiqueta="Mis secciones" secciones={SECCIONES} almacen={almacen} />);
        expect(screen.getByRole("button", { name: "Subir «Uno»" })).toHaveAttribute("title", "Subir");
        expect(screen.getByRole("button", { name: "Bajar «Uno»" })).toHaveAttribute("title", "Bajar");
        const plegar = screen.getByRole("button", { name: "Plegar «Uno»" });
        expect(plegar).toHaveAttribute("title", "Plegar");
        await userEvent.click(plegar);
        expect(screen.getByRole("button", { name: "Desplegar «Uno»" })).toHaveAttribute("title", "Desplegar");
        expect(screen.getByText("contenido uno")).not.toBeVisible();
    });

    it("«Restablecer orden» vuelve al orden y plegado de fábrica y borra lo guardado", async () => {
        almacen.datos.set("k", JSON.stringify({ orden: ["tres", "uno", "dos"], abiertas: { tres: true } }));
        render(<SeccionesAcomodables clave="k" etiqueta="Mis secciones" secciones={SECCIONES} almacen={almacen} />);
        expect(ordenVisible()).toEqual(["seccion-tres", "seccion-uno", "seccion-dos"]);
        expect(screen.getByRole("button", { name: "Tres" })).toHaveAttribute("aria-expanded", "true");
        await userEvent.click(screen.getByRole("button", { name: "Restablecer orden" }));
        expect(ordenVisible()).toEqual(["seccion-uno", "seccion-dos", "seccion-tres"]);
        expect(screen.getByRole("button", { name: "Tres" })).toHaveAttribute("aria-expanded", "false");
        expect(almacen.datos.has("k")).toBe(false);
        expect(screen.queryByRole("button", { name: "Restablecer orden" })).toBeNull();
    });
});

const ELEMENTOS = [
    { id: "a", nombre: "Maggaphone", estado: 0, visto: 300, sistema: "android" },
    { id: "b", nombre: "Audiomorphic", estado: 2, visto: 100, sistema: "web" },
    { id: "c", nombre: "starseed-nodo-1", estado: 1, visto: 50, sistema: "linux" },
    { id: "d", nombre: "starseed-nodo-1", estado: 1, visto: 900, sistema: "linux" },
    { id: "e", nombre: "Maggaboard", estado: 0, visto: 200, sistema: "android" },
];

describe("CTL1128 · ListaOrdenable", () => {
    const pintar = (e: { id: string; nombre: string }) => <span data-testid={`el-${e.id}`}>{e.nombre}</span>;
    const visibles = () => within(screen.getByRole("list", { name: "Aparatos" })).getAllByTestId(/^el-/).map((x) => x.getAttribute("data-testid"));

    it("con pocos elementos no enseña buscador ni orden; vacía, explica qué hacer", () => {
        const { rerender } = render(<ListaOrdenable elementos={ELEMENTOS.slice(0, 2)} pintar={pintar} etiqueta="Aparatos" />);
        expect(screen.queryByRole("searchbox")).toBeNull();
        expect(screen.queryByRole("combobox")).toBeNull();
        rerender(<ListaOrdenable elementos={[]} pintar={pintar} etiqueta="Aparatos" vacio="Aún no hay aparatos: vincula uno desde Mensajes › Neuronas." />);
        expect(screen.getByText(/Aún no hay aparatos/)).toBeInTheDocument();
    });

    it("ordena por el criterio elegido, filtra por texto y agrupa repetidos con el más reciente delante", async () => {
        render(<ListaOrdenable elementos={ELEMENTOS} pintar={pintar} etiqueta="Aparatos" agrupar umbralControles={3} />);
        expect(visibles()).toEqual(["el-b", "el-e", "el-a", "el-d"]); // por nombre; el nodo repetido más reciente (d) delante
        const plegar = screen.getByRole("button", { name: "1 más con el mismo nombre" });
        expect(plegar).toHaveAttribute("aria-expanded", "false");
        await userEvent.click(plegar);
        expect(visibles()).toEqual(["el-b", "el-e", "el-a", "el-d", "el-c"]);
        await userEvent.selectOptions(screen.getByRole("combobox", { name: "Ordenar por" }), "visto");
        expect(visibles()[0]).toBe("el-d");
        await userEvent.type(screen.getByRole("searchbox", { name: /Buscar en Aparatos/ }), "android");
        expect(visibles()).toEqual(["el-a", "el-e"]);
        await userEvent.clear(screen.getByRole("searchbox"));
        await userEvent.type(screen.getByRole("searchbox"), "nada-así");
        expect(screen.getByText(/Nada coincide/)).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "Ver todo" }));
        expect(visibles().length).toBeGreaterThan(3);
    });
});

describe("CTL1128 · FilaAjuste", () => {
    it("lleva un interruptor real nombrado por su rótulo y descrito por su explicación", async () => {
        const cambio = vi.fn();
        render(<FilaAjuste rotulo="Ver los toques" descripcion="Cada toque se marca con su color." interruptor={{ marcado: false, onCambio: cambio }} />);
        const sw = screen.getByRole("switch", { name: "Ver los toques" });
        expect(sw).toHaveAttribute("aria-checked", "false");
        expect(document.getElementById(sw.getAttribute("aria-describedby") ?? "")).toHaveTextContent("Cada toque se marca con su color.");
        await userEvent.click(sw);
        expect(cambio).toHaveBeenCalledWith(true);
    });

    it("el control segmentado es un radiogroup con flechas", async () => {
        const cambio = vi.fn();
        render(<ControlSegmentado etiqueta="Indicador" valor="punto" onCambio={cambio} opciones={[{ valor: "punto", texto: "Punto" }, { valor: "oculto", texto: "Oculto" }]} />);
        expect(screen.getByRole("radiogroup", { name: "Indicador" })).toBeInTheDocument();
        expect(screen.getByRole("radio", { name: "Punto" })).toHaveAttribute("aria-checked", "true");
        fireEvent.keyDown(screen.getByRole("radio", { name: "Punto" }), { key: "ArrowRight" });
        expect(cambio).toHaveBeenCalledWith("oculto");
    });
});

describe("CTL1128 · TarjetaAparato", () => {
    it("todas las tarjetas tienen la misma estructura y el estado va con texto, no solo color", () => {
        render(
            <div>
                <TarjetaAparato color="#ff0000" nombre="Maggaboard" sistema="android" estado={{ texto: "Conectada", tono: "bien" }} visto="Hoy a las 09:23" testId="t1" />
                <TarjetaAparato color="#00ff00" nombre="Maggabox" estado={{ texto: "Sin conexión", tono: "apagado" }} testId="t2" detalle={<p>dos aparatos</p>} />
            </div>,
        );
        for (const id of ["t1", "t2"]) {
            const t = screen.getByTestId(id);
            expect(t.tagName).toBe("ARTICLE");
            expect(t.querySelector("header")).not.toBeNull();
            expect(t.className).toContain("h-full");
            expect(t.className).toContain("h-full");
            expect(within(t).getByTestId("punto-color")).toHaveAttribute("data-color");
        }
        expect(screen.getByTestId("t1")).toHaveTextContent("Conectada");
        expect(screen.getByTestId("t1")).toHaveTextContent("android · Hoy a las 09:23");
        expect(screen.getByTestId("t2")).toHaveTextContent("Sin conexión");
        expect(screen.getByTestId("t2")).toHaveTextContent("Sistema sin datos");
    });

    it("las acciones principales se ven, el resto va en «Más» y lo peligroso pide confirmación", async () => {
        const pedir = vi.fn();
        const olvidar = vi.fn();
        const ver = vi.fn();
        render(
            <TarjetaAparato
                color="#ff0000"
                nombre="Maggaboard"
                estado={{ texto: "Conectada", tono: "bien" }}
                acciones={[{ id: "pedir", texto: "Pedir control", onSelect: pedir, variante: "primaria" }]}
                masAcciones={[
                    { id: "ver", texto: "Ver detalles", onSelect: ver },
                    { id: "olvidar", texto: "Olvidar", onSelect: olvidar, peligrosa: true, confirmar: "¿Olvidar Maggaboard?" },
                ]}
            />,
        );
        await userEvent.click(screen.getByRole("button", { name: "Pedir control" }));
        expect(pedir).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole("menu")).toBeNull();
        const mas = screen.getByRole("button", { name: "Más acciones de Maggaboard" });
        await userEvent.click(mas);
        expect(mas).toHaveAttribute("aria-expanded", "true");
        // Radix: con el puntero el foco queda en la lista; con el teclado, flechas.
        expect(screen.getByRole("menu")).toHaveFocus();
        await userEvent.keyboard("{ArrowDown}");
        expect(screen.getByRole("menuitem", { name: "Ver detalles" })).toHaveFocus();
        await userEvent.keyboard("{Escape}");
        expect(screen.queryByRole("menu")).toBeNull();
        await userEvent.click(mas);
        await userEvent.click(screen.getByRole("menuitem", { name: "Olvidar" }));
        expect(olvidar).not.toHaveBeenCalled();
        expect(screen.getByRole("group", { name: "¿Olvidar Maggaboard?" })).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "Sí, olvidar" }));
        expect(olvidar).toHaveBeenCalledTimes(1);
    });
});
