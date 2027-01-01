import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { marcarOcupado } from "@/lib/actualizaciones/momento-navegador";
import { EVENTO_BLOQUEAR, marcarBloqueado } from "@/lib/bloqueo/politica-bloqueo";
import { cambiarDiseno, cambiarTiempos, leerSalva, verSalvapantallas } from "@/lib/salvapantallas/almacen";

vi.mock("@/components/desktop/desktop-widget-host", () => ({
    DesktopWidgetHost: ({ type }: { type: string }) => <div>widget {type}</div>, widgetLabel: (t: string) => t,
    getWidgetCatalog: () => [{ type: "CLOCK", label: "Reloj de mesa" }, { type: "NOTES", label: "Notas" }],
}));
vi.mock("@/context/appearance-context", () => ({ useAppearance: () => ({ config: { themeStore: { activeMode: "primary" } } }) }));
vi.mock("../lienzo-escena", () => ({ LienzoEscena: () => <canvas /> }));

import AjustesSalvapantallas from "../ajustes-salvapantallas";
import { ControlRapidoPantalla } from "../control-rapido";
import { SalvapantallasMontaje } from "../salvapantallas-montaje";

const MIN = 60_000;
const html = document.documentElement;
const pantalla = () => screen.queryByTestId("salvapantallas");
/** Carga ya la pantalla para que el `import()` se resuelva con relojes falsos. */
beforeEach(async () => { await import("../pantalla-salva"); localStorage.clear(); vi.useFakeTimers(); });
afterEach(() => { cleanup(); marcarBloqueado(false); vi.useRealTimers(); });
const pasar = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const ver = async () => { await act(async () => { verSalvapantallas(); }); await pasar(50); };

describe("SalvapantallasMontaje", () => {
    it("apagado de fábrica: no aparece por mucho que pase el tiempo", async () => {
        render(<SalvapantallasMontaje />);
        await pasar(60 * MIN);
        expect(pantalla()).toBeNull();
    });

    it("salta al cumplirse el tiempo, deja solo el fondo con el reloj y un toque lo quita", async () => {
        cambiarTiempos({ salvapantallas: true, esperaMin: 1 });
        render(<SalvapantallasMontaje />);
        await pasar(50_000);
        fireEvent.keyDown(window, { key: "a" });
        await pasar(50_000);
        expect(pantalla()).toBeNull();
        await pasar(12_000);
        expect(pantalla()).not.toBeNull();
        expect(html.dataset.salvapantallas).toBe("fondo");
        expect(screen.getByTestId("reloj-salvapantallas")).toBeInTheDocument();
        expect(screen.queryByTestId("salva-velo")).toBeNull();
        fireEvent.click(pantalla()!);
        await pasar(50);
        expect(pantalla()).toBeNull();
        expect(html.hasAttribute("data-salvapantallas")).toBe(false);
    });

    it("la tecla que lo quita no llega a la página", async () => {
        render(<SalvapantallasMontaje />);
        await ver();
        const espia = vi.fn();
        document.addEventListener("keydown", espia);
        fireEvent.keyDown(document.body, { key: "Enter" });
        document.removeEventListener("keydown", espia);
        await pasar(50);
        expect(espia).not.toHaveBeenCalled();
        expect(pantalla()).toBeNull();
    });

    it("espera durante una llamada y se aparta si suena una", async () => {
        cambiarTiempos({ salvapantallas: true, esperaMin: 1 });
        const soltar = marcarOcupado("llamada:x", "llamada");
        render(<SalvapantallasMontaje />);
        await pasar(5 * MIN);
        expect(pantalla()).toBeNull();
        soltar();
        await pasar(MIN + 2000);
        expect(pantalla()).not.toBeNull();
        const timbre = document.body.appendChild(document.createElement("div"));
        timbre.setAttribute("data-aviso-urgente", "");
        await pasar(1100);
        expect(pantalla()).toBeNull();
        timbre.remove();
    });

    it("se apaga a su hora y pide la clave si así se eligió", async () => {
        cambiarTiempos({ apagarMin: 1 });
        const bloquear = vi.fn();
        window.addEventListener(EVENTO_BLOQUEAR, bloquear);
        render(<SalvapantallasMontaje />);
        await pasar(MIN + 2000);
        expect(pantalla()).toHaveAttribute("data-fase", "apagada");
        expect(bloquear).toHaveBeenCalledTimes(1);
        window.removeEventListener(EVENTO_BLOQUEAR, bloquear);
    });

    it("interactivo: se usa lo que se ve y se sale con el botón; bloqueado, ni widgets ni toques", async () => {
        cambiarDiseno({ tipo: "widgets", interactivo: true, widgets: { tipos: ["CLOCK"] } });
        render(<SalvapantallasMontaje />);
        await ver();
        fireEvent.click(screen.getByText("widget CLOCK"));
        await pasar(50);
        expect(pantalla()).not.toBeNull();
        act(() => marcarBloqueado(true));
        expect(screen.queryByText("widget CLOCK")).toBeNull();
        expect(screen.queryByRole("button", { name: "Salir" })).toBeNull();
        act(() => marcarBloqueado(false));
        fireEvent.click(screen.getByRole("button", { name: "Salir" }));
        await pasar(50);
        expect(pantalla()).toBeNull();
    });
});

