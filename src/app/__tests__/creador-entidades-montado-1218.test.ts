/** @vitest-environment jsdom */
import { describe, it, expect, vi } from "vitest";
import React from "react";
import { render, screen } from "@testing-library/react";
import { GlobalEntityCreator } from "../../components/layout/global-entity-creator";
import { useSearchParams } from "next/navigation";

vi.mock("next/navigation", () => ({
    useSearchParams: vi.fn(),
    useRouter: () => ({ push: vi.fn() }),
    usePathname: () => "/test-path",
}));

vi.mock("@/components/social/entity-editor-dialog", () => ({
    EntityEditorDialog: ({ open, defaultType, initialKind }: { open: boolean; defaultType: string; initialKind?: string }) => {
        return React.createElement("div", {
            "data-testid": "entity-editor-dialog",
            "data-open": open ? "true" : "false",
            "data-type": defaultType,
            "data-kind": initialKind || "",
        }, "Dialog");
    },
}));

describe("GlobalEntityCreator", () => {
    const testCases = [
        { param: "proyecto", expectedType: "page", expectedKind: "proyecto" },
        { param: "grupo", expectedType: "group", expectedKind: "colectivo" },
        { param: "pagina", expectedType: "page", expectedKind: "pagina" },
        { param: "partido", expectedType: "page", expectedKind: "pagina" },
        { param: "entidad-federativa", expectedType: "page", expectedKind: "comunidad" },
        { param: "asamblea", expectedType: "group", expectedKind: "asamblea" },
        { param: "comunidad", expectedType: "page", expectedKind: "comunidad" },
        { param: "evento", expectedType: "event", expectedKind: "encuentro" },
        // Compatibilidad con valores en inglés
        { param: "page", expectedType: "page", expectedKind: "pagina" },
        { param: "group", expectedType: "group", expectedKind: "colectivo" },
        { param: "event", expectedType: "event", expectedKind: "encuentro" },
    ];

    for (const tc of testCases) {
        it(`should open with type=${tc.expectedType} kind=${tc.expectedKind} when createEntity=${tc.param}`, () => {
            (useSearchParams as any).mockReturnValue({
                get: (key: string) => (key === "createEntity" ? tc.param : null),
            });

            render(React.createElement(GlobalEntityCreator));
            const dialog = screen.getByTestId("entity-editor-dialog");
            expect(dialog.getAttribute("data-open")).toBe("true");
            expect(dialog.getAttribute("data-type")).toBe(tc.expectedType);
            expect(dialog.getAttribute("data-kind")).toBe(tc.expectedKind);
        });
    }

    it("should not open when createEntity is absent", () => {
        (useSearchParams as any).mockReturnValue({
            get: (key: string) => null,
        });

        render(React.createElement(GlobalEntityCreator));
        const dialog = screen.getByTestId("entity-editor-dialog");
        expect(dialog.getAttribute("data-open")).toBe("false");
    });

    it("should not open when createEntity has unknown value", () => {
        (useSearchParams as any).mockReturnValue({
            get: (key: string) => (key === "createEntity" ? "unknown" : null),
        });

        render(React.createElement(GlobalEntityCreator));
        const dialog = screen.getByTestId("entity-editor-dialog");
        expect(dialog.getAttribute("data-open")).toBe("false");
    });
});