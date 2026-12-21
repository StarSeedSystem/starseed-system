/**
 * VID1220A · en Android WebView el `<video>` de 2×2 puede no avisar por `requestVideoFrameCallback` y dejar
 * `currentTime` clavado. Antes, tras el primer cuadro todo eran «quieta» (capturados=1, enviados=0). La fuente mira
 * también los contadores del motor y, si callan, los píxeles del cuadro: un cuadro distinto sale, el mismo no.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { crearFuenteDePista } from "../codec-web";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("VID1220A · captura de cuadros cuando rVFC y currentTime no avanzan", () => {
  it("saca el segundo cuadro si cambian los píxeles y no repite el mismo", () => {
    let pixel = 90;
    const ctx = {
      drawImage: () => undefined,
      getImageData: (_x: number, _y: number, w: number, h: number) => {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let i = 0; i < data.length; i += 4) {
          data[i] = pixel;
          data[i + 1] = pixel;
          data[i + 2] = pixel;
          data[i + 3] = 255;
        }
        return { data };
      },
    };
    const video = {
      muted: false,
      defaultMuted: false,
      playsInline: false,
      autoplay: false,
      tabIndex: 0,
      style: { cssText: "" },
      paused: false,
      readyState: 2,
      videoWidth: 1280,
      videoHeight: 720,
      currentTime: 0,
      srcObject: null as unknown,
      setAttribute: () => undefined,
      remove: () => undefined,
      pause: () => undefined,
      play: () => Promise.resolve(),
      // Existe pero nunca llama (WebView Android): tampoco currentTime se mueve.
      requestVideoFrameCallback: (_cb: () => void) => 1,
    };
    const lienzo = {
      width: 0,
      height: 0,
      getContext: () => ctx,
    };
    vi.stubGlobal("MediaStream", class MediaStreamFalsa { constructor(public tracks: unknown[]) {} });
    vi.spyOn(document, "createElement").mockImplementation(((tag: string) => (tag === "video" ? video : lienzo)) as unknown as typeof document.createElement);
    const fuente = crearFuenteDePista({ readyState: "live", muted: false } as unknown as MediaStreamTrack);
    expect(fuente).not.toBeNull();
    expect(fuente!.capturar(160, 120)).not.toBeNull();
    pixel = 190;
    expect(fuente!.capturar(160, 120)).not.toBeNull();
    expect(fuente!.capturar(160, 120)).toBeNull();
    expect(fuente!.motivoSinImagen?.()).toBe("quieta");
    fuente!.cerrar();
  });
});
