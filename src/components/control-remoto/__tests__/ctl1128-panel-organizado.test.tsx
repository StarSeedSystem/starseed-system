/**
 * CTL1128 · «Control entre mis neuronas» rediseñado: cabecera con interruptor real, secciones desplegables y acomodables,
 * tarjetas uniformes con estado en texto, repetidos agrupados, lista ordenable y el id validado. Las reglas de seguridad no
 * cambian: el permiso sigue apagado si la persona no lo enciende y quitar a alguien pide confirmación.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";

const MAC = "99999999-2222-4333-8444-555555555555";
const BOX = "22222222-2222-4333-8444-555555555555";
const ID = (n: number) => `${n}${n}${n}${n}${n}${n}${n}${n}-2222-4333-8444-555555555555`;
const e = vi.hoisted(() => ({ v: null as unknown, revocar: vi.fn() }));

vi.mock("@/lib/control-remoto/canal", () => ({
    leerPermisoLocal: () => e.v,
    guardarPermisoLocal: (p: unknown) => {
        e.v = p;
        window.dispatchEvent(new CustomEvent("starseed:control-neuronas-cambio"));
    },
    puertaControl: () => ({ revocar: e.revocar, sesionActiva: () => null, sesionesActivas: () => [] }),
    presentarmeA: async () => ({ ok: true }),
}));
vi.mock("@/lib/chats-genesis/firma-aparato", () => ({ aparatoLocal: async () => ({ codigo: "A1B2" }), codigoDe: async () => "E5F6" }));
vi.mock("@/lib/neurons/neurons", () => ({
    thisDeviceId: () => MAC,
    listNeurons: async () => [
        {
            id: BOX,
            name: "Maggabox",
            online: true,
            capabilities: {
                aparatos: {
                    "nodo-aaaa-1": { n: "starseed-nodo-1", so: "linux", ts: Date.parse("2026-11-28T09:00:00Z") },
                    "nodo-bbbb-2": { n: "starseed-nodo-1", so: "linux", ts: Date.parse("2026-11-28T21:23:00Z") },
                },
            },
        },
        { id: ID(3), name: "Maggaphone", online: false, capabilities: { platform: "Android" } },
        { id: ID(4), name: "Audiomorphic", online: true, capabilities: {} },
        { id: ID(5), name: "Maggaboard", online: true, capabilities: {} },
        { id: ID(6), name: "iseed maggadroid", online: false, capabilities: {} },
    ],
}));
vi.mock("@/lib/banco-llamadas/app", () => ({ estadoBanco: () => null, ultimoInforme: () => null, informarBanco: () => undefined, armarBanco: () => true, apagarBanco: () => undefined }));

import { ControlEntreNeuronasPanel } from "../banda-control";

const permiso = () => e.v as { encendido: boolean; controladores: { huella: string }[] };

beforeEach(() => {
    try {
        window.localStorage.clear();
    } catch {
        /* sin almacenamiento */
    }
    e.v = {
        encendido: false,
        nivel: "controlar",
        controladores: [{ huella: "abcdef0123456789abcdef0123456789", nombre: "Mac de Alex", cuenta: "c", neurona: MAC, desde: "2026-11-24T10:00:00Z" }],
        pendientes: [],
    };
});
afterEach(() => cleanup());

describe("CTL1128 · cabecera y secciones", () => {
    it("el permiso es un interruptor real, apagado de fábrica, y solo cambia cuando la persona lo pulsa", async () => {
        render(<ControlEntreNeuronasPanel />);
        const sw = await screen.findByRole("switch", { name: "Apagado en este aparato" });
        expect(sw).toHaveAttribute("aria-checked", "false");
        expect(permiso().encendido).toBe(false);
        expect(screen.getByTestId("codigo-este-aparato")).toHaveTextContent("A1B2");
        expect(screen.getByTestId("resumen-quien-controla")).toHaveTextContent("Nadie controla este aparato ahora.");
        await userEvent.click(sw);
        await waitFor(() => expect(permiso().encendido).toBe(true));
        expect(await screen.findByRole("switch", { name: "Encendido en este aparato" })).toHaveAttribute("aria-checked", "true");
    });

    it("las secciones son acordeones: abiertas las principales, «Pruebas» plegada, y se pueden reordenar", async () => {
        render(<ControlEntreNeuronasPanel />);
        await screen.findByTestId("control-entre-neuronas");
        for (const t of ["Este aparato", "Quién puede controlar este aparato", "Mis neuronas y aparatos", "Otra neurona por id"]) {
            expect(screen.getByRole("button", { name: new RegExp(`^${t}`) })).toHaveAttribute("aria-expanded", "true");
        }
        const pruebas = screen.getByRole("button", { name: /^Pruebas de llamadas/ });
        expect(pruebas).toHaveAttribute("aria-expanded", "false");
        // lo plegado sigue montado: el botón del modo de pruebas existe pero no se ve
        expect(screen.getByText(/Modo de pruebas de llamadas hacia esa neurona/)).not.toBeVisible();
        await userEvent.click(pruebas);
        expect(screen.getByText(/Modo de pruebas de llamadas hacia esa neurona/)).toBeVisible();
        await userEvent.click(screen.getByRole("button", { name: "Subir «Pruebas de llamadas»" }));
        const orden = within(screen.getByRole("list", { name: "Secciones de control entre mis neuronas" }))
            .getAllByRole("listitem")
            .filter((li) => li.hasAttribute("data-abierta"))
            .map((li) => li.getAttribute("data-testid"));
        expect(orden.slice(-2)).toEqual(["seccion-pruebas", "seccion-otra-neurona"]);
        expect(screen.getByRole("button", { name: "Restablecer orden" })).toBeInTheDocument();
    });
});

