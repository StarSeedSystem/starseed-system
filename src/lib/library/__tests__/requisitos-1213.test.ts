import { describe, it, expect } from "vitest";
import { NEURONAS_1213, REQUISITOS_1213, corre_en } from "../requisitos-1213";

const mac = NEURONAS_1213.mac;
const a1 = NEURONAS_1213.a1;
const maggabox = NEURONAS_1213.maggabox;
const colab = NEURONAS_1213.colab;

describe("neuronas del sistema (tanda 1213)", () => {
    it("la Mac tiene 8 GB y GPU Metal", () => {
        expect(mac.ramGb).toBe(8);
        expect(mac.gpu).toBe("metal");
    });
    it("el A1 tiene 12 GB ARM sin GPU", () => {
        expect(a1.ramGb).toBe(12);
        expect(a1.arquitectura).toBe("arm64");
        expect(a1.gpu).toBe("ninguna");
    });
    it("Colab lleva una T4 de 16 GB de VRAM", () => {
        expect(colab.gpu).toBe("cuda");
        expect(colab.vramGb).toBe(16);
    });
    it("la Maggabox es el almacén: disco amplio y RAM modesta", () => {
        expect(maggabox.discoGb ?? 0).toBeGreaterThanOrEqual(300);
        expect(maggabox.ramGb).toBeLessThan(mac.ramGb);
    });
});

describe("catálogo de requisitos 1213", () => {
    it("cubre las 168 fichas ia-local/audiovisual con kind ai-source o tool", () => {
        expect(REQUISITOS_1213).toHaveLength(168);
        expect(REQUISITOS_1213.filter((r) => r.kind === "ai-source")).toHaveLength(19);
        expect(REQUISITOS_1213.filter((r) => r.kind === "tool")).toHaveLength(149);
    });
    it("todos los ai-source traen nota honesta", () => {
        for (const r of REQUISITOS_1213.filter((x) => x.kind === "ai-source")) {
            expect(r.nota.length).toBeGreaterThan(10);
        }
    });
});

describe("corre_en: modelos ai-source", () => {
    it("needle (45M, offline) sí corre en el A1 sin GPU", () => {
        const v = corre_en({ id: "lib-cactus-compute-needle" }, a1);
        expect(v.si).toBe(true);
    });
    it("TRELLIS.2 pide 24 GB de VRAM NVIDIA: no en Colab T4 ni en la Mac", () => {
        expect(corre_en({ id: "lib-microsoft-trellis-2" }, colab).si).toBe(false);
        expect(corre_en({ id: "lib-microsoft-trellis-2" }, mac).si).toBe(false);
    });
    it("Wan2.1 1.3B sí en Colab (8,2 GB VRAM) y no en el A1 sin GPU", () => {
        expect(corre_en({ id: "lib-wan-video-wan2-1" }, colab).si).toBe(true);
        expect(corre_en({ id: "lib-wan-video-wan2-1" }, a1).si).toBe(false);
    });
    it("HunyuanVideo (45 GB mínimos) no cabe en la T4 de Colab", () => {
        expect(corre_en({ id: "lib-tencent-hunyuan-hunyuanvideo" }, colab).si).toBe(false);
    });
    it("pocket-tts corre en CPU: sí en la Maggabox", () => {
        expect(corre_en({ id: "lib-kyutai-labs-pocket-tts" }, maggabox).si).toBe(true);
    });
    it("MisoTTS pide ~20 GB de RAM en CPU: no en la Mac de 8 GB", () => {
        expect(corre_en({ id: "lib-misolabsai-misotts" }, mac).si).toBe(false);
    });
    it("FLUX: sin CUDA no; con CUDA pero sin VRAM declarada, sin dato", () => {
        expect(corre_en({ id: "lib-black-forest-labs-flux" }, mac).si).toBe(false);
        const v = corre_en({ id: "lib-black-forest-labs-flux" }, colab);
        expect(v.si).toBeNull();
        expect(v.motivo).toContain("sin dato");
    });
    it("HeartMuLa sin requisitos declarados: sin dato, nunca un sí inventado", () => {
        const v = corre_en({ id: "lib-heartmula-heartlib" }, colab);
        expect(v.si).toBeNull();
        expect(v.motivo).toContain("sin dato");
    });
});

describe("corre_en: herramientas y SO/arquitectura", () => {
    it("turbo-fieldfare es solo Apple Silicon: sí en la Mac, no en el A1", () => {
        expect(corre_en({ id: "lib-drumih-turbo-fieldfare" }, mac).si).toBe(true);
        expect(corre_en({ id: "lib-drumih-turbo-fieldfare" }, a1).si).toBe(false);
    });
    it("apple/container exige Mac con Apple Silicon", () => {
        expect(corre_en({ id: "lib-apple-container" }, mac).si).toBe(true);
        expect(corre_en({ id: "lib-apple-container" }, maggabox).si).toBe(false);
    });
    it("Fooocus pide 4 GB de VRAM NVIDIA: sí en Colab, no en la Mac", () => {
        expect(corre_en({ id: "lib-lllyasviel-fooocus" }, colab).si).toBe(true);
        expect(corre_en({ id: "lib-lllyasviel-fooocus" }, mac).si).toBe(false);
    });
    it("whisper.cpp es ligero: sí en la Maggabox", () => {
        expect(corre_en({ id: "lib-ggml-org-whisper-cpp" }, maggabox).si).toBe(true);
    });
    it("una ficha fuera del catálogo devuelve sin dato", () => {
        const v = corre_en({ id: "lib-no-existe" }, mac);
        expect(v.si).toBeNull();
        expect(v.motivo).toContain("sin dato");
    });
});
