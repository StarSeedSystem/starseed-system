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

    it("sin cuenta nadie puede editar, aunque haya dueño", () => {
        const resultado = verificarPropiedad({ dueno: "usuario-1", cuentaId: null });
        expect(resultado.puedeEditar).toBe(false);
        expect(resultado.requiereAlternativa).toBe(true);
    });

    it("sin dueño conocido pide versión alternativa", () => {
        const resultado = verificarPropiedad({ cuentaId: "usuario-1" });
        expect(resultado.puedeEditar).toBe(false);
        expect(resultado.requiereAlternativa).toBe(true);
        expect(resultado.dueno).toBeNull();
    });

    it("hereda dueño y entidad del ancestro y lee la clave de variaciones", () => {
        const padre = fingir({ "data-ss-dueno": "usuario-2", "data-ss-entidad": "tabla:9" }, null);
        const hijo = fingir({ "data-ss-elemento": "dock:celda-1" }, padre);
        const resultado = verificarPropiedad({
            elemento: hijo as unknown as Element,
            cuentaId: "usuario-1",
        });
        expect(resultado.dueno).toBe("usuario-2");
        expect(resultado.entidad).toBe("tabla:9");
        expect(resultado.claveVariacion).toBe("dock:celda-1");
        expect(resultado.puedeEditar).toBe(false);
        expect(resultado.requiereAlternativa).toBe(true);
    });

    it("el dueño explícito manda sobre el del elemento", () => {
        const el = fingir({ "data-ss-dueno": "usuario-2" }, null);
        const resultado = verificarPropiedad({
            elemento: el as unknown as Element,
            dueno: "usuario-1",
            cuentaId: "usuario-1",
        });
        expect(resultado.puedeEditar).toBe(true);
    });
});

interface Falso {
    getAttribute: (attr: string) => string | null;
    closest: () => null;
    parentElement: Falso | null;
}

function fingir(atributos: Record<string, string>, padre: Falso | null): Falso {
    return {
        getAttribute: (attr) => atributos[attr] ?? null,
        closest: () => null,
        parentElement: padre,
    };
}
