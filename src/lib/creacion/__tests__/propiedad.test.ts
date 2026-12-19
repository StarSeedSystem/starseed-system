import { describe, it, expect } from "vitest";
import { verificarPropiedad } from "../propiedad";

describe("propiedad de elementos", () => {
    it("permite editar si el dueño coincide con la cuenta", () => {
        const resultado = verificarPropiedad({
            dueno: "usuario-1",
            cuentaId: "usuario-1",
        });
        expect(resultado.puedeEditar).toBe(true);
        expect(resultado.requiereAlternativa).toBe(false);
    });

    it("requiere crear versión alternativa si el dueño no coincide", () => {
        const resultado = verificarPropiedad({
            dueno: "usuario-2",
            cuentaId: "usuario-1",
        });
        expect(resultado.puedeEditar).toBe(false);
        expect(resultado.requiereAlternativa).toBe(true);
    });

    it("extrae la propiedad desde atributos de elemento o clave", () => {
        const el = {
            getAttribute: (attr: string) => {
                if (attr === "data-ss-dueno") return "usuario-1";
                if (attr === "data-ss-entidad") return "proyecto:123";
                return null;
            },
            closest: () => null,
        };
        const resultado = verificarPropiedad({
            elemento: el as unknown as Element,
            cuentaId: "usuario-1",
        });
        expect(resultado.puedeEditar).toBe(true);
        expect(resultado.entidad).toBe("proyecto:123");
    });
});
