import { describe, it, expect } from "vitest";
import {
    pasosDeFicha,
    fichasPorPaso,
    TODAS_LAS_ETAPAS,
    type FichaPasos,
} from "../pasos-1213";

const ETAPAS = TODAS_LAS_ETAPAS;

describe("pasosDeFicha · mapeo grupo + area → etapas", () => {
    it("audiovisual va a pasos de imagen/vídeo/audio/montaje", () => {
        const f: FichaPasos = { id: "lib-test-1", grupo: "audiovisual", area: ["video", "montaje"] };
        expect(pasosDeFicha(f)).toEqual([
            "04-bocetos-3d",
            "05-referencias",
            "06-assets",
            "07-higgsfield",
            "08-montaje",
        ]);
    });

    it("agentes va a ficha/guion/investigación", () => {
        const f: FichaPasos = { id: "lib-test-2", grupo: "agentes", area: ["guion", "storyboard"] };
        expect(pasosDeFicha(f)).toEqual([
            "00-ficha",
            "01-guion",
            "02-storyboard",
            "03-plan-escenas",
            "05-referencias",
        ]);
    });

    it("conocimiento va a ficha/guion/referencias", () => {
        const f: FichaPasos = { id: "lib-test-3", grupo: "conocimiento", area: ["investigacion"] };
        expect(pasosDeFicha(f)).toEqual(["00-ficha", "01-guion", "05-referencias"]);
    });

    it("investigacion va a ficha/guion/referencias", () => {
        const f: FichaPasos = { id: "lib-test-4", grupo: "investigacion", area: ["busqueda"] };
        expect(pasosDeFicha(f)).toEqual(["00-ficha", "01-guion", "05-referencias"]);
    });

    it("memorias va a ficha/guion/referencias", () => {
        const f: FichaPasos = { id: "lib-test-5", grupo: "memorias", area: ["referencias"] };
        expect(pasosDeFicha(f)).toEqual(["00-ficha", "01-guion", "05-referencias"]);
    });

    it("infra va a publicación", () => {
        const f: FichaPasos = { id: "lib-test-6", grupo: "infra", area: ["despliegue", "ci-cd"] };
        expect(pasosDeFicha(f)).toEqual(["09-publicacion"]);
    });

    it("grupo desconocido → solo 00-ficha", () => {
        const f: FichaPasos = { id: "lib-test-7", grupo: "desconocido", area: ["lo-que-sea"] };
        expect(pasosDeFicha(f)).toEqual(["00-ficha"]);
    });

    it("ia-local sin area → solo 00-ficha (grupo sin entrada base)", () => {
        const f: FichaPasos = { id: "lib-test-8", grupo: "ia-local", area: [] };
        expect(pasosDeFicha(f)).toEqual(["00-ficha"]);
    });

    it("ia-local con area 'modelos' → 06-assets", () => {
        const f: FichaPasos = { id: "lib-test-9", grupo: "ia-local", area: ["modelos", "inferencia"] };
        expect(pasosDeFicha(f)).toEqual(["00-ficha", "06-assets"]);
    });

    it("area desconocida no añade etapas extra", () => {
        const f: FichaPasos = { id: "lib-test-10", grupo: "agentes", area: ["no-existe"] };
        expect(pasosDeFicha(f)).toEqual([
            "00-ficha",
            "01-guion",
            "02-storyboard",
            "03-plan-escenas",
            "05-referencias",
        ]);
    });

    it("duplicados por grupo y area no se repiten en la salida", () => {
        const f: FichaPasos = {
            id: "lib-test-11",
            grupo: "audiovisual",
            area: ["video", "video", "montaje", "montaje"],
        };
        const res = pasosDeFicha(f);
        expect(res).toEqual([
            "04-bocetos-3d",
            "05-referencias",
            "06-assets",
            "07-higgsfield",
            "08-montaje",
        ]);
        expect(new Set(res).size).toBe(res.length);
    });

    it("el orden de la salida sigue TODAS_LAS_ETAPAS (determinista)", () => {
        const f: FichaPasos = { id: "lib-test-12", grupo: "audiovisual", area: ["audio"] };
        const res = pasosDeFicha(f);
        for (let i = 1; i < res.length; i++) {
            const idxPrev = ETAPAS.indexOf(res[i - 1]);
            const idxCurr = ETAPAS.indexOf(res[i]);
            expect(idxCurr).toBeGreaterThan(idxPrev);
        }
    });
});

