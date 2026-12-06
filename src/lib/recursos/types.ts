/**
 * Tipos para el reporte de recursos del sistema (capacidad-1002).
 * Módulo puro: sin acceso a red, sin variables de entorno con credenciales.
 */

export interface MemoriaInfo {
    totalGb: number;
    disponibleGb: number;
    usadoGb: number;
    usoPct: number;
    swapUsadoMb: number | null;
    paginaBytes: number | null;
}

export interface DiscoInfo {
    totalGb: number;
    libreGb: number;
    usadoGb: number;
    usoPct: number;
}

export interface ProcesoInfo {
    pid: number;
    cpuPct: number | null;
    memMb: number | null;
    comando: string;
}

export interface HardwareInfo {
    nucleosLogicos: number;
    nucleosFisicos: number | null;
    arquitectura: string;
    modelo: string | null;
}

export interface CapacidadInfo {
    memoria: MemoriaInfo;
    disco: DiscoInfo;
    hardware: HardwareInfo;
    procesos: ProcesoInfo[];
    medidoEn: number;
}

export type EstadoCapacidad = "alto" | "medio" | "bajo" | "crítico";

export interface ReporteCapacidad {
    capacidadMemoria: EstadoCapacidad;
    capacidadDisco: EstadoCapacidad;
    capacidadHardware: "suficiente" | "limitado";
    procesosIA: ProcesoInfo[];
    sugerencia: string;
    medidoEn: number;
    memoriaGb: number;
    usoPct: number;
    discoGb: number;
    swapUsadoMb: number | null;
    hardwareGb: HardwareInfo | null;
}