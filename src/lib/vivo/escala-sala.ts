/*
 * ═════════════════════════════════════════════════════════════════════════
 * StarSeed OS · Vivo · Matriz de roles y participación en salas vivas
 * (SES1214E · BKL1214 · diseño por Maggasukha, 2026-11-20).
 * ═════════════════════════════════════════════════════════════════════════
 * Módulo PURO: sin red, sin disco, sin procesos. Sólo lógica de decisiones.
 * ═════════════════════════════════════════════════════════════════════════
 */

/** Número máximo de personas que pueden hablar simultáneamente. */
export const MAX_HABLANTES = 4;

/** Número máximo de personas que pueden tener vídeo al mismo tiempo. */
export const MAX_CON_VIDEO = 8;

/** Rol de un participante en una sala viva. */
export type Rol = "habla" | "mira";

/** Un participante en una sala viva. */
export interface Participante {
    id: string;
    rol: Rol;
    conVideo: boolean;
    levantoMano?: number;
}

/** Determina si una sesión es modo "reunión" o "evento". */
export function modoDeSala(n: number): "reunion" | "evento" {
    return n > 8 ? "evento" : "reunion";
}

/** Asigna roles a los participantes según el modo de la sala. */
export function asignarRoles(
    ps: readonly Participante[],
    anfitrionId: string
): Participante[] {
    const n = ps.length;
    const esEvento = modoDeSala(n) === "evento";

    // Contar cuántos ya hablan
    const yaHablan: Participante[] = ps.filter(
        (p): p is Participante => p.rol === "habla"
    );

    // Modo reunión (n <= 8): todos pueden hablar
    if (!esEvento) {
        // En modo reunión, todos pueden hablar, conVideo limitado a MAX_CON_VIDEO
        const maxVideo = Math.min(n, MAX_CON_VIDEO);
        return ps.map((p, index) => ({
            ...p,
            rol: "habla",
            conVideo: index < maxVideo ? true : false,
        }));
    }

    // Modo evento (n > 8): límite de 4 hablantes
    // El anfitrión siempre conserva su rol de hablar
    // Los demás: hasta 3 más que ya hablen (aparte del anfitrión), resto pasan a mirar
    // Orden: los que llegaron últimos (posiciones mayores) pasan a mirar primero

    // Encontrar al anfitrión
    const anfitrion = ps.find((p): p is Participante => p.id === anfitrionId);

    // Contar hablantes sin contar al anfitrión dos veces
    const hablantesSinAnfitrion = yaHablan.filter(
        (p): p is Participante => p.id !== anfitrionId
    );

    // En evento: máximo 4 hablantes totales (incluyendo anfitrión)
    // El anfitrión ocupa 1 plaza, quedan 3 para los demás
    const plazasParaOtros = MAX_HABLANTES - 1; // 3 plazas para los no-anfitriones

    // Qué hablantes conservamos: el anfitrión + los primeros que hablaron (los de menor índice)
    const hablantesAConservar = hablantesSinAnfitrion.slice(0, plazasParaOtros);

    // IDs de los que pueden hablar
    const idsHablantes = new Set<string>();
    if (anfitrion) {
        idsHablantes.add(anfitrion.id);
    }
    for (const p of hablantesAConservar) {
        idsHablantes.add(p.id);
    }

    // Agregar al anfitrión si no está ya en la lista
    if (anfitrion && !idsHablantes.has(anfitrion.id)) {
        idsHablantes.add(anfitrion.id);
    }

    // Construir resultado: todos empiezan como "mira", luego los IDs del set pasan a "habla"
    // Y conVideo: solo para los que están en idsHablantes, limitado a MAX_CON_VIDEO
    const videoIds = new Set<string>();
    // Limitar a MAX_CON_VIDEO hablantes con video (los primeros en la lista de idsHablantes)
    let videoCount = 0;
    for (const id of idsHablantes) {
        if (videoCount < MAX_CON_VIDEO) {
            videoIds.add(id);
            videoCount++;
        }
    }

    // Construir resultado final
    const resultado: Participante[] = ps.map((p) => ({
        ...p,
        rol: idsHablantes.has(p.id) ? "habla" : "mira",
        conVideo: videoIds.has(p.id) ? true : (p.conVideo ?? false),
    }));

    return resultado;
}

