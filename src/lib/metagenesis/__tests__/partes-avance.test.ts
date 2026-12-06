import { describe, it, expect } from "vitest";
import {
    textoParte,
    detectarEleccion,
    crearRegistroParte,
    esOpcionValida,
    filtrarOpciones,
    type Opcion,
    type Parte,
    type RegistroParte,
} from "../partes-avance";

const ProyectoMuestra = "PAV1205B - tarjeta avance";
const PasoMuestra = "diseño-inicial";

describe("partes-avance · textoParte", () => {
    it("formatea un mensaje básico con proyecto y paso", () => {
        const p: Parte = { proyecto: ProyectoMuestra, paso: PasoMuestra };
        const resultado = textoParte(p);
        expect(resultado).toContain(ProyectoMuestra);
        expect(resultado).toContain(PasoMuestra);
    });

    it("incluye estado aprobado", () => {
        const p: Parte = { proyecto: ProyectoMuestra, paso: PasoMuestra, estado: "aprobado" };
        const resultado = textoParte(p);
        expect(resultado).toContain("✅ Aprobado y entregado");
    });

    it("incluye estado en revisión", () => {
        const p: Parte = { proyecto: ProyectoMuestra, paso: PasoMuestra, estado: "revision" };
        const resultado = textoParte(p);
        expect(resultado).toContain("🟡 En revisión (aún no es material de producción)");
    });

    it("incluye qué es", () => {
        const p: Parte = {
            proyecto: ProyectoMuestra,
            paso: PasoMuestra,
            que_es: "Tarjeta de parte de avance con opciones elegibles",
        };
        const resultado = textoParte(p);
        expect(resultado).toContain("Qué es: Tarjeta de parte de avance con opciones elegibles");
    });

    it("incluye contexto", () => {
        const p: Parte = {
            proyecto: ProyectoMuestra,
            paso: PasoMuestra,
            contexto: "Canal de diseño MetaGenesis",
        };
        const resultado = textoParte(p);
        expect(resultado).toContain("Contexto: Canal de diseño MetaGenesis");
    });

    it("incluye para qué se usa", () => {
        const p: Parte = {
            proyecto: ProyectoMuestra,
            paso: PasoMuestra,
            proposito: "Mostrar progreso en el chat del canal",
        };
        const resultado = textoParte(p);
        expect(resultado).toContain("Para qué se usa: Mostrar progreso en el chat del canal");
    });

    it("incluye datos técnicos", () => {
        const p: Parte = {
            proyecto: ProyectoMuestra,
            paso: PasoMuestra,
            datos_tecnicos: ["React 19", "Next.js 15", "Tailwind"],
        };
        const resultado = textoParte(p);
        expect(resultado).toContain("Datos técnicos:");
        expect(resultado).toContain("• React 19");
        expect(resultado).toContain("• Next.js 15");
        expect(resultado).toContain("• Tailwind");
    });

    it("incluye ubicaciones biblioteca", () => {
        const p: Parte = {
            proyecto: ProyectoMuestra,
            paso: PasoMuestra,
            ubicaciones: [{ medio: "biblioteca", enlace: "/library?q=test", que: "tarjeta" }],
        };
        const resultado = textoParte(p);
        expect(resultado).toContain("Dónde está: Biblioteca: /library?q=test");
    });

    it("incluye ubicaciones drive", () => {
        const p: Parte = {
            proyecto: ProyectoMuestra,
            paso: PasoMuestra,
            ubicaciones: [{ medio: "drive", enlace: "/drive/path", que: "notas" }],
        };
        const resultado = textoParte(p);
        expect(resultado).toContain("Dónde está: Drive: /drive/path");
    });

    it("incluye opciones", () => {
        const p: Parte = {
            proyecto: ProyectoMuestra,
            paso: PasoMuestra,
            opciones: [
                { id: "1", nombre: "Aceptar", que: "Aprobar el diseño" },
                { id: "2", nombre: "Rechazar", que: "Devolver para rework" },
            ],
        };
        const resultado = textoParte(p);
        expect(resultado).toContain("Opciones:");
        expect(resultado).toContain("• 1) Aceptar — Aprobar el diseño");
        expect(resultado).toContain("• 2) Rechazar — Devolver para rework");
    });

    it("incluye notas de dirección", () => {
        const p: Parte = {
            proyecto: ProyectoMuestra,
            paso: PasoMuestra,
            notas: ["Usar paleta Trinity", "Fuente Rajdhani para titulares"],
        };
        const resultado = textoParte(p);
        expect(resultado).toContain("Notas de dirección:");
        expect(resultado).toContain("Usar paleta Trinity");
        expect(resultado).toContain("Fuente Rajdhani para titulares");
    });

    it("incluye mensaje de respuesta al final", () => {
        const p: Parte = { proyecto: ProyectoMuestra, paso: PasoMuestra };
        const resultado = textoParte(p);
        // El mensaje final dice: "Para elegir, corregir o anotar, responde aquí: «PAV …»."
        expect(resultado).toContain("Para elegir, corregir o anotar, responde aquí:");
    });
});

