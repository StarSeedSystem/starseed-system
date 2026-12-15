/**
 * Uso del Drive de 2 TB (BKL1214) — módulo puro
 * Explica en qué se usa el espacio de Google Drive.
 */

export interface EntradaDriveUso {
    cuota?: { usado: number; total: number } | null;
    carpetas?: { nombre: string; bytes: number }[];
}

export interface FilaUsoDrive {
    nombre: string;
    bytes: number;
    porcentaje: number;
    para: string;
}

export interface ResultadoDriveUso {
    resumen: string;
    filas: FilaUsoDrive[];
    sinMedir: number;
    avisos: string[];
}

const NUMERO_ES = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1, minimumFractionDigits: 1 });

/** Finalidad en español de las carpetas conocidas (verificadas en el repo). */
export const PARA_CARPETA: Record<string, string> = {
    "memoria": "Memoria viva y compartida del OS (starseed_memory_root/)",
    "medios": "Medios grandes conservados por el OS (starseed_memory_root/media/)",
    "creaciones": "Creaciones y exportaciones de gran tamaño (starseed_memory_root/creaciones/)",
    "modelos": "Modelos locales que conviene descargar del disco (starseed_memory_root/modelos/)",
    "aprendizaje": "Aprendizaje continuo: modelos y adaptadores (starseed_memory_root/aprendizaje/)",
    "respaldos": "Copias de seguridad verificadas (starseed_memory_root/respaldos/)",
    "verificaciones": "Informes y evidencias de verificación (starseed_memory_root/verificaciones/)",
    "informes": "Informes de producción y auditoría (starseed_memory_root/mando/informes/)",
    "chats": "Historiales de chat de Genesis (starseed_memory_root/mando/chats/)",
    "pasos": "Registros de pasos de olas (starseed_memory_root/olas/pasos/)",
    "transfer": "Paquetes git ya integrados (.transfer/)",
    "exports": "Exportaciones del memory root (starseed_memory_root/exports/)",
    "aprendizaje-export": "Exportaciones del aprendizaje de Astraura 1.58 (~/Documents/IA 1.58 bit/data/aprendizaje/export/)",
    "aprendizaje-corpus": "Corpus de aprendizaje por mes (~/Documents/IA 1.58 bit/data/aprendizaje/corpus/)",
    "opencode-logs": "Registros de las sesiones de opencode (~/.starseed/opencode-logs/)",
    "versiones": "Versiones diarias del Maggabit (clones APFS en MaggabitTrabajo/versiones/)",
    "instaladores": "Instaladores de publicaciones de MetaGenesis (Maggabit/MetaGenesis/instaladores/)",
    "canal-pruebas": "Canal de pruebas de instaladores (Maggabit/MetaGenesis/instaladores/canal-pruebas/)",
    "servidor-local": "Instalador del servidor local (Maggabit/MetaGenesis/instaladores/servidor-local/)",
    "trabajo": "Imagen de trabajo montada (MaggabitTrabajo/)",
    "boveda": "Bóveda cifrada del Maggabit (MaggabitBoveda/)",
    "manifiesto": "Manifiesto de estado del respaldo vivo (Maggabit/MetaGenesis/estado/manifiesto.json)",
};

/** Formatea bytes a GB/TB (binario: 1024-based) con coma decimal y 1 decimal. */
function formatearBytes(bytes: number, total?: number): string {
    const gb = bytes / 1024 ** 3;
    const totalGb = total ? total / 1024 ** 3 : gb;
    if (totalGb >= 1024) {
        return `${NUMERO_ES.format(gb / 1024)} TB`;
    }
    return `${NUMERO_ES.format(gb)} GB`;
}

/** Valida y normaliza bytes: descarta negativos y no numéricos. */
function validarBytes(valor: unknown): number | null {
    const n = Number(valor);
    if (!Number.isFinite(n) || n < 0) return null;
    return n;
}

export function explicarUsoDrive(entrada: EntradaDriveUso): ResultadoDriveUso {
    const { cuota, carpetas = [] } = entrada;

    // Filtrar y validar carpetas
    const validas: { nombre: string; bytes: number }[] = [];
    let sinMedir = 0;

    for (const carpeta of carpetas) {
        const bytes = validarBytes(carpeta.bytes);
        if (bytes === null) {
            sinMedir += Number.isFinite(Number(carpeta.bytes)) && Number(carpeta.bytes) < 0 ? Math.abs(Number(carpeta.bytes)) : 0;
            continue;
        }
        validas.push({ nombre: carpeta.nombre, bytes });
    }

    // Ordenar por bytes descendente
    validas.sort((a, b) => b.bytes - a.bytes);

    // Total medido (suma de carpetas válidas)
    const totalMedido = validas.reduce((acc, c) => acc + c.bytes, 0);

    // Construir filas (máx 12 + "Otras")
    const filas: FilaUsoDrive[] = [];
    const maxFilas = 12;
    let otrasBytes = 0;

    validas.forEach((carpeta, idx) => {
        if (idx < maxFilas) {
            const porcentaje = totalMedido > 0 ? (carpeta.bytes / totalMedido) * 100 : 0;
            filas.push({
                nombre: carpeta.nombre,
                bytes: carpeta.bytes,
                porcentaje: Number(porcentaje.toFixed(1)),
                para: PARA_CARPETA[carpeta.nombre] ?? "Sin descripción todavía",
            });
        } else {
            otrasBytes += carpeta.bytes;
        }
    });

    if (otrasBytes > 0) {
        const porcentaje = totalMedido > 0 ? (otrasBytes / totalMedido) * 100 : 0;
        filas.push({
            nombre: "Otras",
            bytes: otrasBytes,
            porcentaje: Number(porcentaje.toFixed(1)),
            para: "Carpetas adicionales no listadas individualmente",
        });
    }

    // Resumen
    let resumen: string;
    if (!cuota || cuota.total === 0) {
        resumen = "No se pudo medir la cuota del Drive; se muestra solo lo que ocupan las carpetas conocidas.";
    } else {
        const usado = cuota.usado;
        const total = cuota.total;
        const pct = total > 0 ? (usado / total) * 100 : 0;
        resumen = `Usas ${formatearBytes(usado, total)} de ${formatearBytes(total)} (${NUMERO_ES.format(pct)} %).`;
    }

    // Avisos
    const avisos: string[] = [];
    if (cuota && cuota.total > 0 && cuota.usado / cuota.total >= 0.9) {
        avisos.push("El Drive está casi lleno.");
    }
    if (cuota && totalMedido > cuota.usado) {
        avisos.push("Las carpetas suman más de lo que dice la cuota; revisa la medición.");
    }

    return { resumen, filas, sinMedir, avisos };
}