// Recursos compartidos: tipos y sugerencias deterministas. PURO. Contrato: architecture/democracia-en-todo.md §4
import { plural } from "./votaciones";

export type ClaseUso = "asignacion" | "reserva" | "voluntariado" | "entrada" | "salida";
export interface UsoRecurso {
    id: string; recurso_id: string; persona: string; clase: ClaseUso; cantidad: number;
    desde: string; hasta: string | null; estado: "pendiente" | "activa" | "terminada" | "rechazada" | "cancelada"; nota: string | null; creado: string;
}
export interface AdjuntoNota { tipo: "enlace" | "archivo"; titulo: string; url: string }
export interface NotaRecurso { id: string; autor: string; texto: string; adjuntos: AdjuntoNota[]; creado: string }
export interface Recurso {
    id: string; ambito: string; ambito_ref: string | null; creado_por: string; nombre: string; clase: string; detalle: string | null;
    unidad: string; total: number; minimo: number; lugar: string | null; aprobar: boolean; voluntarios: number;
    estado: "disponible" | "mantenimiento" | "retirado"; creado: string;
    libre: number; cuido: boolean; usos: UsoRecurso[]; historial: UsoRecurso[]; notas: NotaRecurso[];
}

export const CLASES_RECURSO = [
    { id: "herramienta", nombre: "Herramienta" }, { id: "espacio", nombre: "Espacio" }, { id: "material", nombre: "Material" },
    { id: "alimento", nombre: "Alimento" }, { id: "vehiculo", nombre: "Vehículo" }, { id: "energia", nombre: "Energía y agua" },
    { id: "saber", nombre: "Saber y tiempo" }, { id: "otro", nombre: "Otro" },
];

export interface Sugerencia { recursoId: string; urgente: boolean; texto: string }

/** Avisos útiles sacados de los números reales. Sin modelo de IA y sin adivinar. */
export function sugerencias(lista: Recurso[], ahora = Date.now()): Sugerencia[] {
    const r: Sugerencia[] = [];
    const decir = (x: Recurso, urgente: boolean, texto: string) => r.push({ recursoId: x.id, urgente, texto });
    for (const x of lista) {
        const activos = x.usos.filter((u) => u.estado === "activa");
        const pendientes = x.usos.filter((u) => u.estado === "pendiente").length;
        if (x.minimo > 0 && x.total <= x.minimo) decir(x, true, `Queda poco de «${x.nombre}»: ${plural(x.total, x.unidad, x.unidad)}, y el mínimo es ${x.minimo}. Conviene reponer.`);
        else if (x.estado === "disponible" && x.total > 0 && x.libre <= 0) decir(x, false, `«${x.nombre}» está todo en uso. Mira cuándo se libera o valora tener más.`);
        if (pendientes && x.cuido) decir(x, true, `${plural(pendientes, "petición espera", "peticiones esperan")} tu respuesta en «${x.nombre}».`);
        const gente = activos.filter((u) => u.clase === "voluntariado").length;
        if (x.voluntarios > gente) decir(x, false, `«${x.nombre}» busca ${plural(x.voluntarios - gente, "persona voluntaria", "personas voluntarias")} más.`);
        if (activos.some((u) => u.clase === "asignacion" && !u.hasta && ahora - Date.parse(u.desde) > 60 * 86_400_000)) decir(x, false, `«${x.nombre}» lleva más de dos meses asignado sin fecha de vuelta. Pregunta si aún hace falta.`);
        if (x.estado === "mantenimiento" && activos.some((u) => u.clase === "reserva")) decir(x, true, `«${x.nombre}» está en mantenimiento y tiene reservas. Avisa a quien lo reservó.`);
    }
    return r.sort((a, b) => Number(b.urgente) - Number(a.urgente));
}
