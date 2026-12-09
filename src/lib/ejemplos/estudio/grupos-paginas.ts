// src/lib/ejemplos/estudio/grupos-paginas.ts
// Grupos y páginas de la comunidad de estudio "Semilla del Sur" y comunidades hermanas
// Basados en tipos OsGroup y OsPage de src/lib/os-social.ts

import type { OsGroup, OsPage } from "@/lib/os-social";
import { diceBearAvatar, picsumCover } from "@/data/sample-entities";
import { groupSlug, pageSlug } from "@/lib/entity-links";

export interface GrupoEstudio extends OsGroup {
    ejemplo: true;
    comunidad: "semilla-del-sur" | "fruto-norte" | "fruto-este";
    coordinadores: string[]; // ids de perfiles
    horario: string;
    lugar: string;
}

export interface PaginaEstudio extends OsPage {
    ejemplo: true;
    comunidad: "semilla-del-sur" | "fruto-norte" | "fruto-este";
    duenio: string; // id de perfil
    horarioApertura?: string;
    servicios: string[];
}

function avatar(seed: string) {
    return diceBearAvatar(seed, "glass");
}

function cover(seed: string) {
    return picsumCover(seed, 800, 400);
}

// ─────────────────────────────────────────────────────────────────────────────
// GRUPOS (6 grupos: asamblea, círculo, colectivo)
// ─────────────────────────────────────────────────────────────────────────────