describe("fichasPorPaso · agrupación por etapa", () => {
    const fichas: FichaPasos[] = [
        { id: "lib-aaa", grupo: "audiovisual", area: ["video"] },
        { id: "lib-bbb", grupo: "agentes", area: ["guion"] },
        { id: "lib-ccc", grupo: "conocimiento", area: [] },
        { id: "lib-ddd", grupo: "infra", area: ["publicacion"] },
        { id: "lib-eee", grupo: "audiovisual", area: ["montaje"] },
        { id: "lib-fff", grupo: "desconocido", area: [] },
    ];

    const resultado = fichasPorPaso(fichas);

    it("todas las 10 etapas aparecen como clave", () => {
        expect(Object.keys(resultado).sort()).toEqual(ETAPAS.slice().sort());
        expect(Object.keys(resultado)).toHaveLength(10);
    });

    it("00-ficha: agentes, conocimiento, investigacion, memorias, desconocido (grupos que la tienen)", () => {
        expect(resultado["00-ficha"].sort()).toEqual(["lib-bbb", "lib-ccc", "lib-fff"]);
    });

    it("01-guion: agentes, conocimiento (grupos que la tienen)", () => {
        expect(resultado["01-guion"].sort()).toEqual(["lib-bbb", "lib-ccc"]);
    });

    it("04-bocetos-3d: solo audiovisual", () => {
        expect(resultado["04-bocetos-3d"]).toEqual(["lib-aaa", "lib-eee"]);
    });

    it("08-montaje: audiovisual con area montaje", () => {
        expect(resultado["08-montaje"]).toEqual(["lib-aaa", "lib-eee"]);
    });

    it("09-publicacion: solo infra", () => {
        expect(resultado["09-publicacion"]).toEqual(["lib-ddd"]);
    });

    it("02-storyboard: solo agentes", () => {
        expect(resultado["02-storyboard"]).toEqual(["lib-bbb"]);
    });

    it("03-plan-escenas: solo agentes", () => {
        expect(resultado["03-plan-escenas"]).toEqual(["lib-bbb"]);
    });

    it("05-referencias: agentes, conocimiento, audiovisual", () => {
        expect(resultado["05-referencias"].sort()).toEqual(["lib-aaa", "lib-bbb", "lib-ccc", "lib-eee"]);
    });

    it("06-assets: solo audiovisual", () => {
        expect(resultado["06-assets"]).toEqual(["lib-aaa", "lib-eee"]);
    });

    it("07-higgsfield: solo audiovisual", () => {
        expect(resultado["07-higgsfield"]).toEqual(["lib-aaa", "lib-eee"]);
    });

    it("cada lista está ordenada alfabéticamente y sin duplicados", () => {
        for (const etapa of ETAPAS) {
            const lista = resultado[etapa];
            expect(lista).toEqual([...lista].sort());
            expect(new Set(lista).size).toBe(lista.length);
        }
    });

    it("una ficha con varias áreas aparece en varias etapas pero una sola vez en cada una", () => {
        const multi: FichaPasos[] = [
            { id: "lib-multi", grupo: "audiovisual", area: ["video", "montaje", "audio"] },
        ];
        const res = fichasPorPaso(multi);
        expect(res["06-assets"]).toEqual(["lib-multi"]);
        expect(res["08-montaje"]).toEqual(["lib-multi"]);
        expect(res["04-bocetos-3d"]).toEqual(["lib-multi"]);
        expect(res["07-higgsfield"]).toEqual(["lib-multi"]);
        // En 06-assets aparece una sola vez aunque video, audio y montaje mapeen ahí
        expect(res["06-assets"]).toHaveLength(1);
    });
});
