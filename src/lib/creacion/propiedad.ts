import { claveDesdeElemento } from "@/lib/variaciones/clave-elemento";

export interface OpcionesPropiedad {
    dueno?: string | null;
    cuentaId?: string | null;
    elemento?: Element | null;
    entidad?: string | null;
}

export interface ResultadoPropiedad {
    puedeEditar: boolean;
    requiereAlternativa: boolean;
    entidad?: string | null;
    dueno?: string | null;
    claveVariacion?: string | null;
}

export function verificarPropiedad(opciones: OpcionesPropiedad): ResultadoPropiedad {
    let dueno = opciones.dueno;
    let entidad = opciones.entidad;
    let claveVariacion: string | null = null;

    if (opciones.elemento) {
        const el = opciones.elemento;
        claveVariacion = claveDesdeElemento(el);
        let current: Element | null = el;
        while (current) {
            if (!dueno) {
                const d = current.getAttribute("data-ss-dueno");
                if (d) dueno = d;
            }
            if (!entidad) {
                const e = current.getAttribute("data-ss-entidad");
                if (e) entidad = e;
            }
            current = current.parentElement;
        }
    }

    const cuentaId = opciones.cuentaId ?? null;
    const puedeEditar = Boolean(cuentaId && dueno && cuentaId === dueno);
    const requiereAlternativa = !puedeEditar;

    return {
        puedeEditar,
      requiereAlternativa,
      entidad: entidad ?? null,
      dueno: dueno ?? null,
      claveVariacion,
    };
}
