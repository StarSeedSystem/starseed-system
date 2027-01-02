// Votaciones de StarSeed: tipos, niveles y recuento. PURO (sin red ni React). Contrato: architecture/democracia-en-todo.md

export type TipoVotacion = "si_no" | "unica" | "multiple" | "ranking" | "puntuacion" | "reparto" | "cuadratica" | "cola" | "turnos";
export type NivelVotacion = "rapida" | "abierta" | "miembros" | "secreta" | "importante";
export const AMBITOS = ["global", "perfil", "chat", "group", "page", "community", "event"] as const;
export type Ambito = (typeof AMBITOS)[number];
/** { id de opción: número }. En ranking el número es el puesto; en el resto, los votos, la nota o los puntos. */
export type Voto = Record<string, number>;

export interface OpcionVotacion {
    id: string;
    texto: string;
    detalle: string | null;
    enlace: string | null;
    imagen: string | null;
    cupo: number | null;
    estado: "activa" | "sonando" | "hecha";
    mia: boolean;
    orden: number;
    /** null mientras el recuento no se puede ver. */
    suma: number | null;
    votos: number | null;
}

export interface Votacion {
    id: string;
    autor: string;
    titulo: string;
    detalle: string | null;
    tipo: TipoVotacion;
    tema: string;
    nivel: NivelVotacion;
    ambito: Ambito;
    ambito_ref: string | null;
    quien: "cuentas" | "miembros";
    publica: boolean;
    secreta: boolean;
    resultados: "siempre" | "al_votar" | "al_cerrar";
    max_votos: number;
    sugerencias: boolean;
    quorum: number;
    umbral: number;
    cierra: string | null;
    estado: "abierta" | "cerrada" | "anulada";
    creada: string;
    abierta: boolean;
    opciones: OpcionVotacion[];
    participantes: number;
    censo: number | null;
    mi_voto: Voto | null;
    ya_vote: boolean;
    puedo_votar: boolean;
    puedo_gestionar: boolean;
    con_cuenta: boolean;
    resultados_visibles: boolean;
}

export const TIPOS: { id: TipoVotacion; nombre: string; frase: string }[] = [
    { id: "si_no", nombre: "Sí o no", frase: "A favor, en contra o abstención" },
    { id: "unica", nombre: "Elegir una", frase: "Cada persona elige una opción" },
    { id: "multiple", nombre: "Elegir varias", frase: "Marca todas las que te parezcan bien" },
    { id: "ranking", nombre: "Ordenar", frase: "Pon las opciones en tu orden preferido" },
    { id: "puntuacion", nombre: "Puntuar", frase: "Da de 1 a 5 a cada opción" },
    { id: "reparto", nombre: "Repartir", frase: "Reparte 100 puntos, ideal para presupuestos" },
    { id: "cuadratica", nombre: "Intensidad", frase: "100 créditos: insistir en algo cuesta cada vez más" },
    { id: "cola", nombre: "Lista en directo", frase: "Música o preguntas: se propone y se vota en vivo" },
    { id: "turnos", nombre: "Turnos y plazas", frase: "Reserva un hueco con cupo limitado" },
];

export const NIVELES: { id: NivelVotacion; nombre: string; frase: string; garantias: string[] }[] = [
    { id: "rapida", nombre: "Rápida", frase: "Para lo cotidiano", garantias: ["Puedes cambiar tu voto", "Se ve quién votó qué"] },
    { id: "abierta", nombre: "Abierta", frase: "Cualquier cuenta puede votar", garantias: ["Una cuenta, un voto", "Se puede mirar sin cuenta"] },
    { id: "miembros", nombre: "Solo miembros", frase: "Votan las personas del espacio", garantias: ["Una cuenta, un voto", "Se ve cuántas personas pueden votar"] },
    { id: "secreta", nombre: "Secreta comprobable", frase: "Nadie ve tu voto y tú puedes comprobarlo", garantias: ["La papeleta no lleva tu nombre", "El resultado sale al cerrar", "Recibes un comprobante"] },
    { id: "importante", nombre: "Decisión importante", frase: "Con tiempo, quórum y mayoría amplia", garantias: ["48 horas como mínimo", "60 % o más para aprobar", "El resultado sale al cerrar"] },
];

