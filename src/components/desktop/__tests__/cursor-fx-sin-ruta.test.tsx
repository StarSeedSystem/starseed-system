// @vitest-environment jsdom
// El host del cursor no pide la ruta si no dibuja el cursor vivo: así monta también
// donde `next/navigation` llega incompleto (sin `usePathname`).
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { CursorFxHost } from "@/components/desktop/cursor-fx";

afterEach(cleanup);

describe("CursorFxHost sin cursor vivo", () => {
    it("monta la capa sin pedir la ruta", () => {
        const { container } = render(<CursorFxHost />);
        expect(container.querySelector("[data-cursor-fx-capa]")).not.toBeNull();
    });
});
