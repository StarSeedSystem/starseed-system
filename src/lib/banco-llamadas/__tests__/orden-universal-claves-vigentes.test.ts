/**
 * LAB1221 · revisión adversarial (1): la orden universal respeta los límites que el dueño puso a cada clave aceptada,
 * con la MISMA vigencia que la puerta de control (`vigenciaControlador` de `control-remoto/sesion.ts`): una clave con
 * su límite cumplido, una a la que la persona terminó la sesión o una restringida a otro aparato no vale.
 */
import { describe, it, expect } from "vitest";
import { clavesVigentes } from "../orden-universal-real";
import { vigenciaControlador, type Controlador, type PermisoControl } from "@/lib/control-remoto/sesion";

const T0 = Date.parse("2026-12-21T10:00:00Z");
const APARATO = "11111111-2222-4333-8444-555555555555";
const OTRO_APARATO = "99999999-2222-4333-8444-555555555555";

function ctl(huella: string, extra: Partial<Controlador> = {}): Controlador {
    return { huella, spki: `spki-${huella}`, cuenta: "c", nombre: huella, neurona: `n-${huella}`, desde: new Date(T0 - 3600_000).toISOString(), ...extra };
}

function permiso(controladores: Controlador[], encendido = true): PermisoControl {
    return { encendido, nivel: "ver", controladores, pendientes: [] };
}

const ctx = (terminados: string[] = []) => ({ ahora: T0, aparatoPropio: APARATO, terminado: (h: string) => terminados.includes(h) });

describe("LAB1221 · claves vigentes para la orden universal", () => {
    it("sin límite, sin restricción y sin terminar → vale", () => {
        expect(clavesVigentes(permiso([ctl("a")]), ctx()).map((k) => k.huella)).toEqual(["a"]);
    });

    it("permiso apagado → ninguna", () => {
        expect(clavesVigentes(permiso([ctl("a")], false), ctx())).toEqual([]);
    });

    it("límite cumplido (15 min aceptado hace 20) → no vale; aún dentro → vale", () => {
        const cumplido = ctl("a", { limite: { tipo: "minutos", minutos: 15 }, aceptadoEn: new Date(T0 - 20 * 60_000).toISOString() });
        const vivo = ctl("b", { limite: { tipo: "minutos", minutos: 15 }, aceptadoEn: new Date(T0 - 5 * 60_000).toISOString() });
        expect(vigenciaControlador(cumplido, ctx())).toBe("limite-cumplido");
        expect(clavesVigentes(permiso([cumplido, vivo]), ctx()).map((k) => k.huella)).toEqual(["b"]);
    });

    it("terminada por la persona de este aparato → no vale", () => {
        expect(vigenciaControlador(ctl("a"), ctx(["a"]))).toBe("terminado-por-el-dueno");
        expect(clavesVigentes(permiso([ctl("a"), ctl("b")]), ctx(["a"])).map((k) => k.huella)).toEqual(["b"]);
    });

    it("restringida a otro aparato → no vale; restringida a este → vale; sin saber cuál es este → no vale", () => {
        const otro = ctl("a", { aparato: OTRO_APARATO });
        const este = ctl("b", { aparato: APARATO });
        expect(vigenciaControlador(otro, ctx())).toBe("otro-aparato");
        expect(clavesVigentes(permiso([otro, este]), ctx()).map((k) => k.huella)).toEqual(["b"]);
        expect(clavesVigentes(permiso([este]), { ...ctx(), aparatoPropio: "" })).toEqual([]);
    });
});
