// src/lib/ejemplos/estudio/tipos.ts
// Tipos para los datos de ejemplo de la comunidad de estudio.
// Reutiliza tipos del OS donde existen; define los que faltan aquí.

import type { OsPage, OsGroup, OsEvent } from "@/lib/os-social";
import type { NormalizedPost } from "@/lib/social-posts";
import type { Proposal, ProposalVote, ProposalStatus } from "@/lib/governance/types";
import type { PoliticalMeta } from "@/lib/governance/political";
import type { GalleryImage } from "@/lib/entity-layout";
import type { CursoOssu } from "@/lib/education/ossu";
import type { Badge, ProfileBadge } from "@/lib/badges/badges";
import type { OKFMemoryLike } from "@/lib/okf";
import type { EntradaTraductor, ResultadoTraductorHerramienta } from "@/lib/traductor/herramienta-astraura";
import type { MarcaBot } from "@/lib/agentes-red/marca-bot";

// ── Marca de dato ficticio ─────────────────────────────────────────────────
export interface EsEjemplo {
    ejemplo: true;
    /** Identificador humano del dato ficticio (para depuración). */
    idEjemplo: string;
}

// ── Perfil de estudio ──────────────────────────────────────────────────────
export interface PerfilEstudio {
    id: string;
    nombre: string;
    handle: string;
    avatar: string;
    bio: string;
    procedencia: string;
    intereses: string[];
    rol: "miembro" | "coordinador" | "mentor" | "visitante";
    fechaUnion: string;
    accent: string;
    badges: string[]; // códigos de insignias
    ejemplo: true;
    idEjemplo: string;
}

// ── Página de estudio (extiende OsPage) ────────────────────────────────────
export interface PaginaEstudio extends OsPage, EsEjemplo {
    kind: "comunidad" | "proyecto" | "pagina";
    descripcionLarga: string;
    instalaciones: string[];
    horario: string;
    contacto: { email?: string; telefono?: string; matriz?: string };
    enlacesExternos: { label: string; url: string }[];
}

// ── Grupo de estudio (extiende OsGroup) ────────────────────────────────────
export interface GrupoEstudio extends OsGroup, EsEjemplo {
    proposito: string;
    reunionHabitual: string; // ej. "Martes 19:00"
    coordinador: string; // id de PerfilEstudio
    recursosCompartidos: { nombre: string; tipo: string; url?: string }[];
}

// ── Evento de estudio (extiende OsEvent) ───────────────────────────────────
export interface EventoEstudio extends Omit<OsEvent, "organizerSlug" | "attendeeCount">, EsEjemplo {
    system: "cultural" | "politico";
    cover: string;
    endsAt: string;
    online: boolean;
    organizer: string;
    organizerAvatar: string;
    organizerPageSlug: string;
    attendees: number;
    accent: string;
    tipoDetalle: "taller" | "encuentro" | "curso" | "asamblea" | "fiesta" | "mercado" | "ritual";
    publicoObjetivo: string;
    requiereInscripcion: boolean;
    cupo?: number;
    materiales?: string[];
    colaboradores: string[]; // ids de PaginaEstudio/GrupoEstudio
    organizerSlug?: string;
    attendeeCount?: number;
}

// ── Propuesta política de estudio (extiende Proposal) ──────────────────────
export interface PropuestaEstudio extends Proposal, EsEjemplo {
    meta: PoliticalMeta & { tecnologiaApropiada: string; fuenteTecnologia: string };
    votosDetalle: PropuestaVotoDetalle[];
}

export interface PropuestaVotoDetalle {
    opcion: string;
    votos: number;
    porcentaje: number;
    delegados: number;
}

// ── Decisión democrática ───────────────────────────────────────────────────
export interface DecisionDemocratica {
    id: string;
    propuestaId: string;
    titulo: string;
    estado: "aprobada" | "rechazada" | "ejecutada" | "expirada";
    fechaDecision: string;
    participacion: { total: number; porcentaje: number };
    resultado: { opcion: string; votos: number; porcentaje: number }[];
    delegaciones: DelegacionDetalle[];
    mandato?: MandatoEjecucion;
    ejemplo: true;
    idEjemplo: string;
}

