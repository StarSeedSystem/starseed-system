import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import type { RegistroEspejo } from "@/lib/chats-genesis/tipos";

import { HiloPuente } from "../hilo-puente";
import { APARATO_COMPLETO, catalogoDeEjemplo, clienteFalso, haceMin, ponerAncho, respuestaFeed } from "./ayudas";

const AUD = { id: "aud-h1", t: haceMin(3), de: "hermes", rol: "director", tipo: "respuesta", texto: "Canal Audiovisual y diseño listo.",
    canal: "hermes", fuente: "direccion", canalEspecializado: "audiovisual" } as unknown as RegistroEspejo;
const AUD2 = { id: "aud-h2", t: haceMin(2), de: "alex", rol: "alex", tipo: "mensaje", texto: "Primera nota del diseño.",
    canal: "mando", fuente: "direccion", canalEspecializado: "audiovisual" } as unknown as RegistroEspejo;
const DIR = { id: "md-1", t: haceMin(1), de: "director-presidente", rol: "director", tipo: "respuesta", texto: "Mensaje de la dirección general",
    canal: "director-presidente", fuente: "direccion" } as RegistroEspejo;

describe("HiloPuente · canal Audiovisual (DIR1125X)", () => {
    afterEach(() => {
        cleanup();
        window.localStorage.clear();
    });

    it("muestra los mensajes del canal audiovisual filtrados del feed de dirección", async () => {
        ponerAncho(1440);
        const { cliente } = clienteFalso({ feeds: { direccion: respuestaFeed([AUD, DIR], 10) } });
        render(<HiloPuente cliente={cliente} puente="peticiones" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        expect(await screen.findByText("Canal Audiovisual y diseño listo.")).toBeInTheDocument();
        expect(screen.queryByText("Mensaje de la dirección general")).toBeNull();
        expect(screen.getByTestId("cabecera-espejo")).toHaveTextContent(/Mac/);
    });

    it("muestra todos los mensajes del canal audiovisual incluidos los sin canalEspecializado", async () => {
       ponerAncho(1440);
        const { cliente } = clienteFalso({ feeds: { direccion: respuestaFeed([AUD, AUD2, DIR], 10) } });
        render(<HiloPuente cliente={cliente} puente="peticiones" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        expect(await screen.findByText("Canal Audiovisual y diseño listo.")).toBeInTheDocument();
        expect(screen.getByText("Primera nota del diseño.")).toBeInTheDocument();
        expect(screen.queryByText("Mensaje de la dirección general")).toBeNull();
    });

    it("muestra todos los mensajes del canal audiovisual en orden cronológico", async () => {
       ponerAncho(1440);
        const { cliente } = clienteFalso({ feeds: { direccion: respuestaFeed([AUD, AUD2, DIR], 10) } });
        render(<HiloPuente cliente={cliente} puente="peticiones" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        const mensajes = await screen.findAllByText(/Canal Audiovisual y diseño listo|Primera nota del diseño/);
        expect(mensajes.length).toBe(2);
        expect(mensajes[0]).toHaveTextContent("Canal Audiovisual y diseño listo.");
        expect(mensajes[1]).toHaveTextContent("Primera nota del diseño.");
    });

    it("la caja de escritura está habilitada para el canal peticiones", async () => {
       ponerAncho(1440);
        const { cliente, enviar } = clienteFalso({ feeds: { direccion: respuestaFeed([AUD], 5) } });
        render(<HiloPuente cliente={cliente} puente="peticiones" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        await screen.findByText("Canal Audiovisual y diseño listo.");
        expect(screen.queryByTestId("a1-sin-escritura")).toBeNull();
        expect(screen.getByRole("textbox", { name: "Mensaje u orden para el puente" })).toBeInTheDocument();
    });

    it("envía texto al canal audiovisual mediante el mismo feed que la dirección", async () => {
       ponerAncho(1440);
        const { cliente, enviar, feed } = clienteFalso({ feeds: { direccion: respuestaFeed([AUD], 5) } });
        render(<HiloPuente cliente={cliente} puente="peticiones" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        await screen.findByText("Canal Audiovisual y diseño listo.");
        const area = screen.getByRole("textbox", { name: "Mensaje u orden para el puente" });
        fireEvent.change(area, { target: { value: "Nueva nota de diseño" } });
        fireEvent.keyDown(area, { key: "Enter" });
        await waitFor(() => expect(enviar).toHaveBeenCalled());
        expect(feed).toHaveBeenCalled();
    });

    it("el puente de Hermes no pide la copia de la dirección", async () => {
       ponerAncho(1440);
        const { cliente, feed } = clienteFalso({ feeds: { "puente:hermes-avisos": respuestaFeed([], 10) } });
        render(<HiloPuente cliente={cliente} puente="hermes-avisos" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        await screen.findByTestId("cabecera-espejo");
        expect(feed.mock.calls.some((c) => c[0].fuente === "direccion")).toBe(false);
    });

    it("el puente peticiones usa el feed de dirección sin solicitar la copia adicional", async () => {
       ponerAncho(1440);
        const { cliente, feed } = clienteFalso({ feeds: { direccion: respuestaFeed([], 2) } });
        render(<HiloPuente cliente={cliente} puente="peticiones" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        await screen.findByTestId("cabecera-espejo");
        expect(feed).toHaveBeenCalledWith(expect.objectContaining({ fuente: "direccion" }), expect.anything());
    });
});
