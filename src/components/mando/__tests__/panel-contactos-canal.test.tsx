import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { PanelChatEspecializado } from "@/components/mando/panel-chat-especializado";

describe("PanelChatEspecializado (Contactos)", () => {
    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
    });

    it("pinta la interfaz de contactos con ámbar", async () => {
        vi.stubGlobal("fetch", vi.fn(async () => {
            return new Response(JSON.stringify({
                generadoEn: "2026-12-08T12:00:00Z",
                canal: "contactos",
                perfil: {
                    id: "contactos",
                    nombre: "Contactos y difusión",
                    tono: "amber",
                    descripcion: "Canal especializado en contactos.",
                    herramientas: [],
                    reglasClave: [],
                    accionesRapidas: [],
                },
                vinculo: {
                    sincronizado: true,
                    telegramBot: "@StarSeed_Contactos_bot",
                    hermesSesion: "sesion-12345",
                },
                mensajes: [],
                produccion: {
                    alcance: {
                        pendientes: 5,
                        aprobadosSinEnviar: 2,
                        contactosListas: 10,
                        contactosTotal: 100,
                    },
                    ultimasPeticiones: []
                }
            }), { status: 200 });
        }));

        render(<PanelChatEspecializado canal="contactos" modo="completo" />);

        expect(await screen.findByText("Contactos y difusión")).toBeInTheDocument();
        expect(screen.getByText(/@StarSeed_Contactos_bot/)).toBeInTheDocument();
        expect(screen.getByText(/Alcance pendiente: 5/)).toBeInTheDocument();
    });
});
