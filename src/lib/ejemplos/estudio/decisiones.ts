// src/lib/ejemplos/estudio/decisiones.ts
// 3 decisiones con formato democrático y delegación líquida
// Basado en tipos de src/lib/governance/types.ts y src/lib/governance/delegations.ts

import type { DecisionParams, ProposalOption, Urgency, Scope } from "@/lib/governance/types";
import type { Delegation } from "@/lib/governance/delegations";

export interface DecisionEstudio {
    ejemplo: true;
    id: string;
    comunidad: "semilla-del-sur" | "fruto-norte" | "fruto-este";
    titulo: string;
    descripcion: string;
    ambito: Scope;
    ambitoRef: string;
    opciones: ProposalOption[];
    parametros: DecisionParams;
    estado: "pendiente" | "en_votacion" | "aprobada" | "rechazada" | "ejecutada";
    resultado?: { opcionGanadora: string; votos: Record<string, number>; participacion: number; quorum: boolean };
    delegaciones: Delegation[];
    fechaCreacion: string;
    fechaResolucion?: string;
    fechaEjecucion?: string;
    autor: string;
    adjuntos: { tipo: string; valor: string; etiqueta?: string }[];
}

const NOW = Date.now();
const DAY = 86_400_000;

function iso(daysOffset: number): string {
    return new Date(NOW + daysOffset * DAY).toISOString();
}

function pastIso(daysAgo: number): string {
    return new Date(NOW - daysAgo * DAY).toISOString();
}