export const tipoDe = (id: string) => TIPOS.find((t) => t.id === id) ?? TIPOS[1];
export const nivelDe = (id: string) => NIVELES.find((n) => n.id === id) ?? NIVELES[0];

/** Niveles que tienen sentido en cada espacio (el servidor rechaza los demás). */
export function nivelesPara(ambito: Ambito, tipo: TipoVotacion): NivelVotacion[] {
    const base: NivelVotacion[] = ambito === "chat" ? ["rapida", "secreta", "importante"]
        : ambito === "global" || ambito === "perfil" ? ["rapida", "abierta", "secreta"]
        : ["rapida", "abierta", "miembros", "secreta", "importante"];
    return tipo === "cola" || tipo === "turnos" ? base.filter((n) => n !== "secreta" && n !== "importante") : base;
}

export interface Plantilla {
    id: string;
    nombre: string;
    frase: string;
    tema: string;
    tipo: TipoVotacion;
    nivel: NivelVotacion;
    titulo: string;
    opciones: string[];
    horas: number | null;
    sugerencias?: boolean;
}

/** Puntos de partida por caso. Rellenan el formulario: nunca inventan datos del espacio. */
export const PLANTILLAS: Plantilla[] = [
    { id: "rapida", nombre: "Decisión rápida", frase: "Sí o no, ya", tema: "general", tipo: "si_no", nivel: "rapida", titulo: "", opciones: [], horas: 24 },
    { id: "elegir", nombre: "Elegir entre opciones", frase: "Lugar, plan, nombre…", tema: "general", tipo: "unica", nivel: "rapida", titulo: "", opciones: ["", ""], horas: 24, sugerencias: true },
    { id: "musica", nombre: "Música en directo", frase: "Canciones, artistas, álbumes o listas", tema: "musica", tipo: "cola", nivel: "abierta", titulo: "¿Qué música ponemos?", opciones: [], horas: null },
    { id: "fecha", nombre: "Buscar fecha", frase: "Cuándo puede más gente", tema: "evento", tipo: "multiple", nivel: "rapida", titulo: "¿Qué días puedes?", opciones: ["", ""], horas: 72, sugerencias: true },
    { id: "reserva", nombre: "Turnos y reservas", frase: "Plazas con cupo", tema: "reserva", tipo: "turnos", nivel: "miembros", titulo: "Elige tu turno", opciones: ["", ""], horas: null },
    { id: "politica", nombre: "Decisión importante", frase: "48 h, quórum y mayoría amplia", tema: "politica", tipo: "si_no", nivel: "importante", titulo: "", opciones: [], horas: 72 },
    { id: "presupuesto", nombre: "Presupuesto compartido", frase: "Cada persona reparte 100 puntos", tema: "recursos", tipo: "reparto", nivel: "miembros", titulo: "¿En qué ponemos el esfuerzo?", opciones: ["", ""], horas: 168 },
    { id: "educacion", nombre: "Qué aprender", frase: "Ordena los temas que más te interesan", tema: "educacion", tipo: "ranking", nivel: "miembros", titulo: "¿Qué aprendemos primero?", opciones: ["", "", ""], horas: 72 },
    { id: "eleccion", nombre: "Elegir a una persona", frase: "Voto secreto comprobable", tema: "politica", tipo: "unica", nivel: "secreta", titulo: "", opciones: ["", ""], horas: 72 },
    { id: "valorar", nombre: "Valorar", frase: "Del 1 al 5", tema: "general", tipo: "puntuacion", nivel: "rapida", titulo: "", opciones: ["", ""], horas: 72 },
    { id: "preguntas", nombre: "Preguntas del público", frase: "La más votada se responde antes", tema: "evento", tipo: "cola", nivel: "abierta", titulo: "¿Qué quieres preguntar?", opciones: [], horas: null },
];

