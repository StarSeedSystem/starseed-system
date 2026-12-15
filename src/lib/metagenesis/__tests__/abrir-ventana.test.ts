// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    _navegacion,
    abrirMetaGenesis,
    alClicMetaGenesis,
    conAvisoVentana,
    esRutaMetaGenesis,
    esVentanaPropiaMetaGenesis,
    irOAbrirMetaGenesis,
} from "../abrir-ventana";

type G = { __TAURI__?: unknown; __TAURI_INTERNALS__?: unknown };
const g = globalThis as unknown as G;

beforeEach(() => { delete g.__TAURI__; delete g.__TAURI_INTERNALS__; });
afterEach(() => { delete g.__TAURI__; delete g.__TAURI_INTERNALS__; vi.restoreAllMocks(); vi.useRealTimers(); });

describe("esRutaMetaGenesis", () => {
    it("reconoce la consola y deja fuera los niveles personales", () => {
        for (const r of ["/metagenesis", "/metagenesis?canal=a", "/genesis", "/genesis?pestana=voces", "/genesis?nivel=meta", "/genesis#bots"]) expect(esRutaMetaGenesis(r), r).toBe(true);
        for (const r of ["/genesis?nivel=mi", "/genesis?nivel=poli", "/poligenesis", "/agent?tab=x", "", "/mando"]) expect(esRutaMetaGenesis(r), r).toBe(false);
    });
});

describe("conAvisoVentana", () => {
    it("añade ventana=nueva sin duplicar y respeta la query y el ancla", () => {
        expect(conAvisoVentana("http://x/genesis")).toBe("http://x/genesis?ventana=nueva");
        expect(conAvisoVentana("http://x/genesis?a=1#b")).toBe("http://x/genesis?a=1&ventana=nueva#b");
        expect(conAvisoVentana("http://x/genesis?ventana=nueva")).toBe("http://x/genesis?ventana=nueva");
    });
});

describe("abrirMetaGenesis · navegador", () => {
    it("abre una ventana (popup) con nombre único y corta el opener", async () => {
        const ventana = { opener: {} };
        const abrir = vi.spyOn(window, "open").mockReturnValue(ventana as unknown as Window);
        expect(await abrirMetaGenesis("/metagenesis?canal=a")).toBe("ventana");
        const [url, nombre, caract] = abrir.mock.calls[0];
        expect(String(url)).toContain("/metagenesis?canal=a");
        expect(String(nombre)).toMatch(/^metagenesis-/);
        expect(String(caract)).toContain("popup=yes");
        expect(String(caract)).not.toContain("noopener");
        expect(ventana.opener).toBeNull();
    });

    it("si el bloqueador la impide, abre una pestaña nueva y nunca navega la actual", async () => {
        const abrir = vi.spyOn(window, "open").mockReturnValueOnce(null).mockReturnValueOnce({ opener: {} } as unknown as Window);
        expect(await abrirMetaGenesis()).toBe("pestana");
        expect(abrir).toHaveBeenCalledTimes(2);
        expect(abrir.mock.calls[1][1]).toBe("_blank");
    });

    it("si el navegador bloquea ventana y pestaña, abre en la misma ventana (MetaGenesis siempre abre)", async () => {
        vi.spyOn(window, "open").mockReturnValue(null);
        const ir = vi.spyOn(_navegacion, "ir").mockImplementation(() => {});
        expect(await abrirMetaGenesis("/metagenesis")).toBe("misma");
        expect(String(ir.mock.calls[0][0])).toContain("/metagenesis");
    });

    it("cada apertura usa un nombre distinto", async () => {
        const abrir = vi.spyOn(window, "open").mockReturnValue({} as Window);
        await abrirMetaGenesis(); await abrirMetaGenesis();
        expect(abrir.mock.calls[0][1]).not.toBe(abrir.mock.calls[1][1]);
    });
});

