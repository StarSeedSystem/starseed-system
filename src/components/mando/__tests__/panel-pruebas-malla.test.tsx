/**
 * LAB1220G · sección «Pruebas» de MetaGenesis (Red y nodos › Capas y pruebas): elegir origen, destino, ruta y carga
 * o «probar todo», ver el avance en vivo, el mapa de la ruta medida, el historial y la comparación entre versiones.
 * Ningún botón que no haga nada: lo que no se puede lanzar desde esta neurona está deshabilitado con su motivo.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";

import { AppearanceProvider } from "@/context/appearance-context";
import { PanelPruebasMalla as Panel, type DepsPanelPruebas } from "../panel-pruebas-malla";

const PanelPruebasMalla = (p: { deps: DepsPanelPruebas }) => (
    <AppearanceProvider>
        <Panel {...p} />
    </AppearanceProvider>
);
import { generarMatriz, type TopologiaPruebas } from "@/lib/banco-llamadas/generador-matriz";
import type { EstadoPruebas } from "@/lib/banco-llamadas/pruebas-malla-real";
import type { RegistroPrueba } from "@/lib/banco-llamadas/tandas-pruebas";

const T0 = Date.parse("2026-12-21T03:00:00Z");
const MAC = "62d50afc-0000-4000-8000-000000000001";
const BOX = "9a543488-0000-4000-8000-000000000002";
const BOARD = "e0b9faf2-0000-4000-8000-000000000003";
const PHONE = "2f497ab2-0000-4000-8000-000000000004";

const topologia: TopologiaPruebas = {
    neuronas: [
        { id: MAC, nombre: "MaggaBook", propia: true },
        { id: BOX, nombre: "Maggabox", propia: true, puerta: true },
        { id: BOARD, nombre: "Maggaboard", propia: true },
        { id: PHONE, nombre: "Maggaphone", propia: true },
    ],
    enlaces: [
        { a: MAC, b: BOARD, carril: "lan-tcp", vivo: true },
        { a: MAC, b: PHONE, carril: "ble-gatt", vivo: true },
        { a: BOARD, b: BOX, carril: "lan-tcp", vivo: true },
    ],
    relevos: [],
};

function reg(p: Partial<RegistroPrueba>): RegistroPrueba {
    return { clave: "k", ordenId: "o", t: T0, version: "2026.12.13", origen: MAC, destino: PHONE, carril: "ble-gatt", relevo: null, carga: "mensaje", estado: "ok", verde: true, motivo: "ok", ...p };
}

function deps(extra: Partial<DepsPanelPruebas> = {}) {
    let estado: EstadoPruebas = { corriendo: false, avance: null, mensaje: null };
    const oyentes = new Set<() => void>();
    const d = {
        generar: vi.fn(async () => ({ ...generarMatriz(topologia, { ahora: T0, historial: [] }), topologia })),
        correr: vi.fn(async () => ({ registros: [], motivo: "ok" as const, fallosEnviados: null })),
        parar: vi.fn(),
        estado: () => estado,
        suscribir: (cb: () => void) => {
            oyentes.add(cb);
            return () => oyentes.delete(cb);
        },
        historial: () => [] as RegistroPrueba[],
        yo: () => MAC,
        canalListo: async () => false,
        programada: () => ({ activada: false, ultimaTanda: null }),
        guardarProgramada: vi.fn(),
        ahora: () => T0,
        ...extra,
    };
    const poner = (e: EstadoPruebas) => {
        estado = e;
        act(() => oyentes.forEach((cb) => cb()));
    };
    return { d, poner };
}

afterEach(cleanup);

describe("PanelPruebasMalla (LAB1220G)", () => {
    it("«Probar todo» lanza la matriz entera generada desde la topología", async () => {
        const { d } = deps({ canalListo: async () => true });
        render(<PanelPruebasMalla deps={d} />);
        const boton = await screen.findByRole("button", { name: /probar todo/i });
        expect(boton).toBeEnabled();
        await userEvent.click(boton);
        expect(d.correr).toHaveBeenCalledTimes(1);
        expect(vi.mocked(d.correr).mock.calls[0][0].length).toBe((await vi.mocked(d.generar).mock.results[0].value).entradas.length);
    });

    it("una prueba que sale de otra neurona sin canal arrancado está deshabilitada y dice por qué", async () => {
        const { d } = deps();
        render(<PanelPruebasMalla deps={d} />);
        const origen = await screen.findByLabelText("Origen");
        await userEvent.selectOptions(origen, BOARD);
        await userEvent.selectOptions(screen.getByLabelText("Destino"), BOX);
        expect(screen.getByRole("button", { name: /lanzar esta prueba/i })).toBeDisabled();
        expect(screen.getByText(/canal de órdenes no está arrancado/i)).toBeInTheDocument();
        // «Probar todo» sin canal: solo lo que sale de esta neurona, y lo dice.
        expect(screen.getByText(/solo las pruebas que salen de esta neurona/i)).toBeInTheDocument();
        // Desde esta misma neurona sí se puede (se ejecuta aquí).
        await userEvent.selectOptions(origen, MAC);
        await userEvent.selectOptions(screen.getByLabelText("Destino"), PHONE);
        await userEvent.selectOptions(screen.getByLabelText("Carril"), "ble-gatt");
        const lanzar = screen.getByRole("button", { name: /lanzar esta prueba/i });
        expect(lanzar).toBeEnabled();
        await userEvent.click(lanzar);
        const [entradas] = vi.mocked(d.correr).mock.calls[0];
        expect(entradas[0]).toMatchObject({ origen: MAC, destino: PHONE, carril: "ble-gatt", carga: "mensaje" });
    });

    it("internet y la llamada con carril fijo no se pueden lanzar aún: botón deshabilitado con el motivo", async () => {
        const { d } = deps({ canalListo: async () => true });
        render(<PanelPruebasMalla deps={d} />);
        await screen.findByLabelText("Origen");
        await userEvent.selectOptions(screen.getByLabelText("Destino"), BOX);
        await userEvent.selectOptions(screen.getByLabelText("Carga"), "internet");
        expect(screen.getByRole("button", { name: /lanzar esta prueba/i })).toBeDisabled();
        expect(screen.getByText(/pruebas_malla\.py matriz lanzar/)).toBeInTheDocument();
        await userEvent.selectOptions(screen.getByLabelText("Destino"), BOARD);
        await userEvent.selectOptions(screen.getByLabelText("Carga"), "llamada");
        await userEvent.selectOptions(screen.getByLabelText("Carril"), "lan-tcp");
        expect(screen.getByRole("button", { name: /lanzar esta prueba/i })).toBeDisabled();
        expect(screen.getByText(/la llamada aún no se puede forzar/i)).toBeInTheDocument();
    });

    it("enseña el avance en vivo y deja parar la tanda", async () => {
        const { d, poner } = deps();
        render(<PanelPruebasMalla deps={d} />);
        await screen.findByRole("button", { name: /probar todo/i });
        const [e] = (await vi.mocked(d.generar).mock.results[0].value).entradas;
        poner({ corriendo: true, avance: { hechas: 2, total: 5, actual: e, ultimo: null }, mensaje: null });
        const barra = screen.getByRole("progressbar");
        expect(barra).toHaveAttribute("aria-valuenow", "2");
        expect(barra).toHaveAttribute("aria-valuemax", "5");
        expect(screen.getByText(/2 de 5/)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /probar todo/i })).toBeDisabled();
        await userEvent.click(screen.getByRole("button", { name: /parar/i }));
        expect(d.parar).toHaveBeenCalled();
    });

    it("dibuja la ruta medida (saltos y carril de cada tramo) y la marca «sin medir» cuando no la hay", async () => {
        const conTramos = reg({
            clave: "x",
            destino: BOX,
            relevo: BOARD,
            carril: "auto",
            tramos: [
                { de: MAC, a: BOARD, carril: "lan-tcp", fuente: "propio" },
                { de: BOARD, a: BOX, carril: "lan-tcp", fuente: "anunciado" },
            ],
        });
        const { d } = deps({ historial: () => [conTramos, reg({ clave: "y", t: T0 + 1 })] });
        render(<PanelPruebasMalla deps={d} />);
        const tabla = await screen.findByRole("table", { name: /historial/i });
        await userEvent.click(within(tabla).getAllByRole("button", { name: /ver ruta/i })[1]);
        const mapa = screen.getByRole("img", { name: /ruta/i });
        expect(mapa.getAttribute("aria-label")).toMatch(/MaggaBook.*lan-tcp.*Maggaboard.*lan-tcp \(anunciado\).*Maggabox/);
        await userEvent.click(within(tabla).getAllByRole("button", { name: /ver ruta/i })[0]);
        expect(screen.getByRole("img", { name: /ruta/i }).getAttribute("aria-label")).toMatch(/sin medir/);
    });

    it("compara dos versiones: lo que empeora va primero", async () => {
        const { d } = deps({
            historial: () => [
                reg({ clave: "a", version: "2026.12.10", estado: "ok", t: T0 }),
                reg({ clave: "a", version: "2026.12.13", estado: "fallo", verde: false, motivo: "sin-acuse", t: T0 + 5 }),
            ],
        });
        render(<PanelPruebasMalla deps={d} />);
        const zona = await screen.findByRole("region", { name: /comparar versiones/i });
        expect(within(zona).getByText(/empeora/i)).toBeInTheDocument();
    });

    it("la tarea de madrugada viene apagada, explica cuándo corre y se puede encender", async () => {
        const { d } = deps();
        render(<PanelPruebasMalla deps={d} />);
        const caja = await screen.findByRole("checkbox", { name: /de madrugada/i });
        expect(caja).not.toBeChecked();
        expect(screen.getByText(/solo corre si se sabe que no hay una ronda abierta/i)).toBeInTheDocument();
        await userEvent.click(caja);
        expect(d.guardarProgramada).toHaveBeenCalledWith(expect.objectContaining({ activada: true }));
    });

    it("sin otras neuronas: no hay botones que no hacen nada, y lo explica", async () => {
        const { d } = deps({ generar: vi.fn(async () => ({ entradas: [], omitidas: [], bytesTotales: 0, avisos: ["Hace falta al menos otra neurona de tu cuenta a la vista para generar pruebas."], topologia: { neuronas: [], enlaces: [], relevos: [] } })) });
        render(<PanelPruebasMalla deps={d} />);
        await waitFor(() => expect(screen.getByText(/hace falta al menos otra neurona/i)).toBeInTheDocument());
        expect(screen.getByRole("button", { name: /probar todo/i })).toBeDisabled();
    });
});