describe("CTL1128 · mis neuronas y aparatos", () => {
    it("tarjetas uniformes con estado en texto; con más de cuatro, buscador y orden", async () => {
        render(<ControlEntreNeuronasPanel />);
        const lista = await screen.findByTestId("neuronas-elegir");
        await waitFor(() => expect(within(lista).getAllByRole("article")).toHaveLength(5));
        const tarjeta = (nombre: string) => within(lista).getByRole("article", { name: nombre });
        expect(tarjeta("Maggaphone")).toHaveTextContent("Sin conexión");
        expect(tarjeta("Maggaphone")).toHaveTextContent("Android");
        expect(tarjeta("Audiomorphic")).toHaveTextContent("Conectada");
        expect(tarjeta("Audiomorphic")).toHaveTextContent("Sistema sin datos");
        for (const a of within(lista).getAllByRole("article")) expect(a.className).toContain("min-h-[148px]");
        await userEvent.type(screen.getByRole("searchbox", { name: /Buscar en Neuronas de tu cuenta/ }), "magga");
        await waitFor(() => expect(within(screen.getByTestId("neuronas-elegir")).getAllByRole("article")).toHaveLength(4));
        await userEvent.selectOptions(screen.getByRole("combobox", { name: "Ordenar por" }), "estado");
        const nombres = within(screen.getByTestId("neuronas-elegir")).getAllByRole("article").map((a) => a.getAttribute("aria-label"));
        expect(nombres.indexOf("Maggaphone")).toBeGreaterThan(nombres.indexOf("Maggabox"));
    });

    it("los aparatos repetidos de una neurona se agrupan: el más reciente delante y el resto plegado", async () => {
        render(<ControlEntreNeuronasPanel />);
        const box = await screen.findByRole("article", { name: "Maggabox" });
        expect(box).toHaveTextContent("2 aparatos en esta neurona");
        expect(within(box).getAllByText(/starseed-nodo-1/)).toHaveLength(1);
        expect(box).toHaveTextContent("+1");
        await userEvent.click(within(box).getByRole("button", { name: "Pedir controlar Maggabox desde aquí" }));
        const grupo = await within(box).findByRole("radiogroup", { name: "¿A qué aparato?" });
        const radios = within(grupo).getAllByRole("radio");
        expect(radios).toHaveLength(1);
        expect(radios[0]).toHaveAttribute("aria-checked", "true"); // el más reciente queda elegido
        await userEvent.click(within(box).getByRole("button", { name: "1 más con el mismo nombre" }));
        expect(within(grupo).getAllByRole("radio")).toHaveLength(2);
        expect(within(box).getByTestId("este-aparato-pide")).toHaveTextContent("Vas a operar Maggabox desde este aparato");
        await userEvent.click(within(box).getByRole("button", { name: "Cancelar" }));
        expect(within(box).queryByTestId("este-aparato-pide")).toBeNull();
    });
});

describe("CTL1128 · quién puede y otra neurona por id", () => {
    it("quitar a una neurona aceptada pide confirmación; «Cancelar» no quita nada", async () => {
        render(<ControlEntreNeuronasPanel />);
        const lista = await screen.findByTestId("lista-quien-puede");
        expect(within(lista).getByText(/Puede operar este aparato: Mac de Alex/)).toBeInTheDocument();
        await userEvent.click(within(lista).getByRole("button", { name: "Quitar" }));
        expect(within(lista).getByRole("group", { name: /¿Quitar a Mac de Alex\?/ })).toBeInTheDocument();
        await userEvent.click(within(lista).getByRole("button", { name: "Cancelar" }));
        expect(permiso().controladores).toHaveLength(1);
        await userEvent.click(within(lista).getByRole("button", { name: "Quitar" }));
        await userEvent.click(within(lista).getByRole("button", { name: "Sí, quitar" }));
        await waitFor(() => expect(permiso().controladores).toHaveLength(0));
    });

    it("el id se valida antes de poder pedir", async () => {
        render(<ControlEntreNeuronasPanel />);
        const campo = await screen.findByLabelText(/Id de la neurona/);
        const pedir = screen.getByRole("button", { name: "Pedir controlarla desde aquí" });
        expect(pedir).toBeDisabled();
        await userEvent.type(campo, "1234-abc");
        expect(campo).toHaveAttribute("aria-invalid", "true");
        expect(screen.getByText(/Un id tiene 36 caracteres/)).toBeInTheDocument();
        expect(pedir).toBeDisabled();
        await userEvent.clear(campo);
        await userEvent.type(campo, "77777777-2222-4333-8444-555555555555");
        expect(campo).toHaveAttribute("aria-invalid", "false");
        expect(pedir).toBeEnabled();
        expect(screen.getByTestId("este-aparato-pide")).toHaveTextContent("tienen que aceptar el código A1B2");
    });
});
