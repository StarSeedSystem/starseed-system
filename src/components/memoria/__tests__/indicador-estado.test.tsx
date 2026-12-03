import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

import { IndicadorEstadoIA, calcularResumen } from "../indicador-estado";
import type { InventarioRecursos, MedioAlmacen, Procesador } from "@/lib/recursos-ia/tipos";

vi.mock("@/components/recursos-ia/piezas", async (importOriginal) => {
    const actual = await importOriginal<Record<string, unknown>>();
    return {
        ...actual,
        useInventarioRecursos: vi.fn(),
        fmtGb: (gb: number) => `${gb} GB`,
        fraccionOcupada: () => 0.5,
        colorLlenado: () => "#39FF14",
        tonoBarra: () => "bg-[#10B981]/80",
        NOMBRE_TIPO_PROCESADOR: { cpu: "CPU", gpu: "GPU", npu: "NPU", webgpu: "WebGPU", servidor: "Servidor" },
        ICONO_PROCESADOR: { cpu: () => null, gpu: () => null, npu: () => null, webgpu: () => null, servidor: () => null },
    };
});

import { useInventarioRecursos } from "@/components/recursos-ia/piezas";

const mockUseInventarioRecursos = vi.mocked(useInventarioRecursos);

const crearProcesador = (overrides: Partial<Procesador> = {}): Procesador => ({
    id: "proc-1",
    neuronaId: "neurona-1",
    tipo: "cpu",
    nombre: "Apple M1",
    so: "macOS 14",
    arquitectura: "arm64",
    nucleos: 8,
    ramGb: 16,
    ramLibreGb: 8,
    vramGb: 0,
    memoriaUnificada: true,
    aceleradores: ["neon", "metal"],
    runtimes: ["llama-cpp", "mlx"],
    herramientas: [],
    via: "local",
    disponible: true,
    propio: true,
    fuente: "detectado",
    ...overrides,
});

const crearAlmacen = (overrides: Partial<MedioAlmacen> = {}): MedioAlmacen => ({
    id: "alm-1",
    tipo: "neurona-local",
    etiqueta: "SSD interno",
    neuronaId: "neurona-1",
    totalGb: 500,
    libreGb: 200,
    lecturaMBs: 3000,
    tipoDisco: "nvme",
    conexion: "interna",
    via: "local",
    persistente: true,
    privado: true,
    disponible: true,
    fuente: "detectado",
    ...overrides,
});

const crearInventario = (overrides: {
    procesadores?: Procesador[];
    almacenes?: MedioAlmacen[];
    modelosInstalados?: { modeloId: string; procesadorId?: string; almacenId?: string }[];
} = {}): InventarioRecursos => ({
    generado: new Date().toISOString(),
    estaNeuronaId: "neurona-1",
    neuronas: [
        {
            id: "neurona-1",
            nombre: "MacBook Pro",
            tipo: "mac",
            online: true,
            esEsta: true,
            procesadores: overrides.procesadores ?? [crearProcesador()],
            almacenes: overrides.almacenes ?? [crearAlmacen()],
            vias: ["local"],
        },
    ],
    almacenesSueltos: [],
    procesadoresSueltos: [],
    modelosInstalados: overrides.modelosInstalados ?? [{ modeloId: "llama-3-8b", procesadorId: "proc-1" }],
    avisos: [],
});

describe("calcularResumen (función pura)", () => {
    it("calcula resumen correctamente con datos normales", () => {
        const inv = crearInventario();
        const resumen = calcularResumen(inv);

        expect(resumen).not.toBeNull();
        expect(resumen!.procesadoresActivos).toBe(1);
        expect(resumen!.ramTotalGb).toBe(16);
        expect(resumen!.ramLibreGb).toBe(8);
        expect(resumen!.almacenTotalGb).toBe(500);
        expect(resumen!.almacenLibreGb).toBe(200);
        expect(resumen!.procesadores).toHaveLength(1);
        expect(resumen!.almacenes).toHaveLength(1);
        expect(resumen!.modelosInstalados).toHaveLength(1);
        expect(resumen!.alertas).toHaveLength(0);
    });

    it("genera alerta de RAM crítica", () => {
        const procCritico = crearProcesador({ ramGb: 16, ramLibreGb: 1 });
        const inv = crearInventario({ procesadores: [procCritico] });
        const resumen = calcularResumen(inv);

        expect(resumen).not.toBeNull();
        expect(resumen!.alertas).toContainEqual(expect.stringContaining("RAM crítica"));
    });

    it("genera alerta de disco crítico", () => {
        const almacenCritico = crearAlmacen({ totalGb: 500, libreGb: 20 });
        const inv = crearInventario({ almacenes: [almacenCritico] });
        const resumen = calcularResumen(inv);

        expect(resumen).not.toBeNull();
        expect(resumen!.alertas).toContainEqual(expect.stringContaining("Disco crítico"));
    });

    it("genera alerta cuando no hay procesadores", () => {
        const inv = crearInventario({ procesadores: [] });
        const resumen = calcularResumen(inv);

        expect(resumen).not.toBeNull();
        expect(resumen!.procesadoresActivos).toBe(0);
        expect(resumen!.alertas).toContainEqual(expect.stringContaining("No hay procesadores disponibles"));
    });

    it("devuelve null para inventario null", () => {
        expect(calcularResumen(null)).toBeNull();
    });
});

describe("IndicadorEstadoIA (integración básica)", () => {
    beforeEach(() => {
        mockUseInventarioRecursos.mockReturnValue({
            inv: null,
            detectando: true,
            error: "",
            detectar: vi.fn(),
        });
    });

    afterEach(() => {
        cleanup();
        vi.clearAllMocks();
    });

    it("muestra estado de carga en variante compacta", () => {
        render(<IndicadorEstadoIA variante="compacta" />);
        const status = screen.getByRole("status");
        expect(status).toHaveAttribute("aria-label", "Cargando estado de IA");
    });

    it("muestra 'Sin datos' cuando no hay inventario y no está detectando", () => {
        mockUseInventarioRecursos.mockReturnValue({
            inv: null,
            detectando: false,
            error: "",
            detectar: vi.fn(),
        });

        render(<IndicadorEstadoIA variante="compacta" />);
        expect(screen.getByText("Sin datos")).toBeInTheDocument();
    });

    it("muestra error de detección", () => {
        mockUseInventarioRecursos.mockReturnValue({
            inv: null,
            detectando: false,
            error: "Error de prueba",
            detectar: vi.fn(),
        });

        render(<IndicadorEstadoIA variante="completa" />);
        const alertas = screen.getAllByRole("alert");
        expect(alertas.some((a) => a.textContent?.includes("No se pudo detectar el inventario"))).toBe(true);
        expect(screen.getByText((content) => content.includes("Error de prueba"))).toBeInTheDocument();
    });
});