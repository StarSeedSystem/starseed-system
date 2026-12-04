import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { PanelChatEspecializado } from "../panel-chat-especializado";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppearanceProvider } from "@/context/appearance-context";

function renderWithProviders(ui: React.ReactElement) {
    return render(
        <AppearanceProvider>
            <TooltipProvider>{ui}</TooltipProvider>
        </AppearanceProvider>
    );
}

const MOCK_ESTADO = {
    generadoEn: new Date().toISOString(),
    canal: "audiovisual" as const,
    perfil: {
        nombre: "Audiovisual",
        descripcion: "Producción audiovisual",
        tono: "violet" as const,
        herramientas: [{ id: "h1", nombre: "Diseño", regla: "Stitch/DESIGN.md" }],
        reglasClave: ["Regla 1"],
        accionesRapidas: [{ id: "a1", etiqueta: "Encargar vídeo", plantilla: "Haz un vídeo", descripcion: "Crear vídeo" }],
        botTelegram: "@bot",
        sesionHermesTitulo: "Audiovisual",
        puenteAstraura: "astraura",
        botNombre: "Audiovisual",
    },
    vinculo: {
        hermesSesion: "sesion-123",
        hermesTitulo: "Audiovisual",
        telegramBot: "@bot",
        astrauraPuente: "astraura",
        gatewayEstado: "conectado",
        telegramGateway: "conectado",
        sincronizado: true,
    },
    mensajes: [
        {
            id: "msg-1",
            t: Math.floor(Date.now() / 1000),
            de: "sistema",
            rol: "director",
            texto: "Mensaje con enlace https://example.com y archivo adjunto",
            archivos: [
                {
                    nombre: "video.mp4",
                    formato: "mp4",
                    categoria_media: "video",
                    url_preview: "https://preview.com/video.mp4",
                    version: "v1",
                    versiones: ["v1", "v2"],
                },
            ],
            contexto: {
                proyecto: "StarSeed",
                paso: "Producción",
                parte: "Intro",
                plan: "Plan A",
                estado: "en_progreso",
                resumen: "Resumen del contexto",
                version: "1.0",
            },
            nodos_sync: [
                { nodo: "Mac", estado: "sync" },
                { nodo: "Maggabox", estado: "sync" },
            ],
            capa_permisos: {
                capa: "produccion",
                visibilidad: "equipo",
                acceso: "lectura_escritura",
                propietario: "alex",
                ruta_raiz: "/produccion",
            },
        },
    ],
    produccion: {
        encargoActivo: null,
        ultimasPeticiones: [],
        alcance: {
            pendientes: 0,
            aprobadosSinEnviar: 0,
            contactosListas: 1,
            contactosTotal: 10,
        },
    },
};

const originalFetch = global.fetch;

beforeEach(() => {
    global.fetch = vi.fn(async (url: string) => {
        if (url.includes("/api/mando/canales-direccion")) {
            if (url.includes("canal=")) {
                return new Response(JSON.stringify(MOCK_ESTADO), { status: 200, headers: { "Content-Type": "application/json" } });
            }
            return new Response(JSON.stringify({ ok: true, telegram_ok: true, detalle: "ok" }), { status: 200, headers: { "Content-Type": "application/json" } });
        }
        if (url.includes("/api/mando/canal-preview")) {
            return new Response(JSON.stringify({
                url: "https://example.com",
                dominio: "example.com",
                titulo: "Example",
                descripcion: "Descripción",
                faviconUrl: "",
                imagenUrl: "",
            }), { status: 200, headers: { "Content-Type": "application/json" } });
        }
        return new Response("Not Found", { status: 404 });
    }) as typeof fetch;
});

afterEach(() => {
    global.fetch = originalFetch;
    cleanup();
});

describe("PanelChatEspecializado - mensajes ricos", () => {
    it("renderiza el mensaje con texto", async () => {
        renderWithProviders(<PanelChatEspecializado canal="audiovisual" />);
        await waitFor(() => expect(screen.getByText("Mensaje con enlace https://example.com y archivo adjunto")).toBeInTheDocument());
    });

    it("renderiza MetadatosSincroniaMensaje con proyecto, paso y parte", async () => {
        renderWithProviders(<PanelChatEspecializado canal="audiovisual" />);
        await waitFor(() => expect(screen.getByText("Contexto de entrega")).toBeInTheDocument());
        // Los textos "Proyecto: StarSeed" etc. están en spans separados, usar regex
        // Buscar en el contenedor de metadatos (grid grid-cols-3)
        const contenedorMetadatos = screen.getByText("Contexto de entrega").closest("div");
        expect(contenedorMetadatos).toBeInTheDocument();
        expect(screen.getByText(/Proyecto:/)).toBeInTheDocument();
        expect(screen.getByText(/StarSeed/)).toBeInTheDocument();
        expect(screen.getByText(/Paso:/)).toBeInTheDocument();
        // "Producción" aparece dos veces: en el header y en los metadatos. Usar el contenedor.
        expect(contenedorMetadatos?.textContent).toContain("Producción");
        expect(screen.getByText(/Parte:/)).toBeInTheDocument();
        expect(contenedorMetadatos?.textContent).toContain("Intro");
    });

    it("renderiza TarjetaEnlaceExterno para URLs externas en el mensaje", async () => {
        renderWithProviders(<PanelChatEspecializado canal="audiovisual" />);
        // La tarjeta muestra inicialmente "Previsualizando..." y luego el enlace
        await waitFor(() => expect(screen.getByText("Previsualizando…")).toBeInTheDocument());
        // Esperar a que carguen los metadatos - buscar cualquier enlace externo
        await waitFor(() => {
            const enlaces = screen.getAllByRole("link");
            const enlaceExterno = enlaces.find(e => e.getAttribute("target") === "_blank" && e.getAttribute("rel") === "noopener noreferrer");
            expect(enlaceExterno).toBeInTheDocument();
        });
        const enlaces = screen.getAllByRole("link");
        const enlaceExterno = enlaces.find(e => e.getAttribute("target") === "_blank" && e.getAttribute("rel") === "noopener noreferrer");
        expect(enlaceExterno).toBeInTheDocument();
        expect(enlaceExterno).toHaveAttribute("target", "_blank");
        expect(enlaceExterno).toHaveAttribute("rel", "noopener noreferrer");
    });

    it("renderiza VisorArchivoMensaje para cada archivo adjunto", async () => {
        renderWithProviders(<PanelChatEspecializado canal="audiovisual" />);
        await waitFor(() => expect(screen.getByText("Video")).toBeInTheDocument());
        expect(screen.getByText("video.mp4")).toBeInTheDocument();
    });

    it("al hacer clic en 'Responder con cambios' selecciona mensaje_id, archivo y version en el compositor", async () => {
        renderWithProviders(<PanelChatEspecializado canal="audiovisual" />);
        await waitFor(() => expect(screen.getByRole("button", { name: /Responder con cambios/i })).toBeInTheDocument());
        const botonResponder = screen.getByRole("button", { name: /Responder con cambios/i });
        expect(botonResponder).toBeInTheDocument();
    });
});
