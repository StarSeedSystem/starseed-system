import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { VisorArchivoMensaje } from "../visor-archivo-mensaje";

import type { AdjuntoRicoCanal } from "@/lib/mando/mensajes-ricos-canal";

/**
 * (DIR1206B) El canal de diseño de MetaGenesis se caía entero al abrirlo: «`Tooltip` must be used within
 * `TooltipProvider`» (CTL1126D · /genesis). El visor de archivos de un mensaje usaba el Tooltip sin proveedor y
 * /genesis no tiene uno global, así que el primer mensaje con archivo tumbaba la página.
 * Sin red, sin Supabase y sin tocar la carpeta personal: solo se pinta el componente y se leen fuentes del repo.
 */
const ADJUNTO: AdjuntoRicoCanal = {
    nombre: "cartel-evento.png",
    formato: "png",
    categoria_media: "imagen",
    url_biblioteca: "/cartel-evento.png",
    tamano: 2048,
};

describe("VisorArchivoMensaje (DIR1206B)", () => {
    it("se pinta sin ningún TooltipProvider por encima", () => {
        expect(() => render(<VisorArchivoMensaje adjunto={ADJUNTO} />)).not.toThrow();
        expect(screen.getByText("cartel-evento.png")).toBeInTheDocument();
        expect(screen.getByText("Imagen")).toBeInTheDocument();
    });

    it("se pinta con cada tipo de archivo que llega al canal", () => {
        for (const [nombre, formato] of [["toma.mp4", "mp4"], ["voz.mp3", "mp3"], ["guion.pdf", "pdf"], ["malla.glb", "glb"]]) {
            expect(() => render(<VisorArchivoMensaje adjunto={{ nombre, formato }} />)).not.toThrow();
        }
    });
});
