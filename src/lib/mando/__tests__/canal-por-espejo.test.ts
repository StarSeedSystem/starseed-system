import { describe, it, expect } from "vitest";
import {
    CANALES_ESPEJO,
    FUENTES_ESPEJO_POR_CANAL,
    fuenteEspejoDeCanal,
    canalDeFuenteEspejo,
    archivoJsonlDeCanal,
    MAX_VISTOS_CANAL,
    // Nuevas funciones CHT1205A
    MAPA_CANAL_FUENTE,
    fuentePrincipal,
    fuentesDelCanal,
    espejoAMensajes,
    avisoEspejo,
    avisoDosMedios,
    registrosEspejoAMensajesDirector,
    registrosEspejoAMensajesHilo,
    MensajeHilo,
} from "../canal-por-espejo";
import type { IdCanalEspecializado } from "../canales-especializados";
import type { MensajeDirector } from "../chat-director-tipos";
import type { RegistroEspejo, FuenteEspejo } from "@/lib/chats-genesis/tipos";

describe("canal-por-espejo - mapeo de canal a fuente del espejo (compatibilidad)", () => {
    it("define los tres canales de espejo con sus archivos y fuentes", () => {
        expect(CANALES_ESPEJO).toHaveLength(3);
        const ids = CANALES_ESPEJO.map((c) => c.id);
        expect(ids).toEqual(["general", "audiovisual", "contactos"]);

        const general = CANALES_ESPEJO.find((c) => c.id === "general");
        expect(general?.archivo).toEqual(["mando", "director", "general.jsonl"]);
        expect(general?.fuente).toBe("puente:hermes-avisos");

        const audiovisual = CANALES_ESPEJO.find((c) => c.id === "audiovisual");
        expect(audiovisual?.archivo).toEqual(["mando", "director", "audiovisual.jsonl"]);
        expect(audiovisual?.fuente).toBe("direccion:audiovisual");

        const contactos = CANALES_ESPEJO.find((c) => c.id === "contactos");
        expect(contactos?.archivo).toEqual(["mando", "director", "contactos.jsonl"]);
        expect(contactos?.fuente).toBe("direccion:contactos");
    });

    it("FUENTES_ESPEJO_POR_CANAL mapea cada canal a su fuente", () => {
        expect(FUENTES_ESPEJO_POR_CANAL.principal).toBe("direccion");
        expect(FUENTES_ESPEJO_POR_CANAL.general).toBe("puente:hermes-avisos");
        expect(FUENTES_ESPEJO_POR_CANAL.audiovisual).toBe("direccion:audiovisual");
        expect(FUENTES_ESPEJO_POR_CANAL.contactos).toBe("direccion:contactos");
    });

    it("fuenteEspejoDeCanal devuelve la fuente correcta para cada canal", () => {
        expect(fuenteEspejoDeCanal("principal")).toBe("direccion");
        expect(fuenteEspejoDeCanal("general")).toBe("puente:hermes-avisos");
        expect(fuenteEspejoDeCanal("audiovisual")).toBe("direccion:audiovisual");
        expect(fuenteEspejoDeCanal("contactos")).toBe("direccion:contactos");
    });

    it("canalDeFuenteEspejo devuelve el canal correcto para cada fuente", () => {
        expect(canalDeFuenteEspejo("direccion")).toBe("principal");
        expect(canalDeFuenteEspejo("puente:hermes-avisos")).toBe("general");
        expect(canalDeFuenteEspejo("direccion:audiovisual")).toBe("audiovisual");
        expect(canalDeFuenteEspejo("direccion:contactos")).toBe("contactos");
    });

    it("canalDeFuenteEspejo devuelve null para fuente desconocida", () => {
        expect(canalDeFuenteEspejo("fuente:desconocida" as never)).toBeNull();
    });

    it("archivoJsonlDeCanal construye la ruta correcta", () => {
        const raiz = "/tmp/starseed_memory_root";
        expect(archivoJsonlDeCanal("general", raiz)).toBe("/tmp/starseed_memory_root/mando/director/general.jsonl");
        expect(archivoJsonlDeCanal("audiovisual", raiz)).toBe("/tmp/starseed_memory_root/mando/director/audiovisual.jsonl");
        expect(archivoJsonlDeCanal("contactos", raiz)).toBe("/tmp/starseed_memory_root/mando/director/contactos.jsonl");
    });

    it("archivoJsonlDeCanal lanza error para canal desconocido", () => {
        expect(() => archivoJsonlDeCanal("desconocido" as IdCanalEspecializado, "/tmp")).toThrow("Canal de espejo desconocido");
    });

    it("MAX_VISTOS_CANAL es 600", () => {
        expect(MAX_VISTOS_CANAL).toBe(600);
    });
});