export const gruposEjemplo: GrupoEstudio[] = [
    {
        ejemplo: true,
        id: "grupo-asamblea-general",
        slug: groupSlug({ id: "grupo-asamblea-general", name: "Asamblea General Semilla del Sur" }),
        name: "Asamblea General Semilla del Sur",
        kind: "asamblea",
        description: "Órgano de decisión soberana de la comunidad. Reuniones quincenales para decisiones por consentimiento, revisión de propuestas y rendición de cuentas.",
        tags: ["gobernanza", "decisiones", "consentimiento", "soberanía"],
        accent: "#DC143C",
        avatarUrl: avatar("asamblea-general-semilla"),
        coverUrl: cover("asamblea-general-semilla"),
        memberCount: 42,
        lat: 36.721,
        lng: -4.421,
        placeLabel: "Centro Social Semilla del Sur, Sala Principal",
        isSample: true,
        comunidad: "semilla-del-sur",
        coordinadores: ["perfil-maria-gonzalez", "perfil-elena-vazquez"],
        horario: "Miércoles alternos 19:00–21:00",
        lugar: "Centro Social Semilla del Sur, Sala Principal",
    },
    {
        ejemplo: true,
        id: "grupo-circulo-paz",
        slug: groupSlug({ id: "grupo-circulo-paz", name: "Círculo de Paz y Mediación" }),
        name: "Círculo de Paz y Mediación",
        kind: "circulo",
        description: "Espacio semanal de práctica de comunicación no violenta, círculos restaurativos y mediación de conflictos. Abierto a toda la comunidad y vecindario.",
        tags: ["paz", "mediación", "comunicación-no-violenta", "restaurativo"],
        accent: "#10B981",
        avatarUrl: avatar("circulo-paz-semilla"),
        coverUrl: cover("circulo-paz-semilla"),
        memberCount: 28,
        lat: 36.721,
        lng: -4.421,
        placeLabel: "Centro Social Semilla del Sur, Rincón Acústico",
        isSample: true,
        comunidad: "semilla-del-sur",
        coordinadores: ["perfil-maria-gonzalez"],
        horario: "Martes 18:00–20:00",
        lugar: "Centro Social Semilla del Sur, Rincón Acústico",
    },
    {
        ejemplo: true,
        id: "grupo-colectivo-musica",
        slug: groupSlug({ id: "grupo-colectivo-musica", name: "Colectivo Musical Raíces" }),
        name: "Colectivo Musical Raíces",
        kind: "colectivo",
        description: "Ensamble abierto de músicas del mundo, folk y experimental. Ensayos abiertos, jam sessions y organización de conciertos en la agenda cultural.",
        tags: ["música", "ensamble", "conciertos", "folk", "world-music"],
        accent: "#39FF14",
        avatarUrl: avatar("colectivo-musica-semilla"),
        coverUrl: cover("colectivo-musica-semilla"),
        memberCount: 19,
        lat: 36.721,
        lng: -4.421,
        placeLabel: "Centro Social Semilla del Sur, Cafetería/Escenario",
        isSample: true,
        comunidad: "semilla-del-sur",
        coordinadores: ["perfil-lucia-fernandez"],
        horario: "Jueves 19:30–21:30 (ensayo) / Sábados 20:00 (jam)",
        lugar: "Centro Social Semilla del Sur, Cafetería/Escenario",
    },
    {
        ejemplo: true,
        id: "grupo-colectivo-fablab",
        slug: groupSlug({ id: "grupo-colectivo-fablab", name: "Colectivo FabLab y Repair Café" }),
        name: "Colectivo FabLab y Repair Café",
        kind: "colectivo",
        description: "Taller abierto de fabricación digital, electrónica, reparación y hardware libre. Sesiones guiadas y autogestionadas. Repair Café mensual abierto al público.",
        tags: ["fablab", "repair-café", "electrónica", "impresión-3d", "hardware-libre", "reparación"],
        accent: "#007FFF",
        avatarUrl: avatar("colectivo-fablab-semilla"),
        coverUrl: cover("colectivo-fablab-semilla"),
        memberCount: 31,
        lat: 36.721,
        lng: -4.421,
        placeLabel: "Centro Social Semilla del Sur, FabLab",
        isSample: true,
        comunidad: "semilla-del-sur",
        coordinadores: ["perfil-ahmed-hassan", "perfil-marco-rossi"],
        horario: "Lunes–Viernes 10:00–20:00 (abierto) / Sábado 10:00–14:00 (Repair Café mensual)",
        lugar: "Centro Social Semilla del Sur, FabLab",
    },
    {
        ejemplo: true,
        id: "grupo-circulo-huerto",
        slug: groupSlug({ id: "grupo-circulo-huerto", name: "Círculo de Huerto y Compostaje" }),
        name: "Círculo de Huerto y Compostaje",
        kind: "circulo",
        description: "Grupo de trabajo del huerto comunitario regenerativo y programa de compostaje comunitario. Planificación de cultivos, turnos de riego, gestión de compostadoras.",
        tags: ["huerto", "compostaje", "agricultura-regenerativa", "soberanía-alimentaria", "semillas"],
        accent: "#10B981",
        avatarUrl: avatar("circulo-huerto-semilla"),
        coverUrl: cover("circulo-huerto-semilla"),
        memberCount: 24,
        lat: 36.721,
        lng: -4.421,
        placeLabel: "Huerto Comunitario Semilla del Sur",
        isSample: true,
        comunidad: "semilla-del-sur",
        coordinadores: ["perfil-carlos-mendez"],
        horario: "Lunes, Miércoles, Viernes 8:00–10:00 / Sábados 10:00–13:00 (jornadas abiertas)",
        lugar: "Huerto Comunitario Semilla del Sur",
    },
    {
        ejemplo: true,
        id: "grupo-colectivo-ludoteca",
        slug: groupSlug({ id: "grupo-colectivo-ludoteca", name: "Colectivo Ludoteca y Juego Libre" }),
        name: "Colectivo Ludoteca y Juego Libre",
        kind: "colectivo",
        description: "Espacio de juego libre para niñas/os y familias. Colección de 120+ juegos cooperativos, de mesa, construcción y simbólicos. Talleres de creación de juegos.",
        tags: ["ludoteca", "juego-libre", "infancia", "familias", "juegos-cooperativos", "creación-juegos"],
        accent: "#F472B6",
        avatarUrl: avatar("colectivo-ludoteca-semilla"),
        coverUrl: cover("colectivo-ludoteca-semilla"),
        memberCount: 35,
        lat: 36.721,
        lng: -4.421,
        placeLabel: "Centro Social Semilla del Sur, Ludoteca",
        isSample: true,
        comunidad: "semilla-del-sur",
        coordinadores: ["perfil-david-okonkwo"],
        horario: "Martes–Viernes 16:00–19:00 / Sábados 11:00–14:00",
        lugar: "Centro Social Semilla del Sur, Ludoteca",
    },
];

// ─────────────────────────────────────────────────────────────────────────────
// PÁGINAS (4 páginas: música, FabLab/Repair Café, huerto/compostaje, cocina abierta)
// ─────────────────────────────────────────────────────────────────────────────

