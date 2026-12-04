import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import type { RegistroEspejo } from "@/lib/chats-genesis/tipos";

import { HiloPuente, analizarEscrito } from "../hilo-puente";
import { APARATO_COMPLETO, catalogoDeEjemplo, clienteFalso, haceMin, ponerAncho, respuestaFeed } from "./ayudas";

const AUD = { id: "aud-h1", t: haceMin(3), de: "hermes", rol: "director", tipo: "respuesta", texto: "Propuesta de diseño lista.",
    canal: "hermes", fuente: "direccion", canalEspecializado: "audiovisual" } as unknown as RegistroEspejo;
const DIR = { id: "md-1", t: haceMin(2), de: "director-presidente", rol: "director", tipo: "respuesta",
    texto: "Estado del enjambre: 5 agentes activos", canal: "director-presidente", fuente: "direccion" } as RegistroEspejo;
const RECHAZADO = { id: "aud-rechazado", t: haceMin(1), de: "vigilante", rol: "agente", tipo: "aviso",
    texto: "Firma rechazada: clave perdida", canal: "mando", fuente: "direccion" } as unknown as RegistroEspejo;

describe("HiloPuente · canal Audiovisual (DIR1125X)", () => {
    afterEach(() => {
        cleanup();
        window.localStorage.clear();
    });

    it("enseña los mensajes del canal audiovisual filtrados de la dirección y no los demás", async () => {
        ponerAncho(1440);
        const { cliente } = clienteFalso({
            feeds: {
                "puente:peticiones": respuestaFeed([], 10),
                "direccion": respuestaFeed([AUD, DIR], 10),
            },
        });
        render(<HiloPuente cliente={cliente} puente="peticiones" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        expect(await screen.findByText("Propuesta de diseño lista.")).toBeInTheDocument();
        expect(screen.queryByText("Estado del enjambre: 5 agentes activos")).toBeNull();
        expect(screen.getByTestId("cabecera-espejo")).toHaveTextContent(/el A1/);
    });

    it("filtra correctamente cuando el feed de dirección tiene muchos mensajes (no solo audiovisual)", async () => {
        ponerAncho(1440);
        const otrosMensajes = Array.from({ length: 10 }, (_, i) => ({
            id: `md-otro-${i}`, t: haceMin(i), de: "hermes", rol: "director", tipo: "mensaje",
            texto: `Mensaje general ${i}`, canal: "hermes", fuente: "direccion",
        })) as RegistroEspejo[];
        const { cliente } = clienteFalso({
            feeds: {
                "puente:peticiones": respuestaFeed([], 10),
                "direccion": respuestaFeed([AUD, DIR, ...otrosMensajes, RECHAZADO], 10),
            },
        });
        render(<HiloPuente cliente={cliente} puente="peticiones" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        expect(await screen.findByText("Propuesta de diseño lista.")).toBeInTheDocument();
        expect(screen.queryByText("Estado del enjambre: 5 agentes activos")).toBeNull();
        expect(screen.queryByText("Firma rechazada: clave perdida")).toBeNull();
        for (let i = 0; i < 10; i++) {
            expect(screen.queryByText(`Mensaje general ${i}`)).toBeNull();
        }
    });

    it("mantiene el latido del feed de dirección cuando el puente es peticiones", async () => {
        ponerAncho(1440);
        const { cliente } = clienteFalso({
            feeds: {
                "puente:peticiones": respuestaFeed([], 10),
                "direccion": respuestaFeed([AUD], 5),
            },
        });
        render(<HiloPuente cliente={cliente} puente="peticiones" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        expect(await screen.findByTestId("cabecera-espejo")).toHaveTextContent(/el A1/);
    });

    it("el puente de Hermes no pide la copia de la dirección", async () => {
        ponerAncho(1440);
        const { cliente, feed } = clienteFalso({ feeds: { "puente:hermes-avisos": respuestaFeed([], 10) } });
        render(<HiloPuente cliente={cliente} puente="hermes-avisos" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        await screen.findByTestId("cabecera-espejo");
        expect(feed.mock.calls.some((c) => c[0].fuente === "direccion")).toBe(false);
    });

    it("analiza órdenes correctamente para el puente peticiones", () => {
        expect(analizarEscrito("hola", "peticiones")).toEqual({ ok: true, entrada: { fuente: "puente:peticiones", accion: "texto", texto: "hola" } });
        expect(analizarEscrito("/estado", "peticiones")).toEqual({ ok: true, entrada: { fuente: "puente:peticiones", accion: "orden", orden: { nombre: "estado", args: [] } } });
        expect(analizarEscrito("/ayuda", "peticiones")).toEqual({ ok: true, entrada: { fuente: "puente:peticiones", accion: "orden", orden: { nombre: "ayuda", args: [] } } });
    });

    it("el puente avisos-directores es solo lectura", async () => {
        ponerAncho(1440);
        const { cliente } = clienteFalso();
        render(<HiloPuente cliente={cliente} puente="avisos-directores" esDueno={false} />);
        expect(await screen.findByText(/Canal de avisos: solo lectura/)).toBeInTheDocument();
        expect(screen.queryByRole("textbox")).toBeNull();
    });
});