export interface GpuSpecs {
    nombre: string;
    memoriaGB: number;
    tensorCores: boolean;
    arquitectura: 'Ampere' | 'Hopper' | 'Ada' | 'Turing' | 'Volta';
}

export interface SpbitnetBenchmarkConfig {
    modeloParametros: number;
    dispersionObjetivo: number;
    gpu: GpuSpecs;
    batchSize: number;
    seqLength: number;
}

export interface ValidacionConfig {
    valida: boolean;
    errores: string[];
}

export interface SpbitnetBenchmarkResult {
    tokensPorSegundo: number;
    gananciaVsDenso: number;
    latenciaMs: number;
    memoriaUsadaGB: number;
    motivos: string[];
}

const ARQUITECTURA_PESO: Record<GpuSpecs['arquitectura'], number> = {
    Ampere: 1.0,
    Hopper: 1.4,
    Ada: 1.1,
    Turing: 0.6,
    Volta: 0.5,
};

export function validarConfigBenchmark(cfg: SpbitnetBenchmarkConfig): ValidacionConfig {
    const errores: string[] = [];
    if (!cfg.gpu.tensorCores) errores.push('La GPU debe tener tensor cores para spbitnet (Ampere o superior)');
    if (cfg.dispersionObjetivo < 0.4 || cfg.dispersionObjetivo > 0.6) {
        errores.push('Dispersión objetivo debe estar entre 0.4 y 0.6 (patrón 2:4 = 0.5)');
    }
    if (cfg.modeloParametros <= 0) errores.push('Parámetros del modelo deben ser positivos');
    if (cfg.batchSize <= 0) errores.push('Batch size debe ser positivo');
    if (cfg.seqLength <= 0) errores.push('Sequence length debe ser positiva');
    if (cfg.gpu.memoriaGB <= 0) errores.push('Memoria GPU debe ser positiva');
    return { valida: errores.length === 0, errores };
}

export function estimarRendimientoSpbitnet(cfg: SpbitnetBenchmarkConfig): SpbitnetBenchmarkResult {
    const val = validarConfigBenchmark(cfg);
    if (!val.valida) {
        return { tokensPorSegundo: 0, gananciaVsDenso: 0, latenciaMs: 0, memoriaUsadaGB: 0, motivos: val.errores };
    }

    const baseTps = 50 * (cfg.gpu.memoriaGB / 16) * ARQUITECTURA_PESO[cfg.gpu.arquitectura];
    const factorDispersion = 1 / (1 - cfg.dispersionObjetivo);
    const factorBatch = Math.min(cfg.batchSize * 0.8 + 0.2, 4);
    const tokensPorSegundo = baseTps * factorDispersion * factorBatch * (cfg.modeloParametros / 2e9) ** -0.3;
    const gananciaVsDenso = factorDispersion * 0.85;
    const latenciaMs = (1000 / tokensPorSegundo) * cfg.seqLength;
    const memoriaUsadaGB = (cfg.modeloParametros * 2 * (1 - cfg.dispersionObjetivo)) / 1e9 * 1.2;

    const motivos = [
        `Arquitectura ${cfg.gpu.arquitectura}: factor ${ARQUITECTURA_PESO[cfg.gpu.arquitectura]}x`,
        `Dispersión 2:4 (${(cfg.dispersionObjetivo * 100).toFixed(0)}%): ganancia teórica ${factorDispersion.toFixed(2)}x`,
        `Batch ${cfg.batchSize}: factor ${factorBatch.toFixed(2)}x`,
    ];

    return { tokensPorSegundo, gananciaVsDenso, latenciaMs, memoriaUsadaGB, motivos };
}