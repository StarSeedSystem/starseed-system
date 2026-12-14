import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { ArchivosCanal } from "@/components/mando/archivos-canal";

const SHA = "b".repeat(40);

function simular(extra?: (url: URL) => Response | undefined) {
    const llamadas: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL) => {
        const url = new URL(String(entrada), "http://localhost");
        llamadas.push(url.search);
        const propia = extra?.(url);
        if (propia) return propia;
        const ruta = url.searchParams.get("ruta") ?? "";
        const ver = url.searchParams.get("ver");
        const medios = [{ id: "mac", nombre: "Esta Mac" }, { id: "github", nombre: "GitHub", enlace: `https://github.com/StarSeedSystem/starseed-system/tree/main/${ruta}` }];
        if (ver === "lista" && ruta === "memory") {
            return Response.json({ ok: true, ver: "lista", ruta, truncado: false, medios, entradas: [
                { nombre: "diseno", ruta: "memory/diseno", tipo: "carpeta" },
                { nombre: "state.md", ruta: "memory/state.md", tipo: "archivo", clase: "texto", tamano: 20 },
            ] });
        }
        if (ver === "lista" && ruta === "memory/diseno") {
            return Response.json({ ok: true, ver: "lista", ruta, truncado: false, medios, entradas: [] });
        }
        if (ver === "archivo") {
            return Response.json({ ok: true, ver: "archivo", ruta, nombre: "state.md", clase: "texto", tamano: 20, binario: false, recortado: false, texto: "# Estado\nsegunda línea", medios });
        }
        if (ver === "historial") {
            return Response.json({ ok: true, ver: "historial", ruta, versiones: [{ sha: SHA, corto: "bbbbbbb", autor: "Maggasukha", fecha: "2026-12-12T10:00:00Z", asunto: "Actualiza el estado", enlace: `https://github.com/StarSeedSystem/starseed-system/commit/${SHA}` }] });
        }
        return Response.json({ ok: false, error: "Esa ruta no está disponible en este canal." }, { status: 403 });
    }));
    return llamadas;
}