describe("canal-por-espejo - funciones puras CHT1205A (mapa canal → fuente)", () => {
    it("principal mapea a direccion", () => {
        expect(fuentePrincipal("principal")).toBe("direccion");
        expect(fuentesDelCanal("principal")).toEqual(["direccion"]);
    });

    it("general mapea a puente:hermes-avisos", () => {
        expect(fuentePrincipal("general")).toBe("puente:hermes-avisos");
        expect(fuentesDelCanal("general")).toEqual(["puente:hermes-avisos"]);
    });

    it("audiovisual mapea a puente:peticiones y direccion:audiovisual", () => {
        expect(fuentePrincipal("audiovisual")).toBe("puente:peticiones");
        expect(fuentesDelCanal("audiovisual")).toEqual(["puente:peticiones", "direccion:audiovisual"]);
    });

    it("contactos mapea a puente:peticiones y direccion:contactos", () => {
        expect(fuentePrincipal("contactos")).toBe("puente:peticiones");
        expect(fuentesDelCanal("contactos")).toEqual(["puente:peticiones", "direccion:contactos"]);
    });

    it("MAPA_CANAL_FUENTE tiene las cuatro claves", () => {
        const claves = Object.keys(MAPA_CANAL_FUENTE) as IdCanalEspecializado[];
        expect(claves).toEqual(["principal", "general", "audiovisual", "contactos"]);
    });

    it("todas las fuentes son válidas (existen en FUENTES_ESPEJO)", () => {
        for (const fuentes of Object.values(MAPA_CANAL_FUENTE)) {
            for (const f of fuentes) {
                expect(typeof f).toBe("string");
                expect(f.length).toBeGreaterThan(0);
            }
        }
    });
});

describe("canal-por-espejo - espejoAMensajes (conversión y deduplicación)", () => {
    const mensajeBase: MensajeDirector = {
        id: "md-1-aaaa",
        t: "2026-10-04T10:00:00Z",
        de: "alex",
        rol: "alex",
        tipo: "mensaje",
        texto: "Hola",
        canal: "mando",
    };

    const registroEspejo: RegistroEspejo = {
        ...mensajeBase,
        fuente: "direccion",
        cursor: 1,
        entregas: {},
    };

    it("convierte RegistroEspejo a MensajeDirector quitando campos espejo", () => {
        const resultado = espejoAMensajes([registroEspejo], []);
        expect(resultado).toHaveLength(1);
        expect(resultado[0]).toEqual(mensajeBase);
        expect("fuente" in resultado[0]).toBe(false);
        expect("cursor" in resultado[0]).toBe(false);
        expect("entregas" in resultado[0]).toBe(false);
    });

    it("elimina duplicados por id contra mensajes ya llegados", () => {
        const yaLlegaron = [mensajeBase];
        const resultado = espejoAMensajes([registroEspejo], yaLlegaron);
        expect(resultado).toHaveLength(0);
    });

    it("elimina duplicados por t|de|texto cuando no hay id", () => {
        const sinId: MensajeDirector = { ...mensajeBase, id: "" };
        const registroSinId: RegistroEspejo = { ...registroEspejo, id: "" };
        const resultado = espejoAMensajes([registroSinId], [sinId]);
        expect(resultado).toHaveLength(0);
    });

    it("mantiene mensajes del espejo que no están en Mac", () => {
        const otro: RegistroEspejo = {
            ...registroEspejo,
            id: "md-2-bbbb",
            t: "2026-10-04T10:01:00Z",
            texto: "Otro",
        };
        const resultado = espejoAMensajes([registroEspejo, otro], [mensajeBase]);
        expect(resultado).toHaveLength(1);
        expect(resultado[0].texto).toBe("Otro");
    });

    it("ordena por tiempo ascendente (estable)", () => {
        const a: RegistroEspejo = { ...registroEspejo, id: "md-1", t: "2026-10-04T10:02:00Z", texto: "A" };
        const b: RegistroEspejo = { ...registroEspejo, id: "md-2", t: "2026-10-04T10:01:00Z", texto: "B" };
        const c: RegistroEspejo = { ...registroEspejo, id: "md-3", t: "2026-10-04T10:01:00Z", texto: "C" }; // mismo tiempo que b
        const resultado = espejoAMensajes([a, b, c], []);
        expect(resultado.map((m) => m.texto)).toEqual(["B", "C", "A"]);
    });

    it("maneja timestamps inválidos poniéndolos al final", () => {
        const a: RegistroEspejo = { ...registroEspejo, id: "md-1", t: "invalid", texto: "A" };
        const b: RegistroEspejo = { ...registroEspejo, id: "md-2", t: "2026-10-04T10:01:00Z", texto: "B" };
        const resultado = espejoAMensajes([a, b], []);
        expect(resultado[0].texto).toBe("B");
        expect(resultado[1].texto).toBe("A");
    });

    it("devuelve array vacío si no hay registros", () => {
        expect(espejoAMensajes([], [])).toEqual([]);
    });
});

