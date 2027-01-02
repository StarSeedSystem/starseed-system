import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const nav = vi.hoisted(() => ({ q: "", replace: vi.fn() }));
// La redirección no hace nada: así se comporta cuando se pierde mientras carga la página.
vi.mock("next/navigation", () => ({
    useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
    useSearchParams: () => new URLSearchParams(nav.q),
    usePathname: () => "/crear",
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/components/creacion/pestana-proyectos", () => ({ PestanaProyectos: () => <p>proyectos</p> }));

import { CreationCenter } from "@/components/creacion/centro-creacion";

const elegida = () => screen.getAllByRole("tab").find((t) => t.getAttribute("aria-selected") === "true")?.textContent;

describe("enlace directo /crear?h=…", () => {
    it("abre la pestaña aunque la redirección se pierda", () => {
        nav.q = "h=proyectos";
        render(<CreationCenter />);
        expect(elegida()).toBe("Proyectos");
        expect(nav.replace).toHaveBeenCalledWith("/crear?area=proyectos", { scroll: false });
    });
});