export interface LineaResultado { opcion: OpcionVotacion; valor: number; pct: number; texto: string }
export interface Resultado {
    lineas: LineaResultado[];
    /** Solo con un único primer puesto que cumple mayoría y quórum. */
    gana: OpcionVotacion | null;
    frase: string;
    hayQuorum: boolean;
}

const num = (n: number) => new Intl.NumberFormat("es", { maximumFractionDigits: 1 }).format(n);
export const plural = (n: number, uno: string, varios: string) => `${num(n)} ${n === 1 ? uno : varios}`;

/** Recuento legible. Con el recuento oculto devuelve null: nunca un cero que parezca un dato. */
export function resultado(v: Votacion): Resultado | null {
    if (!v.resultados_visibles) return null;
    const ops = v.opciones;
    const total = ops.reduce((s, o) => s + (o.suma ?? 0), 0);
    const gente = v.participantes;
    const lineas = ops.map((o): LineaResultado => {
        const suma = o.suma ?? 0;
        const votos = o.votos ?? 0;
        switch (v.tipo) {
            case "puntuacion": {
                const media = gente ? suma / gente : 0;
                return { opcion: o, valor: media, pct: media * 20, texto: gente ? `${num(media)} de 5` : "sin notas" };
            }
            case "ranking":
                return { opcion: o, valor: suma, pct: gente && ops.length ? (suma / (gente * ops.length)) * 100 : 0, texto: plural(suma, "punto", "puntos") };
            case "multiple":
            case "cola":
                return { opcion: o, valor: votos, pct: gente ? (votos / gente) * 100 : 0, texto: plural(votos, "voto", "votos") };
            case "turnos":
                return { opcion: o, valor: votos, pct: o.cupo ? (votos / o.cupo) * 100 : 0, texto: `${votos} de ${o.cupo ?? 0}` };
            case "reparto":
            case "cuadratica":
                return { opcion: o, valor: suma, pct: total ? (suma / total) * 100 : 0, texto: `${total ? Math.round((suma / total) * 100) : 0} %` };
            case "si_no": {
                const validos = (ops[0]?.suma ?? 0) + (ops[1]?.suma ?? 0);
                const pct = o.orden < 2 && validos ? (suma / validos) * 100 : 0;
                return { opcion: o, valor: suma, pct, texto: o.orden < 2 && validos ? `${plural(suma, "voto", "votos")} · ${Math.round(pct)} %` : plural(suma, "voto", "votos") };
            }
            default:
                return { opcion: o, valor: suma, pct: total ? (suma / total) * 100 : 0, texto: `${plural(suma, "voto", "votos")}${total ? ` · ${Math.round((suma / total) * 100)} %` : ""}` };
        }
    });
    const hayQuorum = gente >= v.quorum;
    const fin = (gana: OpcionVotacion | null, frase: string): Resultado => ({ lineas, gana, frase, hayQuorum });
    if (v.estado === "anulada") return fin(null, "Votación anulada");
    if (!gente) return fin(null, v.abierta ? "Aún no ha votado nadie" : "Se cerró sin votos");
    if (v.tipo === "turnos") return fin(null, plural(gente, "persona con turno", "personas con turno"));
    if (!hayQuorum) return fin(null, v.abierta ? `Faltan ${v.quorum - gente} para el quórum` : `Sin quórum: votaron ${gente} de ${v.quorum} necesarias`);

    if (v.tipo === "si_no") {
        const favor = lineas[0], contra = lineas[1];
        const si = favor.valor > contra.valor && favor.pct >= v.umbral;
        if (v.abierta) return fin(null, favor.valor === contra.valor ? "Va en empate" : si ? "Va ganando el sí" : "De momento no llega a la mayoría");
        return si ? fin(favor.opcion, "Aprobada") : fin(null, favor.valor > contra.valor ? `No aprobada: hacía falta el ${v.umbral} %` : favor.valor === contra.valor ? "Empate: no se aprueba" : "Rechazada");
    }
    const candidatas = v.tipo === "cola" ? lineas.filter((l) => l.opcion.estado === "activa") : lineas;
    const max = Math.max(0, ...candidatas.map((l) => l.valor));
    const primeras = candidatas.filter((l) => l.valor === max && max > 0);
    if (!primeras.length) return fin(null, "Sin votos en lo que queda");
    if (primeras.length > 1) return fin(null, `${v.abierta ? "Va en empate" : "Empate"}: ${primeras.map((l) => l.opcion.texto).join(" y ")}`);
    // El umbral solo se exige cuando el reparto suma 100 %: en una media o un orden no significa mayoría.
    const exige = v.nivel === "importante" && ["unica", "multiple", "reparto"].includes(v.tipo);
    if (exige && primeras[0].pct < v.umbral) return fin(null, `${primeras[0].opcion.texto} va primera, pero no llega al ${v.umbral} %`);
    return v.abierta ? fin(null, `Va primera: ${primeras[0].opcion.texto}`) : fin(primeras[0].opcion, `Gana ${primeras[0].opcion.texto}`);
}

