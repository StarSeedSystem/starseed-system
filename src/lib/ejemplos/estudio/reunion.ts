// src/lib/ejemplos/estudio/reunion.ts
// Reunión con orden del día, acuerdos y tareas
// Basado en AssemblyData de src/lib/governance/types.ts y tipos de eventos

export interface ReunionEstudio {
    ejemplo: true;
    id: string;
    comunidad: "semilla-del-sur" | "fruto-norte" | "fruto-este";
    titulo: string;
    tipo: "asamblea" | "coordinacion" | "planificacion" | "evaluacion";
    fecha: string; // ISO
    horaInicio: string; // HH:mm
    horaFin: string; // HH:mm
    lugar: string;
    modalidad: "presencial" | "hibrida" | "virtual";
    enlaceVirtual?: string;
    convocadaPor: string; // perfil id
    facilitadora: string; // perfil id
    secretaria: string; // perfil id
    asistentes: { perfilId: string; rol: "miembro" | "invitado" | "observador"; delegadaDe?: string }[];
    ordenDelDia: PuntoOrdenDelDia[];
    acuerdos: Acuerdo[];
    tareas: TareaAcordada[];
    acta: string; // resumen narrativo
    proximaReunion?: { fecha: string; titulo: string };
    adjuntos: { tipo: string; valor: string; etiqueta?: string }[];
}

export interface PuntoOrdenDelDia {
    orden: number;
    titulo: string;
    descripcion: string;
    responsable: string; // perfil id
    tiempoEstimadoMin: number;
    tipo: "informacion" | "debate" | "decision" | "seguimiento";
    resultado?: "aprobado" | "rechazado" | "pospuesto" | "informado" | "en_proceso";
    notas?: string;
}

export interface Acuerdo {
    id: string;
    puntoOrden: number;
    descripcion: string;
    tipo: "consentimiento" | "mayoria_cualificada" | "mayoria_simple" | "delegacion" | "compromiso";
    votacion?: { aFavor: number; enContra: number; abstenciones: number; total: number };
    responsableEjecucion: string; // perfil id
    fechaLimite?: string; // ISO
    estado: "pendiente" | "en_curso" | "completada" | "bloqueada";
}

export interface TareaAcordada {
    id: string;
    acuerdoId: string;
    titulo: string;
    descripcion: string;
    responsable: string; // perfil id
    fechaLimite: string; // ISO
    prioridad: "alta" | "media" | "baja";
    estado: "pendiente" | "en_curso" | "completada" | "cancelada";
    etiquetas: string[];
}

const NOW = Date.now();
const DAY = 86_400_000;

function iso(daysOffset: number): string {
    return new Date(NOW + daysOffset * DAY).toISOString();
}

function pastIso(daysAgo: number): string {
    return new Date(NOW - daysAgo * DAY).toISOString();
}