describe("ArchivosCanal", () => {
    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
    });

    it("está plegado por defecto y no pide nada hasta abrirlo", () => {
        const llamadas = simular();
        render(<ArchivosCanal canal="principal" onPedirCambio={() => {}} />);
        expect(screen.getByRole("button", { name: /Carpetas y archivos del canal/ })).toHaveAttribute("aria-expanded", "false");
        expect(llamadas).toHaveLength(0);
    });

    it("navega por carpetas con migas y vuelve", async () => {
        simular();
        render(<ArchivosCanal canal="principal" onPedirCambio={() => {}} />);
        fireEvent.click(screen.getByRole("button", { name: /Carpetas y archivos del canal/ }));
        fireEvent.click(await screen.findByRole("button", { name: /diseno/ }));
        expect(await screen.findByText("Esta carpeta está vacía.")).toBeInTheDocument();
        const migas = screen.getByRole("navigation", { name: "Dónde estás" });
        expect(migas).toHaveTextContent("diseno");
        fireEvent.click(screen.getAllByRole("button", { name: "Memorias" }).find((b) => migas.contains(b))!);
        expect(await screen.findByRole("button", { name: /state\.md/ })).toBeInTheDocument();
    });

    it("abre un archivo con números de línea, dónde está y versiones, y «Pedir un cambio» rellena el cuadro", async () => {
        simular();
        const pedir = vi.fn();
        render(<ArchivosCanal canal="principal" onPedirCambio={pedir} />);
        fireEvent.click(screen.getByRole("button", { name: /Carpetas y archivos del canal/ }));
        fireEvent.click(await screen.findByRole("button", { name: /state\.md/ }));

        const texto = await screen.findByTestId("archivo-texto");
        expect(texto).toHaveTextContent("# Estado");
        expect(texto).toHaveTextContent("segunda línea");
        expect(texto.querySelector("code[aria-hidden]")).toHaveTextContent(/1\s*2/);

        expect(await screen.findByRole("link", { name: /GitHub/ })).toHaveAttribute("href", expect.stringContaining("github.com/StarSeedSystem"));
        const version = await screen.findByRole("link", { name: "Actualiza el estado" });
        expect(version).toHaveAttribute("href", `https://github.com/StarSeedSystem/starseed-system/commit/${SHA}`);

        expect(screen.queryByRole("link", { name: "Abrir en la Biblioteca" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Pedir un cambio a un agente" }));
        expect(pedir).toHaveBeenCalledWith("Cambia `memory/state.md`: ");
    });

    it("en la capa de producción ofrece abrir en la Biblioteca", async () => {
        simular((url) => url.searchParams.get("ver") === "lista"
            ? Response.json({ ok: true, ver: "lista", ruta: "produccion-starseed", truncado: false, medios: [{ id: "biblioteca", nombre: "Biblioteca de StarSeed", enlace: "/library?area=biblioteca&capa=produccion-starseed" }], entradas: [] })
            : undefined);
        render(<ArchivosCanal canal="audiovisual" onPedirCambio={() => {}} />);
        fireEvent.click(screen.getByRole("button", { name: /Carpetas y archivos del canal/ }));
        expect(await screen.findByRole("link", { name: "Abrir en la Biblioteca" })).toHaveAttribute("href", "/library?area=biblioteca&capa=produccion-starseed");
    });

    it("cada canal ofrece sus carpetas como pestañas", () => {
        simular();
        render(<ArchivosCanal canal="contactos" onPedirCambio={() => {}} />);
        fireEvent.click(screen.getByRole("button", { name: /Carpetas y archivos del canal/ }));
        // Las secciones del espacio (Archivos · Árbol…) tienen su propia barra: aquí se miran solo las carpetas del canal.
        expect(within(screen.getByRole("tablist", { name: "Carpetas del canal" })).getAllByRole("tab").map((t) => t.textContent)).toEqual([
            "Código del alcance", "Contratos del canal", "Agente de difusión", "Libreta de contactos",
        ]);
    });

    it("muestra el error en llano", async () => {
        simular(() => Response.json({ ok: false, error: "Esa ruta no está disponible en este canal." }, { status: 403 }));
        render(<ArchivosCanal canal="principal" onPedirCambio={() => {}} />);
        fireEvent.click(screen.getByRole("button", { name: /Carpetas y archivos del canal/ }));
        await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Esa ruta no está disponible en este canal."));
    });
});

describe("ArchivosCanal dentro del panel del canal", () => {
    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
    });

    it("«Pedir un cambio a un agente» rellena el cuadro de mensaje del canal sin enviar nada", async () => {
        const enviados: string[] = [];
        const memoriasMock = {
            canal: "audiovisual",
            entradas: [
                { nivel: "memoria", archivos: [{ ruta: "memory/diseno/reglas.md", titulo: "Reglas", tamano: 5, actualizado: "2026-12-12T12:00:00Z", resumen: "", vinculos: [], etiquetas: [] }], total: 1, tamanoTotal: 5 },
            ],
            archivos: [],
            totalArchivos: 1,
            tamanoTotal: 5,
        };
        vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
            const url = new URL(String(entrada), "http://localhost");
            if (init?.method === "POST") enviados.push(url.pathname);
            if (url.pathname === "/api/mando/canales/archivos") {
                const ver = url.searchParams.get("ver");
                const ruta = url.searchParams.get("ruta") ?? "";
                if (ver === "lista") return Response.json({ ok: true, ver, ruta, truncado: false, medios: [], entradas: [{ nombre: "reglas.md", ruta: "memory/diseno/reglas.md", tipo: "archivo", clase: "texto", tamano: 5 }] });
                if (ver === "archivo") return Response.json({ ok: true, ver, ruta, nombre: "reglas.md", clase: "texto", binario: false, texto: "reglas", medios: [] });
                return Response.json({ ok: true, ver, ruta, versiones: [] });
            }
            if (url.pathname === "/api/mando/memorias-canal") {
                return Response.json(memoriasMock);
            }
            return Response.json({
                generadoEn: "2026-12-12T12:00:00Z", canal: "audiovisual",
                perfil: { id: "audiovisual", nombre: "Audiovisual y diseño", tono: "violet", descripcion: "", herramientas: [], reglasClave: [], accionesRapidas: [] },
                vinculo: { sincronizado: true, telegramBot: "@bot", hermesSesion: null, hermesTitulo: "", astrauraPuente: "", gatewayEstado: "", telegramGateway: "" },
                mensajes: [],
            });
        }));
        const { PanelChatEspecializado } = await import("@/components/mando/panel-chat-especializado");
        render(<PanelChatEspecializado canal="audiovisual" modo="integrado" />);
        fireEvent.click(await screen.findByRole("button", { name: /Carpetas y archivos del canal/ }));
        fireEvent.click(await screen.findByRole("tab", { name: "Memorias" }));
        fireEvent.click(await screen.findByRole("button", { name: /memoria · memory/ }));
        // «Reglas» también es el título de la fila de la sección de memorias del
        // panel (SeccionMemoriasCanal): hay que acotar al elemento de memoria.
        const memoriaItem = screen.getByText("Reglas", { selector: "[data-testid='memoria-elemento'] p" }).closest("[data-testid=memoria-elemento]") as HTMLElement;
        within(memoriaItem).getByRole("button", { name: /Pedir un cambio/ }).click();
        const cuadro = await screen.findByLabelText(/Mensaje para/) as HTMLTextAreaElement;
        await waitFor(() => expect(cuadro.value).toBe("Actualiza la memoria `memory/diseno/reglas.md`: "));
        expect(cuadro).toHaveFocus();
        expect(enviados).toEqual([]);
    });
});