export interface DelegacionDetalle {
    delegante: string; // nombre
    delegado: string; // nombre
    tema: string;
    fecha: string;
    caduca: string;
}

export interface MandatoEjecucion {
    responsable: string;
    estado: "pendiente" | "en_ejecucion" | "completado";
    avances: { fecha: string; nota: string; progreso: number }[];
}

// ── Reunión con orden del día ──────────────────────────────────────────────
export interface ReunionEstudio {
    id: string;
    titulo: string;
    fecha: string;
    duracionMin: number;
    lugar: string;
    asistentes: string[]; // nombres
    ordenDelDia: PuntoOrdenDelDia[];
    acuerdos: Acuerdo[];
    tareas: TareaAcuerdo[];
    acta: string;
    ejemplo: true;
    idEjemplo: string;
}

export interface PuntoOrdenDelDia {
    orden: number;
    titulo: string;
    descripcion: string;
    responsable?: string;
    duracionEstimadaMin: number;
    estado: "pendiente" | "en_curso" | "hecho";
}

export interface Acuerdo {
    punto: number;
    descripcion: string;
    tipo: "decision" | "compromiso" | "informacion";
    votacion?: { si: number; no: number; abstencion: number };
}

export interface TareaAcuerdo {
    id: string;
    acuerdoId: number;
    descripcion: string;
    responsable: string;
    fechaLimite: string;
    estado: "pendiente" | "en_curso" | "hecha";
}

// ── Presupuesto común ──────────────────────────────────────────────────────
export interface LineaPresupuesto {
    id: string;
    categoria: string;
    concepto: string;
    ingresos: number;
    gastos: number;
    saldo: number;
    nota: string;
    ejemplo: true;
    idEjemplo: string;
    fuente?: string; // para datos reales
}

export interface PresupuestoComun {
    periodo: string;
    totalIngresos: number;
    totalGastos: number;
    saldoFinal: number;
    lineas: LineaPresupuesto[];
    actualizado: string;
    ejemplo: true;
    idEjemplo: string;
}

// ── Entrada Wiki ───────────────────────────────────────────────────────────
export interface EntradaWikiEstudio extends OKFMemoryLike, EsEjemplo {
    contenido: string;
    categoria: "tecnologia" | "ecologia" | "gobernanza" | "educacion" | "cultura" | "salud";
    etiquetas: string[];
    fuente: string; // URL o referencia real
    verificada: boolean;
    enlacesWiki: string[]; // nombres de otras entradas [[...]]
}

// ── Ruta de aprendizaje ────────────────────────────────────────────────────
export interface RutaAprendizajeEstudio {
    id: string;
    titulo: string;
    descripcion: string;
    areas: string[];
    cursos: CursoRuta[];
    duracionEstimadaSemanas: number;
    nivel: "inicial" | "intermedio" | "avanzado";
    requisitosPrevios: string[];
    ejemplo: true;
    idEjemplo: string;
}

export interface CursoRuta {
    orden: number;
    titulo: string;
    url: string;
    anfitrion: string;
    duracion: string;
    esfuerzo: string;
    opcional: boolean;
    completado: boolean;
    nodoOssu: string;
}

// ── Insignias y mentoría ───────────────────────────────────────────────────
export interface InsigniaEstudio extends Badge, EsEjemplo {
    criterioVisible: string;
    area: "educacion" | "cultura" | "politica" | "general";
    quienesLaTienen: string[]; // nombres de perfiles
}

export interface MentoriaEstudio {
    id: string;
    mentor: string; // nombre
    aprendiz: string; // nombre
    tema: string;
    fechaInicio: string;
    frecuencia: string; // ej. "Quincenal"
    objetivos: string[];
    estado: "activa" | "pausada" | "finalizada";
    notas: string;
    ejemplo: true;
    idEjemplo: string;
}

