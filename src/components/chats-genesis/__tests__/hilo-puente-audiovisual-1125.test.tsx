import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import type { RegistroEspejo } from "@/lib/chats-genesis/tipos";

import { HiloPuente } from "../hilo-puente";
import { APARATO_COMPLETO, catalogoDeEjemplo, clienteFalso, haceMin, ponerAncho, respuestaFeed } from "./ayudas";

// CAN1201Dc · el canal Audiovisual tiene su propio feed 'puente:peticiones' (no filtrado de 'direccion').
const AUD1 = { id: "av-1", t: haceMin(10), de: "alex", rol: "alex", tipo: "mensaje", texto: "Primer mensaje de diseño",
    canal: "telegram-a1", fuente: "puente:peticiones" } as RegistroEspejo;
const AUD2 = { id: "av-2", t: haceMin(5), de: "hermes", rol: "director", tipo: "respuesta", texto: "Respuesta de diseño",
    canal: "hermes", fuente: "puente:peticiones" } as RegistroEspejo;
// Mensajes del canal principal que llenarían la ventana del feed compartido (si se filtrara client-side).
const DIR_MUCHOS = Array.from({ length: 500 }, (_, i) => ({
    id: `md-${i}`, t: haceMin(i), de: "director-presidente", rol: "director", tipo: "respuesta",
    texto: `Mensaje dirección ${i}`, canal: "director-presidente", fuente: "direccion"
})) as RegistroEspejo[];

describe("HiloPuente · canal Audiovisual (CAN1201Dc)", () => {
    afterEach(() => {
        cleanup();
        window.localStorage.clear();
    });

    it("lee el feed 'puente:peticiones' directamente y enseña sus mensajes", async () => {
        ponerAncho(1440);
        const { cliente } = clienteFalso({ feeds: { "puente:peticiones": respuestaFeed([AUD1, AUD2], 10) } });
        render(<HiloPuente cliente={cliente} puente="peticiones" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        expect(await screen.findByText("Primer mensaje de diseño")).toBeInTheDocument();
        expect(await screen.findByText("Respuesta de diseño")).toBeInTheDocument();
        expect(screen.getByTestId("cabecera-espejo")).toHaveTextContent(/A1/);
    });

    it("aunque la dirección tenga 500 mensajes, el canal de diseño sigue apareciendo (feed separado)", async () => {
        ponerAncho(1440);
        const { cliente } = clienteFalso({
            feeds: {
                "puente:peticiones": respuestaFeed([AUD1], 10),
                direccion: respuestaFeed(DIR_MUCHOS, 10),
            },
        });
        render(<HiloPuente cliente={cliente} puente="peticiones" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        expect(await screen.findByText("Primer mensaje de diseño")).toBeInTheDocument();
        // No se filtran mensajes de la dirección en el hilo de peticiones
        for (let i = 0; i < 5; i++) {
            expect(screen.queryByText(`Mensaje dirección ${i}`)).toBeNull();
        }
    });

    it("el nombre visible viene del catálogo (registro ~/.starseed/canales-direccion.json)", async () => {
        ponerAncho(1440);
        const { cliente } = clienteFalso({ feeds: { "puente:peticiones": respuestaFeed([], 10) } });
        render(<HiloPuente cliente={cliente} puente="peticiones" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        await screen.findByTestId("cabecera-espejo");
        // El nombre del chat en la cabecera es "Audiovisual y diseño" (nombreCorto del registro)
        expect(screen.getByTestId("cabecera-chat")).toHaveTextContent("Audiovisual y diseño");
    });

    it("el puente de Hermes no pide el feed 'puente:peticiones'", async () => {
        ponerAncho(1440);
        const { cliente, feed } = clienteFalso({ feeds: { "puente:hermes-avisos": respuestaFeed([], 10) } });
        render(<HiloPuente cliente={cliente} puente="hermes-avisos" esDueno aparato={APARATO_COMPLETO} catalogo={catalogoDeEjemplo()} />);
        await screen.findByTestId("cabecera-espejo");
        expect(feed.mock.calls.some((c) => c[0].fuente === "puente:peticiones")).toBe(false);
    });
});
