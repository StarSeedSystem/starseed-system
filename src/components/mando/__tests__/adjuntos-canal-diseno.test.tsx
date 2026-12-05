import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/link", () => {
    const Link = ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
        <a href={href} {...props}>{children}</a>
    );
    return { Link, default: Link };
});

import { AdjuntosCanalDiseno } from "../adjuntos-canal-diseno";

import type { AdjuntoRicoCanal } from "@/lib/mando/mensajes-ricos-canal";

const adjuntosMock: AdjuntoRicoCanal[] = [
    {
        nombre: "diseño.svg",
        formato: "svg",
        categoria_media: "vector",
        url_biblioteca: "/library/diseño.svg",
        url_drive: "https://drive.google.com/diseño.svg",
    },
    {
        nombre: "captura.png",
        formato: "png",
        categoria_media: "imagen",
        url_biblioteca: "/library/captura.png",
    },
    {
        nombre: "animación.mp4",
        formato: "mp4",
        categoria_media: "video",
        url_biblioteca: "/library/animación.mp4",
        url_drive: "https://drive.google.com/animación.mp4",
    },
    {
        nombre: "sonido.wav",
        formato: "wav",
        categoria_media: "audio",
        url_biblioteca: "/library/sonido.wav",
    },
    {
        nombre: "timeline.otio",
        formato: "otio",
        categoria_media: "documento",
        url_biblioteca: "/library/timeline.otio",
    },
    {
        nombre: "escena.blend",
        formato: "blend",
        categoria_media: "documento",
        url_biblioteca: "/library/escena.blend",
    },
    {
        nombre: "lut.cube",
        formato: "cube",
        categoria_media: "documento",
        url_biblioteca: "/library/lut.cube",
    },
];

describe("AdjuntosCanalDiseno", () => {
    it("renderiza todos los formatos soportados con sus chips", () => {
        render(<AdjuntosCanalDiseno adjuntos={adjuntosMock} />);

        expect(screen.getByTestId("formato-vector-svg")).toBeInTheDocument();
        expect(screen.getByTestId("formato-imagen")).toBeInTheDocument();
        expect(screen.getByTestId("formato-video")).toBeInTheDocument();
        expect(screen.getByTestId("formato-audio")).toBeInTheDocument();
        expect(screen.getByTestId("formato-timeline")).toBeInTheDocument();
        expect(screen.getByTestId("formato-blender-3d")).toBeInTheDocument();
        expect(screen.getByTestId("formato-lut")).toBeInTheDocument();
    });

    it("muestra el contador correcto de archivos por formato", () => {
        render(<AdjuntosCanalDiseno adjuntos={adjuntosMock} />);

        const contadores = screen.getAllByText("1 archivo");
        expect(contadores.length).toBe(7);
    });

    it("renderiza enlace principal a Biblioteca (Maggabox) para cada archivo", () => {
        render(<AdjuntosCanalDiseno adjuntos={adjuntosMock} />);

        const enlacesBiblioteca = screen.getAllByRole("link", { name: /biblioteca/i });
        expect(enlacesBiblioteca.length).toBe(7);

        enlacesBiblioteca.forEach((enlace) => {
            expect(enlace).toHaveAttribute("href", "/biblioteca/visor");
            expect(enlace).toHaveAttribute("target", "_blank");
            expect(enlace).toHaveAttribute("rel", "noopener noreferrer");
        });
    });

    it("muestra enlace discreto a Drive solo cuando existe url_drive", () => {
        render(<AdjuntosCanalDiseno adjuntos={adjuntosMock} />);

        const enlacesDrive = screen.getAllByRole("link", { name: /drive/i });
        expect(enlacesDrive.length).toBe(2);

        enlacesDrive.forEach((enlace) => {
            expect(enlace).toHaveAttribute("target", "_blank");
            expect(enlace).toHaveAttribute("rel", "noopener noreferrer");
        });
    });

    it("no renderiza nada cuando no hay adjuntos válidos", () => {
        render(<AdjuntosCanalDiseno adjuntos={[]} />);

        expect(screen.queryByTestId("adjuntos-canal-diseno")).not.toBeInTheDocument();
    });

    it("muestra formatos desconocidos como 'archivo'", () => {
        const adjuntosConDesconocidos: AdjuntoRicoCanal[] = [
            ...adjuntosMock,
            {
                nombre: "documento.pdf",
                formato: "pdf",
                categoria_media: "documento",
                url_biblioteca: "/library/documento.pdf",
            },
            {
                nombre: "archivo.txt",
                formato: "txt",
                categoria_media: "documento",
                url_biblioteca: "/library/archivo.txt",
            },
        ];

        render(<AdjuntosCanalDiseno adjuntos={adjuntosConDesconocidos} />);

        expect(screen.getByTestId("formato-vector-svg")).toBeInTheDocument();
        expect(screen.getByTestId("formato-archivo")).toBeInTheDocument();
        const archivoItems = screen.getAllByTestId(/^adjunto-(documento-pdf|archivo-txt)$/);
        expect(archivoItems.length).toBe(2);
    });

    it("usa extracto como nombre display cuando está disponible", () => {
        const adjuntosConExtracto: AdjuntoRicoCanal[] = [
            {
                nombre: "archivo_interno.svg",
                formato: "svg",
                extracto: "Logo principal",
                url_biblioteca: "/library/logo.svg",
            },
        ];

        render(<AdjuntosCanalDiseno adjuntos={adjuntosConExtracto} />);

        expect(screen.getByText("Logo principal")).toBeInTheDocument();
    });

    it("aplica cursor-pointer en elementos clicables", () => {
        render(<AdjuntosCanalDiseno adjuntos={adjuntosMock} />);

        const articulos = screen.getAllByRole("article");
        articulos.forEach((articulo) => {
            expect(articulo).toHaveClass("cursor-pointer");
        });
    });
});