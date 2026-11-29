import { describe, it, expect } from "vitest";
import {
    ENTITY_CREATE_TARGETS,
    normalizeEntityKind,
} from "./entity-kinds";

describe("ENTITY_CREATE_TARGETS", () => {
    it("debe tener createEntity: 'event' para evento", () => {
        expect(ENTITY_CREATE_TARGETS.evento.createEntity).toBe("event");
    });

    it("debe tener createEntity: 'page' para comunidad", () => {
        expect(ENTITY_CREATE_TARGETS.comunidad.createEntity).toBe("page");
    });

    it("debe tener createEntity: 'group' para grupo", () => {
        expect(ENTITY_CREATE_TARGETS.grupo.createEntity).toBe("group");
    });

    it("debe tener href para partido (sin createEntity)", () => {
        expect(ENTITY_CREATE_TARGETS.partido.createEntity).toBe("page");
    });
});

describe("normalizeEntityKind", () => {
    it("normaliza 'evento' a 'evento'", () => {
        expect(normalizeEntityKind("evento")).toBe("evento");
    });

    it("normaliza 'partido político' a 'partido'", () => {
        expect(normalizeEntityKind("partido político")).toBe("partido");
    });

    it("normaliza 'evento' a 'evento'", () => {
        expect(normalizeEntityKind("encuentro")).toBe("evento");
    });
});