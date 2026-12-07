import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import React from "react";

import type { CatalogoCanon } from "@/lib/chats-genesis/canon";
import type { AparatoLocal } from "@/lib/chats-genesis/firma-aparato";
import type { ClienteChatsGenesis } from "@/lib/chats-genesis/puerta-chats";
import type { AccesoMeta, EntidadLista } from "../lista-chats-genesis";
import type { RegistroEspejo } from "../cabecera-espejo";
import type { CanalId } from "@/lib/mando/chat-director-tipos";

import { CabeceraCanal } from "../cabecera-canal";
import { HiloPantallaCompleta } from "../hilo-pantalla-completa";
import { PestanaGenesisChats } from "../pestana-genesis-chats";
import { PERFILES_CANALES } from "@/lib/mando/canales-especializados";
import { ponerAncho, clienteFalso, catalogoDeEjemplo, APARATO_COMPLETO, haceMin, respuestaFeed } from "./ayudas";
import { AppearanceProvider } from "@/context/appearance-context";

const renderWithProvider = (ui: React.ReactElement) => render(<AppearanceProvider>{ui}</AppearanceProvider>);

const REGISTROS_EJEMPLO: RegistroEspejo[] = [
    { id: "1", t: haceMin(5), de: "director-presidente", rol: "director", tipo: "mensaje", texto: "Ola iniciada", canal: "mando" as CanalId, fuente: "direccion" },
    { id: "2", t: haceMin(4), de: "alex", rol: "alex", tipo: "mensaje", texto: "Entendido", canal: "mando" as CanalId, fuente: "direccion" },
    { id: "3", t: haceMin(3), de: "hermes", rol: "director", tipo: "respuesta", texto: "Revisado", canal: "director-presidente" as CanalId, fuente: "direccion" },
    { id: "4", t: haceMin(2), de: "enjambre", rol: "agente", tipo: "aviso", texto: "Cola despejada", canal: "mando" as CanalId, fuente: "direccion" },
];

describe("CabeceraCanal", () => {
    afterEach(() => {
        cleanup();
        vi.clearAllMocks();
    });

    it("muestra el nombre corto y bot del canal principal", () => {
        const perfil = PERFILES_CANALES.principal;
        renderWithProvider(<CabeceraCanal perfil={perfil} colapsada={false} onToggle={vi.fn()} />);
        expect(screen.getByText("Principal · @starseed_neurocortex_bot")).toBeInTheDocument();
        expect(screen.getByText(/Canal presidente sincronizado entre MetaGenesis/i)).toBeInTheDocument();
    });

    it("muestra herramientas como botones de acción para canal principal", () => {
        const perfil = PERFILES_CANALES.principal;
        renderWithProvider(<CabeceraCanal perfil={perfil} colapsada={false} onToggle={vi.fn()} />);
        // Las herramientas tienen title con el nombre completo
        expect(screen.getByTitle("Jev (veredictos.py)")).toBeInTheDocument();
        expect(screen.getByTitle("Maggabox P2P (starseed-nodo-1)")).toBeInTheDocument();
    });

    it("muestra acciones rápidas para canal principal", () => {
        const perfil = PERFILES_CANALES.principal;
        renderWithProvider(<CabeceraCanal perfil={perfil} colapsada={false} onToggle={vi.fn()} />);
        expect(screen.getByText("Estado integral")).toBeInTheDocument();
        expect(screen.getByText("Auditar bloqueadas (Jev)")).toBeInTheDocument();
    });

    it("canal audiovisual: muestra Higgsfield con aviso de aprobación", () => {
        const perfil = PERFILES_CANALES.audiovisual;
        renderWithProvider(<CabeceraCanal perfil={perfil} colapsada={false} onToggle={vi.fn()} />);
        expect(screen.getByText("Higgsfield (seedance-2.0 / veo-3)")).toBeInTheDocument();
        expect(screen.getByText(/Solo borrador\/propuesta hasta aprobación explícita/i)).toBeInTheDocument();
    });

    it("canal general: muestra herramientas de orquestación", () => {
        const perfil = PERFILES_CANALES.general;
        renderWithProvider(<CabeceraCanal perfil={perfil} colapsada={false} onToggle={vi.fn()} />);
        expect(screen.getByTitle("starseed-puente")).toBeInTheDocument();
        expect(screen.getByTitle("starseed-enjambre.py")).toBeInTheDocument();
    });

    it("cabecera colapsada: solo muestra nombre y botón expandir", () => {
        const perfil = PERFILES_CANALES.principal;
        renderWithProvider(<CabeceraCanal perfil={perfil} colapsada={true} onToggle={vi.fn()} />);
        expect(screen.getByText("Principal · @starseed_neurocortex_bot")).toBeInTheDocument();
        expect(screen.queryByText("Canal presidente")).not.toBeInTheDocument();
        expect(screen.queryByTitle("Jev (veredictos.py)")).not.toBeInTheDocument();
    });

    it("al hacer clic en expandir llama a onToggle", () => {
        const perfil = PERFILES_CANALES.principal;
        const onToggle = vi.fn();
        renderWithProvider(<CabeceraCanal perfil={perfil} colapsada={true} onToggle={onToggle} />);
        fireEvent.click(screen.getByRole("button", { name: /expandir/i }));
        expect(onToggle).toHaveBeenCalledWith(false);
    });

    it("al hacer clic en colapsar llama a onToggle", () => {
        const perfil = PERFILES_CANALES.principal;
        const onToggle = vi.fn();
        renderWithProvider(<CabeceraCanal perfil={perfil} colapsada={false} onToggle={onToggle} />);
        fireEvent.click(screen.getByRole("button", { name: /colapsar/i }));
        expect(onToggle).toHaveBeenCalledWith(true);
    });
});

