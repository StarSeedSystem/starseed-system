import { describe, it, expect } from "vitest";
import { fusionarFeed } from "../../../lib/mando/chat-director-feed";

describe("fusionarFeed", () => {
    it("debe fusionar mensajes del principal y del canal de diseño", () => {
        const principal = [
            { id: "m1", t: "2026-12-04T10:00:00Z", de: "admin", rol: "director" as const, tipo: "mensaje" as const, texto: "Hola", canal: "mando" },
        ] as const;
        const disenio = [
            { id: "d1", t: "2026-12-04T10:01:00Z", de: "bot", rol: "agente" as const, tipo: "mensaje" as const, texto: "Diseno", canal: "mando", canalEspecializado: "audiovisual" },
        ] as const;
        const resultado = fusionarFeed(principal as any, disenio as any);
        expect(resultado).toHaveLength(2);
        expect(resultado[0].id).toBe("m1");
        expect(resultado[1].id).toBe("d1");
    });

    it("los mensajes del canal de diseño aparecen aunque el principal tenga muchos mensajes (simula ventana llena)", () => {
        const principal = Array.from({ length: 100 }, (_, i) => ({
            id: `m${i}`,
            t: `2026-12-04T10:00:${i.toString().padStart(2, "0")}Z`,
            de: "admin",
            rol: "director" as const,
            tipo: "mensaje" as const,
            texto: `Mensaje principal ${i}`,
            canal: "mando",
        }));
        const disenio = [
            { id: "d1", t: "2026-12-04T10:00:50Z", de: "bot", rol: "agente" as const, tipo: "mensaje" as const, texto: "Diseno temprano", canal: "mando", canalEspecializado: "audiovisual" },
            { id: "d2", t: "2026-12-04T10:01:00Z", de: "bot", rol: "agente" as const, tipo: "mensaje" as const, texto: "Diseno tarde", canal: "mando", canalEspecializado: "audiovisual" },
        ];
        const resultado = fusionarFeed(principal as any, disenio as any);
        // Los 100 del principal + 2 del diseño = 102
        expect(resultado).toHaveLength(102);
        // Los de diseño deben estar en su posición cronológica
        const indicesDiseno = resultado.map((m, i) => m.id.startsWith("d") ? i : -1).filter(i => i !== -1);
        expect(indicesDiseno).toHaveLength(2);
        // El primer mensaje de diseño (10:00:50) debe estar entre m50 y m51
        expect(resultado[indicesDiseno[0]].id).toBe("d1");
        // El segundo (10:01:00) debe estar después de m59
        expect(resultado[indicesDiseno[1]].id).toBe("d2");
    });

    it("no duplica mensajes con el mismo id", () => {
        const principal = [
            { id: "m1", t: "2026-12-04T10:00:00Z", de: "admin", rol: "director" as const, tipo: "mensaje" as const, texto: "Hola", canal: "mando" },
        ] as const;
        const disenio = [
            { id: "m1", t: "2026-12-04T10:01:00Z", de: "bot", rol: "agente" as const, tipo: "mensaje" as const, texto: "Duplicado", canal: "mando", canalEspecializado: "audiovisual" },
        ] as const;
        const resultado = fusionarFeed(principal as any, disenio as any);
        expect(resultado).toHaveLength(1);
        expect(resultado[0].id).toBe("m1");
        expect(resultado[0].texto).toBe("Hola"); // gana el primero
    });

    it("ordena por tiempo ascendente de forma estable", () => {
        const principal = [
            { id: "m1", t: "2026-12-04T10:00:01Z", de: "admin", rol: "director" as const, tipo: "mensaje" as const, texto: "Segundo", canal: "mando" },
            { id: "m2", t: "2026-12-04T10:00:01Z", de: "admin", rol: "director" as const, tipo: "mensaje" as const, texto: "Tercero (mismo tiempo)", canal: "mando" },
        ] as const;
        const disenio = [
            { id: "d1", t: "2026-12-04T10:00:00Z", de: "bot", rol: "agente" as const, tipo: "mensaje" as const, texto: "Primero", canal: "mando", canalEspecializado: "audiovisual" },
        ] as const;
        const resultado = fusionarFeed(principal as any, disenio as any);
        expect(resultado[0].id).toBe("d1");
        expect(resultado[1].id).toBe("m1");
        expect(resultado[2].id).toBe("m2");
    });
});