describe("partes-avance · detectarEleccion", () => {
    it("detecta elección con proyecto sin # y paso sin #", () => {
        const texto = "PAV1205B 1: elijo Aceptar";
        const resultado = detectarEleccion(texto);
        expect(resultado).not.toBeNull();
        expect(resultado?.proyecto).toBe("PAV1205B");
        expect(resultado?.paso).toBe("1");
        expect(resultado?.eleccion).toBe("Aceptar");
    });

    it("detecta elección con # en proyecto y paso", () => {
        const texto = "#PAV1205B #1: elijo Rechazar";
        const resultado = detectarEleccion(texto);
        expect(resultado).not.toBeNull();
        expect(resultado?.proyecto).toBe("PAV1205B");
        expect(resultado?.paso).toBe("1");
        expect(resultado?.eleccion).toBe("Rechazar");
    });

    it("devuelve null para texto sin elección", () => {
        const resultado = detectarEleccion("Hola, cómo estás");
        expect(resultado).toBeNull();
    });

    it("devuelve null para texto vacío", () => {
        const resultado = detectarEleccion("");
        expect(resultado).toBeNull();
    });
});

describe("partes-avance · crearRegistroParte", () => {
    it("crea un registro con los campos básicos", () => {
        const p: Parte = { proyecto: ProyectoMuestra, paso: PasoMuestra };
        const ahora = new Date("2026-12-05T10:30:00Z");
        const resultado = crearRegistroParte(p, ahora);
        expect(resultado.proyecto).toBe(ProyectoMuestra);
        expect(resultado.paso).toBe(PasoMuestra);
        expect(resultado.texto).toContain(ProyectoMuestra);
        expect(resultado.t).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });

    it("crea un registro con parte y estado", () => {
        const p: Parte = { proyecto: ProyectoMuestra, paso: PasoMuestra, parte: "diseño", estado: "aprobado" };
        const resultado = crearRegistroParte(p);
        expect(resultado.parte).toBe("diseño");
        expect(resultado.estado).toBe("aprobado");
    });
});

describe("partes-avance · esOpcionValida", () => {
    it("devuelve true para objeto opción válido", () => {
        const op: Opcion = { id: "1", nombre: "Aceptar", que: "Aprobar" };
        expect(esOpcionValida(op)).toBe(true);
    });

    it("devuelve false para objeto sin id", () => {
        expect(esOpcionValida({ nombre: "Aceptar", que: "Aprobar" })).toBe(false);
    });

    it("devuelve false para null", () => {
        expect(esOpcionValida(null)).toBe(false);
    });

    it("devuelve false para undefined", () => {
        expect(esOpcionValida(undefined)).toBe(false);
    });
});

describe("partes-avance · filtrarOpciones", () => {
    it("filtra un array dejando solo opciones válidas", () => {
        const valores = [
            { id: "1", nombre: "Aceptar", que: "Aprobar" },
            { nombre: "Incompleto", que: "Falta id" },
            { id: "2", nombre: "Rechazar", que: "Devolver" },
            "cadena", null, { id: "3" } as any,
        ] as unknown[];
        const resultado = filtrarOpciones(valores);
        expect(resultado.length).toBe(2);
        expect(resultado[0].id).toBe("1");
        expect(resultado[1].id).toBe("2");
    });
});