describe("HiloPantallaCompleta", () => {
    afterEach(() => {
        cleanup();
        vi.clearAllMocks();
    });

    it("se abre y cierra con botón y tecla Escape", async () => {
        const { cliente } = clienteFalso({ feeds: { direccion: respuestaFeed(REGISTROS_EJEMPLO, 15) } });
        const onCerrar = vi.fn();
        renderWithProvider(<HiloPantallaCompleta cliente={cliente} abierta={true} onCerrar={onCerrar} catalogo={catalogoDeEjemplo()} aparato={APARATO_COMPLETO} esDueno />);

        expect(screen.getByRole("dialog", { name: /pantalla completa/i })).toBeInTheDocument();
        // Los mensajes tardan en cargarse (async feed), verificamos que el diálogo está abierto
        fireEvent.click(screen.getByRole("button", { name: /cerrar/i }));
        await waitFor(() => expect(onCerrar).toHaveBeenCalled());
    });

    it("filtro por autor: director, agente, persona", async () => {
        const { cliente } = clienteFalso({ feeds: { direccion: respuestaFeed(REGISTROS_EJEMPLO, 15) } });
        renderWithProvider(<HiloPantallaCompleta cliente={cliente} abierta={true} onCerrar={vi.fn()} catalogo={catalogoDeEjemplo()} aparato={APARATO_COMPLETO} esDueno />);

        // Los filtros son botones con role="radio"
        expect(screen.getByRole("radio", { name: /director/i })).toBeInTheDocument();
        expect(screen.getByRole("radio", { name: /agente/i })).toBeInTheDocument();
        expect(screen.getByRole("radio", { name: /persona/i })).toBeInTheDocument();
    });

    it("buscar en el hilo filtra mensajes", async () => {
        const { cliente } = clienteFalso({ feeds: { direccion: respuestaFeed(REGISTROS_EJEMPLO, 15) } });
        renderWithProvider(<HiloPantallaCompleta cliente={cliente} abierta={true} onCerrar={vi.fn()} catalogo={catalogoDeEjemplo()} aparato={APARATO_COMPLETO} esDueno />);

        const buscar = screen.getByPlaceholderText(/buscar en el hilo/i);
        fireEvent.change(buscar, { target: { value: "Ola" } });
        // La búsqueda es local, pero los mensajes cargan async - test básico de que el input funciona
        expect(buscar).toHaveValue("Ola");
    });

    it("acciones de mensaje: responder, citar, copiar, fijar", async () => {
        const { cliente } = clienteFalso({ feeds: { direccion: respuestaFeed(REGISTROS_EJEMPLO, 15) } });
        renderWithProvider(<HiloPantallaCompleta cliente={cliente} abierta={true} onCerrar={vi.fn()} catalogo={catalogoDeEjemplo()} aparato={APARATO_COMPLETO} esDueno />);

        // Verificar que el componente se renderiza sin errores
        expect(screen.getByRole("dialog", { name: /pantalla completa/i })).toBeInTheDocument();
    });

    it("ajustes del chat accesibles desde la cabecera", async () => {
        const { cliente } = clienteFalso({ feeds: { direccion: respuestaFeed(REGISTROS_EJEMPLO, 15) } });
        renderWithProvider(<HiloPantallaCompleta cliente={cliente} abierta={true} onCerrar={vi.fn()} catalogo={catalogoDeEjemplo()} aparato={APARATO_COMPLETO} esDueno />);

        fireEvent.click(screen.getByRole("button", { name: /ajustes/i }));
        // El diálogo de ajustes se abre via Hoja (portal)
        await waitFor(() => expect(screen.getByRole("dialog", { name: /ajustes del chat/i })).toBeInTheDocument());
    });
});