describe("fusionarFeed · canal contactos (CON1206H)", () => {
    it("debe fusionar mensajes del principal y del canal de contactos", () => {
        const principal = [
            { id: "m1", t: "2026-12-04T10:00:00Z", de: "admin", rol: "director" as const, tipo: "mensaje" as const, texto: "Hola", canal: "mando" },
        ] as const;
        const contactos = [
            { id: "c1", t: "2026-12-04T10:01:00Z", de: "bot", rol: "agente" as const, tipo: "mensaje" as const, texto: "Contacto nuevo", canal: "mando", canalEspecializado: "contactos" },
        ] as const;
        const resultado = fusionarFeed(principal as any, contactos as any);
        expect(resultado).toHaveLength(2);
        expect(resultado[0].id).toBe("m1");
        expect(resultado[1].id).toBe("c1");
    });

    it("los mensajes del canal de contactos aparecen aunque el principal tenga muchos mensajes", () => {
        const principal = Array.from({ length: 100 }, (_, i) => ({
            id: `m${i}`,
            t: `2026-12-04T10:00:${i.toString().padStart(2, "0")}Z`,
            de: "admin",
            rol: "director" as const,
            tipo: "mensaje" as const,
            texto: `Mensaje principal ${i}`,
            canal: "mando",
        }));
        const contactos = [
            { id: "c1", t: "2026-12-04T10:00:50Z", de: "bot", rol: "agente" as const, tipo: "mensaje" as const, texto: "Contacto temprano", canal: "mando", canalEspecializado: "contactos" },
            { id: "c2", t: "2026-12-04T10:01:00Z", de: "bot", rol: "agente" as const, tipo: "mensaje" as const, texto: "Contacto tarde", canal: "mando", canalEspecializado: "contactos" },
        ];
        const resultado = fusionarFeed(principal as any, contactos as any);
        expect(resultado).toHaveLength(102);
        const indicesContactos = resultado.map((m, i) => m.id.startsWith("c") ? i : -1).filter(i => i !== -1);
        expect(indicesContactos).toHaveLength(2);
        expect(resultado[indicesContactos[0]].id).toBe("c1");
        expect(resultado[indicesContactos[1]].id).toBe("c2");
    });

    it("no duplica mensajes con el mismo id entre principal y contactos", () => {
        const principal = [
            { id: "m1", t: "2026-12-04T10:00:00Z", de: "admin", rol: "director" as const, tipo: "mensaje" as const, texto: "Hola", canal: "mando" },
        ] as const;
        const contactos = [
            { id: "m1", t: "2026-12-04T10:01:00Z", de: "bot", rol: "agente" as const, tipo: "mensaje" as const, texto: "Duplicado", canal: "mando", canalEspecializado: "contactos" },
        ] as const;
        const resultado = fusionarFeed(principal as any, contactos as any);
        expect(resultado).toHaveLength(1);
        expect(resultado[0].id).toBe("m1");
        expect(resultado[0].texto).toBe("Hola");
    });

    it("fusiona tres fuentes: principal, audiovisual y contactos sin duplicados", () => {
        const principal = [
            { id: "m1", t: "2026-12-04T10:00:00Z", de: "admin", rol: "director" as const, tipo: "mensaje" as const, texto: "Principal", canal: "mando" },
        ] as const;
        const audiovisual = [
            { id: "a1", t: "2026-12-04T10:00:30Z", de: "bot", rol: "agente" as const, tipo: "mensaje" as const, texto: "Audiovisual", canal: "mando", canalEspecializado: "audiovisual" },
        ] as const;
        const contactos = [
            { id: "c1", t: "2026-12-04T10:01:00Z", de: "bot", rol: "agente" as const, tipo: "mensaje" as const, texto: "Contactos", canal: "mando", canalEspecializado: "contactos" },
        ] as const;
        const resultado = fusionarFeed(principal as any, audiovisual as any, contactos as any);
        expect(resultado).toHaveLength(3);
        expect(resultado[0].id).toBe("m1");
        expect(resultado[1].id).toBe("a1");
        expect(resultado[2].id).toBe("c1");
    });
});