export const reunionEjemplo: ReunionEstudio = {
    ejemplo: true,
    id: "reunion-asamblea-2026-11-20",
    comunidad: "semilla-del-sur",
    titulo: "Asamblea General Ordinaria de Noviembre 2026",
    tipo: "asamblea",
    fecha: pastIso(2),
    horaInicio: "19:00",
    horaFin: "21:30",
    lugar: "Centro Social Semilla del Sur, Sala Principal",
    modalidad: "hibrida",
    enlaceVirtual: "https://jitsi.starseed.os/semilla-sur-asamblea-nov26",
    convocadaPor: "perfil-elena-vazquez",
    facilitadora: "perfil-maria-gonzalez",
    secretaria: "perfil-sofia-rivera",
    asistentes: [
        { perfilId: "perfil-maria-gonzalez", rol: "miembro" },
        { perfilId: "perfil-ahmed-hassan", rol: "miembro" },
        { perfilId: "perfil-lucia-fernandez", rol: "miembro" },
        { perfilId: "perfil-carlos-mendez", rol: "miembro" },
        { perfilId: "perfil-sofia-rivera", rol: "miembro" },
        { perfilId: "perfil-david-okonkwo", rol: "miembro" },
        { perfilId: "perfil-elena-vazquez", rol: "miembro" },
        { perfilId: "perfil-marco-rossi", rol: "miembro" },
        { perfilId: "perfil-amina-diallo", rol: "invitado", delegadaDe: "fruto-norte" },
        { perfilId: "perfil-yuki-tanaka", rol: "invitado", delegadaDe: "fruto-este" },
        { perfilId: "perfil-jorge-martinez", rol: "observador" },
        { perfilId: "perfil-pablo-herrera", rol: "observador" },
    ],
    ordenDelDia: [
        {
            orden: 1,
            titulo: "Lectura y aprobación del acta anterior (Octubre 2026)",
            descripcion: "Revisión rápida del acta de la asamblea del 23 de octubre. Corrección de un dato: presupuesto de compostaje era 6.000 € no 8.000 €.",
            responsable: "perfil-sofia-rivera",
            tiempoEstimadoMin: 5,
            tipo: "informacion",
            resultado: "aprobado",
            notas: "Acta aprobada por consentimiento con la corrección anotada.",
        },
        {
            orden: 2,
            titulo: "Informe de tesorería: situación económica noviembre 2026",
            descripcion: "Presentación de ingresos (cuotas, donaciones, actividades), gastos (alquiler, suministros, materiales), saldo y previsiones. Fondo de reserva: 4.200 €.",
            responsable: "perfil-elena-vazquez",
            tiempoEstimadoMin: 15,
            tipo: "informacion",
            resultado: "informado",
            notas: "Se acuerda presentar balance trimestral en wiki.",
        },
        {
            orden: 3,
            titulo: "Seguimiento propuestas en curso: Agua de lluvia, Cooperativa solar, Cocina solar",
            descripcion: "Estado de las 3 propuestas abiertas. Agua de lluvia: en debate (votación en 12 días). Cooperativa solar: aprobada, pendiente constitución legal. Cocina solar: recién publicada.",
            responsable: "perfil-carlos-mendez",
            tiempoEstimadoMin: 10,
            tipo: "seguimiento",
            resultado: "informado",
            notas: "Se pide a Ahmed coordinar gestoría para cooperativa solar.",
        },
        {
            orden: 4,
            titulo: "Decisión: Nuevo horario de invierno del Centro Social",
            descripcion: "Votación de la propuesta de horario 10:00–21:00 (noviembre-marzo). Resultado: aprobada por consentimiento (31 a favor, 12 mantener, 8 ampliar fin de semana).",
            responsable: "perfil-sofia-rivera",
            tiempoEstimadoMin: 10,
            tipo: "decision",
            resultado: "aprobado",
            notas: "Entrada en vigor 1 de diciembre. Comunicar en cartelera y redes.",
        },
        {
            orden: 5,
            titulo: "Debate: Apertura FabLab domingos (piloto 3 meses)",
            descripcion: "Propuesta de Ahmed para abrir FabLab domingos 10:00–14:00 con turnos voluntarios. Debate sobre seguridad, mantenimiento, inclusión. Queda en votación (cierra en 10 días).",
            responsable: "perfil-ahmed-hassan",
            tiempoEstimadoMin: 20,
            tipo: "debate",
            resultado: "en_proceso",
            notas: "Principales dudas: quién cubre turnos, seguro, limpieza. Se crea grupo de trabajo.",
        },
        {
            orden: 6,
            titulo: "Planificación: Encuentro intercomunitario trimestral (diciembre)",
            descripcion: "Definir fechas, programa, logística, alojamiento y presupuesto para el encuentro de las 3 comunidades hermanas (19-20 diciembre).",
            responsable: "perfil-maria-gonzalez",
            tiempoEstimadoMin: 15,
            tipo: "planificacion",
            resultado: "aprobado",
            notas: "Fechas confirmadas 19-20 dic. Presupuesto 2.500 € (alojamiento, comida, materiales).",
        },
        {
            orden: 7,
            titulo: "Ruegos y preguntas",
            descripcion: "Espacio abierto para intervenciones breves (max 3 min). Temas: reparación tejado ludoteca, nueva impresora 3D residinas, calendario talleres 2025.",
            responsable: "perfil-maria-gonzalez",
            tiempoEstimadoMin: 15,
            tipo: "informacion",
            resultado: "informado",
            notas: "Tejado ludoteca: Marco presupuesta reparación (800 €). Impresora resina: Ahmed trae 3 presupuestos. Calendario 2025: Lucía coordina.",
        },
    ],
    acuerdos: [
        {
            id: "acuerdo-acta-octubre",
            puntoOrden: 1,
            descripcion: "Aprobar acta de asamblea de octubre 2026 con corrección de presupuesto de compostaje (6.000 €).",
            tipo: "consentimiento",
            responsableEjecucion: "perfil-sofia-rivera",
            fechaLimite: pastIso(1),
            estado: "completada",
        },
        {
            id: "acuerdo-horario-invierno",
            puntoOrden: 4,
            descripcion: "Establecer horario de invierno 10:00–21:00 (nov-mar) para Centro Social. Entrada en vigor 1 diciembre.",
            tipo: "consentimiento",
            votacion: { aFavor: 31, enContra: 0, abstenciones: 20, total: 51 },
            responsableEjecucion: "perfil-sofia-rivera",
            fechaLimite: iso(8),
            estado: "en_curso",
        },
        {
            id: "acuerdo-encuentro-diciembre",
            puntoOrden: 6,
            descripcion: "Confirmar encuentro intercomunitario 19-20 diciembre en Semilla del Sur. Presupuesto 2.500 €. Alojamiento en familias anfitrionas.",
            tipo: "mayoria_simple",
            votacion: { aFavor: 42, enContra: 3, abstenciones: 6, total: 51 },
            responsableEjecucion: "perfil-maria-gonzalez",
            fechaLimite: iso(30),
            estado: "en_curso",
        },
        {
            id: "acuerdo-grupo-trabajo-fablab-domingos",
            puntoOrden: 5,
            descripcion: "Crear grupo de trabajo (Ahmed, Marco, Lucía, 2 voluntarios) para definir protocolo seguridad, turnos y seguro para apertura FabLab domingos. Informe en 2 semanas.",
            tipo: "compromiso",
            responsableEjecucion: "perfil-ahmed-hassan",
            fechaLimite: iso(14),
            estado: "en_curso",
        },
        {
            id: "acuerdo-reparacion-tejado-ludoteca",
            puntoOrden: 7,
            descripcion: "Aprobar reparación tejado ludoteca (presupuesto Marco: 800 €). Fondos de mantenimiento. Inicio enero 2025.",
            tipo: "mayoria_simple",
            votacion: { aFavor: 45, enContra: 1, abstenciones: 5, total: 51 },
            responsableEjecucion: "perfil-marco-rossi",
            fechaLimite: iso(45),
            estado: "pendiente",
        },
        {
            id: "acuerdo-coordinacion-calendario-2025",
            puntoOrden: 7,
            descripcion: "Lucía coordina calendario de talleres y eventos 2025. Borrador para asamblea enero.",
            tipo: "compromiso",
            responsableEjecucion: "perfil-lucia-fernandez",
            fechaLimite: iso(60),
            estado: "pendiente",
        },
    ],
    tareas: [
        {
            id: "tarea-comunicar-horario",
            acuerdoId: "acuerdo-horario-invierno",
            titulo: "Comunicar nuevo horario en cartelera, web, redes y grupos de mensajería",
            descripcion: "Diseñar cartel, actualizar web, publicar en Telegram, Signal y lista de correo. Incluir gráfico comparativo.",
            responsable: "perfil-sofia-rivera",
            fechaLimite: iso(5),
            prioridad: "alta",
            estado: "en_curso",
            etiquetas: ["comunicación", "diseño", "web"],
        },
        {
            id: "acuerdo-gestoria-cooperativa",
            acuerdoId: "acuerdo-encuentro-diciembre",
            titulo: "Contactar gestoría para constitución cooperativa solar",
            descripcion: "Solicitar 3 presupuestos a gestorías especializadas en cooperativas energéticas. Presentar en próxima asamblea.",
            responsable: "perfil-ahmed-hassan",
            fechaLimite: iso(20),
            prioridad: "alta",
            estado: "pendiente",
            etiquetas: ["legal", "cooperativa", "energia"],
        },
        {
            id: "tarea-protocolo-fablab",
            acuerdoId: "acuerdo-grupo-trabajo-fablab-domingos",
            titulo: "Redactar protocolo de seguridad y turnos para FabLab domingos",
            descripcion: "Incluir: aforo máx, EPIs obligatorios, responsable de turno, checklist limpieza, seguro, reserva previa.",
            responsable: "perfil-ahmed-hassan",
            fechaLimite: iso(14),
            prioridad: "alta",
            estado: "en_curso",
            etiquetas: ["seguridad", "protocolo", "fablab"],
        },
        {
            id: "tarea-presupuesto-tejado",
            acuerdoId: "acuerdo-reparacion-tejado-ludoteca",
            titulo: "Gestionar 2 presupuestos más para reparación tejado ludoteca",
            descripcion: "Contactar 2 carpinteros/tejadillos más. Comparar con presupuesto de Marco (800 €). Decidir en enero.",
            responsable: "perfil-marco-rossi",
            fechaLimite: iso(30),
            prioridad: "media",
            estado: "pendiente",
            etiquetas: ["mantenimiento", "presupuestos", "ludoteca"],
        },
        {
            id: "tarea-logistica-encuentro",
            acuerdoId: "acuerdo-encuentro-diciembre",
            titulo: "Coordinar logística encuentro intercomunitario: alojamiento, comidas, transporte",
            descripcion: "Asignar familias anfitrionas (15 plazas Semilla, 10 Fruto Norte, 10 Fruto Este). Menús (Sofía). Transporte compartido (Jorge).",
            responsable: "perfil-maria-gonzalez",
            fechaLimite: iso(25),
            prioridad: "alta",
            estado: "en_curso",
            etiquetas: ["logística", "intercomunitario", "alojamiento"],
        },
        {
            id: "tarea-calendario-2025",
            acuerdoId: "acuerdo-coordinacion-calendario-2025",
            titulo: "Elaborar borrador calendario talleres/eventos 2025",
            descripcion: "Recoger propuestas de todos los grupos. Estacionalidad. Equilibrio pilares. Borrador para asamblea enero.",
            responsable: "perfil-lucia-fernandez",
            fechaLimite: iso(55),
            prioridad: "media",
            estado: "pendiente",
            etiquetas: ["planificación", "calendario", "cultural"],
        },
    ],
    acta: "La asamblea general ordinaria de noviembre 2026 se celebró el 20 de noviembre a las 19:00 en el Centro Social Semilla del Sur, con modalidad híbrida (Jitsi). Asistieron 12 personas (9 miembros, 2 invitadas de comunidades hermanas, 1 observador). La facilitadora fue María González y la secretaria Sofía Rivera. Se aprobó el acta anterior con una corrección menor. Se informó de la situación económica: saldo positivo, fondo de reserva 4.200 €. Las propuestas de agua de lluvia, cooperativa solar y cocina solar están en distintos estados. Se aprobó por consentimiento el nuevo horario de invierno (10:00–21:00). Quedó en votación la apertura del FabLab los domingos (piloto 3 meses). Se planificó el encuentro intercomunitario para 19-20 diciembre con presupuesto de 2.500 €. En ruegos y preguntas surgieron: reparación tejado ludoteca (aprobada, 800 €), nueva impresora 3D resinas (Ahmed trae presupuestos), calendario 2025 (Lucía coordina). La asamblea finalizó a las 21:30.",
    proximaReunion: { fecha: iso(28), titulo: "Asamblea General Ordinaria de Diciembre 2026" },
    adjuntos: [
        { tipo: "file", valor: "acta-completa-noviembre-2026.pdf", etiqueta: "Acta completa firmada (ejemplo)" },
        { tipo: "file", valor: "tesoreria-noviembre-2026.xlsx", etiqueta: "Detalle tesorería (ejemplo)" },
        { tipo: "link", valor: "https://jitsi.starseed.os/semilla-sur-asamblea-nov26", etiqueta: "Grabación Jitsi (ejemplo)" },
        { tipo: "link", valor: "https://wiki.starseed.os/semilla-sur/asambleas/2026-11", etiqueta: "Acta en wiki" },
    ],
};

export function reunionPorId(id: string): ReunionEstudio | undefined {
    return reunionEjemplo.id === id ? reunionEjemplo : undefined;
}