import { describe, expect, it } from "vitest";
import { posicionesPlanetas } from "../cielo";
import { aspectoEntre, calcularAspectos, separacionGrados } from "../aspectos";

/** Diferencia angular en grados, con el signo del giro más corto. */
const dif = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

// Posiciones geocéntricas de referencia (JPL Horizons, eclíptica de la fecha, 1-1-2024 00:00 UT).
const REFERENCIA: [string, number][] = [
    ["sol", 280.039],
    ["luna", 155.992],
    ["mercurio", 262.282],
    ["venus", 242.612],
    ["marte", 267.308],
    ["jupiter", 35.582],
    ["saturno", 333.244],
    ["urano", 49.384],
    ["neptuno", 355.076],
    ["pluton", 299.358],
];

const hay = (lista: ReturnType<typeof calcularAspectos>, a: string, b: string, clave: string) =>
    lista.find((x) => x.clave === clave && ((x.a === a && x.b === b) || (x.a === b && x.b === a)));

describe("posiciones de referencia (tolerancia de 1°)", () => {
    const pos = posicionesPlanetas(new Date("2024-01-01T00:00:00Z"));
    it.each(REFERENCIA)("%s en su longitud publicada", (clave, ref) => {
        const p = pos.find((x) => x.clave === clave)!;
        expect(p, `falta ${clave}`).toBeTruthy();
        expect(dif(p.lon, ref)).toBeLessThan(1);
    });
    it("los nodos lunares son medios, retrógrados y opuestos entre sí", () => {
        const norte = pos.find((x) => x.clave === "nodo-norte")!;
        const sur = pos.find((x) => x.clave === "nodo-sur")!;
        expect(dif(norte.lon, 20.885)).toBeLessThan(1);
        expect(dif(norte.lon, sur.lon)).toBeGreaterThan(179);
        expect(norte.retrogrado).toBe(true);
        expect(sur.retrogrado).toBe(true);
    });
});

describe("separación y aspectos mayores", () => {
    it("la separación es el giro más corto, 0-180", () => {
        expect(separacionGrados(10, 350)).toBeCloseTo(20, 5);
        expect(separacionGrados(350, 10)).toBeCloseTo(20, 5);
        expect(separacionGrados(0, 180)).toBeCloseTo(180, 5);
        expect(separacionGrados(0, 90)).toBeCloseTo(90, 5);
    });
    it("reconoce los cinco aspectos con orbes estándar y descarta lo que queda fuera", () => {
        expect(aspectoEntre(10, 10)).toMatchObject({ clave: "conjuncion", orbe: 0 });
        expect(aspectoEntre(0, 180)).toMatchObject({ clave: "oposicion" });
        expect(aspectoEntre(0, 120)).toMatchObject({ clave: "trigono" });
        expect(aspectoEntre(0, 90)).toMatchObject({ clave: "cuadratura" });
        expect(aspectoEntre(0, 60)).toMatchObject({ clave: "sextil" });
        expect(aspectoEntre(358, 2)).toMatchObject({ clave: "conjuncion" });
        expect(aspectoEntre(0, 40)).toBeNull();
        expect(aspectoEntre(0, 100)).toBeNull();
    });
    it("en la fecha de referencia salen los aspectos que publica la efeméride", () => {
        const lista = calcularAspectos(posicionesPlanetas(new Date("2024-01-01T00:00:00Z")));
        expect(hay(lista, "luna", "jupiter", "trigono")?.orbe).toBeLessThan(1.5);
        expect(hay(lista, "luna", "saturno", "oposicion")?.orbe).toBeLessThan(4);
        expect(hay(lista, "venus", "saturno", "cuadratura")?.orbe).toBeLessThan(2);
        expect(hay(lista, "mercurio", "marte", "conjuncion")).toBeTruthy();
        expect(hay(lista, "mercurio", "neptuno", "cuadratura")).toBeTruthy();
    });
    it("no repite parejas, ordena por orbe y no enfrenta los dos nodos", () => {
        const lista = calcularAspectos(posicionesPlanetas(new Date("2024-01-01T00:00:00Z")));
        const parejas = lista.map((x) => [x.a, x.b].sort().join("|"));
        expect(new Set(parejas).size).toBe(parejas.length);
        lista.forEach((x, i) => { if (i) expect(x.orbe).toBeGreaterThanOrEqual(lista[i - 1].orbe); });
        expect(lista.some((x) => (x.a.startsWith("nodo") && x.b.startsWith("nodo")))).toBe(false);
    });
});