export const paginasEjemplo: PaginaEstudio[] = [
    {
        ejemplo: true,
        id: "pagina-musica",
        slug: pageSlug({ id: "pagina-musica", title: "Música en Semilla del Sur", kind: "pagina" }),
        name: "Música en Semilla del Sur",
        kind: "pagina",
        description: "Agenda musical del centro social: conciertos, jam sessions, talleres de luthería, clases de instrumentos y espacio de ensayo para el Colectivo Musical Raíces.",
        tags: ["música", "conciertos", "talleres", "luthería", "ensayo", "agenda-cultural"],
        accent: "#39FF14",
        avatarUrl: avatar("pagina-musica-semilla"),
        coverUrl: cover("pagina-musica-semilla"),
        memberCount: 56,
        lat: 36.721,
        lng: -4.421,
        placeLabel: "Centro Social Semilla del Sur",
        isSample: true,
        comunidad: "semilla-del-sur",
        duenio: "perfil-lucia-fernandez",
        horarioApertura: "Miércoles–Sábado 17:00–23:00",
        servicios: ["Escenario", "Equipo PA", "Sala de ensayo", "Taller luthería", "Biblioteca musical"],
    },
    {
        ejemplo: true,
        id: "pagina-fablab-repaircafe",
        slug: pageSlug({ id: "pagina-fablab-repaircafe", title: "FabLab y Repair Café", kind: "pagina" }),
        name: "FabLab y Repair Café",
        kind: "pagina",
        description: "Taller de fabricación digital abierto: impresoras 3D, cortadora láser, CNC, electrónica, Repair Café mensual. Formación en hardware libre y soberanía tecnológica.",
        tags: ["fablab", "repair-café", "impresión-3d", "cnc", "láser", "electrónica", "hardware-libre", "soberanía-tecnológica"],
        accent: "#007FFF",
        avatarUrl: avatar("pagina-fablab-semilla"),
        coverUrl: cover("pagina-fablab-semilla"),
        memberCount: 48,
        lat: 36.721,
        lng: -4.421,
        placeLabel: "Centro Social Semilla del Sur, FabLab",
        isSample: true,
        comunidad: "semilla-del-sur",
        duenio: "perfil-ahmed-hassan",
        horarioApertura: "Lunes–Viernes 10:00–20:00 / Sábados 10:00–14:00",
        servicios: ["Impresoras 3D (4)", "Cortadora láser", "CNC", "Estación electrónica", "Herramientas manuales", "Biblioteca técnica"],
    },
    {
        ejemplo: true,
        id: "pagina-huerto-compostaje",
        slug: pageSlug({ id: "pagina-huerto-compostaje", title: "Huerto y Compostaje Comunitario", kind: "pagina" }),
        name: "Huerto y Compostaje Comunitario",
        kind: "pagina",
        description: "Huerto regenerativo de 2,5 ha con 42 especies cultivadas. Programa de compostaje comunitario (18 t/año). Banco de semillas, talleres de agroecología y soberanía alimentaria.",
        tags: ["huerto", "compostaje", "agroecología", "semillas", "soberanía-alimentaria", "regenerativo"],
        accent: "#10B981",
        avatarUrl: avatar("pagina-huerto-semilla"),
        coverUrl: cover("pagina-huerto-semilla"),
        memberCount: 38,
        lat: 36.721,
        lng: -4.421,
        placeLabel: "Huerto Comunitario Semilla del Sur",
        isSample: true,
        comunidad: "semilla-del-sur",
        duenio: "perfil-carlos-mendez",
        horarioApertura: "Lunes–Sábado 8:00–14:00",
        servicios: ["Parcelas demostrativas", "Composteras comunitarias (6)", "Banco de semillas", "Invernadero", "Aula de campo", "Punto de recogida residuos orgánicos"],
    },
    {
        ejemplo: true,
        id: "pagina-cocina-abierta",
        slug: pageSlug({ id: "pagina-cocina-abierta", title: "Cocina Abierta y Soberanía Alimentaria", kind: "pagina" }),
        name: "Cocina Abierta y Soberanía Alimentaria",
        kind: "pagina",
        description: "Cocina comunitaria de 60 m² equipada para 50 comensales. Menús diarios a precio libre, talleres de conservación, fermentación, cocina de temporada y despensa comunitaria.",
        tags: ["cocina-comunitaria", "soberanía-alimentaria", "fermentación", "conservas", "despensa", "precio-libre"],
        accent: "#E9C46A",
        avatarUrl: avatar("pagina-cocina-semilla"),
        coverUrl: cover("pagina-cocina-semilla"),
        memberCount: 62,
        lat: 36.721,
        lng: -4.421,
        placeLabel: "Centro Social Semilla del Sur, Cocina Abierta",
        isSample: true,
        comunidad: "semilla-del-sur",
        duenio: "perfil-sofia-rivera",
        horarioApertura: "Lunes–Sábado 12:00–22:00",
        servicios: ["Cocina profesional", "Despensa comunitaria", "Cámara de fermentación", "Secadero solar", "Comedor 50 plazas", "Terraza exterior"],
    },
];

export function gruposPorComunidad(comunidad: GrupoEstudio["comunidad"]): GrupoEstudio[] {
    return gruposEjemplo.filter((g) => g.comunidad === comunidad);
}

export function paginasPorComunidad(comunidad: PaginaEstudio["comunidad"]): PaginaEstudio[] {
    return paginasEjemplo.filter((p) => p.comunidad === comunidad);
}

export function grupoPorSlug(slug: string): GrupoEstudio | undefined {
    return gruposEjemplo.find((g) => g.slug === slug);
}

export function paginaPorSlug(slug: string): PaginaEstudio | undefined {
    return paginasEjemplo.find((p) => p.slug === slug);
}