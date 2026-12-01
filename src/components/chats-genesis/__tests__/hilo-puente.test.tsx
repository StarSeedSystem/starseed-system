import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import type { RegistroEspejo } from "@/lib/chats-genesis/tipos";

import { HiloPuente, analizarEscrito } from "../hilo-puente";
import { APARATO_COMPLETO, catalogoDeEjemplo, clienteFalso, haceMin, ponerAncho, respuestaFeed } from "./ayudas";

const AVISO: RegistroEspejo = { id: "cn-1-vigilante", t: haceMin(4), de: "vigilante", rol: "agente", tipo: "aviso", texto: "Cola parada", canal: "mando", fuente: "puente:hermes-avisos" };

describe("analizarEscrito", () => {
    it("texto suelto, órdenes permitidas y órdenes que no existen", () => {
        expect(analizarEscrito("hola Hermes", "hermes-avisos")).toEqual({ ok: true, entrada: { fuente: "puente:hermes-avisos", accion: "texto", texto: "hola Hermes" } });
        expect(analizarEscrito("/estado", "hermes-avisos")).toEqual({ ok: true, entrada: { fuente: "puente:hermes-avisos", accion: "orden", orden: { nombre: "estado", args: [] } } });
        expect(analizarEscrito("/aprobar T1 T2", "hermes-avisos")).toMatchObject({ ok: true, entrada: { orden: { nombre: "aprobar", args: ["T1", "T2"] } } });
        expect(analizarEscrito("/decir hola a todos", "hermes-avisos")).toMatchObject({ ok: true, entrada: { orden: { nombre: "decir", args: [] }, texto: "hola a todos" } });
        expect(analizarEscrito("/a hermes revisa esto", "hermes-avisos")).toMatchObject({ ok: true, entrada: { orden: { nombre: "a", args: ["hermes"] }, texto: "revisa esto" } });
        expect(analizarEscrito("/reasignar T1 hermes/predeterminado", "hermes-avisos")).toMatchObject({ ok: true });
        expect(analizarEscrito("/reasignar T1", "hermes-avisos").ok).toBe(false);
        expect(analizarEscrito("/aprobar", "hermes-avisos").ok).toBe(false);
        expect(analizarEscrito("/borrar todo", "hermes-avisos")).toEqual({ ok: false, motivo: expect.stringContaining("Orden no permitida en este puente: /borrar") });
        expect(analizarEscrito("/estado", "peticiones")).toMatchObject({ ok: true, entrada: { fuente: "puente:peticiones", orden: { nombre: "estado" } } });
        // GEN1113INT: lo que el bot del A1 aún no tiene no se envía, y se dice por qué.
        for (const n of ["encargos", "pausa", "sigue", "cancela"]) {
            expect(analizarEscrito(`/${n}`, "peticiones")).toEqual({ ok: false, motivo: expect.stringContaining(`/${n} aún no está disponible`) });
        }
        expect(analizarEscrito("/aprobar X", "peticiones").ok).toBe(false);
    });
});

