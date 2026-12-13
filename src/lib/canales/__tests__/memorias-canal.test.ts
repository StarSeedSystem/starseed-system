import { describe, expect, it } from "vitest";
import {
    calcularNivel, construirNiveles, integrantesDe, leerCabecera, recuerdosDelHilo, reglasPermanentes, validarCorreccion,
    type CandidatoMemoria,
} from "../memorias-canal";

const AHORA = Date.parse("2026-12-13T00:00:00Z");
const dias = (n: number) => new Date(AHORA - n * 86_400_000).toISOString();

describe("integrantesDe", () => {
    const registro = [
        { nombre: "Director de diseño", guion: "scripts/puente/director-diseno.py", servicio: "com.starseed.diseno" },
        { nombre: "Explorador de imágenes", guion: "scripts/imagenes/explorador_modelos.py" },
        { nombre: "Director presidente (Chat Director)", guion: "scripts/puente/director_presidente.py" },
        { nombre: "Cartero del Chat Director", guion: "scripts/puente/cartero_director.py" },
        { nombre: "Agente de alcance", guion: "scripts/puente/agente_alcance.py" },
        { nombre: "Vigilante del enjambre", guion: "scripts/puente/vigilante-enjambre.py" },
        { nombre: "Raro", guion: "x.py", canal: "contactos" },
        { guion: "sin-nombre.py" },
    ];
    const agentes = [{ id: "direccion-difusion", nombre: "direccion-difusion" }, { id: "guionista" }];

    it("audiovisual: diseño e imágenes, y los agentes de producción", () => {
        const r = integrantesDe("audiovisual", registro, agentes);
        expect(r.map((i) => i.nombre)).toEqual(["Director de diseño", "Explorador de imágenes", "guionista"]);
        expect(r[0].tipo).toBe("director");
        expect(r[2].tipo).toBe("agente");
    });
    it("contactos: por regla y por campo declarado; difusión es de contactos", () => {
        const r = integrantesDe("contactos", registro, agentes);
        expect(r.map((i) => i.nombre).sort()).toEqual(["Agente de alcance", "Raro", "direccion-difusion"]);
    });
    it("principal: presidente y cartero, y todos los agentes", () => {
        const r = integrantesDe("principal", registro, agentes);
        expect(r.filter((i) => i.tipo === "director").map((i) => i.nombre)).toEqual(["Director presidente (Chat Director)", "Cartero del Chat Director"]);
        expect(r.filter((i) => i.tipo === "agente")).toHaveLength(2);
    });
    it("general: el resto, y nada inventado", () => {
        const r = integrantesDe("general", registro, agentes);
        expect(r.map((i) => i.nombre)).toEqual(["Vigilante del enjambre"]);
        expect(integrantesDe("general", [], [])).toEqual([]);
    });
});

describe("calcularNivel", () => {
    const base = { titulo: "Nota", modificado: dias(1) };
    it("origen: regla 1, contrato 2, trabajo 3, recuerdo 4", () => {
        expect(calcularNivel({ ...base, origen: "regla" }, AHORA).nivel).toBe(1);
        expect(calcularNivel({ ...base, origen: "contrato" }, AHORA).nivel).toBe(2);
        expect(calcularNivel({ ...base, origen: "trabajo" }, AHORA).nivel).toBe(3);
        expect(calcularNivel({ ...base, origen: "recuerdo" }, AHORA).nivel).toBe(4);
    });
    it("marca explícita y título «regla permanente» mandan sobre el origen", () => {
        expect(calcularNivel({ ...base, origen: "trabajo", marca: 2 }, AHORA).nivel).toBe(2);
        expect(calcularNivel({ ...base, origen: "trabajo", titulo: "X · REGLA PERMANENTE" }, AHORA).nivel).toBe(1);
        expect(calcularNivel({ ...base, origen: "trabajo", marca: 4, modificado: dias(400) }, AHORA).nivel).toBe(4);
    });
    it("importante sube un nivel, sin pasar del 2", () => {
        expect(calcularNivel({ ...base, origen: "recuerdo", importante: true }, AHORA).nivel).toBe(3);
        expect(calcularNivel({ ...base, origen: "trabajo", importante: true }, AHORA).nivel).toBe(2);
        expect(calcularNivel({ ...base, origen: "contrato", importante: true }, AHORA).nivel).toBe(2);
    });
    it("antigüedad: más de 90 días baja a 5, salvo 1–2; sin fecha no baja", () => {
        expect(calcularNivel({ ...base, origen: "trabajo", modificado: dias(91) }, AHORA).nivel).toBe(5);
        expect(calcularNivel({ ...base, origen: "trabajo", modificado: dias(90) }, AHORA).nivel).toBe(3);
        expect(calcularNivel({ ...base, origen: "contrato", modificado: dias(500) }, AHORA).nivel).toBe(2);
        expect(calcularNivel({ ...base, origen: "regla", modificado: dias(500) }, AHORA).nivel).toBe(1);
        expect(calcularNivel({ titulo: "n", origen: "trabajo" }, AHORA).nivel).toBe(3);
        expect(calcularNivel({ ...base, origen: "trabajo", importante: true, modificado: dias(200) }, AHORA).nivel).toBe(2);
    });
    it("la corrección del dueño manda y se marca fijada; es determinista", () => {
        const s = { ...base, origen: "regla" as const };
        const r = calcularNivel(s, AHORA, 5);
        expect(r).toMatchObject({ nivel: 5, fijada: true });
        expect(r.porque).toContain("Fijada por ti");
        expect(calcularNivel(s, AHORA)).toEqual(calcularNivel(s, AHORA));
    });
});

