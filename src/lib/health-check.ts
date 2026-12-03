export interface DatosSistema {
    gbDiscoLibre: number;
    porcentajeMemoria: number;
    procesosActivos: number;
}

export type EstadoSalud = "normal" | "atencion" | "critical";

export interface ResultadoSalud {
    estado: EstadoSalud;
    mensaje: string;
    acciones: string[];
}

function normalizarPorcentaje(valor: number): number {
    if (!Number.isFinite(valor) || valor < 0) return 0;
    if (valor > 100) return 100;
    return valor;
}

function determinarEstado(porcentajeDiscoLibre: number): EstadoSalud {
    if (porcentajeDiscoLibre > 80) return "normal";
    if (porcentajeDiscoLibre >= 50) return "atencion";
    return "critical";
}

function generarMensaje(estado: EstadoSalud, porcentaje: number): string {
    switch (estado) {
        case "normal":
            return `Sistema estable: ${porcentaje}% de disco libre`;
        case "atencion":
            return `Atención requerida: ${porcentaje}% de disco libre`;
        case "critical":
            return `Estado crítico: ${porcentaje}% de disco libre`;
    }
}

function generarAcciones(estado: EstadoSalud): string[] {
    switch (estado) {
        case "normal":
            return ["Mantener monitoreo rutinario"];
        case "atencion":
            return ["Liberar espacio en disco", "Revisar archivos temporales", "Programar limpieza"];
        case "critical":
            return [
                "Liberar espacio inmediatamente",
                "Eliminar archivos innecesarios",
                "Mover datos a almacenamiento externo",
                "Contactar administrador si persiste",
            ];
    }
}

export function validarSistema(datos: DatosSistema): ResultadoSalud {
    const porcentajeDisco = normalizarPorcentaje(datos.gbDiscoLibre);
    const estado = determinarEstado(porcentajeDisco);
    return {
        estado,
        mensaje: generarMensaje(estado, porcentajeDisco),
        acciones: generarAcciones(estado),
    };
}