// CUR1222A — El cursor StarSeed y su clic no aparecían en el sitio publicado: la página
// tenía un error de hidratación (React #418) y React vuelve a pintar desde cero; el host
// del cursor ya había tomado su turno en el render descartado y el bueno se quedaba sin
// capa. Aquí se provoca un desajuste de hidratación al lado del host y la capa debe estar.
import React from "react";
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CursorFxHost } from "@/components/desktop/cursor-fx";

let enServidor = true;
function Desajuste(): React.ReactElement {
    return <p>{enServidor ? "hora del servidor" : "hora del navegador"}</p>;
}
function Pagina(): React.ReactElement {
    return (
        <div>
            <Desajuste />
            <CursorFxHost />
        </div>
    );
}

describe("el host del cursor sobrevive a un error de hidratación", () => {
    beforeEach(() => {
        localStorage.setItem("starseed.cursorfx.v1", JSON.stringify({ cursor: "starseed-ojo", click: "parpadeo", v: 2 }));
        Object.defineProperty(window, "matchMedia", {
            configurable: true,
            value: (q: string) => ({ matches: q.includes("pointer: fine"), addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
        });
    });
    afterEach(() => {
        localStorage.removeItem("starseed.cursorfx.v1");
        document.body.innerHTML = "";
    });

    it("tras el desajuste se monta la capa del clic y el cursor vivo", async () => {
        enServidor = true;
        const contenedor = document.createElement("div");
        contenedor.innerHTML = renderToString(<Pagina />);
        document.body.appendChild(contenedor);
        enServidor = false;
        const errores: unknown[] = [];
        let raiz: ReturnType<typeof hydrateRoot> | undefined;
        await act(async () => {
            raiz = hydrateRoot(contenedor, <Pagina />, { onRecoverableError: (e) => errores.push(e) });
        });
        // El desajuste ocurrió de verdad (si no, la prueba no prueba nada).
        expect(errores.length).toBeGreaterThan(0);
        expect(contenedor.textContent).toContain("hora del navegador");
        expect(contenedor.querySelector("[data-cursor-fx-capa]")).not.toBeNull();
        expect(contenedor.querySelector("[data-cursor-starseed-vivo]")).not.toBeNull();
        await act(async () => raiz?.unmount());
    });

    it("al desmontar suelta el turno y otro host puede tomarlo", async () => {
        enServidor = false;
        for (let i = 0; i < 2; i++) {
            const c = document.createElement("div");
            document.body.appendChild(c);
            const { createRoot } = await import("react-dom/client");
            const r = createRoot(c);
            await act(async () => r.render(<CursorFxHost />));
            expect(c.querySelector("[data-cursor-fx-capa]")).not.toBeNull();
            await act(async () => r.unmount());
        }
    });
});
