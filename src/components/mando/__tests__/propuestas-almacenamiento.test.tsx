import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PanelNeurona } from "../panel-neurona";
import { PropuestasAlmacenamiento } from "../propuestas-almacenamiento";

const CACHE = { id: "aaaaaaaaaaaa", nombre: "go-build", gb: 1.5, motivo: "Caché regenerable", destino: null, confirmacion: "BORRAR" };
const VIDEOS = { id: "bbbbbbbbbbbb", nombre: "videos", gb: 4, motivo: "sin abrir hace semanas", destino: "Disco de prueba", confirmacion: "TRASLADAR" };
const PROPUESTA = { generadoEn: "2026-12-23T08:00:00.000Z", vigente: true, libreGb: 9, candidatos: [CACHE, VIDEOS], enMarcha: null, ultimo: null };

/** Servidor de mentira: el GET devuelve `ahora`; `alAprobar` contesta al POST y puede cambiarlo. */
let ahora: object = PROPUESTA;
function servidor(inicial: object, alAprobar: () => Response | Promise<Response> = () => Response.json({})) {
    const enviados: unknown[] = [];
    ahora = inicial;
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method !== "POST") return Response.json(ahora);
        enviados.push(JSON.parse(String(init.body)));
        return alAprobar();
    }));
    return enviados;
}
const boton = (name: string | RegExp) => screen.findByRole("button", { name });
async function aprobar(abrir: string, palabra: string) {
    fireEvent.click(await boton(abrir));
    fireEvent.change(await screen.findByRole("textbox"), { target: { value: palabra } });
    fireEvent.click(await boton(/^Sí, /));
}
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe("propuestas de almacenamiento", () => {
    it("con el disco cerca del límite enseña qué es, cuánto libera, por qué, a dónde va y si se recupera", async () => {
        servidor(PROPUESTA);
        render(<PropuestasAlmacenamiento />);
        const fichas = (await screen.findAllByRole("listitem")).map((f) => f.textContent);
        expect(fichas[0]).toMatch(/go-build.*1\.5 GB.*Caché regenerable.*no se puede deshacer.*Borrar$/);
        expect(fichas[1]).toMatch(/videos.*4\.0 GB.*sin abrir hace semanas.*Disco de prueba.*Se puede recuperar.*Trasladar$/);
    });

    it.each([["hay sitio", 40, true], ["no se pudo medir", null, true], ["la propuesta es vieja", 9, false]])(
        "queda plegada si %s, y se despliega a mano", async (_caso, libreGb, vigente) => {
            servidor({ ...PROPUESTA, libreGb, vigente });
            render(<PropuestasAlmacenamiento />);
            const cabecera = await boton(/2 propuestas/);
            expect([cabecera.getAttribute("aria-expanded"), screen.queryAllByRole("listitem").length]).toEqual(["false", 0]);
            fireEvent.click(cabecera);
            expect((await boton("Borrar go-build")).hasAttribute("disabled")).toBe(!vigente);
        });

    it("sin propuestas lo dice", async () => {
        servidor({ ...PROPUESTA, candidatos: [] });
        render(<PropuestasAlmacenamiento />);
        expect(await screen.findByText(/No hay nada que trasladar ni borrar/)).toBeTruthy();
    });

    it("no envía nada hasta escribir la palabra exacta, y dice el resultado", async () => {
        const enviados = servidor(PROPUESTA, () => {
            const ultimo = { id: CACHE.id, nombre: CACHE.nombre, aplicado: true, detalle: "borrado" };
            ahora = { ...PROPUESTA, candidatos: [VIDEOS], ultimo };
            return Response.json({ ok: true, ...ultimo });
        });
        render(<PropuestasAlmacenamiento />);
        await aprobar("Borrar go-build", "TRASLADAR");
        expect(screen.getByRole("alertdialog").textContent).toMatch(/Se borrará «go-build».*Escribe BORRAR/);
        expect(enviados).toEqual([]);
        fireEvent.change(screen.getByRole("textbox"), { target: { value: "BORRAR" } });
        fireEvent.click(await boton(/^Sí, /));
        expect(await screen.findByText("Hecho · go-build: borrado")).toBeTruthy();
        expect(enviados).toEqual([{ id: CACHE.id, confirmacion: "BORRAR" }]);
        await waitFor(() => expect(screen.queryByRole("button", { name: "Borrar go-build" })).toBeNull());
    });

    it.each([
        ["el revisor no pudo", () => Response.json({ ok: false, aplicado: false, detalle: "la USB no está conectada" }, { status: 409 }), /videos: la USB no está conectada/],
        ["Genesis lo rechaza", () => Response.json({ error: "Ya hay un traslado en marcha." }, { status: 409 }), /Ya hay un traslado en marcha/],
        ["se corta la conexión", () => Promise.reject(new TypeError("Failed to fetch")), /no contestó/],
    ])("fallo con su motivo: %s", async (_caso, respuesta, motivo) => {
        servidor(PROPUESTA, respuesta);
        render(<PropuestasAlmacenamiento />);
        await aprobar("Trasladar videos", "TRASLADAR");
        expect((await screen.findByRole("alert")).textContent).toMatch(motivo);
        expect((await boton("Trasladar videos")).hasAttribute("disabled")).toBe(false);
    });

    it.each([
        ["termina", { id: VIDEOS.id, nombre: "videos", aplicado: true, detalle: "movido" }, /Hecho · videos: movido/],
        ["Genesis se reinicia a mitad", null, /No se sabe cómo acabó/],
    ])("un traslado largo sigue en curso hasta que %s", async (_caso, ultimo, texto) => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        servidor(PROPUESTA, () => {
            ahora = { ...PROPUESTA, enMarcha: VIDEOS.id };
            return Response.json({ ok: true, enMarcha: true, id: VIDEOS.id }, { status: 202 });
        });
        render(<PropuestasAlmacenamiento />);
        await aprobar("Trasladar videos", "TRASLADAR");
        expect(await screen.findByText("En curso: videos")).toBeTruthy();
        expect((await boton("Borrar go-build")).hasAttribute("disabled")).toBe(true);
        await act(() => vi.advanceTimersByTimeAsync(6_000));
        expect(screen.getByText("En curso: videos")).toBeTruthy();
        ahora = { ...PROPUESTA, ultimo };
        await act(() => vi.advanceTimersByTimeAsync(6_000));
        expect(await screen.findByText(texto)).toBeTruthy();
    });

    it("está en «Esta neurona» y, si no se puede leer, deja reintentar", async () => {
        const salud = { t: 0, avisos: [], verificacion: null, memoria: {}, voz: { vivo: false, oido: null }, ollama: { vivo: false, modelos: [] } };
        let caida = true;
        vi.stubGlobal("fetch", vi.fn(async (url: string) => url.endsWith("/neurona") ? Response.json(salud)
            : url.endsWith("/aprobar") && !caida ? Response.json(PROPUESTA) : new Response("", { status: 500 })));
        render(<PanelNeurona />);
        expect(await screen.findByText(/No se pudo leer la propuesta/)).toBeTruthy();
        caida = false;
        fireEvent.click(await boton("Reintentar"));
        expect(await boton("Trasladar videos")).toBeTruthy();
    });
});