describe("abrirMetaGenesis · app nativa", () => {
    function tauri(evento: "tauri://created" | "tauri://error" | null) {
        const creadas: Array<{ etiqueta: string; op: Record<string, unknown> }> = [];
        class Ventana {
            constructor(etiqueta: string, op: Record<string, unknown>) { creadas.push({ etiqueta, op }); }
            once(ev: string, cb: (e: unknown) => void) { if (ev === evento) queueMicrotask(() => cb({})); return Promise.resolve(); }
        }
        g.__TAURI__ = { webviewWindow: { WebviewWindow: Ventana } };
        return creadas;
    }

    it("crea una ventana de la app y no usa window.open", async () => {
        const creadas = tauri("tauri://created");
        const abrir = vi.spyOn(window, "open");
        expect(await abrirMetaGenesis("/metagenesis")).toBe("app");
        expect(creadas[0].etiqueta).toMatch(/^metagenesis-/);
        expect(String(creadas[0].op.url)).toContain("/metagenesis");
        expect(abrir).not.toHaveBeenCalled();
    });

    it("si la app no puede crearla (app instalada sin el permiso), abre en la misma ventana y nunca usa window.open", async () => {
        tauri("tauri://error");
        const abrir = vi.spyOn(window, "open").mockReturnValue({} as Window);
        const ir = vi.spyOn(_navegacion, "ir").mockImplementation(() => {});
        expect(await abrirMetaGenesis("/metagenesis?canal=a")).toBe("misma");
        expect(abrir).not.toHaveBeenCalled();
        expect(String(ir.mock.calls[0][0])).toContain("/metagenesis?canal=a");
    });

    it("si no llega ningún evento, tras el tope abre en la misma ventana", async () => {
        vi.useFakeTimers();
        tauri(null);
        const abrir = vi.spyOn(window, "open").mockReturnValue({} as Window);
        const ir = vi.spyOn(_navegacion, "ir").mockImplementation(() => {});
        const p = abrirMetaGenesis();
        await vi.advanceTimersByTimeAsync(4100);
        expect(await p).toBe("misma");
        expect(abrir).not.toHaveBeenCalled();
        expect(ir).toHaveBeenCalledTimes(1);
    });

    it("app nativa sin la API de ventanas (solo __TAURI_INTERNALS__): misma ventana, sin window.open", async () => {
        g.__TAURI_INTERNALS__ = {};
        const abrir = vi.spyOn(window, "open").mockReturnValue({} as Window);
        const ir = vi.spyOn(_navegacion, "ir").mockImplementation(() => {});
        expect(await abrirMetaGenesis()).toBe("misma");
        expect(abrir).not.toHaveBeenCalled();
        expect(ir).toHaveBeenCalledTimes(1);
    });

    it("una ventana de la app con etiqueta metagenesis-* es ventana propia", () => {
        g.__TAURI__ = { window: { getCurrentWindow: () => ({ label: "metagenesis-abc" }) } };
        expect(esVentanaPropiaMetaGenesis()).toBe(true);
        g.__TAURI__ = { window: { getCurrentWindow: () => ({ label: "main" }) } };
        expect(esVentanaPropiaMetaGenesis()).toBe(false);
    });
});

describe("alClicMetaGenesis / irOAbrirMetaGenesis", () => {
    it("clic normal en un enlace de MetaGenesis: evita la navegación y abre ventana", () => {
        const abrir = vi.spyOn(window, "open").mockReturnValue({} as Window);
        const preventDefault = vi.fn();
        alClicMetaGenesis({ preventDefault, button: 0 }, "/genesis?pestana=voces");
        expect(preventDefault).toHaveBeenCalled();
        expect(abrir).toHaveBeenCalled();
    });

    it("clic con Ctrl, central o a una ruta ajena: no hace nada", () => {
        const abrir = vi.spyOn(window, "open").mockReturnValue({} as Window);
        const preventDefault = vi.fn();
        alClicMetaGenesis({ preventDefault, ctrlKey: true }, "/metagenesis");
        alClicMetaGenesis({ preventDefault, button: 1 }, "/metagenesis");
        alClicMetaGenesis({ preventDefault }, "/agent");
        alClicMetaGenesis({ preventDefault }, "/genesis?nivel=mi");
        expect(preventDefault).not.toHaveBeenCalled();
        expect(abrir).not.toHaveBeenCalled();
    });

    it("irOAbrir: MetaGenesis abre ventana; lo demás navega por el router", () => {
        const abrir = vi.spyOn(window, "open").mockReturnValue({} as Window);
        const navegar = vi.fn();
        irOAbrirMetaGenesis("/metagenesis", navegar);
        expect(abrir).toHaveBeenCalledTimes(1);
        expect(navegar).not.toHaveBeenCalled();
        irOAbrirMetaGenesis("/escritorios", navegar);
        expect(navegar).toHaveBeenCalledWith("/escritorios");
        expect(abrir).toHaveBeenCalledTimes(1);
    });
});
