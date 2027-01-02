import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { OpcionesCanal, TextoCanal } from "../texto-canal";
import { MensajeDelDirector } from "../chat-director-mensaje";
import { idConOpcionesAbiertas, opcionesDeTexto } from "@/lib/mando/texto-canal";
import { extraerEnlacesMensaje } from "@/lib/mando/mensajes-ricos-canal";

const PREGUNTA = "¿Por dónde sigo?\n\nA) **Guion**: lo escribo hoy\nB) Bocetos: tardan dos días";

describe("mensajes de los canales (CAN0102A)", () => {
    afterEach(cleanup);

    it("da formato sin dejar símbolos ni perder texto", () => {
        render(<TextoCanal texto={"## Plan\n- uno **dos**\n\nusa `tal cosa`\n```\nx = **1**\n```"} />);
        const caja = screen.getByTestId("texto-canal");
        expect(caja).toHaveTextContent("Planuno dosusa tal cosax = **1**");
        expect(screen.getByText("dos").tagName).toBe("STRONG");
        expect(screen.getByText("tal cosa").tagName).toBe("CODE");
    });

    it("solo enlaza lo que se abre", () => {
        render(<TextoCanal texto={"[Carpeta](/library?tab=personal) [roto](archivo.md) [malo](javascript:alert) y https://a.org/b."} />);
        expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/library?tab=personal", "https://a.org/b"]);
        expect(screen.getByTestId("texto-canal")).toHaveTextContent("roto");
    });

    it("no ejecuta HTML que venga en el mensaje", () => {
        render(<TextoCanal texto={"<img src=x onerror=alert(1)>"} />);
        expect(document.querySelector("img")).toBeNull();
    });

    it("una opción pulsada manda lo mismo que el botón de Telegram", () => {
        const elegir = vi.fn();
        render(<OpcionesCanal texto={PREGUNTA} onElegir={elegir} />);
        fireEvent.click(screen.getByRole("button", { name: "B · Bocetos" }));
        expect(elegir).toHaveBeenCalledWith("Elijo la opción B: Bocetos: tardan dos días");
        expect(opcionesDeTexto("1. Hice esto\n2. Y esto")).toEqual([]);
    });

    it("solo ofrece opciones mientras nadie haya contestado", () => {
        const m = (id: string, rol: string, texto: string) => ({ id, rol, texto });
        expect(idConOpcionesAbiertas([m("1", "director", PREGUNTA), m("2", "director", "aviso")])).toBe("1");
        expect(idConOpcionesAbiertas([m("1", "director", PREGUNTA), m("2", "alex", "la A")])).toBeNull();
    });

    it("la tarjeta del chat principal lleva los botones solo si puede elegir", () => {
        const comun = { mensaje: { id: "x", t: "2027-01-02T05:00:00Z", de: "director", rol: "director", tipo: "respuesta", texto: PREGUNTA, canal: "mando" } as never, modelos: [], onResponder: () => {}, onReenviar: () => {} };
        const { rerender } = render(<MensajeDelDirector {...comun} />);
        expect(screen.queryByTestId("opciones-canal")).toBeNull();
        rerender(<MensajeDelDirector {...comun} onElegir={() => {}} />);
        expect(screen.getByTestId("opciones-canal")).toBeInTheDocument();
    });

    it("los enlaces entre paréntesis salen limpios", () => {
        expect(extraerEnlacesMensaje("[ver](https://a.org/b) (https://c.org)").map((e) => e.url)).toEqual(["https://a.org/b", "https://c.org"]);
    });
});
