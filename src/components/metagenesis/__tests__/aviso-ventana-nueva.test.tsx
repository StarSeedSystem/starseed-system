import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { AvisoVentanaNueva, rutaSinAviso } from "../aviso-ventana-nueva";
import { Enlace } from "@/components/chats-genesis/poligenesis-panel";

afterEach(() => { cleanup(); window.name = ""; window.history.replaceState(null, "", "/"); vi.restoreAllMocks(); });

describe("AvisoVentanaNueva", () => {
    it("sin el parámetro no sale", () => {
        window.history.replaceState(null, "", "/metagenesis");
        render(<AvisoVentanaNueva />);
        expect(screen.queryByTestId("aviso-ventana-nueva")).toBeNull();
    });

    it("con ventana=nueva sale y el botón abre una ventana sin el parámetro", async () => {
        window.history.replaceState(null, "", "/metagenesis?canal=a&ventana=nueva");
        const abrir = vi.spyOn(window, "open").mockReturnValue({} as Window);
        render(<AvisoVentanaNueva />);
        fireEvent.click(await screen.findByRole("button", { name: "Abrir en ventana nueva" }));
        expect(String(abrir.mock.calls[0][0])).toContain("/metagenesis?canal=a");
        expect(String(abrir.mock.calls[0][0])).not.toContain("ventana=");
        await waitFor(() => expect(screen.queryByTestId("aviso-ventana-nueva")).toBeNull());
    });

    it("en una ventana propia (window.name metagenesis-…) no sale", () => {
        window.name = "metagenesis-abc";
        window.history.replaceState(null, "", "/metagenesis?ventana=nueva");
        render(<AvisoVentanaNueva />);
        expect(screen.queryByTestId("aviso-ventana-nueva")).toBeNull();
    });

    it("rutaSinAviso quita solo ventana", () => {
        expect(rutaSinAviso("http://x/genesis?pestana=a&ventana=nueva#z")).toBe("/genesis?pestana=a#z");
    });
});

describe("entrada migrada · Enlace de los chats de Genesis", () => {
    it("un enlace a MetaGenesis abre ventana nueva en vez de navegar", () => {
        const abrir = vi.spyOn(window, "open").mockReturnValue({} as Window);
        render(<Enlace href="/genesis?canal=audiovisual">Abrir</Enlace>);
        const a = screen.getByRole("link", { name: /Abrir/ });
        expect(a).toHaveAttribute("href", "/genesis?canal=audiovisual");
        fireEvent.click(a);
        expect(abrir).toHaveBeenCalledTimes(1);
    });

    it("un enlace que no es de MetaGenesis conserva su navegación", () => {
        const abrir = vi.spyOn(window, "open").mockReturnValue({} as Window);
        render(<Enlace href="/agent?tab=conexiones-chat">Otro</Enlace>);
        fireEvent.click(screen.getByRole("link", { name: /Otro/ }));
        expect(abrir).not.toHaveBeenCalled();
    });
});
