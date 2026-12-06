import { describe, it, expect } from "vitest";
import {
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