// ── Multiverso: cuerpos y vínculos ─────────────────────────────────────────
export interface CuerpoMultiverso {
    id: string;
    nombre: string;
    avatar: string;
    perfilId: string; // id de PerfilEstudio
    atributos: Record<string, number>; // ej. { creatividad: 8, tecnica: 6, empatia: 9 }
    ubicacion: "plaza" | "fabLab" | "huerto" | "cocina" | "ludoteca" | "salaPaz";
    ejemplo: true;
    idEjemplo: string;
}

export interface VinculoMultiverso {
    id: string;
    origenId: string;
    destinoId: string;
    tipo: "mentor" | "aprendiz" | "pareja" | "rival" | "aliado" | "delegacion" | "supervision" | "hermandad";
    fuerza: number; // 0-1
    bidireccional: boolean;
    motivo: string;
    creadoEn: number;
    ejemplo: true;
    idEjemplo: string;
}

// ── Sala XR ────────────────────────────────────────────────────────────────
export interface EscenaXREstudio {
    id: string;
    nombre: string;
    descripcion: string;
    tipo: "escena" | "juego";
    portada: string;
    etiquetas: string[];
    capacidad: number;
    modoRecomendado: "vr-inmersivo" | "ar-passthrough" | "3d-pantalla";
    elementos: ElementoEscena[];
    creadoPor: string; // nombre
    ejemplo: true;
    idEjemplo: string;
}

export interface ElementoEscena {
    id: string;
    tipo: "modelo3d" | "imagen" | "audio" | "texto" | "portal" | "zona";
    posicion: [number, number, number];
    rotacion: [number, number, number];
    escala: [number, number, number];
    datos: Record<string, unknown>;
}

// ── Galería ────────────────────────────────────────────────────────────────
export interface ObraGaleriaEstudio extends GalleryImage, EsEjemplo {
    titulo: string;
    autor: string; // nombre real o ficticio
    año: number;
    tecnica: string;
    descripcion: string;
    licencia: string;
    urlFuente: string;
    categoria: "fotografia" | "ilustracion" | "modelado3d" | "arte-generativo" | "instalacion" | "video";
    etiquetas: string[];
}

// ── Pizarra ────────────────────────────────────────────────────────────────
export interface PizarraEstudio {
    id: string;
    titulo: string;
    contenido: string; // markdown con elementos de pizarra
    colaboradores: string[]; // nombres
    creadoEn: string;
    actualizadoEn: string;
    etiquetas: string[];
    ejemplo: true;
    idEjemplo: string;
}

// ── Traductor ──────────────────────────────────────────────────────────────
export interface EjemploTraductor {
    id: string;
    textoOriginal: string;
    idiomaOrigen: string;
    idiomaDestino: string;
    textoTraducido: string;
    motor: string;
    contexto: "chat" | "documento" | "voz";
    tono: "neutro" | "formal" | "cercano";
    marcaNoTraducida: string; // ej. "StarSeed", "OSSU"
    ejemplo: true;
    idEjemplo: string;
}

// ── Exportación unificada ──────────────────────────────────────────────────
export interface DatosEstudioCompletos {
    perfiles: PerfilEstudio[];
    paginas: PaginaEstudio[];
    grupos: GrupoEstudio[];
    eventos: EventoEstudio[];
    propuestas: PropuestaEstudio[];
    decisiones: DecisionDemocratica[];
    reuniones: ReunionEstudio[];
    presupuesto: PresupuestoComun;
    wiki: EntradaWikiEstudio[];
    rutaAprendizaje: RutaAprendizajeEstudio[];
    insignias: InsigniaEstudio[];
    mentorias: MentoriaEstudio[];
    cuerposMultiverso: CuerpoMultiverso[];
    vinculosMultiverso: VinculoMultiverso[];
    escenaXR: EscenaXREstudio[];
    galeria: ObraGaleriaEstudio[];
    pizarras: PizarraEstudio[];
    traductor: EjemploTraductor[];
}
