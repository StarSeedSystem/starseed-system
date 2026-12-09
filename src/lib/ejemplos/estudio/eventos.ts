// src/lib/ejemplos/estudio/eventos.ts
// Eventos de la comunidad de estudio (próximas semanas)
// Basado en OsEvent de src/lib/os-social.ts

import type { OsEvent } from "@/lib/os-social";
import { picsumCover } from "@/data/sample-entities";

export interface EventoEstudio extends OsEvent {
    ejemplo: true;
    comunidad: "semilla-del-sur" | "fruto-norte" | "fruto-este";
    organizadorPerfilId: string;
    cupoMaximo?: number;
    precioLibre: boolean;
    requiereInscripcion: boolean;
    etiquetas: string[];
}

function cover(seed: string) {
    return picsumCover(seed, 800, 400);
}

const NOW = Date.now();
const DAY = 86_400_000;

function futureAt(days: number, hour = 18): string {
    const d = new Date(NOW + days * DAY);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
}

function futureAtEnd(days: number, hour = 21): string {
    const d = new Date(NOW + days * DAY);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
}

export const eventosEjemplo: EventoEstudio[] = [
    {
        ejemplo: true,
        id: "evt-concierto-inaugural",
        slug: "concierto-inaugural-temporada",
        title: "Concierto Inaugural: Raíces del Sur",
        kind: "concierto",
        description: "Concierto de apertura de temporada del Colectivo Musical Raíces. Músicas tradicionales andaluzas, mediterráneas y latinoamericanas. Entrada a precio libre. Colaboración con el Coro Popular de Álora.",
        startsAt: futureAt(3, 20),
        endsAt: futureAtEnd(3, 22),
        location: "Centro Social Semilla del Sur, Cafetería/Escenario",
        organizerSlug: "pagina-musica",
        organizadorPerfilId: "perfil-lucia-fernandez",
        tags: ["música", "concierto", "precio-libre", "temporada", "colectivo-musical"],
        coverUrl: cover("concierto-inaugural"),
        attendeeCount: 0,
        accent: "#39FF14",
        lat: 36.721,
        lng: -4.421,
        placeLabel: "Centro Social Semilla del Sur",
        isSample: true,
        comunidad: "semilla-del-sur",
        cupoMaximo: 80,
        precioLibre: true,
        requiereInscripcion: false,
        etiquetas: ["cultural", "abierto", "familiar"],
    },
    {
        ejemplo: true,
        id: "evt-taller-lutheria",
        slug: "taller-lutheria-iniciacion",
        title: "Taller de Luthería: Construcción de Cajón Peruano",
        kind: "taller",
        description: "Taller práctico de 2 sesiones para construir tu propio cajón peruano. Madera recuperada, herramientas manuales y acabados naturales. Impartido por Lucía Fernández y Marco Rossi. Materiales incluidos.",
        startsAt: futureAt(5, 10),
        endsAt: futureAtEnd(5, 14),
        location: "Centro Social Semilla del Sur, FabLab",
        organizerSlug: "pagina-fablab-repaircafe",
        organizadorPerfilId: "perfil-lucia-fernandez",
        tags: ["luthería", "cajón", "percusión", "madera", "fabricación", "taller"],
        coverUrl: cover("taller-lutheria"),
        attendeeCount: 0,
        accent: "#007FFF",
        lat: 36.721,
        lng: -4.421,
        placeLabel: "Centro Social Semilla del Sur, FabLab",
        isSample: true,
        comunidad: "semilla-del-sur",
        cupoMaximo: 12,
        precioLibre: true,
        requiereInscripcion: true,
        etiquetas: ["formación", "artesanía", "materiales-incluidos"],
    },
    {
        ejemplo: true,
        id: "evt-repair-cafe-mensual",
        slug: "repair-cafe-octubre",
        title: "Repair Café Mensual: Octubre",
        kind: "encuentro",
        description: "Trae tus aparatos rotos (pequeños electrodomésticos, electrónica, ropa, bicicletas, juguetes) y repáralos guiado por voluntarios del FabLab. Café y té de bienvenida. Abierto a todo el vecindario.",
        startsAt: futureAt(7, 10),
        endsAt: futureAtEnd(7, 14),
        location: "Centro Social Semilla del Sur, FabLab",
        organizerSlug: "pagina-fablab-repaircafe",
        organizadorPerfilId: "perfil-ahmed-hassan",
        tags: ["repair-café", "reparación", "electrónica", "electrodomésticos", "vecindario", "sostenibilidad"],
        coverUrl: cover("repair-cafe-octubre"),
        attendeeCount: 0,
        accent: "#007FFF",
        lat: 36.721,
        lng: -4.421,
        placeLabel: "Centro Social Semilla del Sur, FabLab",
        isSample: true,
        comunidad: "semilla-del-sur",
        cupoMaximo: 30,
        precioLibre: true,
        requiereInscripcion: false,
        etiquetas: ["abierto", "vecindario", "sostenibilidad", "economía-circular"],
    },
    {
        ejemplo: true,
        id: "evt-jornada-huerto-abierta",
        slug: "jornada-huerto-abierta-otoño",
        title: "Jornada de Huerto Abierta: Siembra de Otoño",
        kind: "encuentro",
        description: "Jornada participativa de siembra de otoño: habas, guisantes, ajos, cebollas, acelgas, espinacas. Visita guiada al huerto regenerativo, explicación de rotaciones y asociaciones. Almuerzo compartido con productos del huerto.",
        startsAt: futureAt(10, 9),
        endsAt: futureAtEnd(10, 14),
        location: "Huerto Comunitario Semilla del Sur",
        organizerSlug: "pagina-huerto-compostaje",
        organizadorPerfilId: "perfil-carlos-mendez",
        tags: ["huerto", "siembra", "otoño", "agroecología", "semillas", "almuerzo-compartido"],
        coverUrl: cover("jornada-huerto-otoño"),
        attendeeCount: 0,
        accent: "#10B981",
        lat: 36.721,
        lng: -4.421,
        placeLabel: "Huerto Comunitario Semilla del Sur",
        isSample: true,
        comunidad: "semilla-del-sur",
        cupoMaximo: 25,
        precioLibre: true,
        requiereInscripcion: true,
        etiquetas: ["participativo", "familiar", "agroecología", "soberanía-alimentaria"],
    },
    {
        ejemplo: true,
        id: "evt-taller-fermentacion",
        slug: "taller-fermentacion-vegetales",
        title: "Taller de Fermentación: Verduras y Bebidas Probióticas",
        kind: "taller",
        description: "Aprende a fermentar verduras (chucrut, kimchi, encurtidos) y bebidas (kvass, tepache, kombucha). Teoría y práctica. Cada persona se lleva 3 frascos. Incluye starter de kombucha y kéfir de agua.",
        startsAt: futureAt(12, 16),
        endsAt: futureAtEnd(12, 20),
        location: "Centro Social Semilla del Sur, Cocina Abierta",
        organizerSlug: "pagina-cocina-abierta",
        organizadorPerfilId: "perfil-sofia-rivera",
        tags: ["fermentación", "probióticos", "chucrut", "kimchi", "kombucha", "kefir", "conservación"],
        coverUrl: cover("taller-fermentacion"),
        attendeeCount: 0,
        accent: "#E9C46A",
        lat: 36.721,
        lng: -4.421,
        placeLabel: "Centro Social Semilla del Sur, Cocina Abierta",
        isSample: true,
        comunidad: "semilla-del-sur",
        cupoMaximo: 16,
        precioLibre: true,
        requiereInscripcion: true,
        etiquetas: ["salud", "cocina-viva", "autonomía", "materiales-incluidos"],
    },
    {
        ejemplo: true,
        id: "evt-circulo-paz-mensual",
        slug: "circulo-paz-noviembre",
        title: "Círculo de Paz: Práctica de Mediación Comunitaria",
        kind: "encuentro",
        description: "Sesión mensual abierta de práctica de mediación y comunicación no violenta. Dinámicas de escucha activa, reformulación y búsqueda de necesidades compartidas. Facilitado por María González. Abierto a vecindario.",
        startsAt: futureAt(14, 18),
        endsAt: futureAtEnd(14, 20),
        location: "Centro Social Semilla del Sur, Rincón Acústico",
        organizerSlug: "grupo-circulo-paz",
        organizadorPerfilId: "perfil-maria-gonzalez",
        tags: ["paz", "mediación", "comunicación-no-violenta", "escucha-activa", "conflictos", "restaurativo"],
        coverUrl: cover("circulo-paz-noviembre"),
        attendeeCount: 0,
        accent: "#10B981",
        lat: 36.721,
        lng: -4.421,
        placeLabel: "Centro Social Semilla del Sur, Rincón Acústico",
        isSample: true,
        comunidad: "semilla-del-sur",
        cupoMaximo: 20,
        precioLibre: true,
        requiereInscripcion: false,
        etiquetas: ["abierto", "vecindario", "habilidades-blandas", "bienestar"],
    },
    {
        ejemplo: true,
        id: "evt-asamblea-extraordinaria",
        slug: "asamblea-extraordinaria-presupuesto",
        title: "Asamblea Extraordinaria: Presupuesto 2025 y Proyectos",
        kind: "asamblea",
        description: "Presentación y aprobación del presupuesto anual 2025. Revisión de proyectos en curso: captación agua de lluvia, cooperativa solar, red mesh comunitaria. Votación de propuestas prioritarias. Modalidad híbrida (presencial + Jitsi).",
        startsAt: futureAt(17, 19),
        endsAt: futureAtEnd(17, 22),
        location: "Centro Social Semilla del Sur, Sala Principal + Jitsi",
        organizerSlug: "grupo-asamblea-general",
        organizadorPerfilId: "perfil-elena-vazquez",
        tags: ["asamblea", "presupuesto", "gobernanza", "votación", "proyectos", "híbrida"],
        coverUrl: cover("asamblea-presupuesto"),
        attendeeCount: 0,
        accent: "#DC143C",
        lat: 36.721,
        lng: -4.421,
        placeLabel: "Centro Social Semilla del Sur, Sala Principal",
        isSample: true,
        comunidad: "semilla-del-sur",
        cupoMaximo: 50,
        precioLibre: true,
        requiereInscripcion: true,
        etiquetas: ["decisión", "soberanía", "transparencia", "participación"],
    },
    {
        ejemplo: true,
        id: "evt-encuentro-intercomunitario",
        slug: "encuentro-hermanas-fruto",
        title: "Encuentro Intercomunitario: Semilla del Sur – Fruto Norte – Fruto Este",
        kind: "encuentro",
        description: "Encuentro trimestral de las tres comunidades hermanas. Intercambio de experiencias, planificación de proyectos conjuntos (red mesh, cooperativa solar, banco de semillas), comida compartida y celebración. Alojamiento en familias anfitrionas.",
        startsAt: futureAt(21, 10),
        endsAt: futureAtEnd(22, 18),
        location: "Centro Social Semilla del Sur y Huerto Comunitario",
        organizerSlug: "pagina-huerto-compostaje",
        organizadorPerfilId: "perfil-maria-gonzalez",
        tags: ["intercomunitario", "hermanas", "fruto-norte", "fruto-este", "intercambio", "proyectos-conjuntos", "celebración"],
        coverUrl: cover("encuentro-hermanas"),
        attendeeCount: 0,
        accent: "#E9C46A",
        lat: 36.721,
        lng: -4.421,
        placeLabel: "Centro Social Semilla del Sur",
        isSample: true,
        comunidad: "semilla-del-sur",
        cupoMaximo: 60,
        precioLibre: true,
        requiereInscripcion: true,
        etiquetas: ["red", "colaboración", "alojamiento-compartido", "familias"],
    },
    {
        ejemplo: true,
        id: "evt-taller-red-mesh",
        slug: "taller-red-mesh-meshtastic",
        title: "Taller Práctico: Despliegue de Red Mesh Comunitaria con Meshtastic",
        kind: "taller",
        description: "Taller intensivo de 2 días para montar nodos Meshtastic (LoRa), configurar la malla, integrar con gateway Wi-Fi y desplegar en el territorio. Impartido por Jorge Martínez (Fruto Norte). Kits de hardware disponibles a precio de coste.",
        startsAt: futureAt(25, 9),
        endsAt: futureAtEnd(26, 18),
        location: "Centro Social Semilla del Sur, FabLab + terreno",
        organizerSlug: "pagina-fablab-repaircafe",
        organizadorPerfilId: "perfil-jorge-martinez",
        tags: ["mesh", "meshtastic", "lora", "redes-comunitarias", "telecomunicaciones", "soberanía-tecnológica", "hardware-libre"],
        coverUrl: cover("taller-mesh"),
        attendeeCount: 0,
        accent: "#007FFF",
        lat: 36.721,
        lng: -4.421,
        placeLabel: "Centro Social Semilla del Sur, FabLab",
        isSample: true,
        comunidad: "semilla-del-sur",
        cupoMaximo: 15,
        precioLibre: false,
        requiereInscripcion: true,
        etiquetas: ["formación-avanzada", "hardware", "despliegue-territorio", "colaboración-intercomunitaria"],
    },
    {
        ejemplo: true,
        id: "evt-fiesta-solsticio",
        slug: "fiesta-solsticio-invierno",
        title: "Fiesta del Solsticio de Invierno: Luz y Semilla",
        kind: "ritual",
        description: "Celebración comunitaria del solsticio: fogón, música, cuentos, intercambio de semillas, ritual de intención para el ciclo nuevo. Cocina abierta con menú especial de invierno. Abierta a todo el vecindario y comunidades hermanas.",
        startsAt: futureAt(35, 17),
        endsAt: futureAtEnd(35, 23),
        location: "Centro Social Semilla del Sur, exterior e interior",
        organizerSlug: "pagina-musica",
        organizadorPerfilId: "perfil-lucia-fernandez",
        tags: ["solsticio", "invierno", "ritual", "semillas", "fogón", "celebración", "vecindario"],
        coverUrl: cover("fiesta-solsticio"),
        attendeeCount: 0,
        accent: "#F472B6",
        lat: 36.721,
        lng: -4.421,
        placeLabel: "Centro Social Semilla del Sur",
        isSample: true,
        comunidad: "semilla-del-sur",
        cupoMaximo: 100,
        precioLibre: true,
        requiereInscripcion: false,
        etiquetas: ["estacional", "abierta", "familiar", "intergeneracional", "gratuita"],
    },
];

export function eventosPorComunidad(comunidad: EventoEstudio["comunidad"]): EventoEstudio[] {
    return eventosEjemplo.filter((e) => e.comunidad === comunidad);
}

export function eventosProximos(dias: number = 30): EventoEstudio[] {
    const limite = Date.now() + dias * DAY;
    return eventosEjemplo
        .filter((e) => e.startsAt && new Date(e.startsAt).getTime() <= limite)
        .sort((a, b) => (a.startsAt && b.startsAt ? new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime() : 0));
}

export function eventoPorSlug(slug: string): EventoEstudio | undefined {
    return eventosEjemplo.find((e) => e.slug === slug);
}