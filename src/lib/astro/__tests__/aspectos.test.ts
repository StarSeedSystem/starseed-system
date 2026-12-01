import { describe, expect, it } from "vitest";
import { posicionesPlanetas, type PosicionPlaneta } from "../cielo";
import { ASPECTOS, aspectosDelCielo } from "../aspectos";

const signo = { nombre: "Aries", glifo: "♈︎", elemento: "fuego" } as const;
const cuerpo = (clave: PosicionPlaneta["clave"], lon: number): PosicionPlaneta => ({
    clave, nombre: clave, glifo: "?", color: "#fff", lon, signo, grado: Math.floor(lon % 30), retrogrado: false,
});
const clases = (aspectos: ReturnType<typeof aspectosDelCielo>) => aspectos.map((a) => a.clase);

describe("aspectos mayores", () => {
    it("reconoce conjunción, sextil, cuadratura, trígono y oposición con sus orbes", () => {
        expect(clases(aspectosDelCielo([cuerpo("sol", 10), cuerpo("luna", 14)]))).toEqual(["conjuncion"]);
        expect(clases(aspectosDelCielo([cuerpo("sol", 10), cuerpo("luna", 66)]))).toEqual(["sextil"]);
        expect(clases(aspectosDelCielo([cuerpo("sol", 10), cuerpo("luna", 97)]))).toEqual(["cuadratura"]);
        expect(clases(aspectosDelCielo([cuerpo("sol", 10), cuerpo("luna", 127)]))).toEqual(["trigono"]);
        expect(clases(aspectosDelCielo([cuerpo("sol", 10), cuerpo("luna", 188)]))).toEqual(["oposicion"]);
    });
    it("descarta lo que cae fuera del orbe estándar", () => {
        expect(aspectosDelCielo([cuerpo("sol", 0), cuerpo("luna", 9)])).toHaveLength(0);
        expect(aspectosDelCielo([cuerpo("sol", 0), cuerpo("luna", 51)])).toHaveLength(0);
        expect(aspectosDelCielo([cuerpo("sol", 0), cuerpo("luna", 170)])).toHaveLength(0);
    });
    it("da la vuelta a 360° y ordena por orbe exacto", () => {
        const a = aspectosDelCielo([cuerpo("sol", 358), cuerpo("luna", 2), cuerpo("marte", 122)]);
        expect(clases(a)).toContain("conjuncion");
        expect(clases(a)).toContain("trigono");
        expect(a[0].orbe).toBeLessThanOrEqual(a[a.length - 1].orbe);
        expect(a.find((x) => x.clase === "conjuncion")!.orbe).toBeCloseTo(4, 5);
    });
    it("no inventa aspectos entre los nodos lunares", () => {
        const a = aspectosDelCielo([cuerpo("nodoNorte", 15), cuerpo("nodoSur", 195), cuerpo("sol", 15)]);
        expect(a).toHaveLength(0);
    });
    it("los cinco aspectos tienen orbe y glifo propios", () => {
        expect(ASPECTOS.map((a) => a.clave)).toEqual(["conjuncion", "sextil", "cuadratura", "trigono", "oposicion"]);
        expect(ASPECTOS.every((a) => a.orbe >= 6 && !!a.glifo)).toBe(true);
    });
});

describe("Plutón y los nodos lunares en las efemérides locales", () => {
    it("Plutón a ~2° de Acuario el 8-4-2024 (±1°)", () => {
        const p = posicionesPlanetas(new Date("2024-04-08T18:21:00Z")).find((x) => x.clave === "pluton")!;
        expect(p.signo.nombre).toBe("Acuario");
        expect(Math.abs(p.lon - 302)).toBeLessThan(1);
    });
    it("el nodo norte medio está a ~15,8° de Aries el 8-4-2024 (±1°) y el sur enfrente", () => {
        const pos = posicionesPlanetas(new Date("2024-04-08T18:21:00Z"));
        const norte = pos.find((x) => x.clave === "nodoNorte")!, sur = pos.find((x) => x.clave === "nodoSur")!;
        expect(norte.signo.nombre).toBe("Aries");
        expect(Math.abs(norte.lon - 15.8)).toBeLessThan(1);
        expect(Math.abs(((sur.lon - norte.lon + 360) % 360) - 180)).toBeLessThan(0.001);
        expect(norte.retrogrado).toBe(true);
    });
});
