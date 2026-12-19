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
    EntityEditorDialog: ({ open, defaultType }: { open: boolean, defaultType: string }) => {
        return React.createElement("div", {
            "data-testid": "entity-editor-dialog",
            "data-open": open ? "true" : "false",
            "data-type": defaultType
        }, "Dialog");
    },
}));

describe("GlobalEntityCreator", () => {
    it("should open when createEntity=proyecto is present", () => {
        (useSearchParams as any).mockReturnValue({
            get: (key: string) => (key === "createEntity" ? "proyecto" : null),
        });

        render(React.createElement(GlobalEntityCreator));
        const dialog = screen.getByTestId("entity-editor-dialog");
        expect(dialog.getAttribute("data-open")).toBe("true");
        expect(dialog.getAttribute("data-type")).toBe("proyecto");
    });
});
