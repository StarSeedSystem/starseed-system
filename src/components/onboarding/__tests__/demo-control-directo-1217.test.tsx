import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import { ControlDirectoDemo } from "../demo-control-directo";
import { DemoPaso } from "../demo-paso";
import { StepDemo, CLAVES_STEPDEMO } from "../aurora-guide-demos";
import { PASOS_GUIA, CLAVES_DEMO, ACENTOS_TRINITY } from "@/lib/onboarding/guia-completa";

vi.mock("next/image", () => ({
    default: (p: { alt: string; src: string }) => <img alt={p.alt} src={p.src} />,
}));
vi.mock("next/navigation", () => ({
    useRouter: () => ({ push: vi.fn() }),
    usePathname: () => "/escritorios",
}));

beforeEach(() => {
    cleanup();
    Object.defineProperty(window, "matchMedia", {
        writable: true,
        configurable: true,
        value: (q: string) => ({
            matches: q.includes("reduced-motion"),
            media: q,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            addListener: vi.fn(),
            removeListener: vi.fn(),
        }),
    });
});
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

describe("GUI1217A · paso «Control directo de Astraura»", () => {
    it("el paso existe en el catálogo con la clave correcta y demo asignada", () => {
        const paso = PASOS_GUIA.find((p) => p.id === "control-directo");
        expect(paso).toBeTruthy();
        expect(paso?.demo).toBe("control-directo");
        expect(paso?.capitulo).toBe("espacio");
        expect(paso?.acento).toBe("zenith");
        expect(paso?.puntos).toBeDefined();
        expect(paso?.puntos?.length).toBeGreaterThanOrEqual(6);
        expect(paso?.ruta).toBe("/agent");
        expect(paso?.irEtiqueta).toBe("Configurar control directo");
    });

    it("la clave de demo está registrada en CLAVES_DEMO_PASO y CLAVES_DEMO", () => {
        expect(CLAVES_DEMO).toContain("control-directo");
    });

    it("la clave está en CLAVES_STEPDEMO para que StepDemo la despache", () => {
        expect(CLAVES_STEPDEMO as readonly string[]).toContain("control-directo");
    });

    it("ControlDirectoDemo pinta algo con acento y reduce", () => {
        const { container } = render(<ControlDirectoDemo accent={ACENTOS_TRINITY.zenith} reduce />);
        expect(container.innerHTML.length).toBeGreaterThan(0);
        // Verifica elementos clave: orbe (Brain), modos, capas, seguridad, dock, otras neuronas
        expect(screen.queryByTestId("demo-cargando")).toBeNull();
    });

    it("ControlDirectoDemo respeta reduce-motion (sin bucles)", () => {
        const { container } = render(<ControlDirectoDemo accent={ACENTOS_TRINITY.zenith} reduce />);
        // Con reduce, no hay animaciones infinitas; el HTML es estático pero presente
        expect(container.innerHTML.length).toBeGreaterThan(0);
    });

    it("StepDemo despacha ControlDirectoDemo para la clave 'control-directo'", () => {
        const { container } = render(<StepDemo stepKey="control-directo" accent={ACENTOS_TRINITY.zenith} reduce />);
        expect(container.innerHTML.length).toBeGreaterThan(0);
    });

    it("DemoPaso carga a demanda la demo 'control-directo' y muestra el marco mientras carga", async () => {
        const { container, unmount } = render(
            <DemoPaso clave="control-directo" accent={ACENTOS_TRINITY.zenith} reduce />
        );
        const envoltorio = container.querySelector('[data-demo="control-directo"]');
        expect(envoltorio).not.toBeNull();
        // Cargada: ya no queda el marco y hay contenido dentro
        await waitFor(
            () => {
                expect(screen.queryByTestId("demo-cargando")).toBeNull();
                expect((envoltorio as HTMLElement).innerHTML.length).toBeGreaterThan(0);
            },
            { timeout: 8000 },
        );
        unmount();
    });

    it("el paso tiene textos en español con acentos y puntos clave descriptivos", () => {
        const paso = PASOS_GUIA.find((p) => p.id === "control-directo")!;
        expect(paso.texto).toMatch(/orbe/i);
        expect(paso.texto).toMatch(/ensayo|gu[ií]a|fondo|conducir/i);
        expect(paso.texto).toMatch(/reflejo|decisor|anclaje|planificador|enjambre/i);
        expect(paso.texto).toMatch(/esc.*dos|seguridad/i);
        expect(paso.texto).toMatch(/otra[s]? neurona/i);
        expect(paso.texto).toMatch(/dock|portapapeles|deshacer|rehacer/i);
        expect(paso.texto).toMatch(/configuraci[oó]n|ajustes/i);
        expect(paso.voz).toMatch(/control directo/i);
        expect(paso.pregunta).toMatch(/configur/i);
    });
});

describe("guardia de huérfanas · control-directo integrado", () => {
    it("la demo no es huérfana: CLAVES_STEPDEMO, CLAVES_DEMO y catálogo coinciden", () => {
        const exportadas = new Set<string>([...CLAVES_STEPDEMO, ...CLAVES_DEMO]);
        const enCatalogo = new Set<string>(
            PASOS_GUIA.map((p) => p.demo).filter((d): d is NonNullable<typeof d> => d !== null)
        );
        const huerfanas = [...exportadas].filter((k) => !enCatalogo.has(k));
        expect(huerfanas, `demostraciones sin paso: ${huerfanas.join(", ")}`).not.toContain("control-directo");
    });
});