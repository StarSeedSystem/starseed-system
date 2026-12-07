import { describe, it, expect } from "vitest";
import {
    ORDEN_CANALES_ESPECIALIZADOS,
    PERFILES_CANALES,
    PERFILES_PESTANAS_DIRECCION,
    canalPorPuenteAstraura,
    canalesEspecializadosOrdenados,
    perfilDeCanal,
    perfilDePestana,
} from "../canales-especializados";
import { esIdCanalEspecializado } from "../canales-direccion-servidor";

describe("canales-especializados", () => {
    it("define exactamente los cuatro canales especializados de dirección", () => {
        expect(ORDEN_CANALES_ESPECIALIZADOS).toEqual([
            "principal",
            "general",
            "audiovisual",
            "contactos",
        ]);
        const lista = canalesEspecializadosOrdenados();
        expect(lista.map((c) => c.id)).toEqual([
            "principal",
            "general",
            "audiovisual",
            "contactos",
        ]);
        expect(lista.map((c) => c.botTelegram)).toEqual([
            "@starseed_neurocortex_bot",
            "@starseed_puente_bot",
            "@StarSeed_Design_bot",
            "pendiente de bot",
        ]);
    });

    it("separa los bots y puentes Astraura de cada canal sin mezclarlos", () => {
        expect(perfilDeCanal("principal").puenteAstraura).toBe("genesis");
        expect(perfilDeCanal("general").puenteAstraura).toBe("hermes-avisos");
        expect(perfilDeCanal("audiovisual").puenteAstraura).toBe("peticiones");
        expect(perfilDeCanal("contactos").puenteAstraura).toBe("contactos");

        expect(canalPorPuenteAstraura("genesis")?.id).toBe("principal");
        expect(canalPorPuenteAstraura("hermes-avisos")?.id).toBe("general");
        expect(canalPorPuenteAstraura("peticiones")?.id).toBe("audiovisual");
        expect(canalPorPuenteAstraura("contactos")?.id).toBe("contactos");
        expect(canalPorPuenteAstraura("avisos-directores")).toBeNull();
    });

    it("incluye diseño profesional, audiovisual, NotebookLM y promoción/contactos con reglas en el canal audiovisual", () => {
        const av = PERFILES_CANALES.audiovisual;
        const ids = av.herramientas.map((h) => h.id);
        expect(ids).toContain("stitch");
        expect(ids).toContain("awesome-design");
        expect(ids).toContain("higgsfield");
        expect(ids).toContain("motion");
        expect(ids).toContain("blender");
        expect(ids).toContain("notebooklm");
        expect(ids).toContain("alcance");
        expect(ids).toContain("metageminis");

        const higgsfield = av.herramientas.find((h) => h.id === "higgsfield");
        const alcance = av.herramientas.find((h) => h.id === "alcance");
        expect(higgsfield?.regla).toMatch(/aprobaci[oó]n/i);
        expect(alcance?.regla).toMatch(/SHA-256/i);
    });

    it("registra el perfil completo de Contactos y difusión con su tono ámbar", () => {
        const contactos = PERFILES_CANALES.contactos;
        expect(contactos.id).toBe("contactos");
        expect(contactos.nombre).toBe("Contactos y difusión");
        expect(contactos.nombreCorto.length).toBeGreaterThan(0);
        expect(contactos.descripcion.length).toBeGreaterThan(20);
        expect(contactos.rol).toMatch(/contactos/i);
        expect(contactos.sesionHermesTitulo).toContain("Contactos y difusión");
        expect(contactos.capacidades.length).toBeGreaterThan(0);
        expect(contactos.reglasClave.length).toBeGreaterThan(0);
        expect(contactos.accionesRapidas).toHaveLength(4);
        expect(contactos.tono).toBe("amber");

        const ids = contactos.herramientas.map((h) => h.id);
        expect(ids).toContain("agente-alcance");
        expect(ids).toContain("fichas");
        expect(ids).toContain("lista");
        expect(ids).toContain("aprobacion");
        expect(ids).toContain("envio-sombra");
        expect(ids).toContain("libreta-contactos");
        expect(ids).toContain("direccion-difusion");
        expect(contactos.herramientas.every((h) => h.categoria === "alcance")).toBe(true);
        expect(contactos.herramientas.find((h) => h.id === "aprobacion")?.regla).toMatch(
            /SHA-256/i,
        );

        expect(contactos.medios.telegram).toBe("TELEGRAM_CONTACTOS_BOT_TOKEN");
        expect(contactos.medios.hermes).toContain("Contactos y difusión");
        expect(contactos.medios.claude_cli).toBe(true);
        expect(contactos.medios.codex).toBe(true);
    });

    it("reconoce contactos como canal especializado y rechaza uno inventado", () => {
        expect(esIdCanalEspecializado("contactos")).toBe(true);
        expect(esIdCanalEspecializado("principal")).toBe(true);
        expect(esIdCanalEspecializado("inventado")).toBe(false);
        expect(esIdCanalEspecializado(null)).toBe(false);
    });

    it("provee perfil adaptativo para las seis pestañas de dirección", () => {
        const claves = Object.keys(PERFILES_PESTANAS_DIRECCION);
        expect(claves).toEqual([
            "todo",
            "direccion",
            "conversacion",
            "informes",
            "enjambre",
            "usos",
        ]);
        for (const vista of claves as Array<keyof typeof PERFILES_PESTANAS_DIRECCION>) {
            const p = perfilDePestana(vista);
            expect(p.titulo.length).toBeGreaterThan(3);
            expect(p.herramientas.length).toBeGreaterThan(0);
            expect(p.atajos.length).toBeGreaterThan(0);
        }
    });
});
