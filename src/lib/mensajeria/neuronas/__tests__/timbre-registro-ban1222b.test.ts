/**
 * BAN1222B · cada timbre que llega deja su línea en el registro del enlace (el espejo la lleva a la Mac): qué se hizo
 * con él y si la app estaba a la vista. Así un timbre acusado que no suena dice por qué.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const lineas: Array<{ hito: string; neurona: string | null; detalle: string }> = [];
vi.mock("@/lib/llamadas/voz-datos/diagnostico", () => ({
    anotarLlamada: (hito: string, neurona: string | null, detalle = "") => {
        lineas.push({ hito, neurona, detalle });
    },
}));

import { __olvidarSesionesTimbradas, timbreDeNeurona } from "@/lib/mensajeria/neuronas/llamadas-neurona";
import { colgarTimbre, leerLlamadas, quitarTimbre } from "@/lib/llamadas/store";
import type { CuerpoNeurona } from "@/lib/mensajeria/neuronas/bandeja";

function cuerpo(mid: string, sesion: string): CuerpoNeurona {
    return {
        mid,
        de: { n: "62d50afc", nom: "MaggaBook" },
        txt: "",
        ll: { tipo: "video", via: "sistema-llamadas", sesion },
    } as unknown as CuerpoNeurona;
}

async function lineasDe(sesion: string): Promise<string[]> {
    await new Promise((r) => setTimeout(r, 20));
    return lineas.filter((l) => l.detalle.includes(`sesion=${sesion.slice(0, 8)}`)).map((l) => l.detalle);
}

describe("BAN1222B · registro del timbre entrante", () => {
    beforeEach(() => {
        lineas.length = 0;
        __olvidarSesionesTimbradas();
        for (const t of leerLlamadas().timbres) quitarTimbre(t.sesionId);
    });

    it("un timbre nuevo suena y lo dice, con la vista de la app", async () => {
        await timbreDeNeurona({ clave: "neurona:m", cuerpo: cuerpo("m1", "a24beabd-1") });
        const l = await lineasDe("a24beabd-1");
        expect(l).toHaveLength(1);
        expect(l[0]).toMatch(/^timbre-entrante sesion=a24beabd resultado=suena timbres=1 vista=/);
        expect(lineas[0].hito).toBe("senal-recibida");
        expect(lineas[0].neurona).toBe("62d50afc");
    });

    it("un duplicado dice que ya sonaba", async () => {
        await timbreDeNeurona({ clave: "neurona:m", cuerpo: cuerpo("m1", "b0000000-2") });
        await timbreDeNeurona({ clave: "neurona:m", cuerpo: cuerpo("m1", "b0000000-2") });
        const l = await lineasDe("b0000000-2");
        expect(l.map((x) => x.split(" ")[2])).toEqual(["resultado=suena", "resultado=ya-sonaba"]);
    });

    it("si quien llamó ya colgó, no suena y lo dice", async () => {
        colgarTimbre("c0000000-3");
        await timbreDeNeurona({ clave: "neurona:m", cuerpo: cuerpo("m2", "c0000000-3") });
        expect(leerLlamadas().timbres.some((t) => t.sesionId === "c0000000-3")).toBe(false);
        const l = await lineasDe("c0000000-3");
        expect(l[0]).toContain("resultado=ya-colgada");
    });
});
