import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import type { PrefsChatsGenesis } from "@/lib/chats-genesis/tipos";
import { AppearanceProvider } from "@/context/appearance-context";

import { clienteFalso, feedDeEjemplo, ponerAncho, respuestaFeed } from "./ayudas";

const acceso = vi.hoisted(() => ({ valor: null as { miembro: boolean; dueno: boolean } | null }));
const prefsGuardadas = vi.hoisted(() => ({ lista: [] as unknown[], leer: null as unknown, falla: false }));

vi.mock("@/lib/metagenesis/accesos", () => ({ miAccesoMetaGenesis: vi.fn(async () => acceso.valor) }));
vi.mock("@/lib/genesis/entidades", () => ({
    misEntidades: vi.fn(async () => ({ ok: true, lista: [{ tipo: "grupo", id: "g1", slug: "huerto", nombre: "Huerto común", rol: "gestión", rango: 3, dueña: false }] })),
}));
vi.mock("@/lib/chats-genesis/vinculos", async (original) => {
    const real = await original<typeof import("@/lib/chats-genesis/vinculos")>();
    return {
        ...real,
        leerCopiaLocalChatsGenesis: () => ({ v: 1, vinculos: [], conexiones: {} }),
        leerPrefsChatsGenesis: vi.fn(async () => prefsGuardadas.leer ?? { v: 1, vinculos: [], conexiones: {} }),
        guardarPrefsChatsGenesis: vi.fn(async (p: unknown) => {
            if (prefsGuardadas.falla) throw new Error("No se guardaron los chats de Genesis en tu cuenta");
            prefsGuardadas.lista.push(p);
        }),
    };
});

vi.mock("@/lib/chats-genesis/firma-aparato", async (original) => {
    const real = await original<typeof import("@/lib/chats-genesis/firma-aparato")>();
    const { APARATO_COMPLETO: a } = await import("./ayudas");
    return { ...real, aparatoLocal: vi.fn(async () => a) };
});
vi.mock("@/lib/chats-genesis/emparejar", async (original) => {
    const real = await original<typeof import("@/lib/chats-genesis/emparejar")>();
    const { APARATO_COMPLETO: a } = await import("./ayudas");
    return { ...real, consultarEmparejamiento: vi.fn(async () => a), crearClienteAparatos: vi.fn(() => ({ solicitar: vi.fn(), estado: vi.fn(async () => null) })) };
});

vi.mock("@/components/chats-genesis/reserva-flotantes", () => ({
    useReservaFlotantes: vi.fn(() => 0),
}));

vi.mock("@/components/aurora/chat-attach-button", () => ({
    ChatAttachButton: () => null,
    PendingAttachmentChips: () => null,
    MessageAttachmentChips: () => null,
}));

vi.mock("@/components/aurora/chat-voice-buttons", () => ({
    ChatVoiceButtons: () => null,
}));

vi.mock("@/components/aurora/message-action-bar", () => ({
    MessageActionBar: () => null,
}));

vi.mock("@/components/aurora/message-renderer", () => ({
    MessageRenderer: ({ text }: { text: string }) => <div>{text}</div>,
}));

vi.mock("@/components/aurora/process-line", () => ({
    ProcessLine: () => null,
}));

vi.mock("@/components/astraura/valorar-respuesta", () => ({
    ValorarRespuesta: () => null,
}));

vi.mock("@/components/aurora/config-change-notice", () => ({
    ConfigChangeNotice: ({ text }: { text: string }) => <div>{text}</div>,
    isConfigChangeMessage: () => false,
}));

vi.mock("@/lib/aurora/conversations", () => ({
    useAiConversations: () => ({ conversations: [], activeId: null, create: vi.fn(), remove: vi.fn() }),
    useAiMessages: () => [],
    setActiveChatLogEnabled: vi.fn(),
}));

vi.mock("@/lib/aurora/personalities", () => ({
    listPersonalityProfiles: () => [],
    registerActiveAuroraChat: vi.fn(),
}));

import { PestanaGenesis } from "../pestana-genesis";
import { TEXTO_SIN_META, NOMBRE_GRUPO, ID_DIRECCION } from "../lista-chats-genesis";

async function montar(opciones: { ancho: number; acceso: { miembro: boolean; dueno: boolean } | null; registros?: ReturnType<typeof feedDeEjemplo> } = { ancho: 1440, acceso: { miembro: true, dueno: true } }) {
    ponerAncho(opciones.ancho);
    acceso.valor = opciones.acceso;
    prefsGuardadas.lista = [];
    prefsGuardadas.leer = null;
    const registros = opciones.registros ?? feedDeEjemplo();
    const falso = clienteFalso({ feeds: { direccion: respuestaFeed(registros, 20) } });
    const clienteCanon = { leer: vi.fn(async () => ({ ok: true as const, catalogo: null })) };
    render(<AppearanceProvider><PestanaGenesis cliente={falso.cliente} clienteCanon={clienteCanon} /></AppearanceProvider>);
    await act(async () => { await Promise.resolve(); });
    return { ...falso, registros };
}

