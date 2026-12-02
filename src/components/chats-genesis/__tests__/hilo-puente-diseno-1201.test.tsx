import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import type { RegistroEspejo } from "@/lib/chats-genesis/tipos";

import { HiloPuente, registrosDeCanal } from "../hilo-puente";
import { APARATO_COMPLETO, catalogoDeEjemplo, clienteFalso, haceMin, ponerAncho, respuestaFeed } from "./ayudas";

// (CAN1201D) El canal de diseño (Audiovisual · @StarSeed_Design_bot) se ve y se escribe desde la vista.
const AUD = (id: string, min: number): RegistroEspejo =>
    ({ id, t: haceMin(min), de: "hermes", rol: "director", tipo: "respuesta", texto: `Diseño ${id}`,
        canal: "hermes", fuente: "direccion", canalEspecializado: "audiovisual" } as unknown as RegistroEspejo);
const DIR = (id: string, min: number): RegistroEspejo =>
    ({ id, t: haceMin(min), de: "director-presidente", rol: "director", tipo: "respuesta", texto: `Principal ${id}`,
        canal: "director-presidente", fuente: "direccion" } as RegistroEspejo);

describe("registrosDeCanal (CAN1201D)", () => {
    it("se queda solo con los del canal pedido y descarta los demás", () => {
        const mezcla = [AUD("a1", 5), DIR("d1", 4), AUD("a2", 3)];
        expect(registrosDeCanal(mezcla, "audiovisual").map((r) => r.id)).toEqual(["a1", "a2"]);
        expect(registrosDeCanal(mezcla, "general")).toEqual([]);
    });
});

describe("HiloPuente · canal de diseño (CAN1201D)", () => {
    afterEach(() => {
        cleanup();
        window.localStorage.clear();
    });
    // MARCA-ESCRITURA

    it("el canal de diseño sigue apareciendo aunque el principal llene la ventana del feed", async () => {
        ponerAncho(1440);
        // 500 mensajes del canal principal llenan la ventana; el de diseño va al final (reciente).
        const principal = Array.from({ length: 500 }, (_, i) => DIR(`d${i}`, 60 + i));
        const { cliente } = clienteFalso({ feeds: { direccion: respuestaFeed([...principal, AUD("a-reciente", 1)], 12) } });
        render(<HiloPuente cliente={cliente} puente="peticiones" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        expect(await screen.findByText("Diseño a-reciente")).toBeInTheDocument();
        expect(screen.queryByText(/Principal d\d/)).toBeNull();
    });

    it("escribir al canal de diseño ya está encendido y sale firmado con el chat que se ve", async () => {
        ponerAncho(390);
        const { cliente, enviar } = clienteFalso();
        render(<HiloPuente cliente={cliente} puente="peticiones" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        const area = screen.getByRole("textbox", { name: "Mensaje u orden para el puente" });
        fireEvent.change(area, { target: { value: "propuesta de portada" } });
        fireEvent.keyDown(area, { key: "Enter" });
        await waitFor(() => expect(enviar).toHaveBeenCalledWith(
            { fuente: "puente:peticiones", accion: "texto", texto: "propuesta de portada" },
            { id: "telegram.sintesis_starseed_bot", nombre: "Síntesis StarSeed" },
        ));
        expect(await screen.findByTestId("envio-local")).toBeInTheDocument();
    });

    it("si la puerta no recoge lo escrito, la caja lo dice en palabras llanas (nunca en silencio)", async () => {
        ponerAncho(390);
        const { cliente } = clienteFalso({
            enviar: async () => ({ ok: false, estado: 0, codigo: "destino-cerrado", error: "Escribir a Peticiones llega cuando el A1 tenga la versión nueva" }),
        });
        render(<HiloPuente cliente={cliente} puente="peticiones" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        const area = screen.getByRole("textbox", { name: "Mensaje u orden para el puente" });
        fireEvent.change(area, { target: { value: "hola" } });
        fireEvent.keyDown(area, { key: "Enter" });
        const aviso = await screen.findByTestId("aviso-envio");
        expect(aviso).toHaveTextContent(/Escribir a Peticiones llega cuando el A1 tenga la versión nueva/);
        expect(area).toHaveValue("hola");
    });
});