describe("controles", () => {
    it("Centro de Control: enciende y apaga el bloqueo y cambia el tiempo", () => {
        const onVer = vi.fn(), onAjustes = vi.fn();
        render(<ControlRapidoPantalla onVer={onVer} onAjustes={onAjustes} />);
        fireEvent.change(screen.getByTestId("tiempo-bloqueo"), { target: { value: "10" } });
        expect(leerSalva().tiempos).toMatchObject({ bloqueo: true, apagarMin: 10 });
        fireEvent.click(screen.getByTestId("interruptor-bloqueo"));
        expect(leerSalva().tiempos.bloqueo).toBe(false);
        expect(screen.queryByTestId("tiempo-bloqueo")).toBeNull();
        fireEvent.click(screen.getByTestId("interruptor-salvapantallas"));
        expect(leerSalva().tiempos.salvapantallas).toBe(true);
        fireEvent.click(screen.getByTestId("ver-salvapantallas"));
        expect(onVer).toHaveBeenCalled();
        fireEvent.click(screen.getByTestId("fila-salvapantallas"));
        expect(onAjustes).toHaveBeenCalled();
    });

    it("Personalización: cada tipo enseña sus opciones y el enlace inseguro no se guarda", async () => {
        vi.useRealTimers();
        render(<AjustesSalvapantallas />);
        fireEvent.click(screen.getByRole("button", { name: /^Widgets/ }));
        fireEvent.click(screen.getByRole("button", { name: "Notas" }));
        expect(leerSalva().diseno.widgets.tipos).toContain("NOTES");
        fireEvent.click(screen.getByRole("button", { name: /^Video/ }));
        const campo = screen.getByLabelText(/pega un enlace de YouTube/);
        fireEvent.change(campo, { target: { value: "http://a.org/v.mp4" } });
        fireEvent.submit(campo.closest("form")!);
        expect(screen.getByRole("alert")).toBeInTheDocument();
        fireEvent.change(campo, { target: { value: "https://youtu.be/abcDEF12345" } });
        fireEvent.submit(campo.closest("form")!);
        expect(leerSalva().diseno.video.medio?.valor).toBe("https://youtu.be/abcDEF12345");
        fireEvent.click(screen.getByRole("button", { name: "Orbital" }));
        fireEvent.click(screen.getByRole("button", { name: "Abajo a la derecha" }));
        await waitFor(() => expect(leerSalva().diseno.reloj).toMatchObject({ estilo: "orbital", posicion: "abajo-derecha" }));
    });
});