describe("PestanaGenesis · opciones GEN1217A", () => {
    afterEach(() => {
        cleanup();
        window.localStorage.clear();
        vi.useRealTimers();
    });

    it("cuenta normal (sin acceso a MetaGenesis) ve solo Genesis y PoliGenesis", async () => {
        await montar({ ancho: 1440, acceso: { miembro: false, dueno: false } });

        // No debe aparecer el grupo MetaGenesis
        expect(screen.queryByRole("group", { name: NOMBRE_GRUPO.metagenesis })).toBeNull();
        expect(screen.queryByText(TEXTO_SIN_META)).toBeInTheDocument();

        // Debe aparecer Genesis (mi cuenta)
        const grupoGenesis = await screen.findByRole("group", { name: NOMBRE_GRUPO.genesis });
        expect(within(grupoGenesis).getByText("Agente de Mi Genesis")).toBeInTheDocument();

        // Debe aparecer PoliGenesis
        const grupoPoli = await screen.findByRole("group", { name: NOMBRE_GRUPO.poligenesis });
        expect(within(grupoPoli).getByText("Huerto común")).toBeInTheDocument();
    });

    it("cuenta de desarrollo (con acceso a MetaGenesis) ve las tres opciones: Genesis, PoliGenesis y MetaGenesis", async () => {
        await montar({ ancho: 1440, acceso: { miembro: true, dueno: false } });

        // Debe aparecer MetaGenesis
        const grupoMeta = await screen.findByRole("group", { name: NOMBRE_GRUPO.metagenesis });
        expect(within(grupoMeta).getByText("GENESIS · StarSeed OS")).toBeInTheDocument();
        expect(within(grupoMeta).getByText("Avisos de los directores")).toBeInTheDocument();

        // Debe aparecer Genesis (mi cuenta)
        const grupoGenesis = await screen.findByRole("group", { name: NOMBRE_GRUPO.genesis });
        expect(within(grupoGenesis).getByText("Agente de Mi Genesis")).toBeInTheDocument();

        // Debe aparecer PoliGenesis
        const grupoPoli = await screen.findByRole("group", { name: NOMBRE_GRUPO.poligenesis });
        expect(within(grupoPoli).getByText("Huerto común")).toBeInTheDocument();
    });

    it("dueño de MetaGenesis ve los tres puentes además de Dirección", async () => {
        await montar({ ancho: 1440, acceso: { miembro: true, dueno: true } });

        const grupoMeta = await screen.findByRole("group", { name: NOMBRE_GRUPO.metagenesis });
        expect(within(grupoMeta).getByText("GENESIS · StarSeed OS")).toBeInTheDocument();
        expect(within(grupoMeta).getByText("Hermes y avisos")).toBeInTheDocument();
        expect(within(grupoMeta).getByText("Peticiones y encargos")).toBeInTheDocument();
        expect(within(grupoMeta).getByText("Avisos de los directores")).toBeInTheDocument();
        expect(within(grupoMeta).getByText("Puentes de Telegram")).toBeInTheDocument();
    });

    it("GEN1220A · una cuenta de desarrollo abre en «Agente de Mi Genesis», no en la Dirección de MetaGenesis", async () => {
        await montar({ ancho: 1440, acceso: { miembro: true, dueno: true } });
        const grupoGenesis = await screen.findByRole("group", { name: NOMBRE_GRUPO.genesis });
        const agente = within(grupoGenesis).getByText("Agente de Mi Genesis").closest("[aria-current]");
        expect(agente).not.toBeNull();
        expect(agente).toHaveAttribute("aria-current", "true");
        expect(screen.queryByRole("tablist", { name: "Vistas de dirección" })).toBeNull();
    });

    it("GEN1220A · un chat de MetaGenesis que la persona eligió se sigue recordando", async () => {
        window.localStorage.setItem("starseed.genesis.chats.seleccion.v1", ID_DIRECCION);
        await montar({ ancho: 1440, acceso: { miembro: true, dueno: true } });
        await waitFor(() => expect(screen.getByRole("tablist", { name: "Vistas de dirección" })).toBeInTheDocument());
    });

    const opciones = () => within(screen.getByRole("navigation", { name: "Opciones de Genesis" })).getAllByRole("link");

    it.each([360, 1440])("a %i px, una cuenta normal ve las entradas Genesis y PoliGenesis con para qué sirven, sin MetaGenesis", async (ancho) => {
        await montar({ ancho, acceso: { miembro: false, dueno: false } });
        expect(opciones().map((a) => a.getAttribute("href"))).toEqual(["/genesis?nivel=mi", "/genesis?nivel=poli"]);
        expect(opciones()[0]).toHaveTextContent(/^Genesis Tu cuenta/);
        expect(opciones()[1]).toHaveTextContent(/^PoliGenesis Los grupos y páginas/);
    });

    it("sin poder comprobar el acceso tampoco se ofrece la entrada MetaGenesis", async () => {
        await montar({ ancho: 1440, acceso: null });
        expect(opciones()).toHaveLength(2);
    });

    it("una cuenta de desarrollo ve además MetaGenesis, que se abre en una ventana nueva", async () => {
        const abrir = vi.spyOn(window, "open").mockReturnValue({ opener: null } as unknown as Window);
        try {
            await montar({ ancho: 1440, acceso: { miembro: true, dueno: false } });
            await waitFor(() => expect(opciones()).toHaveLength(3));
            const meta = opciones()[2];
            expect(meta).toHaveAttribute("href", "/metagenesis");
            expect(meta).toHaveTextContent(/^MetaGenesis El código del OS/);
            fireEvent.click(meta);
            expect(abrir).toHaveBeenCalledTimes(1);
            expect(String(abrir.mock.calls[0][0])).toMatch(/\/metagenesis$/);
            expect(String(abrir.mock.calls[0][2])).toContain("popup=yes");
        } finally {
            abrir.mockRestore();
        }
    });
});
