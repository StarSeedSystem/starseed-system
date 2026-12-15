import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("@/components/xr/shell/sondeo-navegador", () => ({
    sondearNavegador: vi.fn(),
}));

import { sondearNavegador } from "@/components/xr/shell/sondeo-navegador";
import { detectarXR, _olvidarXR } from "../multiverse-hub-partes";

describe("detectarXR usa sondearNavegador como única fuente", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        _olvidarXR();
    });

    it("con VR sí y AR no refleja VR=true / AR=false", async () => {
        vi.mocked(sondearNavegador).mockResolvedValue({
            ua: "", seguro: true, tieneXR: true, vr: true, ar: false,
            ofreceSesion: false, tactil: false, webgl2: true, webgpu: false, instalada: false,
        } as const);
        const r = await detectarXR();
        expect(r).toEqual({ api: true, vr: true, ar: false });
    });

    it("sin soporte XR devuelve api=false, vr=false, ar=false", async () => {
        vi.mocked(sondearNavegador).mockResolvedValue({
            ua: "", seguro: false, tieneXR: false, vr: null, ar: null,
            ofreceSesion: false, tactil: false, webgl2: false, webgpu: false, instalada: false,
        } as const);
        const r = await detectarXR();
        expect(r).toEqual({ api: false, vr: false, ar: false });
    });

    it("si el sondeo rechaza, no lanza y devuelve sin soporte", async () => {
        vi.mocked(sondearNavegador).mockRejectedValue(new Error("fallo"));
        const r = await detectarXR();
        expect(r).toEqual({ api: false, vr: false, ar: false });
    });
});