/** Da la palabra a un nuevo participante. */
export function darLaPalabra(
    ps: Participante[],
    id: string,
    anfitrionId: string
): { ps: Participante[]; cedeA?: string } {
    // Contar cuántos ya hablan (incluyendo anfitrión)
    const hablantes = ps.filter(
        (p): p is Participante => p.rol === "habla"
    );
    const nHablantes = hablantes.length;

    // Si ya hay 4 hablantes, el más antiguo (menor posición en la lista) cede paso
    if (nHablantes >= MAX_HABLANTES) {
        // El anfitrión nunca cede
        const esAnfitrion = (p: Participante) => p.id === anfitrionId;

        // Si el que pide es el anfitrión, no pasa nada
        const quienPide = ps.find((p): p is Participante => p.id === id);
        const esQuienPideAnfitrion = quienPide && esAnfitrion(quienPide);

        if (esQuienPideAnfitrion) {
            return { ps };
        }

        // Buscar el primer hablante que no sea el anfitrión (posición menor = más antiguo)
        let indicePrimerHablanteNoAnfitrion = -1;
        for (let i = 0; i < ps.length; i++) {
            if (ps[i].rol === "habla" && !esAnfitrion(ps[i])) {
                indicePrimerHablanteNoAnfitrion = i;
                break;
            }
        }

        if (indicePrimerHablanteNoAnfitrion >= 0) {
            const nuevoPs = [...ps];
            const hablanteQueCede = nuevoPs[indicePrimerHablanteNoAnfitrion];
            hablanteQueCede.rol = "mira";
            return {
                ps: nuevoPs,
                cedeA: hablanteQueCede.id,
            };
        }
    }

    // Añadir al nuevo hablante con conVideo = false
    const nuevoPs = [...ps];
    const indice = nuevoPs.findIndex((p) => p.id === id);

    if (indice >= 0) {
        nuevoPs[indice] = {
            ...nuevoPs[indice],
            rol: "habla",
            conVideo: false,
        };
    } else {
        nuevoPs.push({
            id,
            rol: "habla",
            conVideo: false,
        });
    }

    return { ps: nuevoPs };
}

/** Verifica si alguien tiene la palabra levantada. */
export function levantarMano(
    ps: Participante[],
    id: string,
    ahora: number
): Participante[] {
    const indice = ps.findIndex((p): p is Participante => p.id === id);

    if (indice >= 0) {
        const nuevoPs = [...ps];
        const existente = nuevoPs[indice];
        const nuevoLevanto = (existente.levantoMano ?? 0) + 1;
        nuevoPs[indice] = {
            ...existente,
            levantoMano: nuevoLevanto,
        };
        return nuevoPs;
    }

    return ps;
}

/** Devuelve los IDs de quienes tienen la mano levantada, en orden de llegada. */
export function manosLevantadas(ps: Participante[]): string[] {
    // Filtrar los que tienen levantoMano definido
    const conLevanto = ps.filter(
        (p): p is Participante => p.levantoMano !== undefined
    );

    // Ordenar por el número levantoMano (menor = llegó primero)
    const ordenados = [...conLevanto].sort(
        (a, b) => (a.levantoMano ?? 0) - (b.levantoMano ?? 0)
    );

    return ordenados.map((p) => p.id);
}

/** Devuelve el texto que describe el modo actual. */
export function textoModo(n: number): string {
    const modo = modoDeSala(n);

    if (modo === "reunion") {
        return `Reunión de ${n}.`;
    }

    // Modo evento: hablan 4, el resto mira
    return "Evento: hablan 4, el resto mira.";
}