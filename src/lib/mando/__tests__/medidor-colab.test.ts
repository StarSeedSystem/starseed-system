import { describe, expect, it } from "vitest";

import { filaColab } from "@/lib/mando/medidor-colab";
import type { MedioComputo } from "@/lib/mando/medios-computo";
import type { FilaMedidor } from "@/lib/mando/medidores";

describe("filaColab", () => {
    const medioListo: MedioComputo = {
        id: "colab",
        nombre: "Google Colab",
        estado: "listo",
        capacidad: "plan pro · trabajos sueltos",
        detalle: "GPU elegible ahora: T4 (no garantizada) · 1 entorno(s) abierto(s)",
        siguiente_paso: "python3 scripts/puente/medio_colab.py trabajo --archivo deploy/colab/modelo_local.py",
    };

    const medioUsable: MedioComputo = {
        ...medioListo,
        estado: "usable",
        capacidad: "plan free · trabajos sueltos · ≤12 h en gratis · GPU no garantizada",
        detalle: "sin GPU elegible ahora (solo CPU) · 0 entornos abiertos",
    };

    const medioRequiereAlex: MedioComputo = {
        ...medioListo,
        estado: "requiere_alex",
        capacidad: "trabajos sueltos · ≤12 h en gratis · GPU no garantizada",
        detalle: "sin sesión de Google para Colab (no hay sesión de Google con permiso de Colab)",
        siguiente_paso: "gcloud auth application-default login --scopes=openid,https://www.googleapis.com/auth/cloud-platform,https://www.googleapis.com/auth/userinfo.email,https://www.googleapis.com/auth/colaboratory && gcloud auth application-default set-quota-project \"$(gcloud config get-value project)\" && gcloud services enable colaboratory.googleapis.com",
    };

    const medioNoDisponible: MedioComputo = {
        ...medioListo,
        estado: "no_disponible",
        capacidad: "trabajos sueltos · ≤12 h en gratis · GPU no garantizada",
        detalle: "Colab no responde: error de red",
        siguiente_paso: "reintentar más tarde",
    };

    it("devuelve etiqueta «Colab» en todos los casos", () => {
        expect(filaColab(medioListo).titulo).toBe("Colab");
        expect(filaColab(medioUsable).titulo).toBe("Colab");
        expect(filaColab(medioRequiereAlex).titulo).toBe("Colab");
        expect(filaColab(medioNoDisponible).titulo).toBe("Colab");
        expect(filaColab(null).titulo).toBe("Colab");
        expect(filaColab(undefined).titulo).toBe("Colab");
    });

    it("estado «listo» → «Disponible» con la capacidad", () => {
        const fila = filaColab(medioListo);
        expect(fila.estado).toBe("Disponible");
        expect(fila.porque).toContain("plan pro");
        expect(fila.porque).toContain("trabajos sueltos");
        expect(fila.porque!.length).toBeLessThanOrEqual(120);
    });

    it("estado «usable» → «Disponible con límites» más el detalle", () => {
        const fila = filaColab(medioUsable);
        expect(fila.estado).toBe("Disponible con límites");
        expect(fila.porque).toContain("sin GPU elegible");
        expect(fila.porque).toContain("0 entornos");
        expect(fila.porque!.length).toBeLessThanOrEqual(120);
    });

    it("estado «requiere_alex» → «Falta que Alex lo active» con siguiente_paso", () => {
        const fila = filaColab(medioRequiereAlex);
        expect(fila.estado).toBe("Falta que Alex lo active");
        expect(fila.porque).toContain("gcloud auth");
        expect(fila.porque!.length).toBeLessThanOrEqual(120);
    });

    it("estado «no_disponible» → «No disponible» con el detalle", () => {
        const fila = filaColab(medioNoDisponible);
        expect(fila.estado).toBe("No disponible");
        expect(fila.porque).toContain("Colab no responde");
        expect(fila.porque!.length).toBeLessThanOrEqual(120);
    });

    it("sin medio (null/undefined) → estado «sin dato» y texto explicativo", () => {
        const filaNull = filaColab(null);
        const filaUndef = filaColab(undefined);
        expect(filaNull.estado).toBe("sin dato");
        expect(filaNull.porque).toBe("Aún no se ha comprobado Colab.");
        expect(filaUndef.estado).toBe("sin dato");
        expect(filaUndef.porque).toBe("Aún no se ha comprobado Colab.");
    });

    it("NUNCA inventa porcentajes: porcentaje es undefined", () => {
        expect(filaColab(medioListo).porcentaje).toBeUndefined();
        expect(filaColab(medioUsable).porcentaje).toBeUndefined();
        expect(filaColab(medioRequiereAlex).porcentaje).toBeUndefined();
        expect(filaColab(medioNoDisponible).porcentaje).toBeUndefined();
        expect(filaColab(null).porcentaje).toBeUndefined();
    });

    it("id es siempre «colab»", () => {
        expect(filaColab(medioListo).id).toBe("colab");
        expect(filaColab(null).id).toBe("colab");
    });

    it("acciones es array vacío (no conecta a la interfaz)", () => {
        expect(filaColab(medioListo).acciones).toEqual([]);
        expect(filaColab(null).acciones).toEqual([]);
    });

    it("texto recortado a 120 caracteres", () => {
        const medioLargo: MedioComputo = {
            ...medioListo,
            detalle: "a".repeat(200),
        };
        const fila = filaColab(medioLargo);
        expect(fila.porque!.length).toBeLessThanOrEqual(120);
    });

    it("estructura compatible con FilaMedidor", () => {
        const fila = filaColab(medioListo) as FilaMedidor;
        expect(typeof fila.id).toBe("string");
        expect(typeof fila.titulo).toBe("string");
        expect(typeof fila.estado).toBe("string");
        expect(Array.isArray(fila.acciones)).toBe(true);
        expect(fila.porque === undefined || typeof fila.porque === "string").toBe(true);
    });
});