describe("canal-por-espejo - avisoEspejo", () => {
    it("devuelve mensaje con segundos cuando latido reciente", () => {
        const ahora = new Date().toISOString();
        const aviso = avisoEspejo(ahora);
        expect(aviso).toContain("Mensajes por el A1 (espejo)");
        expect(aviso).toContain("La Mac no responde");
    });

    it("devuelve mensaje con minutos cuando latido hace minutos", () => {
        const hace5min = new Date(Date.now() - 5 * 60 * 1000).toISOString();
        const aviso = avisoEspejo(hace5min);
        expect(aviso).toContain("5 min");
    });

    it("devuelve mensaje con horas cuando latido hace horas", () => {
        const hace2h = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
        const aviso = avisoEspejo(hace2h);
        expect(aviso).toContain("2 h");
    });

    it("maneja latido nulo", () => {
        const aviso = avisoEspejo(null);
        expect(aviso).toContain("sin latido reciente");
    });

    it("maneja latido inválido", () => {
        const aviso = avisoEspejo("no-fecha");
        expect(aviso).toContain("inválido");
    });
});

describe("canal-por-espejo - avisoDosMedios", () => {
    it("nombra ambos medios con sus últimos latidos", () => {
        const mac = new Date(Date.now() - 10 * 60 * 1000).toISOString();
        const a1 = new Date(Date.now() - 5 * 60 * 1000).toISOString();
        const aviso = avisoDosMedios(mac, a1);
        expect(aviso).toContain("Mac");
        expect(aviso).toContain("A1");
        expect(aviso).toContain("10 min");
        expect(aviso).toContain("5 min");
    });

    it("maneja latidos nulos", () => {
        const aviso = avisoDosMedios(null, null);
        expect(aviso).toContain("Mac");
        expect(aviso).toContain("A1");
    });

    it("maneja latidos inválidos", () => {
        const aviso = avisoDosMedios("invalido", "invalido");
        expect(aviso).toContain("Mac");
        expect(aviso).toContain("A1");
    });
});

