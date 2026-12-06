import { describe, it, expect } from "vitest";
import {
    fuenteEspejoDeCanal,
    registroEspejoAMensajeDirector,
    fusionarConEspejo,
    avisoEspejo,
    macNoResponde,
    avisoAmbosCaidos,
    CANAL_A_FUENTE_ESPEJO,
    FUENTES_ESPEJO_ESPECIALIZADAS,
    type IdCanalMetaGenesis,
} from "../canal-por-espejo";
import type { RegistroEspejo, FuenteEspejo } from "@/lib/chats-genesis/tipos";
import type { MensajeDirector } from "../chat-director-tipos";

function makeRegistro(id: string, t: string, de: string, texto: string, fuente: FuenteEspejo = "direccion"): RegistroEspejo {
    return {
        id,
        t,
        de,
        rol: de === "alex" ? "alex" : "director",
        tipo: "mensaje",
        texto,
        canal: "mando",
        fuente,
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

describe("canal-por-espejo - funciones puras", () => {
    describe("fuenteEspejoDeCanal", () => {
        it("mapea principal a direccion", () => {
            expect(fuenteEspejoDeCanal("principal")).toBe("direccion");
        });

        it("mapea general a puente:hermes-avisos", () => {
            expect(fuenteEspejoDeCanal("general")).toBe("puente:hermes-avisos");
        });

        it("mapea audiovisual a puente:peticiones", () => {
            expect(fuenteEspejoDeCanal("audiovisual")).toBe("puente:peticiones");
        });

        it("coincide con CANAL_A_FUENTE_ESPEJO", () => {
            const canales: IdCanalMetaGenesis[] = ["principal", "general", "audiovisual"];
            for (const canal of canales) {
                expect(fuenteEspejoDeCanal(canal)).toBe(CANAL_A_FUENTE_ESPEJO[canal]);
            }
        });
    });

    describe("registroEspejoAMensajeDirector", () => {
        it("convierte RegistroEspejo a MensajeDirector preservando campos", () => {
            const registro = makeRegistro("md-1-aaaa", "2026-10-04T10:00:00Z", "alex", "Hola");
            const msg = registroEspejoAMensajeDirector(registro);
            expect(msg.id).toBe("md-1-aaaa");
            expect(msg.t).toBe("2026-10-04T10:00:00Z");
            expect(msg.de).toBe("alex");
            expect(msg.rol).toBe("alex");
            expect(msg.texto).toBe("Hola");
            expect(msg.canal).toBe("mando");
            expect(msg.canales).toEqual([]);
        });

        it("preserva campos opcionales como modelo, respondeA, sintesis", () => {
            const registro: RegistroEspejo = {
                ...makeRegistro("md-2-bbbb", "2026-10-04T10:01:00Z", "claude-cowork", "Respuesta"),
                modelo: "nim/mixtral",
                respondeA: "md-1-aaaa",
                sintesis: true,
                tipo: "respuesta",
            };
            const msg = registroEspejoAMensajeDirector(registro);
            expect(msg.modelo).toBe("nim/mixtral");
            expect(msg.respondeA).toBe("md-1-aaaa");
            expect(msg.sintesis).toBe(true);
            expect(msg.tipo).toBe("respuesta");
        });
    });

    describe("fusionarConEspejo", () => {
        it("fusiona sin duplicados por id", () => {
            const mac = [makeMensaje("md-1-aaaa", "2026-10-04T10:00:00Z", "alex", "Hola")];
            const espejo = [makeRegistro("md-1-aaaa", "2026-10-04T10:00:00Z", "alex", "Hola")];
            const fusion = fusionarConEspejo(mac, espejo);
            expect(fusion).toHaveLength(1);
            expect(fusion[0].id).toBe("md-1-aaaa");
        });

        it("fusiona sin duplicados por t+de+texto (mismo contenido, distinta id)", () => {
            const mac = [makeMensaje("md-1-aaaa", "2026-10-04T10:00:00Z", "alex", "Hola")];
            const espejo = [makeRegistro("md-2-bbbb", "2026-10-04T10:00:00Z", "alex", "Hola")];
            const fusion = fusionarConEspejo(mac, espejo);
            expect(fusion).toHaveLength(1);
        });

        it("mantiene mensajes únicos de ambos lados", () => {
            const mac = [makeMensaje("md-1-aaaa", "2026-10-04T10:00:00Z", "alex", "Hola")];
            const espejo = [makeRegistro("md-2-bbbb", "2026-10-04T10:01:00Z", "claude-cowork", "Respuesta")];
            const fusion = fusionarConEspejo(mac, espejo);
            expect(fusion).toHaveLength(2);
        });

        it("ordena por tiempo ascendente", () => {
            const mac = [makeMensaje("md-2-bbbb", "2026-10-04T10:01:00Z", "claude-cowork", "Respuesta")];
            const espejo = [makeRegistro("md-1-aaaa", "2026-10-04T10:00:00Z", "alex", "Hola")];
            const fusion = fusionarConEspejo(mac, espejo);
            expect(fusion[0].id).toBe("md-1-aaaa");
            expect(fusion[1].id).toBe("md-2-bbbb");
        });

        it("el orden es estable para mensajes con mismo tiempo", () => {
            const t = "2026-10-04T10:00:00Z";
            const mac = [makeMensaje("md-1-aaaa", t, "alex", "Hola"), makeMensaje("md-2-bbbb", t, "claude-cowork", "Respuesta")];
            const espejo: RegistroEspejo[] = [];
            const fusion = fusionarConEspejo(mac, espejo);
            expect(fusion[0].id).toBe("md-1-aaaa");
            expect(fusion[1].id).toBe("md-2-bbbb");
        });

        it("prioriza mensajes de la Mac sobre el espejo en duplicados", () => {
            const mac = [makeMensaje("md-1-aaaa", "2026-10-04T10:00:00Z", "alex", "Hola Mac")];
            const espejo = [makeRegistro("md-1-aaaa", "2026-10-04T10:00:00Z", "alex", "Hola Espejo")];
            const fusion = fusionarConEspejo(mac, espejo);
            expect(fusion).toHaveLength(1);
            expect(fusion[0].texto).toBe("Hola Mac");
        });
    });

    describe("avisoEspejo", () => {
        it("devuelve mensaje con latido reciente", () => {
            const hacePoco = new Date(Date.now() - 30_000).toISOString();
            const aviso = avisoEspejo({ t: hacePoco, de: "mac" });
            expect(aviso).toContain("Mensajes por el A1 (espejo)");
            expect(aviso).toContain("La Mac no responde");
            expect(aviso).toContain("30 s");
        });

        it("devuelve mensaje sin latido", () => {
            const aviso = avisoEspejo(null);
            expect(aviso).toBe("Mensajes por el A1 (espejo). La Mac no responde; sin latido reciente.");
        });

        it("formatea minutos, horas y días", () => {
            const haceMin = new Date(Date.now() - 5 * 60 * 1000).toISOString();
            expect(avisoEspejo({ t: haceMin, de: "mac" })).toContain("5 min");

            const haceHoras = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
            expect(avisoEspejo({ t: haceHoras, de: "mac" })).toContain("3 h");

            const haceDias = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
            expect(avisoEspejo({ t: haceDias, de: "mac" })).toContain("3 días");
        });
    });

    describe("macNoResponde", () => {
        it("true para null/undefined (sin respuesta)", () => {
            expect(macNoResponde(null)).toBe(true);
            expect(macNoResponde(undefined)).toBe(true);
        });

        it("true para 5xx", () => {
            expect(macNoResponde(500)).toBe(true);
            expect(macNoResponde(502)).toBe(true);
            expect(macNoResponde(503)).toBe(true);
        });

        it("true para 0 (error de red)", () => {
            expect(macNoResponde(0)).toBe(true);
        });

        it("false para 2xx", () => {
            expect(macNoResponde(200)).toBe(false);
            expect(macNoResponde(201)).toBe(false);
        });

        it("false para 4xx (error cliente, la Mac respondió)", () => {
            expect(macNoResponde(401)).toBe(false);
            expect(macNoResponde(404)).toBe(false);
        });
    });

    describe("avisoAmbosCaidos", () => {
        it("nombra ambos medios en el mensaje", () => {
            const aviso = avisoAmbosCaidos("HTTP 503", "sin respuesta");
            expect(aviso).toContain("la Mac");
            expect(aviso).toContain("el espejo del A1");
            expect(aviso).toContain("HTTP 503");
            expect(aviso).toContain("sin respuesta");
        });
    });

    describe("constantes exportadas", () => {
        it("CANAL_A_FUENTE_ESPEJO tiene las tres entradas", () => {
            expect(Object.keys(CANAL_A_FUENTE_ESPEJO)).toEqual(["principal", "general", "audiovisual"]);
        });

        it("FUENTES_ESPEJO_ESPECIALIZADAS incluye direccion:audiovisual", () => {
            expect(FUENTES_ESPEJO_ESPECIALIZADAS).toContain("direccion:audiovisual");
        });
    });
});
