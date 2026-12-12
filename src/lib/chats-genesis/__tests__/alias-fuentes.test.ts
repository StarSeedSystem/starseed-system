import { describe, expect, it } from "vitest";
import {
    ALIAS_DE_FUENTE,
    DESTINO_DE_FUENTE,
    ID_DIRECCION,
    PREFIJO_CANAL,
    PREFIJO_TELEGRAM,
    fuenteDeAlias,
    idProvisionalDeFuente,
} from "../alias-gen1113";
import { FUENTES_ESPEJO } from "../tipos";

describe("alias-gen1113 · todas las fuentes del espejo", () => {
    it("cada fuente de FUENTES_ESPEJO tiene alias y destino", () => {
        for (const f of FUENTES_ESPEJO) {
            expect(ALIAS_DE_FUENTE[f]?.length).toBeGreaterThan(0);
            expect(DESTINO_DE_FUENTE[f]).toBeTruthy();
        }
    });

    it("direccion:audiovisual está en la lista y se resuelve por sus alias", () => {
        expect(FUENTES_ESPEJO).toContain("direccion:audiovisual");
        expect(fuenteDeAlias("audiovisual")).toBe("direccion:audiovisual");
        expect(fuenteDeAlias("direccion:audiovisual")).toBe("direccion:audiovisual");
    });

    it("id provisional: dirección, canal especializado y puente de Telegram", () => {
        expect(idProvisionalDeFuente("direccion")).toBe(ID_DIRECCION);
        expect(idProvisionalDeFuente("direccion:audiovisual")).toBe(`${PREFIJO_CANAL}audiovisual`);
        expect(idProvisionalDeFuente("puente:peticiones")).toBe(`${PREFIJO_TELEGRAM}peticiones`);
    });

    it("el id de direccion:audiovisual nunca parece un id de Telegram", () => {
        expect(idProvisionalDeFuente("direccion:audiovisual").startsWith(PREFIJO_TELEGRAM)).toBe(false);
    });
});