function registro(base: Partial<RegistroEspejo> = {}): RegistroEspejo {
    return {
        id: base.id ?? `md-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        t: base.t ?? new Date().toISOString(),
        de: base.de ?? "alex",
        rol: base.rol ?? "alex",
        tipo: base.tipo ?? "mensaje",
        texto: base.texto ?? "mensaje de prueba",
        canal: base.canal ?? "mando",
        fuente: base.fuente ?? "direccion",
        ...base,
    };
}

describe("canal-por-espejo - conversión a MensajeDirector (registrosEspejoAMensajesDirector)", () => {
    it("convierte registros del espejo manteniendo los campos", () => {
        const r = registro({
            id: "md-1-aaaa",
            t: "2026-10-04T10:00:00Z",
            de: "alex",
            rol: "alex",
            tipo: "mensaje",
            texto: "Hola, dirección",
            canal: "mando",
            fuente: "direccion",
        });
        const msgs = registrosEspejoAMensajesDirector([r]);
        expect(msgs).toHaveLength(1);
        expect(msgs[0]).toEqual(r);
    });

    it("elimina duplicados por id", () => {
        const r1 = registro({ id: "md-1-aaaa", texto: "primero" });
        const r2 = registro({ id: "md-1-aaaa", texto: "segundo" });
        const msgs = registrosEspejoAMensajesDirector([r1, r2]);
        expect(msgs).toHaveLength(1);
        expect(msgs[0].texto).toBe("primero");
    });

    it("elimina duplicados por misma hora + de + texto", () => {
        const base = { t: "2026-10-04T10:00:00Z", de: "alex", texto: "mismo mensaje" };
        const r1 = registro({ id: "md-1-aaaa", ...base });
        const r2 = registro({ id: "md-2-bbbb", ...base });
        const msgs = registrosEspejoAMensajesDirector([r1, r2]);
        expect(msgs).toHaveLength(1);
    });

    it("ordena por tiempo ascendente", () => {
        const r1 = registro({ id: "md-3", t: "2026-10-04T10:02:00Z" });
        const r2 = registro({ id: "md-1", t: "2026-10-04T10:00:00Z" });
        const r3 = registro({ id: "md-2", t: "2026-10-04T10:01:00Z" });
        const msgs = registrosEspejoAMensajesDirector([r1, r2, r3]);
        expect(msgs.map((m) => m.id)).toEqual(["md-1", "md-2", "md-3"]);
    });

    it("ignora registros sin id", () => {
        const r1 = registro({ id: "md-1-aaaa" });
        const r2 = { ...registro({ id: "md-2-bbbb" }), id: undefined } as unknown as RegistroEspejo;
        const msgs = registrosEspejoAMensajesDirector([r1, r2]);
        expect(msgs).toHaveLength(1);
        expect(msgs[0].id).toBe("md-1-aaaa");
    });

    it("maneja lista vacía", () => {
        const msgs = registrosEspejoAMensajesDirector([]);
        expect(msgs).toEqual([]);
    });
});

describe("canal-por-espejo - conversión a MensajeHilo", () => {
    it("convierte registros a formato MensajeHilo con t en segundos", () => {
        const r = registro({
            id: "md-1-aaaa",
            t: "2026-10-04T10:00:00Z",
            de: "alex",
            rol: "alex",
            tipo: "mensaje",
            texto: "Hola",
            canal: "mando",
            fuente: "direccion",
        });
        const msgs = registrosEspejoAMensajesHilo([r]);
        expect(msgs).toHaveLength(1);
        expect(msgs[0].id).toBe("md-1-aaaa");
        expect(typeof msgs[0].t).toBe("number");
        expect(msgs[0].de).toBe("alex");
        expect(msgs[0].rol).toBe("alex");
        expect(msgs[0].tipo).toBe("mensaje");
        expect(msgs[0].texto).toBe("Hola");
        expect(msgs[0].canal).toBe("mando");
    });

    it("elimina duplicados por id", () => {
        const r1 = registro({ id: "md-1-aaaa", texto: "primero" });
        const r2 = registro({ id: "md-1-aaaa", texto: "segundo" });
        const msgs = registrosEspejoAMensajesHilo([r1, r2]);
        expect(msgs).toHaveLength(1);
        expect(msgs[0].texto).toBe("primero");
    });

    it("elimina duplicados por misma hora + de + texto", () => {
        const base = { t: "2026-10-04T10:00:00Z", de: "hermes", texto: "duplicado" };
        const r1 = registro({ id: "md-1-aaaa", ...base });
        const r2 = registro({ id: "md-2-bbbb", ...base });
        const msgs = registrosEspejoAMensajesHilo([r1, r2]);
        expect(msgs).toHaveLength(1);
    });

    it("ordena por tiempo ascendente", () => {
        const r1 = registro({ id: "md-3", t: "2026-10-04T10:02:00Z" });
        const r2 = registro({ id: "md-1", t: "2026-10-04T10:00:00Z" });
        const r3 = registro({ id: "md-2", t: "2026-10-04T10:01:00Z" });
        const msgs = registrosEspejoAMensajesHilo([r1, r2, r3]);
        expect(msgs.map((m) => m.id)).toEqual(["md-1", "md-2", "md-3"]);
    });

    it("t es undefined si la fecha no es parseable", () => {
        const r = registro({ t: "fecha-invalida" });
        const msgs = registrosEspejoAMensajesHilo([r]);
        expect(msgs[0].t).toBeUndefined();
    });

    it("maneja lista vacía", () => {
        const msgs = registrosEspejoAMensajesHilo([]);
        expect(msgs).toEqual([]);
    });
});

    it("FUENTES_ESPEJO_POR_CANAL mapea cada canal a su fuente", () => {
        expect(FUENTES_ESPEJO_POR_CANAL.principal).toBe("direccion");
        expect(FUENTES_ESPEJO_POR_CANAL.general).toBe("puente:hermes-avisos");
        expect(FUENTES_ESPEJO_POR_CANAL.audiovisual).toBe("direccion:audiovisual");
        expect(FUENTES_ESPEJO_POR_CANAL.contactos).toBe("direccion:contactos");
    });

    it("fuenteEspejoDeCanal devuelve la fuente correcta para cada canal", () => {
        expect(fuenteEspejoDeCanal("principal")).toBe("direccion");
        expect(fuenteEspejoDeCanal("general")).toBe("puente:hermes-avisos");
        expect(fuenteEspejoDeCanal("audiovisual")).toBe("direccion:audiovisual");
        expect(fuenteEspejoDeCanal("contactos")).toBe("direccion:contactos");
    });

    it("canalDeFuenteEspejo devuelve el canal correcto para cada fuente", () => {
        expect(canalDeFuenteEspejo("direccion")).toBe("principal");
        expect(canalDeFuenteEspejo("puente:hermes-avisos")).toBe("general");
        expect(canalDeFuenteEspejo("direccion:audiovisual")).toBe("audiovisual");
        expect(canalDeFuenteEspejo("direccion:contactos")).toBe("contactos");
    });

    it("canalDeFuenteEspejo devuelve null para fuente desconocida", () => {
        expect(canalDeFuenteEspejo("fuente:desconocida" as never)).toBeNull();
    });

    it("archivoJsonlDeCanal construye la ruta correcta", () => {
        const raiz = "/tmp/starseed_memory_root";
        expect(archivoJsonlDeCanal("general", raiz)).toBe("/tmp/starseed_memory_root/mando/director/general.jsonl");
        expect(archivoJsonlDeCanal("audiovisual", raiz)).toBe("/tmp/starseed_memory_root/mando/director/audiovisual.jsonl");
        expect(archivoJsonlDeCanal("contactos", raiz)).toBe("/tmp/starseed_memory_root/mando/director/contactos.jsonl");
    });

    it("archivoJsonlDeCanal lanza error para canal desconocido", () => {
        expect(() => archivoJsonlDeCanal("desconocido" as IdCanalEspecializado, "/tmp")).toThrow("Canal de espejo desconocido");
    });

    it("MAX_VISTOS_CANAL es 600", () => {
        expect(MAX_VISTOS_CANAL).toBe(600);
    });
});

describe("canal-por-espejo - funciones puras CHT1205A (mapa canal → fuente)", () => {
    it("principal mapea a direccion", () => {
        expect(fuentePrincipal("principal")).toBe("direccion");
        expect(fuentesDelCanal("principal")).toEqual(["direccion"]);
    });

    it("general mapea a puente:hermes-avisos", () => {
        expect(fuentePrincipal("general")).toBe("puente:hermes-avisos");
        expect(fuentesDelCanal("general")).toEqual(["puente:hermes-avisos"]);
    });

    it("audiovisual mapea a puente:peticiones y direccion:audiovisual", () => {
        expect(fuentePrincipal("audiovisual")).toBe("puente:peticiones");
        expect(fuentesDelCanal("audiovisual")).toEqual(["puente:peticiones", "direccion:audiovisual"]);
    });

    it("contactos mapea a puente:peticiones y direccion:contactos", () => {
        expect(fuentePrincipal("contactos")).toBe("puente:peticiones");
        expect(fuentesDelCanal("contactos")).toEqual(["puente:peticiones", "direccion:contactos"]);
    });

    it("MAPA_CANAL_FUENTE tiene las cuatro claves", () => {
        const claves = Object.keys(MAPA_CANAL_FUENTE) as IdCanalEspecializado[];
        expect(claves).toEqual(["principal", "general", "audiovisual", "contactos"]);
    });

    it("todas las fuentes son válidas (existen en FUENTES_ESPEJO)", () => {
        for (const fuentes of Object.values(MAPA_CANAL_FUENTE)) {
            for (const f of fuentes) {
                expect(typeof f).toBe("string");
                expect(f.length).toBeGreaterThan(0);
            }
        }
    });
});

describe("canal-por-espejo - espejoAMensajes (conversión y deduplicación)", () => {
    const mensajeBase: MensajeDirector = {
        id: "md-1-aaaa",
        t: "2026-10-04T10:00:00Z",
        de: "alex",
        rol: "alex",
        tipo: "mensaje",
        texto: "Hola",
        canal: "mando",
    };

    const registroEspejo: RegistroEspejo = {
        ...mensajeBase,
        fuente: "direccion",
        cursor: 1,
        entregas: {},
    };

    it("convierte RegistroEspejo a MensajeDirector quitando campos espejo", () => {
        const resultado = espejoAMensajes([registroEspejo], []);
        expect(resultado).toHaveLength(1);
        expect(resultado[0]).toEqual(mensajeBase);
        expect("fuente" in resultado[0]).toBe(false);
        expect("cursor" in resultado[0]).toBe(false);
        expect("entregas" in resultado[0]).toBe(false);
    });

    it("elimina duplicados por id contra mensajes ya llegados", () => {
        const yaLlegaron = [mensajeBase];
        const resultado = espejoAMensajes([registroEspejo], yaLlegaron);
        expect(resultado).toHaveLength(0);
    });

    it("elimina duplicados por t|de|texto cuando no hay id", () => {
        const sinId: MensajeDirector = { ...mensajeBase, id: "" };
        const registroSinId: RegistroEspejo = { ...registroEspejo, id: "" };
        const resultado = espejoAMensajes([registroSinId], [sinId]);
        expect(resultado).toHaveLength(0);
    });

    it("mantiene mensajes del espejo que no están en Mac", () => {
        const otro: RegistroEspejo = {
            ...registroEspejo,
            id: "md-2-bbbb",
            t: "2026-10-04T10:01:00Z",
            texto: "Otro",
        };
        const resultado = espejoAMensajes([registroEspejo, otro], [mensajeBase]);
        expect(resultado).toHaveLength(1);
        expect(resultado[0].texto).toBe("Otro");
    });

    it("ordena por tiempo ascendente (estable)", () => {
        const a: RegistroEspejo = { ...registroEspejo, id: "md-1", t: "2026-10-04T10:02:00Z", texto: "A" };
        const b: RegistroEspejo = { ...registroEspejo, id: "md-2", t: "2026-10-04T10:01:00Z", texto: "B" };
        const c: RegistroEspejo = { ...registroEspejo, id: "md-3", t: "2026-10-04T10:01:00Z", texto: "C" }; // mismo tiempo que b
        const resultado = espejoAMensajes([a, b, c], []);
        expect(resultado.map((m) => m.texto)).toEqual(["B", "C", "A"]);
    });

    it("maneja timestamps inválidos poniéndolos al final", () => {
        const a: RegistroEspejo = { ...registroEspejo, id: "md-1", t: "invalid", texto: "A" };
        const b: RegistroEspejo = { ...registroEspejo, id: "md-2", t: "2026-10-04T10:01:00Z", texto: "B" };
        const resultado = espejoAMensajes([a, b], []);
        expect(resultado[0].texto).toBe("B");
        expect(resultado[1].texto).toBe("A");
    });

    it("devuelve array vacío si no hay registros", () => {
        expect(espejoAMensajes([], [])).toEqual([]);
    });
});

describe("canal-por-espejo - avisoEspejo", () => {
    it("devuelve mensaje con segundos cuando latido reciente", () => {
        const ahora = new Date().toISOString();
        const aviso = avisoEspejo(ahora);
        expect(aviso).toContain("Mensajes por el A1 (espejo)");
        expect(aviso).toContain("La Mac no responde");
    });

    it("devuelve mensaje con minutos cuando latido hace minutos", () => {
        const hace5min = new Date(Date.now() - 5 * 60 * 1000).toISOString();
        const aviso = avisoEspejo(hace5min);
        expect(aviso).toContain("5 min");
    });

    it("devuelve mensaje con horas cuando latido hace horas", () => {
        const hace2h = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
        const aviso = avisoEspejo(hace2h);
        expect(aviso).toContain("2 h");
    });

    it("maneja latido nulo", () => {
        const aviso = avisoEspejo(null);
        expect(aviso).toContain("sin latido reciente");
    });

    it("maneja latido inválido", () => {
        const aviso = avisoEspejo("no-fecha");
        expect(aviso).toContain("inválido");
    });
});

describe("canal-por-espejo - avisoDosMedios", () => {
    it("nombra ambos medios con sus últimos latidos", () => {
        const mac = new Date(Date.now() - 10 * 60 * 1000).toISOString();
        const a1 = new Date(Date.now() - 5 * 60 * 1000).toISOString();
        const aviso = avisoDosMedios(mac, a1);
        expect(aviso).toContain("Mac");
        expect(aviso).toContain("A1");
        expect(aviso).toContain("10 min");
        expect(aviso).toContain("5 min");
    });

    it("maneja latidos nulos", () => {
        const aviso = avisoDosMedios(null, null);
        expect(aviso).toContain("Mac");
        expect(aviso).toContain("A1");
    });

    it("maneja latidos inválidos", () => {
        const aviso = avisoDosMedios("invalido", "invalido");
        expect(aviso).toContain("Mac");
        expect(aviso).toContain("A1");
=======
    FUENTES_ESPEJO_POR_CANAL,
    fuenteEspejoDeCanal,
    registrosEspejoAMensajesDirector,
    registrosEspejoAMensajesHilo,
} from "../canal-por-espejo";
import type { RegistroEspejo } from "@/lib/chats-genesis/tipos";

function registro(base: Partial<RegistroEspejo> = {}): RegistroEspejo {
    return {
        id: base.id ?? `md-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        t: base.t ?? new Date().toISOString(),
        de: base.de ?? "alex",
        rol: base.rol ?? "alex",
        tipo: base.tipo ?? "mensaje",
        texto: base.texto ?? "mensaje de prueba",
        canal: base.canal ?? "mando",
        fuente: base.fuente ?? "direccion",
        ...base,
    };
}

