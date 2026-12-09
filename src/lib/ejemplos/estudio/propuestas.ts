// src/lib/ejemplos/estudio/propuestas.ts
// 6 propuestas políticas en estados distintos sobre tecnologías apropiadas reales
// Basado en Proposal, ProposalOption, DecisionParams de src/lib/governance/types.ts
// Tecnologías del catálogo HOLO1206/20-tecnologias/catalogo-tecno.md

import type { Proposal, ProposalOption, DecisionParams, ProposalStatus, Urgency } from "@/lib/governance/types";

export interface PropuestaEstudio extends Proposal {
    ejemplo: true;
    comunidad: "semilla-del-sur" | "fruto-norte" | "fruto-este";
    tecnologiaCatalogo: string; // referencia al catálogo de tecnologías apropiadas
    fuenteTecnologia: string; // URL o referencia documental
    historial: { estado: ProposalStatus; fecha: string; nota?: string }[];
}

const NOW = Date.now();
const DAY = 86_400_000;

function iso(daysOffset: number): string {
    return new Date(NOW + daysOffset * DAY).toISOString();
}

function pastIso(daysAgo: number): string {
    return new Date(NOW - daysAgo * DAY).toISOString();
}

export const propuestasEjemplo: PropuestaEstudio[] = [
    {
        ejemplo: true,
        id: "prop-captacion-agua-lluvia",
        scope: "community",
        scope_ref: "semilla-del-sur",
        author: "perfil-carlos-mendez",
        title: "Sistema Comunitario de Captación y Almacenamiento de Agua de Lluvia",
        description: "Instalación de 3 cisternas de 10.000 L cada una en el Centro Social y huerto, con canaletas, filtros de primera lluvia y bombeo solar. Proporciona autonomía hídrica para riego, lavandería y emergencias. Basado en el modelo 'Cosecha de agua de lluvia' del catálogo de tecnologías apropiadas (ficha TEC-007). Incluye plan de mantenimiento comunitario y medición de calidad.",
        kind: "infraestructura",
        options: [
            { id: "opt-si", label: "Sí, implementar en 3 fases (6 meses)", description: "Fase 1: Centro Social (2 cisternas). Fase 2: Huerto (1 cisterna + riego por goteo). Fase 3: Bomba solar y monitorización." },
            { id: "opt-parcial", label: "Solo Fase 1 (Centro Social)", description: "Instalar 2 cisternas en el Centro Social para uso doméstico y emergencias. Posponer huerto." },
            { id: "opt-no", label: "No, priorizar otras infraestructuras", description: "Destinar fondos a cooperativa solar o red mesh. Revisar en próxima asamblea." },
        ],
        attachments: [
            { type: "link", value: "https://example.org/catalogo-tecno/TEC-007-captacion-agua-lluvia", label: "Ficha TEC-007: Cosecha de agua de lluvia (catálogo HOLO1206)" },
            { type: "link", value: "https://www.fao.org/3/y2790e/y2790e08.htm", label: "FAO: Captación de agua de lluvia para agricultura" },
            { type: "file", value: "presupuesto-captacion-agua.pdf", label: "Presupuesto detallado (ejemplo)" },
        ],
        command: { type: "set_config", payload: { key: "water_harvesting", value: "approved" } },
        params: {
            votingMinutes: 14 * 24 * 60,
            minParticipants: 15,
            minPercent: 30,
            threshold: 55,
            urgency: "normal",
            votingEndsAt: iso(14),
            meritWeighting: { enabled: false },
        },
        status: "open",
        result: null,
        created_at: pastIso(2),
        resolved_at: null,
        executed_at: null,
        comunidad: "semilla-del-sur",
        tecnologiaCatalogo: "TEC-007: Cosecha de agua de lluvia",
        fuenteTecnologia: "Catálogo HOLO1206/20-tecnologias/catalogo-tecno.md + FAO",
        historial: [
            { estado: "open", fecha: pastIso(2), nota: "Publicada en asamblea del 2026-11-20" },
        ],
    },
    {
        ejemplo: true,
        id: "prop-cooperativa-solar",
        scope: "community",
        scope_ref: "semilla-del-sur",
        author: "perfil-ahmed-hassan",
        title: "Constitución de Cooperativa Solar Comunitaria 'Sol del Sur'",
        description: "Crear una cooperativa de generación fotovoltaica compartida (25 kWp) en cubierta del Centro Social y naves del huerto. Modelo 'Cooperativa solar' del catálogo (ficha TEC-012). Permite autoconsumo colectivo, venta de excedentes a red y fondo de solidaridad energética para hogares vulnerables. Incluye estatutos tipo y plan de gobernanza.",
        kind: "energia",
        options: [
            { id: "opt-si-coop", label: "Sí, constituir cooperativa (estatutos adjuntos)", description: "Registrar cooperativa, captar 40 socios fundadores (mín. 500 €/socio), instalar en 4 meses." },
            { id: "opt-si-asoc", label: "Sí, como asociación sin ánimo de lucro", description: "Más ágil, menos requisitos legales. Misma instalación, gobernanza asamblearia." },
            { id: "opt-estudio", label: "Encargar estudio de viabilidad técnico-económico", description: "Contratar ingeniería externa (3.000 €) antes de decidir. 6 semanas." },
            { id: "opt-no", label: "No, no es prioritario ahora", description: "Centrar recursos en agua y red mesh. Revisar en 2026." },
        ],
        attachments: [
            { type: "link", value: "https://example.org/catalogo-tecno/TEC-012-cooperativa-solar", label: "Ficha TEC-012: Cooperativa solar (catálogo HOLO1206)" },
            { type: "link", value: "https://www.ree.es/es/actividades/energia-renovable/autoconsumo", label: "REE: Autoconsumo colectivo en España" },
            { type: "file", value: "estatutos-cooperativa-solar.pdf", label: "Estatutos tipo cooperativa (ejemplo)" },
        ],
        command: { type: "set_governance", payload: { mode: "democratic" } },
        params: {
            votingMinutes: 21 * 24 * 60,
            minParticipants: 20,
            minPercent: 40,
            threshold: 60,
            urgency: "normal",
            votingEndsAt: iso(21),
            meritWeighting: { enabled: true, maxBonus: 1, area: "tecnologia" },
        },
        status: "passed",
        result: { winningOption: "opt-si-coop", votes: { "opt-si-coop": 28, "opt-si-asoc": 5, "opt-estudio": 3, "opt-no": 2 }, participation: 38, quorumReached: true },
        created_at: pastIso(25),
        resolved_at: pastIso(4),
        executed_at: null,
        comunidad: "semilla-del-sur",
        tecnologiaCatalogo: "TEC-012: Cooperativa solar",
        fuenteTecnologia: "Catálogo HOLO1206 + REE autoconsumo colectivo",
        historial: [
            { estado: "open", fecha: pastIso(25), nota: "Presentada en asamblea" },
            { estado: "passed", fecha: pastIso(4), nota: "Aprobada por mayoría cualificada (60%)" },
        ],
    },
    {
        ejemplo: true,
        id: "prop-compostaje-comunitario-ampliacion",
        scope: "community",
        scope_ref: "semilla-del-sur",
        author: "perfil-carlos-mendez",
        title: "Ampliación del Programa de Compostaje Comunitario a Vecindario",
        description: "Extender las 6 compostadoras actuales (18 t/año) a 12 unidades con recogida puerta a puerta en 3 barrios colindantes. Modelo 'Compostaje comunitario' del catálogo (ficha TEC-003). Incluye formación a 15 'compostadores de barrio', bicicletas de carga para recogida y certificación de compost para huertos urbanos.",
        kind: "residuos",
        options: [
            { id: "opt-si-completo", label: "Sí, ampliación completa (12 compostadoras + recogida)", description: "Inversión 18.000 €. 2 años. Creación de 2 empleos a media jornada." },
            { id: "opt-si-fase1", label: "Solo Fase 1: 3 compostadoras más en puntos fijos", description: "Inversión 6.000 €. Sin recogida puerta a puerta. Voluntarios gestionan." },
            { id: "opt-no", label: "Mantener capacidad actual", description: "Optimizar las 6 existentes. No ampliar hasta consolidar gestión actual." },
        ],
        attachments: [
            { type: "link", value: "https://example.org/catalogo-tecno/TEC-003-compostaje-comunitario", label: "Ficha TEC-003: Compostaje comunitario (catálogo HOLO1206)" },
            { type: "link", value: "https://ec.europa.eu/environment/waste/compost/", label: "UE: Compostaje y gestión de biorresiduos" },
        ],
        command: { type: "set_config", payload: { key: "composting_expansion", value: "phase1" } },
        params: {
            votingMinutes: 10 * 24 * 60,
            minParticipants: 12,
            minPercent: 25,
            threshold: 50,
            urgency: "low",
            votingEndsAt: iso(10),
            meritWeighting: { enabled: false },
        },
        status: "executed",
        result: { winningOption: "opt-si-fase1", votes: { "opt-si-fase1": 19, "opt-si-completo": 8, "opt-no": 4 }, participation: 31, quorumReached: true },
        created_at: pastIso(40),
        resolved_at: pastIso(30),
        executed_at: pastIso(28),
        comunidad: "semilla-del-sur",
        tecnologiaCatalogo: "TEC-003: Compostaje comunitario",
        fuenteTecnologia: "Catálogo HOLO1206 + Directiva UE biorresiduos",
        historial: [
            { estado: "open", fecha: pastIso(40) },
            { estado: "passed", fecha: pastIso(30), nota: "Ganó 'Fase 1' por mayoría simple" },
            { estado: "executed", fecha: pastIso(28), nota: "3 compostadoras instaladas en plazas públicas" },
        ],
    },
    {
        ejemplo: true,
        id: "prop-red-mesh-comunitaria",
        scope: "community",
        scope_ref: "fruto-norte",
        author: "perfil-jorge-martinez",
        title: "Despliegue de Red Mesh Comunitaria Meshtastic/LoRa en Fruto Norte",
        description: "Instalación de 50 nodos Meshtastic (LoRa 868 MHz) cubriendo 15 km² del valle. Modelo 'Red mesh comunitaria' del catálogo (ficha TEC-019). Incluye 3 gateways Wi-Fi↔LoRa, servidor privado MQTT, app comunitaria y protocolo de emergencias. Interoperable con red de Semilla del Sur.",
        kind: "telecomunicaciones",
        options: [
            { id: "opt-si-completa", label: "Sí, despliegue completo 50 nodos + 3 gateways", description: "Cobertura total del valle. 25.000 €. Mantenimiento comunitario rotativo." },
            { id: "opt-si-piloto", label: "Piloto 15 nodos en núcleo principal", description: "Validar tecnología y gobernanza. 8.000 €. 3 meses. Escalable." },
            { id: "opt-colaboracion", label: "Colaborar con red existente de Semilla del Sur", description: "Extender su malla sin desplegar infraestructura propia. Acuerdo de peering." },
            { id: "opt-no", label: "No, usar 4G/5G y Wi-Fi existente", description: "Red comercial suficiente. Invertir en otras prioridades." },
        ],
        attachments: [
            { type: "link", value: "https://example.org/catalogo-tecno/TEC-019-red-mesh", label: "Ficha TEC-019: Red mesh comunitaria (catálogo HOLO1206)" },
            { type: "link", value: "https://meshtastic.org/docs/", label: "Documentación oficial Meshtastic" },
            { type: "file", value: "mapa-cobertura-mesh-fruto-norte.pdf", label: "Mapa de cobertura previsto (ejemplo)" },
        ],
        command: { type: "set_config", payload: { key: "mesh_deployment", value: "pilot" } },
        params: {
            votingMinutes: 14 * 24 * 60,
            minParticipants: 18,
            minPercent: 35,
            threshold: 55,
            urgency: "high",
            votingEndsAt: iso(14),
            meritWeighting: { enabled: true, maxBonus: 1, area: "tecnologia" },
        },
        status: "rejected",
        result: { winningOption: "opt-no", votes: { "opt-no": 14, "opt-si-piloto": 11, "opt-colaboracion": 6, "opt-si-completa": 3 }, participation: 34, quorumReached: true },
        created_at: pastIso(18),
        resolved_at: pastIso(4),
        executed_at: null,
        comunidad: "fruto-norte",
        tecnologiaCatalogo: "TEC-019: Red mesh comunitaria",
        fuenteTecnologia: "Catálogo HOLO1206 + Meshtastic.org",
        historial: [
            { estado: "open", fecha: pastIso(18) },
            { estado: "rejected", fecha: pastIso(4), nota: "Mayoría optó por no desplegar infraestructura propia" },
        ],
    },
    {
        ejemplo: true,
        id: "prop-banco-semillas-bioregional",
        scope: "community",
        scope_ref: "fruto-este",
        author: "perfil-yuki-tanaka",
        title: "Creación de Banco de Semillas Biorregional 'Semillas de la Sierra'",
        description: "Banco de semillas vivo y comunitario para variedades locales adaptadas a la Sierra de Segura. Modelo 'Banco de semillas comunitario' del catálogo (ficha TEC-004). Incluye cámara de conservación (4 °C), red de multiplicadores (10 huertos), catálogo digital en la red StarSeed, intercambios anuales y protocolos de soberanía semillera.",
        kind: "soberania-alimentaria",
        options: [
            { id: "opt-si", label: "Sí, crear banco con cámara y red de multiplicadores", description: "Inversión 12.000 €. Convenio con Universidad de Jaén para caracterización genética." },
            { id: "opt-si-red", label: "Solo red de multiplicadores e intercambios (sin cámara)", description: "Más bajo coste. Conservación in situ. Intercambios trimestrales." },
            { id: "opt-colaboracion", label: "Integrarse en Red de Semillas de Andalucía", description: "Aprovechar infraestructura existente. Aportar variedades locales." },
            { id: "opt-no", label: "No es prioritario", description: "Centrar esfuerzos en vivienda bioclimática y salud." },
        ],
        attachments: [
            { type: "link", value: "https://example.org/catalogo-tecno/TEC-004-banco-semillas", label: "Ficha TEC-004: Banco de semillas comunitario (catálogo HOLO1206)" },
            { type: "link", value: "https://www.redsemillas.info/", label: "Red de Semillas 'Resembrando e Intercambiando'" },
        ],
        command: { type: "set_config", payload: { key: "seed_bank", value: "network_only" } },
        params: {
            votingMinutes: 30 * 24 * 60,
            minParticipants: 15,
            minPercent: 30,
            threshold: 50,
            urgency: "low",
            votingEndsAt: pastIso(5), // expirada
            meritWeighting: { enabled: false },
        },
        status: "expired",
        result: { winningOption: null, votes: {}, participation: 0, quorumReached: false },
        created_at: pastIso(60),
        resolved_at: pastIso(5),
        executed_at: null,
        comunidad: "fruto-este",
        tecnologiaCatalogo: "TEC-004: Banco de semillas comunitario",
        fuenteTecnologia: "Catálogo HOLO1206 + Red de Semillas Andalucía",
        historial: [
            { estado: "open", fecha: pastIso(60) },
            { estado: "expired", fecha: pastIso(5), nota: "No alcanzó quórum (participación 12%). Expirada." },
        ],
    },
    {
        ejemplo: true,
        id: "prop-cocina-solar-comunitaria",
        scope: "community",
        scope_ref: "semilla-del-sur",
        author: "perfil-sofia-rivera",
        title: "Cocina Solar Comunitaria: Hornos y Cocinas Solares para Soberanía Energética",
        description: "Construcción colectiva de 4 hornos solares de caja (modelo 'Cocina solar' catálogo TEC-015) y 2 cocinas parabólicas Scheffler para la Cocina Abierta. Reduce consumo de gas/eléctrico en 40 %. Talleres de construcción abiertos. Incluye recetario solar y medición de ahorro.",
        kind: "energia",
        options: [
            { id: "opt-si-completo", label: "Sí, 4 hornos caja + 2 parabólicas + talleres", description: "Inversión 5.500 € (materiales). 8 talleres de construcción. Autoconstrucción." },
            { id: "opt-si-hornos", label: "Solo 4 hornos de caja (más simples y baratos)", description: "Inversión 2.000 €. 4 talleres. Suficiente para hornear pan, guisos, postres." },
            { id: "opt-estudio", label: "Estudio de insolación y dimensionamiento previo", description: "Medir radiación real 3 meses. 500 €. Decidir tras datos." },
            { id: "opt-no", label: "No, priorizar eficiencia en cocina actual", description: "Mejorar aislamiento, inducción, gestión de residuos. Más impacto inmediato." },
        ],
        attachments: [
            { type: "link", value: "https://example.org/catalogo-tecno/TEC-015-cocina-solar", label: "Ficha TEC-015: Cocina solar (catálogo HOLO1206)" },
            { type: "link", value: "https://solarcooking.fandom.com/wiki/Scheffler_Reflector", label: "Cocina parabólica Scheffler (wiki)" },
        ],
        command: { type: "set_config", payload: { key: "solar_cooking", value: "study" } },
        params: {
            votingMinutes: 7 * 24 * 60,
            minParticipants: 10,
            minPercent: 20,
            threshold: 50,
            urgency: "low",
            votingEndsAt: iso(7),
            meritWeighting: { enabled: false },
        },
        status: "open",
        result: null,
        created_at: pastIso(1),
        resolved_at: null,
        executed_at: null,
        comunidad: "semilla-del-sur",
        tecnologiaCatalogo: "TEC-015: Cocina solar",
        fuenteTecnologia: "Catálogo HOLO1206 + Solar Cooking Wiki",
        historial: [
            { estado: "open", fecha: pastIso(1), nota: "Recién publicada, en debate previo a asamblea" },
        ],
    },
];

export function propuestasPorComunidad(comunidad: PropuestaEstudio["comunidad"]): PropuestaEstudio[] {
    return propuestasEjemplo.filter((p) => p.comunidad === comunidad);
}

export function propuestasPorEstado(estado: ProposalStatus): PropuestaEstudio[] {
    return propuestasEjemplo.filter((p) => p.status === estado);
}

export function propuestaPorId(id: string): PropuestaEstudio | undefined {
    return propuestasEjemplo.find((p) => p.id === id);
}