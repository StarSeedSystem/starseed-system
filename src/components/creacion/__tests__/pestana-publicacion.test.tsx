import { describe, it, expect } from "vitest";
import {
    parseDestParam,
    CREATION_DESTS,
    tagsForDest,
    type CreationDest,
    type PublicationTagDef,
} from "@/components/creation/creation-config";

describe("PestanaPublicacion - pure logic", () => {
    describe("parseDestParam", () => {
        it("parses 'politica' variants to 'politica'", () => {
            expect(parseDestParam("politica")).toBe("politica");
            expect(parseDestParam("política")).toBe("politica");
            expect(parseDestParam("politics")).toBe("politica");
        });

        it("parses 'educacion' variants to 'educacion'", () => {
            expect(parseDestParam("educacion")).toBe("educacion");
            expect(parseDestParam("educación")).toBe("educacion");
            expect(parseDestParam("education")).toBe("educacion");
        });

        it("parses 'cultura' variants to 'cultura'", () => {
            expect(parseDestParam("cultura")).toBe("cultura");
            expect(parseDestParam("culture")).toBe("cultura");
        });

        it("parses 'biblioteca' variants to 'biblioteca'", () => {
            expect(parseDestParam("biblioteca")).toBe("biblioteca");
            expect(parseDestParam("library")).toBe("biblioteca");
        });

        it("parses 'propia' to 'propia'", () => {
            expect(parseDestParam("propia")).toBe("propia");
        });

        it("returns null for unknown values", () => {
            expect(parseDestParam("unknown")).toBeNull();
            expect(parseDestParam("")).toBeNull();
            expect(parseDestParam(null)).toBeNull();
            expect(parseDestParam(undefined)).toBeNull();
        });
    });

    describe("CREATION_DESTS includes required areas", () => {
        const requiredAreas: CreationDest[] = [
            "politica",
            "educacion",
            "cultura",
            "biblioteca",
            "perfil",
            "propia",
            "libreria",
        ];

        requiredAreas.forEach((area) => {
            it(`includes ${area} in CREATION_DESTS`, () => {
                const found = CREATION_DESTS.find((d) => d.id === area);
                expect(found).toBeDefined();
                expect(found?.label).toBeTruthy();
                expect(found?.desc).toBeTruthy();
                expect(found?.icon).toBeDefined();
            });
        });
    });

    describe("tagsForDest", () => {
        it("returns tags for politica with relevant tags first", () => {
            const tags = tagsForDest("politica");
            expect(tags.length).toBeGreaterThan(0);
            // First tags should be those that apply to politica
            const primaryTags = tags.filter((t) =>
                t.sections === "all" || t.sections.includes("politica")
            );
            expect(primaryTags.length).toBeGreaterThan(0);
            // Check specific politica tags exist
            const propuesta = tags.find((t) => t.id === "propuesta");
            expect(propuesta).toBeDefined();
            expect(propuesta?.sections).toContain("politica");
        });

        it("returns tags for educacion with relevant tags first", () => {
            const tags = tagsForDest("educacion");
            const curso = tags.find((t) => t.id === "curso");
            expect(curso).toBeDefined();
            expect(curso?.sections).toContain("educacion");
        });

        it("returns tags for cultura with relevant tags first", () => {
            const tags = tagsForDest("cultura");
            const obra = tags.find((t) => t.id === "obra");
            expect(obra).toBeDefined();
            expect(obra?.sections).toContain("cultura");
        });

        it("returns tags for biblioteca with relevant tags first", () => {
            const tags = tagsForDest("biblioteca");
            const archivo = tags.find((t) => t.id === "archivo");
            expect(archivo).toBeDefined();
            // archivo has sections: "all" so it applies to all destinations
            expect(archivo?.sections).toBe("all");
        });

        it("includes 'all' section tags for every destination", () => {
            const areas: CreationDest[] = ["politica", "educacion", "cultura", "biblioteca"];
            areas.forEach((area) => {
                const tags = tagsForDest(area);
                const general = tags.find((t) => t.id === "general");
                expect(general).toBeDefined();
                expect(general?.sections).toBe("all");
            });
        });
    });

    describe("area-specific tag suggestions", () => {
        it("politica suggests propuesta, votacion, debate, iniciativa", () => {
            const tags = tagsForDest("politica");
            const politicaTags = tags.filter(
                (t) => t.sections === "all" || t.sections.includes("politica")
            );
            const ids = politicaTags.map((t) => t.id);
            expect(ids).toContain("propuesta");
            expect(ids).toContain("votacion");
            expect(ids).toContain("debate");
            expect(ids).toContain("iniciativa");
        });

        it("educacion suggests curso, guia, recurso, tutoria", () => {
            const tags = tagsForDest("educacion");
            const educacionTags = tags.filter(
                (t) => t.sections === "all" || t.sections.includes("educacion")
            );
            const ids = educacionTags.map((t) => t.id);
            expect(ids).toContain("curso");
            expect(ids).toContain("guia");
            expect(ids).toContain("recurso");
            expect(ids).toContain("tutoria");
        });

        it("cultura suggests obra, evento, convocatoria", () => {
            const tags = tagsForDest("cultura");
            const culturaTags = tags.filter(
                (t) => t.sections === "all" || t.sections.includes("cultura")
            );
            const ids = culturaTags.map((t) => t.id);
            expect(ids).toContain("obra");
            expect(ids).toContain("evento");
            expect(ids).toContain("convocatoria");
            // multiverso is a specialized type (TIPOS_POR_DEST), not a publication tag
        });
    });
});