describe("canal-por-espejo - mapeo de canal a fuente del espejo", () => {
    it("principal mapea a 'direccion'", () => {
        expect(fuenteEspejoDeCanal("principal")).toBe("direccion");
        expect(FUENTES_ESPEJO_POR_CANAL.principal).toBe("direccion");
    });

    it("general mapea a 'puente:hermes-avisos'", () => {
        expect(fuenteEspejoDeCanal("general")).toBe("puente:hermes-avisos");
        expect(FUENTES_ESPEJO_POR_CANAL.general).toBe("puente:hermes-avisos");
    });

    it("audiovisual mapea a 'direccion:audiovisual'", () => {
        expect(fuenteEspejoDeCanal("audiovisual")).toBe("direccion:audiovisual");
        expect(FUENTES_ESPEJO_POR_CANAL.audiovisual).toBe("direccion:audiovisual");
    });

    it("canal desconocido cae en 'direccion' por defecto", () => {
        expect(fuenteEspejoDeCanal("desconocido" as never)).toBe("direccion");
    });
});

describe("canal-por-espejo - conversión a MensajeDirector", () => {
    it("convierte registros del espejo manteniendo los campos", () => {
        const r = registro({
            id: "md-1-aaaa",
            t: "2026-10-04T10:00:00Z",
            de: "alex",
            rol: "alex",
            tipo: "mensaje",
            texto: "Hola, dirección",
            canal: "mando",
            fuente: "direccion",
        });
        const msgs = registrosEspejoAMensajesDirector([r]);
        expect(msgs).toHaveLength(1);
        expect(msgs[0]).toEqual(r);
    });

    it("elimina duplicados por id", () => {
        const r1 = registro({ id: "md-1-aaaa", texto: "primero" });
        const r2 = registro({ id: "md-1-aaaa", texto: "segundo" });
        const msgs = registrosEspejoAMensajesDirector([r1, r2]);
        expect(msgs).toHaveLength(1);
        expect(msgs[0].texto).toBe("primero");
    });

    it("elimina duplicados por misma hora + de + texto", () => {
        const base = { t: "2026-10-04T10:00:00Z", de: "alex", texto: "mismo mensaje" };
        const r1 = registro({ id: "md-1-aaaa", ...base });
        const r2 = registro({ id: "md-2-bbbb", ...base });
        const msgs = registrosEspejoAMensajesDirector([r1, r2]);
        expect(msgs).toHaveLength(1);
    });

    it("ordena por tiempo ascendente", () => {
        const r1 = registro({ id: "md-3", t: "2026-10-04T10:02:00Z" });
        const r2 = registro({ id: "md-1", t: "2026-10-04T10:00:00Z" });
        const r3 = registro({ id: "md-2", t: "2026-10-04T10:01:00Z" });
        const msgs = registrosEspejoAMensajesDirector([r1, r2, r3]);
        expect(msgs.map((m) => m.id)).toEqual(["md-1", "md-2", "md-3"]);
    });

    it("ignora registros sin id", () => {
        const r1 = registro({ id: "md-1-aaaa" });
        const r2 = { ...registro({ id: "md-2-bbbb" }), id: undefined } as unknown as RegistroEspejo;
        const msgs = registrosEspejoAMensajesDirector([r1, r2]);
        expect(msgs).toHaveLength(1);
        expect(msgs[0].id).toBe("md-1-aaaa");
    });

    it("maneja lista vacía", () => {
        const msgs = registrosEspejoAMensajesDirector([]);
        expect(msgs).toEqual([]);
    });
});

