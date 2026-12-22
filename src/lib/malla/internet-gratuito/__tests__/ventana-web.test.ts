import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { FACETAS, RUTAS } from "@/lib/design/simbolo-geometria";
import { enlaceAceptar, leerVisita } from "../ventana-web";

const FICHA = "abcdefghijklmnopqrstuvwxyz-_0123";

describe("ventana de bienvenida en la web", () => {
    it("lee lo que manda el nodo", () => {
        expect(leerVisita(`#ficha=${FICHA}&kbps=4000`)).toEqual({ ficha: FICHA, kbps: 4000 });
        expect(leerVisita(`#ficha=${FICHA}&kbps=nada`)).toEqual({ ficha: FICHA, kbps: null });
    });

    it("por internet normal, o con una ficha que no lo es, no hay nodo", () => {
        for (const f of ["", "#", "#ficha=corta", `#ficha=${FICHA}/../x`]) expect(leerVisita(f)).toBeNull();
    });

    it("solo vuelve a la dirección fija del nodo", () => {
        const v = { ficha: FICHA, kbps: null };
        expect(enlaceAceptar(v)).toBe(`http://10.83.0.1/aceptar?condiciones=si&ficha=${FICHA}`);
        expect(enlaceAceptar(v, "instalar")).toBe(`http://10.83.0.1/aceptar?condiciones=si&ficha=${FICHA}&ir=instalar`);
    });

    it("el símbolo que pinta el nodo es el oficial", () => {
        const nodo = readFileSync("deploy/internet-gratuito/simbolo.mjs", "utf8");
        for (const f of FACETAS) expect(nodo).toContain(`d="${f.d}" fill="${f.color}"`);
        expect(nodo).toContain(RUTAS.lente);
    });
});