export const decisionesEjemplo: DecisionEstudio[] = [
    {
        ejemplo: true,
        id: "dec-horario-centro-social",
        comunidad: "semilla-del-sur",
        titulo: "Nuevo Horario de Apertura del Centro Social (Invierno)",
        descripcion: "Ajuste del horario de apertura del Centro Social para los meses de invierno (noviembre-marzo): abrir a las 10:00 en lugar de 9:00 y cerrar a las 21:00 en lugar de 22:00, manteniendo el mismo total de horas. Afecta a cafetería, FabLab, ludoteca y espacio de coworking.",
        ambito: "community",
        ambitoRef: "semilla-del-sur",
        opciones: [
            { id: "opt-invierno", label: "Horario invierno (10:00–21:00)", description: "Ahorro energético estimado 15 %. Coherente con menor afluencia vespertina." },
            { id: "opt-actual", label: "Mantener horario actual (9:00–22:00)", description: "Continuidad para usuarios habituales. Mayor coste energético." },
            { id: "opt-ampliado", label: "Ampliar fines de semana (10:00–23:00 viernes/sábado)", description: "Compensar reducción entre semana con más horas fin de semana." },
        ],
        parametros: {
            votingMinutes: 7 * 24 * 60,
            minParticipants: 20,
            minPercent: 30,
            threshold: 50,
            urgency: "normal",
            votingEndsAt: iso(7),
            meritWeighting: { enabled: false },
        },
        estado: "aprobada",
        resultado: {
            opcionGanadora: "opt-invierno",
            votos: { "opt-invierno": 31, "opt-actual": 12, "opt-ampliado": 8 },
            participacion: 51,
            quorum: true,
        },
        delegaciones: [
            {
                id: "del-maria-a-elena-horario",
                delegator_user: "perfil-maria-gonzalez",
                delegate_user: "perfil-elena-vazquez",
                topic: "community:semilla-del-sur",
                scope: "community",
                scope_ref: "semilla-del-sur",
                created_at: pastIso(10),
                expires_at: iso(5),
                revoked_at: null,
            },
            {
                id: "del-david-a-maria-horario",
                delegator_user: "perfil-david-okonkwo",
                delegate_user: "perfil-maria-gonzalez",
                topic: "community:semilla-del-sur",
                scope: "community",
                scope_ref: "semilla-del-sur",
                created_at: pastIso(9),
                expires_at: iso(5),
                revoked_at: null,
            },
            {
                id: "del-marco-a-ahmed-horario",
                delegator_user: "perfil-marco-rossi",
                delegate_user: "perfil-ahmed-hassan",
                topic: "community:semilla-del-sur",
                scope: "community",
                scope_ref: "semilla-del-sur",
                created_at: pastIso(8),
                expires_at: iso(5),
                revoked_at: null,
            },
        ],
        fechaCreacion: pastIso(12),
        fechaResolucion: pastIso(5),
        fechaEjecucion: pastIso(3),
        autor: "perfil-sofia-rivera",
        adjuntos: [
            { tipo: "link", valor: "https://docs.google.com/spreadsheets/d/ejemplo-horarios", etiqueta: "Comparativa horarios y consumo (ejemplo)" },
            { tipo: "file", valor: "informe-energetico-invierno.pdf", etiqueta: "Informe energético (ejemplo)" },
        ],
    },
    {
        ejemplo: true,
        id: "dec-uso-fablab-domingos",
        comunidad: "semilla-del-sur",
        titulo: "Apertura del FabLab los Domingos para Proyectos Personales",
        descripcion: "Permitir el uso del FabLab (impresoras 3D, láser, CNC, electrónica) los domingos de 10:00 a 14:00 para proyectos personales de miembros, con una persona voluntaria responsable por turno. Requiere protocolo de seguridad, reserva previa y limpieza final.",
        ambito: "group",
        ambitoRef: "colectivo-fablab-repaircafe",
        opciones: [
            { id: "opt-si-piloto", label: "Sí, piloto 3 meses (enero-marzo)", description: "Turnos voluntarios, max 6 personas/sesión. Evaluación en asamblea de marzo." },
            { id: "opt-si-talleres", label: "Solo para talleres guiados, no uso libre", description: "Mantener supervisión experta. Talleres domingo mañana (impresión 3D, electrónica)." },
            { id: "opt-no", label: "No abrir domingos: descanso y mantenimiento", description: "El equipo necesita mantenimiento semanal. Voluntariado ya cubre sábados." },
        ],
        parametros: {
            votingMinutes: 10 * 24 * 60,
            minParticipants: 15,
            minPercent: 40,
            threshold: 55,
            urgency: "normal",
            votingEndsAt: iso(10),
            meritWeighting: { enabled: true, maxBonus: 1, area: "tecnologia" },
        },
        estado: "en_votacion",
        delegaciones: [
            {
                id: "del-lucia-a-ahmed-fablab",
                delegator_user: "perfil-lucia-fernandez",
                delegate_user: "perfil-ahmed-hassan",
                topic: "group:colectivo-fablab-repaircafe",
                scope: "group",
                scope_ref: "colectivo-fablab-repaircafe",
                created_at: pastIso(2),
                expires_at: iso(8),
                revoked_at: null,
            },
            {
                id: "del-carlos-a-marco-fablab",
                delegator_user: "perfil-carlos-mendez",
                delegate_user: "perfil-marco-rossi",
                topic: "group:colectivo-fablab-repaircafe",
                scope: "group",
                scope_ref: "colectivo-fablab-repaircafe",
                created_at: pastIso(1),
                expires_at: iso(8),
                revoked_at: null,
            },
        ],
        fechaCreacion: pastIso(3),
        autor: "perfil-ahmed-hassan",
        adjuntos: [
            { tipo: "link", valor: "https://wiki.starseed.os/fablab/protocolo-domingos", etiqueta: "Protocolo de uso domingos (wiki)" },
            { tipo: "file", valor: "formulario-reserva-fablab.pdf", etiqueta: "Formulario de reserva (ejemplo)" },
        ],
    },
    {
        ejemplo: true,
        id: "dec-protocolo-emergencias-intercomunitario",
        comunidad: "semilla-del-sur",
        titulo: "Protocolo de Emergencias y Ayuda Mutua Intercomunitario (3 Hermanas)",
        descripcion: "Establecer protocolo coordinado de respuesta ante emergencias (incendios, inundaciones, cortes de suministro, crisis sanitarias) entre Semilla del Sur, Fruto Norte y Fruto Este. Incluye: red de alerta por mesh, puntos de encuentro, recursos compartidos (generadores, agua, alimentos, primeros auxilios), roles rotativos y simulacro anual.",
        ambito: "global",
        ambitoRef: "red-hermanas",
        opciones: [
            { id: "opt-completo", label: "Protocolo completo con simulacro anual", description: "Red de alerta mesh, 3 puntos de encuentro, inventario recursos compartido, simulacro junio." },
            { id: "opt-basico", label: "Protocolo básico: alerta + puntos de encuentro", description: "Solo comunicación y reunión. Sin inventario compartido ni simulacro obligatorio." },
            { id: "opt-marco", label: "Marco de colaboración, cada comunidad define su protocolo", description: "Principios compartidos + compromiso de ayuda. Autonomía en implementación." },
            { id: "opt-no", label: "No formalizar: confianza y coordinación informal", description: "La relación entre comunidades basta. Protocolos rígidos frenan la agilidad." },
        ],
        parametros: {
            votingMinutes: 21 * 24 * 60,
            minParticipants: 25,
            minPercent: 35,
            threshold: 60,
            urgency: "high",
            votingEndsAt: iso(21),
            meritWeighting: { enabled: true, maxBonus: 1, area: "politica" },
        },
        estado: "pendiente",
        delegaciones: [
            {
                id: "del-amina-a-jorge-emergencias",
                delegator_user: "perfil-amina-diallo",
                delegate_user: "perfil-jorge-martinez",
                topic: "global:red-hermanas",
                scope: "global",
                scope_ref: "red-hermanas",
                created_at: pastIso(1),
                expires_at: iso(20),
                revoked_at: null,
            },
            {
                id: "del-yuki-a-pablo-emergencias",
                delegator_user: "perfil-yuki-tanaka",
                delegate_user: "perfil-pablo-herrera",
                topic: "global:red-hermanas",
                scope: "global",
                scope_ref: "red-hermanas",
                created_at: pastIso(1),
                expires_at: iso(20),
                revoked_at: null,
            },
            {
                id: "del-elena-a-maria-emergencias",
                delegator_user: "perfil-elena-vazquez",
                delegate_user: "perfil-maria-gonzalez",
                topic: "global:red-hermanas",
                scope: "global",
                scope_ref: "red-hermanas",
                created_at: pastIso(1),
                expires_at: iso(20),
                revoked_at: null,
            },
        ],
        fechaCreacion: iso(0),
        autor: "perfil-maria-gonzalez",
        adjuntos: [
            { tipo: "link", valor: "https://wiki.starseed.os/emergencias/protocolo-intercomunitario", etiqueta: "Borrador protocolo en wiki" },
            { tipo: "link", valor: "https://example.org/catalogo-tecno/TEC-019-red-mesh", etiqueta: "Ficha TEC-019: Red mesh para alertas" },
            { tipo: "file", valor: "inventario-recursos-compartidos.xlsx", etiqueta: "Inventario recursos (ejemplo)" },
        ],
    },
];

export function decisionesPorComunidad(comunidad: DecisionEstudio["comunidad"]): DecisionEstudio[] {
    return decisionesEjemplo.filter((d) => d.comunidad === comunidad);
}

export function decisionesPorEstado(estado: DecisionEstudio["estado"]): DecisionEstudio[] {
    return decisionesEjemplo.filter((d) => d.estado === estado);
}

export function decisionPorId(id: string): DecisionEstudio | undefined {
    return decisionesEjemplo.find((d) => d.id === id);
}