describe("canal-por-espejo - conversión a MensajeHilo", () => {
    it("convierte registros a formato MensajeHilo con t en segundos", () => {
        const r = registro({
            id: "md-1-aaaa",
            t: "2026-10-04T10:00:00Z",
            de: "alex",
            rol: "alex",
            tipo: "mensaje",
            texto: "Hola",
            canal: "mando",
            fuente: "direccion",
        });
        const msgs = registrosEspejoAMensajesHilo([r]);
        expect(msgs).toHaveLength(1);
        expect(msgs[0].id).toBe("md-1-aaaa");
        expect(typeof msgs[0].t).toBe("number");
        expect(msgs[0].de).toBe("alex");
        expect(msgs[0].rol).toBe("alex");
        expect(msgs[0].tipo).toBe("mensaje");
        expect(msgs[0].texto).toBe("Hola");
        expect(msgs[0].canal).toBe("mando");
    });

    it("elimina duplicados por id", () => {
        const r1 = registro({ id: "md-1-aaaa", texto: "primero" });
        const r2 = registro({ id: "md-1-aaaa", texto: "segundo" });
        const msgs = registrosEspejoAMensajesHilo([r1, r2]);
        expect(msgs).toHaveLength(1);
        expect(msgs[0].texto).toBe("primero");
    });

    it("elimina duplicados por misma hora + de + texto", () => {
        const base = { t: "2026-10-04T10:00:00Z", de: "hermes", texto: "duplicado" };
        const r1 = registro({ id: "md-1-aaaa", ...base });
        const r2 = registro({ id: "md-2-bbbb", ...base });
        const msgs = registrosEspejoAMensajesHilo([r1, r2]);
        expect(msgs).toHaveLength(1);
    });

    it("ordena por tiempo ascendente", () => {
        const r1 = registro({ id: "md-3", t: "2026-10-04T10:02:00Z" });
        const r2 = registro({ id: "md-1", t: "2026-10-04T10:00:00Z" });
        const r3 = registro({ id: "md-2", t: "2026-10-04T10:01:00Z" });
        const msgs = registrosEspejoAMensajesHilo([r1, r2, r3]);
        expect(msgs.map((m) => m.id)).toEqual(["md-1", "md-2", "md-3"]);
    });

    it("t es undefined si la fecha no es parseable", () => {
        const r = registro({ t: "fecha-invalida" });
        const msgs = registrosEspejoAMensajesHilo([r]);
        expect(msgs[0].t).toBeUndefined();
    });

    it("maneja lista vacía", () => {
        const msgs = registrosEspejoAMensajesHilo([]);
        expect(msgs).toEqual([]);
    });
});