describe("cabecera, reglas y recuerdos", () => {
    it("lee prioridad, importante y canal de la cabecera", () => {
        expect(leerCabecera("---\nprioridad: 2\nimportante: true\ncanal: contactos\nname: x\n---\n# T")).toMatchObject({ prioridad: 2, importante: true, canal: "contactos", nombre: "x" });
        expect(leerCabecera("---\nprioridad: 9\n---\n").prioridad).toBeUndefined();
        expect(leerCabecera("# sin cabecera")).toEqual({});
    });
    it("reglasPermanentes solo toma títulos, con su línea", () => {
        const l = ["# a", "## Nombre · regla permanente (x)", "texto con regla permanente", "**Regla permanente de x**", "### REGLA PERMANENTE b"];
        expect(reglasPermanentes(l)).toEqual([{ titulo: "Nombre · regla permanente (x)", linea: 2 }, { titulo: "REGLA PERMANENTE b", linea: 5 }]);
    });
    it("recuerdosDelHilo: solo informes y decisiones, los últimos, con tope", () => {
        const m = [
            { id: "a", tipo: "informe", texto: "viejo", de: "x", t: 1 },
            { id: "b", tipo: "mensaje", texto: "charla" },
            ...Array.from({ length: 40 }, (_, i) => ({ id: `i${i}`, tipo: "informe", texto: `informe ${i}`, de: "dir", t: AHORA + i })),
            { id: "s", tipo: "respuesta", sintesis: true, texto: "# Decisión: algo\nmás" },
        ];
        const r = recuerdosDelHilo(m);
        expect(r).toHaveLength(30);
        expect(r[0].id).toBe("s");
        expect(r[0].titulo).toBe("Decisión: algo");
        expect(r.some((x) => x.id === "b")).toBe(false);
    });
});

describe("construirNiveles y validarCorreccion", () => {
    const c = (id: string, origen: CandidatoMemoria["origen"], mod: string): CandidatoMemoria => ({ id, titulo: id, origen, modificado: mod, resumen: "r".repeat(500), senales: {} });
    it("cinco niveles, topes, orden y corrección", () => {
        const muchos = Array.from({ length: 80 }, (_, i) => c(`trabajo:m${i}.md`, "trabajo", dias(1)));
        const n = construirNiveles([c("regla:a:1", "regla", dias(1)), c("trabajo:viejo.md", "trabajo", dias(200)), ...muchos], { "regla:a:1": 4 }, AHORA);
        expect(n.map((x) => x.nivel)).toEqual([1, 2, 3, 4, 5]);
        expect(n[2].elementos).toHaveLength(60);
        expect(n[3].elementos[0]).toMatchObject({ id: "regla:a:1", fijada: true });
        expect(n[4].elementos[0].id).toBe("trabajo:viejo.md");
        expect(n[2].elementos[0].resumen.length).toBeLessThanOrEqual(240);
    });
    it("valida canal, id y nivel", () => {
        expect(validarCorreccion({ canal: "audiovisual", id: "trabajo:memory/x.md", nivel: 2 })).toMatchObject({ ok: true, nivel: 2 });
        expect(validarCorreccion({ canal: "audiovisual", id: "trabajo:memory/x.md", nivel: null })).toMatchObject({ ok: true, nivel: null });
        for (const mal of [
            { canal: "otro", id: "trabajo:x", nivel: 1 },
            { canal: "general", id: "../x", nivel: 1 },
            { canal: "general", id: "trabajo:../x", nivel: 1 },
            { canal: "general", id: "trabajo:x", nivel: 6 },
            { canal: "general", id: "trabajo:x", nivel: 2.5 },
            { canal: "general", id: "trabajo:x" },
            null,
        ]) expect(validarCorreccion(mal).ok).toBe(false);
    });
});