/** Lista en directo: lo que suena, lo que espera (más votado antes; a igualdad, lo propuesto antes) y lo que ya pasó. */
export function colaEnDirecto(v: Votacion) {
    const espera = v.opciones.filter((o) => o.estado === "activa").sort((a, b) => (b.votos ?? 0) - (a.votos ?? 0) || a.orden - b.orden);
    return { sonando: v.opciones.find((o) => o.estado === "sonando") ?? null, espera, hechas: v.opciones.filter((o) => o.estado === "hecha") };
}

/** Por qué un voto no se puede enviar todavía; null si está listo. El servidor lo vuelve a comprobar. */
export function faltaEnVoto(v: Votacion, voto: Voto): string | null {
    const valores = Object.values(voto).filter((n) => n > 0);
    const suma = valores.reduce((a, b) => a + b, 0);
    if (!valores.length) return v.ya_vote && !v.secreta ? null : "Elige algo antes de votar";
    if (v.tipo === "reparto" && suma !== 100) return suma < 100 ? `Te quedan ${100 - suma} puntos por repartir` : `Te has pasado en ${suma - 100} puntos`;
    if (v.tipo === "cuadratica" && creditos(voto) > 100) return "Te has pasado de los 100 créditos";
    if (v.tipo === "multiple" && valores.length > v.max_votos) return `Puedes elegir ${v.max_votos} como mucho`;
    return null;
}

export const creditos = (voto: Voto) => Object.values(voto).reduce((s, n) => s + n * n, 0);

/** El servidor guarda el orden en puntos (el primero vale más). De vuelta: la lista de ids en tu orden. */
export function ordenDeMiVoto(v: Votacion): string[] {
    return Object.entries(v.mi_voto ?? {}).sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

export function tiempoRestante(cierra: string | null, ahora = Date.now()): string | null {
    if (!cierra) return null;
    const min = Math.ceil((new Date(cierra).getTime() - ahora) / 60_000);
    if (min <= 0) return "Cerrada";
    if (min < 60) return `Cierra en ${min} min`;
    if (min < 48 * 60) return `Cierra en ${Math.round(min / 60)} h`;
    return `Cierra en ${Math.round(min / 1440)} días`;
}

/** Comprobante del voto secreto: lo guarda quien vota; al servidor solo llega su huella. */
export async function nuevoComprobante(): Promise<{ codigo: string; huella: string }> {
    const codigo = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    return { codigo, huella: await huellaDe(codigo) };
}
export async function huellaDe(codigo: string): Promise<string> {
    const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(codigo.trim().toLowerCase()));
    return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Rehace el recuento desde las papeletas publicadas y dice si coincide con el que enseña la votación. */
export function recuentoCoincide(v: Votacion, papeletas: { contenido: Voto }[]): boolean {
    const suma: Voto = {};
    for (const p of papeletas) for (const [id, n] of Object.entries(p.contenido)) suma[id] = (suma[id] ?? 0) + n;
    return papeletas.length === v.participantes && v.opciones.every((o) => (suma[o.id] ?? 0) === (o.suma ?? 0));
}
