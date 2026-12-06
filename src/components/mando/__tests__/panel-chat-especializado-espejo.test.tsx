import { describe, expect, it } from "vitest";
import { avisoAmbosCaidos, macNoResponde, fuenteEspejoDeCanal, fusionarConEspejo, avisoEspejo } from "@/lib/mando/canal-por-espejo";
import type { MensajeDirector } from "@/lib/mando/chat-director-tipos";
import type { RegistroEspejo } from "@/lib/chats-genesis/tipos";

function makeRegistro(id: string, t: string, de: string, texto: string, fuente = "direccion"): RegistroEspejo {
    return {
        id,
        t,
        de,
        rol: de === "alex" ? "alex" : "director",
        tipo: "mensaje",
        texto,
        canal: "mando",
        fuente: fuente as RegistroEspejo["fuente"],
        cursor: 0,
    };
}

function makeMensaje(id: string, t: string, de: string, texto: string): MensajeDirector {
    return {
        id,
        t,
        de,
        rol: de === "alex" ? "alex" : "director",
        tipo: "mensaje",
        texto,
        canal: "mando",
        canales: [],
    };
}

describe("funciones puras de fallback (panel-chat-especializado)", () => {
    describe("fuenteEspejoDeCanal", () => {
        it("mapea general a puente:hermes-avisos", () => {
            expect(fuenteEspejoDeCanal("general")).toBe("puente:hermes-avisos");
        });

        it("mapea audiovisual a puente:peticiones", () => {
            expect(fuenteEspejoDeCanal("audiovisual")).toBe("puente:peticiones");
        });
    });

    describe("fusionarConEspejo para panel", () => {
        it("fusiona mensajes del espejo al formato del panel", () => {
            const mac: MensajeDirector[] = [];
            const espejo = [
                makeRegistro("md-e1", "2026-10-04T10:00:00Z", "alex", "Hola espejo", "puente:hermes-avisos"),
                makeRegistro("md-e2", "2026-10-04T10:01:00Z", "hermes", "Respuesta", "puente:hermes-avisos"),
            ];
            const fusion = fusionarConEspejo(mac, espejo);
            expect(fusion).toHaveLength(2);
            expect(fusion[0].de).toBe("alex");
            expect(fusion[1].de).toBe("hermes");
        });

        it("no duplica mensajes con mismo t+de+texto", () => {
            const mac = [makeMensaje("md-1", "2026-10-04T10:00:00Z", "alex", "Hola")];
            const espejo = [makeRegistro("md-2", "2026-10-04T10:00:00Z", "alex", "Hola", "puente:hermes-avisos")];
            const fusion = fusionarConEspejo(mac, espejo);
            expect(fusion).toHaveLength(1);
        });
    });

    describe("avisoEspejo para panel", () => {
        it("formatea aviso con latido", () => {
            const hacePoco = new Date(Date.now() - 30_000).toISOString();
            const aviso = avisoEspejo({ t: hacePoco, de: "mac" });
            expect(aviso).toContain("Mensajes por el A1 (espejo)");
            expect(aviso).toContain("La Mac no responde");
        });

        it("aviso sin latido", () => {
            const aviso = avisoEspejo(null);
            expect(aviso).toContain("sin latido reciente");
        });
    });

    describe("macNoResponde", () => {
        it("detecta caída correctamente", () => {
            expect(macNoResponde(null)).toBe(true);
            expect(macNoResponde(0)).toBe(true);
            expect(macNoResponde(503)).toBe(true);
            expect(macNoResponde(200)).toBe(false);
            expect(macNoResponde(401)).toBe(false);
        });
    });

    describe("avisoAmbosCaidos", () => {
        it("nombra ambos medios", () => {
            const aviso = avisoAmbosCaidos("HTTP 503", "timeout espejo");
            expect(aviso).toContain("la Mac");
            expect(aviso).toContain("el espejo del A1");
            expect(aviso).toContain("HTTP 503");
            expect(aviso).toContain("timeout espejo");
        });
    });
});
