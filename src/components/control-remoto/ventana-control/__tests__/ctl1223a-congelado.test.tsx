import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { VentanaControl, olvidarLugarVentana } from "../ventana-control";

/** CTL1223A · llegan cuadros y el vídeo no los pinta: se vuelve a enganchar sin tocar la sesión y, si no basta, se dice. */
beforeEach(() => {
    vi.useFakeTimers();
    olvidarLugarVentana();
});
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
});

it("reengancha el flujo y no cierra nada; al rendirse lo dice", async () => {
    const alCerrar = vi.fn();
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const flujo = {} as MediaStream;
    const { container } = render(
        <VentanaControl nombre="Mac" modo="pagina" estado="en-vivo" flujo={flujo} pantalla={{ ancho: 100, alto: 60, giro: 0 }} nivel="ver" capacidades={{ gestos: false, maxDedos: 0, teclas: [], volumen: false, brillo: false, texto: false }} aparato={null} fps={12} alEnviar={vi.fn()} alCerrar={alCerrar} />,
    );
    const v = container.querySelector("video")!;
    const puestos: unknown[] = [];
    Object.defineProperty(v, "srcObject", { configurable: true, set: (x) => puestos.push(x), get: () => flujo });
    Object.defineProperty(v, "getVideoPlaybackQuality", { configurable: true, value: () => ({ totalVideoFrames: 7 }) });
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(puestos).toEqual([null, flujo]);
    expect(play).toHaveBeenCalledTimes(2); // al montar y al reenganchar
    expect(screen.queryByText(/no consigue pintarla/)).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(screen.getByText(/no consigue pintarla/)).toBeTruthy();
    expect(alCerrar).not.toHaveBeenCalled();
});