describe("HiloPuente", () => {
    afterEach(() => {
        cleanup();
        window.localStorage.clear();
    });

    it("puente A: /estado se envía como orden, firmado con el chat que se ve, y queda esperando a la Mac", async () => {
        ponerAncho(360);
        const { cliente, enviar } = clienteFalso({ feeds: { "puente:hermes-avisos": respuestaFeed([AVISO], 15) } });
        render(<HiloPuente cliente={cliente} puente="hermes-avisos" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        expect(await screen.findByText("Cola parada")).toBeInTheDocument();
        expect(screen.getByTestId("cabecera-espejo")).toHaveTextContent("En vivo desde la Mac");
        const area = screen.getByRole("textbox", { name: "Mensaje u orden para el puente" });
        fireEvent.change(area, { target: { value: "/estado" } });
        fireEvent.keyDown(area, { key: "Enter" });
        await waitFor(() => expect(enviar).toHaveBeenCalledWith(
            { fuente: "puente:hermes-avisos", accion: "orden", orden: { nombre: "estado", args: [] } },
            { id: "telegram.hermes_starseed_bot", nombre: "Hermes StarSeed" },
        ));
        expect(await screen.findByTestId("envio-local")).toHaveTextContent(/En la puerta del A1 · esperando a la Mac/);
    });

    it("una orden que no existe no se envía y el borrador se queda", async () => {
        ponerAncho(1440);
        const { cliente, enviar } = clienteFalso();
        render(<HiloPuente cliente={cliente} puente="hermes-avisos" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        const area = screen.getByRole("textbox", { name: "Mensaje u orden para el puente" }) as HTMLTextAreaElement;
        fireEvent.change(area, { target: { value: "/borrar todo" } });
        fireEvent.keyDown(area, { key: "Enter" });
        expect(await screen.findByRole("alert")).toHaveTextContent("Orden no permitida en este puente: /borrar");
        expect(area.value).toBe("/borrar todo");
        expect(enviar).not.toHaveBeenCalled();
    });

    it("la lista de órdenes se abre completa y una orden se pone en el cuadro de texto", async () => {
        ponerAncho(360);
        const { cliente } = clienteFalso();
        render(<HiloPuente cliente={cliente} puente="hermes-avisos" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        fireEvent.click(screen.getByText("Órdenes"));
        const hoja = screen.getByRole("dialog");
        const usos = within(hoja).getAllByRole("button").map((b) => b.querySelector("code")?.textContent).filter(Boolean);
        expect(usos).toContain("/estado");
        expect(usos).toContain("/aprobar <ids>");
        fireEvent.click(within(hoja).getByText("/estado"));
        expect((screen.getByRole("textbox", { name: "Mensaje u orden para el puente" }) as HTMLTextAreaElement).value).toBe("/estado ");
    });

    it("el puente de diseño se lee del canal filtrado y escribe por la ruta del canal", async () => {
        ponerAncho(1440);
        const DISENO: RegistroEspejo = { id: "aud-1", t: haceMin(3), de: "hermes", rol: "director", tipo: "mensaje", texto: "Boceto aprobado", canal: "mando", fuente: "direccion", canalEspecializado: "audiovisual" } as RegistroEspejo;
        const { cliente, enviar, feed } = clienteFalso({
            feeds: {
                "puente:peticiones": respuestaFeed([], 2),
                "direccion|audiovisual": respuestaFeed([DISENO], 2),
            },
        });
        render(<HiloPuente cliente={cliente} puente="peticiones" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        expect(await screen.findByText("Boceto aprobado")).toBeInTheDocument();
        // (DIR1201) El filtro del canal se pide a la puerta, no se hace en el cliente.
        expect(feed).toHaveBeenCalledWith(expect.objectContaining({ fuente: "direccion", canal: "audiovisual" }), expect.anything());
        const area = screen.getByRole("textbox", { name: "Mensaje u orden para el puente" });
        fireEvent.change(area, { target: { value: "hola diseño" } });
        fireEvent.keyDown(area, { key: "Enter" });
        await waitFor(() => expect(enviar).toHaveBeenCalledWith(
            { fuente: "direccion", accion: "decir", texto: "hola diseño", canales: ["audiovisual"] },
            { id: "genesis", nombre: "GENESIS · StarSeed OS" },
        ));
    });

    it("un canal principal lleno no oculta los mensajes de diseño (DIR1201)", async () => {
        ponerAncho(1440);
        // La ventana compartida de «direccion» se llena con 500 del canal principal; el de diseño
        // ya no cabe. Antes, el filtro se hacía aquí y caía en «Sin mensajes». Ahora lo filtra la puerta.
        const principal: RegistroEspejo[] = Array.from({ length: 500 }, (_, i) => ({
            id: `mando-${i}`, t: haceMin(600 - i), de: "director", rol: "director", tipo: "mensaje",
            texto: `Mensaje ${i} del canal principal`, canal: "mando", fuente: "direccion",
        }) as RegistroEspejo);
        const DISENO: RegistroEspejo = { id: "aud-2", t: haceMin(1), de: "hermes", rol: "director", tipo: "mensaje", texto: "Pieza de diseño visible", canal: "mando", fuente: "direccion", canalEspecializado: "audiovisual" } as RegistroEspejo;
        const { cliente } = clienteFalso({
            feeds: {
                "puente:peticiones": respuestaFeed([], 2),
                direccion: respuestaFeed(principal, 2),
                "direccion|audiovisual": respuestaFeed([DISENO], 2),
            },
        });
        render(<HiloPuente cliente={cliente} puente="peticiones" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        expect(await screen.findByText("Pieza de diseño visible")).toBeInTheDocument();
        expect(screen.queryByText(/Sin mensajes en la copia/)).toBeNull();
    });

    it("«Avisos de los directores» es solo lectura", async () => {
        ponerAncho(1440);
        const { cliente } = clienteFalso();
        render(<HiloPuente cliente={cliente} puente="avisos-directores" esDueno={false} />);
        expect(await screen.findByText(/Canal de avisos: solo lectura/)).toBeInTheDocument();
        expect(screen.queryByRole("textbox")).toBeNull();
    });

    it("un desarrollador no abre los puentes A y B (ni se pide la copia)", () => {
        ponerAncho(1440);
        const { cliente, feed } = clienteFalso();
        render(<HiloPuente cliente={cliente} puente="hermes-avisos" esDueno={false} />);
        expect(screen.getByText(/solo lo puede leer y usar un dueño de MetaGenesis/)).toBeInTheDocument();
        expect(feed).not.toHaveBeenCalled();
    });
});
