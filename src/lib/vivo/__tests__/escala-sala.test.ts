export const MAX_HABLANTES = 4;
export const MAX_CON_VIDEO = 8;

export type Rol = "habla" | "mira";

export interface Participante {
    id: string;
    rol: Rol;
    conVideo: boolean;
    levantoMano?: number;
}

export function modoDeSala(n: number): "reunion" | "evento" {
    return n <= 8 ? "reunion" : "evento";
}

export function asignarRoles(ps: readonly Participante[], anfitrion: string): Participante[] {
    const modo = modoDeSala(ps.length);
    const salva = (id: string, hablantesActuales: Set<string>): boolean => {
        return id === anfitrion || hablantesActuales.has(id);
    };
    const hablantesActuales = new Set(ps.filter((p) => p.rol === "habla").map((p) => p.id));
    const exceso = hablantesActuales.size - MAX_HABLANTES;
    const desplazados: Set<string> = new Set();
    if (exceso > 0) {
        const candidatos = [...ps].filter((p) => p.rol === "habla");
        candidatos.sort((a, b) => ps.findIndex((x) => x.id === a.id) - ps.findIndex((x) => x.id === b.id));
        for (let i = 0; i < exceso; i++) {
            const p = candidatos[i];
            if (!salva(p.id, hablantesActuales)) {
                desplazados.add(p.id);
            }
        }
    } else if (hablantesActuales.size > 0) {
        const totalHablan = hablantesActuales.size;
        if (totalHablan > MAX_HABLANTES) {
            const salvan = new Set<string>();
            if (hablantesActuales.has(anfitrion)) {
                salvan.add(anfitrion);
            }
            const restantes = [...ps].reverse().filter((p) => p.rol === "habla" && p.id !== anfitrion);
            while (salvan.size < MAX_HABLANTES && restantes.length > 0) {
                const p = restantes.pop()!;
                salvan.add(p.id);
            }
            for (const p of ps) {
                if (p.rol === "habla" && !salvan.has(p.id)) {
                    desplazados.add(p.id);
                }
            }
        }
    }
    let conVideoCount = 0;
    const salvaPrimerHablante = hablantesActuales.size > 0;
    const hablantesASeleccionar = new Set<string>();
    if (modo === "evento" && !salvaPrimerHablante) {
        hablantesASeleccionar.add(anfitrion);
        const candidatosRestantes = [...ps].reverse().filter((p) => p.id !== anfitrion);
        for (const p of candidatosRestantes) {
            if (hablantesASeleccionar.size < MAX_HABLANTES) {
                hablantesASeleccionar.add(p.id);
            }
        }
    }
    if (modo === "evento" && salvaPrimerHablante && exceso < 0) {
        const hablantesActualesArray = [...ps].filter((p) => p.rol === "habla");
        hablantesActualesArray.sort((a, b) => ps.findIndex((x) => x.id === a.id) - ps.findIndex((x) => x.id === b.id));
        const salvan = new Set<string>();
        if (hablantesActualesArray.some((p) => p.id === anfitrion)) {
            salvan.add(anfitrion);
        }
        const restantes = hablantesActualesArray.filter((p) => p.id !== anfitrion);
        restantes.reverse();
        while (salvan.size < MAX_HABLANTES && restantes.length > 0) {
            const p = restantes.pop()!;
            salvan.add(p.id);
        }
        for (const p of hablantesActualesArray) {
            if (!salvan.has(p.id)) {
                desplazados.add(p.id);
            }
        }
    }
    return ps.map((p) => {
        let nuevoRol: Rol = p.rol;
        const esDesplazado = desplazados.has(p.id);
        const esSeleccionado = hablantesASeleccionar.has(p.id);
        if (!salvaPrimerHablante && p.id === anfitrion && p.rol !== "habla") {
            nuevoRol = "habla";
        } else if (esSeleccionado) {
            nuevoRol = "habla";
        } else if (esDesplazado) {
            nuevoRol = "mira";
        }
        const esHablante = nuevoRol === "habla";
        const nuevoConVideo = esHablante ? ++conVideoCount <= MAX_CON_VIDEO : false;
        return { ...p, rol: nuevoRol, conVideo: nuevoConVideo };
    });
}

export function darLaPalabra(
    ps: readonly Participante[],
    id: string,
    anfitrionId: string
): { ps: Participante[]; cedeA?: string } {
    const hablantes = ps.filter((p) => p.rol === "habla");
    if (hablantes.length < MAX_HABLANTES) {
        const nuevo = ps.map((p) =>
            p.id === id ? { ...p, rol: "habla" as Rol, conVideo: true } : p
        );
        return { ps: nuevo };
    }
    const primeraPosicion = (p: Participante): number => ps.findIndex((x) => x.id === p.id);
    const candidatos = hablantes.filter((p) => p.id !== anfitrionId);
    candidatos.sort((a, b) => primeraPosicion(a) - primeraPosicion(b));
    const cedeA = candidatos[0]?.id;
    const nuevo = ps.map((p) => {
        if (p.id === cedeA) return { ...p, rol: "mira" as Rol };
        if (p.id === id) return { ...p, rol: "habla" as Rol, conVideo: true };
        return p;
    });
    return { ps: nuevo, cedeA };
}

export function levantarMano(ps: readonly Participante[], id: string, ahora: number): Participante[] {
    return ps.map((p) => (p.id === id ? { ...p, levantoMano: ahora } : p));
}

export function manosLevantadas(ps: readonly Participante[]): string[] {
    return ps
        .filter((p) => p.levantoMano !== undefined)
        .sort((a, b) => (a.levantoMano ?? 0) - (b.levantoMano ?? 0))
        .map((p) => p.id);
}

export function textoModo(n: number): string {
    if (n <= 8) {
        return `Reunión de ${n}.`;
    }
    return "Evento: hablan 4, el resto mira.";
}