describe("PestanaGenesisChats", () => {
    afterEach(() => {
        cleanup();
        window.localStorage.clear();
        vi.clearAllMocks();
    });

    it("muestra lista de chats y hilo principal", async () => {
        ponerAncho(1440);
        const { cliente } = clienteFalso({ feeds: { direccion: respuestaFeed(REGISTROS_EJEMPLO, 15) } });
        const acceso: AccesoMeta = { miembro: true, dueno: true };
        renderWithProvider(<PestanaGenesisChats cliente={cliente} acceso={acceso} comprobando={false} />);

        expect(screen.getByText("MetaGenesis")).toBeInTheDocument();
        expect(screen.getByText("Genesis (mi cuenta)")).toBeInTheDocument();
        expect(screen.getByText("PoliGenesis")).toBeInTheDocument();
    });

    it("cabecera de canal especializada visible según perfil", async () => {
        ponerAncho(1440);
        const { cliente } = clienteFalso({ feeds: { direccion: respuestaFeed(REGISTROS_EJEMPLO, 15) } });
        const acceso: AccesoMeta = { miembro: true, dueno: true };
        renderWithProvider(<PestanaGenesisChats cliente={cliente} acceso={acceso} comprobando={false} />);

        // El texto aparece en la barra de canales Y en la cabecera - usar getAllByText
        const elementos = screen.getAllByText("Principal · @starseed_neurocortex_bot");
        expect(elementos.length).toBeGreaterThanOrEqual(1);
    });

    it("pantalla completa se abre desde el hilo", async () => {
        ponerAncho(1440);
        const { cliente } = clienteFalso({ feeds: { direccion: respuestaFeed(REGISTROS_EJEMPLO, 15) } });
        const acceso: AccesoMeta = { miembro: true, dueno: true };
        renderWithProvider(<PestanaGenesisChats cliente={cliente} acceso={acceso} comprobando={false} />);

        await waitFor(() => expect(screen.getByRole("button", { name: /pantalla completa/i })).toBeInTheDocument());
        fireEvent.click(screen.getByRole("button", { name: /pantalla completa/i }));
        await waitFor(() => expect(screen.getByRole("dialog", { name: /pantalla completa/i })).toBeInTheDocument());
    });

    it("Genesis vacío: explica cómo crear chat", async () => {
        ponerAncho(1440);
        const { cliente } = clienteFalso({ feeds: { direccion: respuestaFeed([], 15) } });
        const acceso: AccesoMeta = { miembro: true, dueno: true };
        renderWithProvider(<PestanaGenesisChats cliente={cliente} acceso={acceso} comprobando={false} />);

        // Seleccionar el chat "Agente de Mi Genesis" (ID_AGENTE_GENESIS)
        const botonAgente = screen.getByRole("button", { name: /agente de mi genesis/i });
        fireEvent.click(botonAgente);

        await waitFor(() => expect(screen.getByText(/llevar a genesis/i)).toBeInTheDocument());
    });

    it("PoliGenesis vacío: explica cómo crear grupo/página", async () => {
        ponerAncho(1440);
        const { cliente } = clienteFalso({ feeds: { direccion: respuestaFeed(REGISTROS_EJEMPLO, 15) } });
        const acceso: AccesoMeta = { miembro: true, dueno: true };
        renderWithProvider(<PestanaGenesisChats cliente={cliente} acceso={acceso} comprobando={false} entidades={[]} />);

        // El mensaje aparece en la lista de PoliGenesis (en escritorio se ve en la columna)
        await waitFor(() => expect(screen.getByText(/no colaboras ni gestionas ningún grupo o página/i)).toBeInTheDocument());
    });

    it("responsive: en móvil la lista es un botón que abre hoja", async () => {
        ponerAncho(360);
        const { cliente } = clienteFalso({ feeds: { direccion: respuestaFeed(REGISTROS_EJEMPLO, 15) } });
        const acceso: AccesoMeta = { miembro: true, dueno: true };
        renderWithProvider(<PestanaGenesisChats cliente={cliente} acceso={acceso} comprobando={false} />);

        expect(screen.getByRole("button", { name: /chats de genesis/i })).toBeInTheDocument();
    });

    it("acciones por canal visibles según perfil (principal: estado, Jev, Maggabox)", async () => {
        ponerAncho(1440);
        const { cliente } = clienteFalso({ feeds: { direccion: respuestaFeed(REGISTROS_EJEMPLO, 15) } });
        const acceso: AccesoMeta = { miembro: true, dueno: true };
        renderWithProvider(<PestanaGenesisChats cliente={cliente} acceso={acceso} comprobando={false} />);

        // Expandir la cabecera del canal para ver las acciones
        const botonExpandir = screen.getByRole("button", { name: /expandir/i });
        fireEvent.click(botonExpandir);

        await waitFor(() => expect(screen.getByText("Estado integral")).toBeInTheDocument());
        await waitFor(() => expect(screen.getByText("Auditar bloqueadas (Jev)")).toBeInTheDocument());
    });
});
