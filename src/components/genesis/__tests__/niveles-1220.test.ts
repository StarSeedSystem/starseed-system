import { describe, expect, it } from "vitest";
import { NIVELES_GENESIS, nivelInicial, rutaDeNivel } from "../niveles";

describe("niveles de Genesis · GEN1220A", () => {
    it("las tres pestañas se llaman Genesis, PoliGenesis y MetaGenesis", () => {
        expect(NIVELES_GENESIS.map((n) => n.nombre)).toEqual(["Genesis", "PoliGenesis", "MetaGenesis"]);
    });
    it("sin nada pedido se abre en Genesis, también para quien tiene acceso a MetaGenesis", () => {
        expect(nivelInicial(null, null, true)).toEqual({ nivel: "mi", sinAcceso: false });
        expect(nivelInicial(null, "meta", true)).toEqual({ nivel: "mi", sinAcceso: false });
        expect(nivelInicial(null, "poli", true)).toEqual({ nivel: "poli", sinAcceso: false });
    });
    it("lo que pide el enlace manda; MetaGenesis sin acceso abre Genesis y lo dice", () => {
        expect(nivelInicial("meta", null, true).nivel).toBe("meta");
        expect(nivelInicial("meta", null, false)).toEqual({ nivel: "mi", sinAcceso: true });
        expect(nivelInicial("poli", "meta", false).nivel).toBe("poli");
    });
    it("rutas de la tira de /metagenesis", () => {
        expect(rutaDeNivel("mi")).toBe("/genesis?nivel=mi");
        expect(rutaDeNivel("poli")).toBe("/genesis?nivel=poli");
        expect(rutaDeNivel("meta")).toBe("/metagenesis");
    });
});
