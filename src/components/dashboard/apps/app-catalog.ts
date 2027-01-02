// ════════════════════════════════════════════════════════════════
// Catálogo de Apps StarSeed — fuente única de verdad del launcher
// ----------------------------------------------------------------
// Apps de marca StarSeed, módulos nativos del SOSD y apps utilitarias.
// La estrategia de apertura se decide POR APP (CSP/embebibilidad reales).
// URLs canónicas: ~/Documents/StarSeed Ecosistema/MANUAL DE ENLACES…
// SOP: architecture/dashboard-launcher-apps-y-archivos.md
// ════════════════════════════════════════════════════════════════

import {
    Globe, Coffee, AudioWaveform, Radio, MessageSquare, Network,
    Library, BrainCircuit, CloudSun, Music, Waves, Orbit, Camera, Images,
    RadioTower, Antenna, Binary, AudioLines, Gauge, Smile, FlaskConical,
    // Ola 6 · Adenda 158.
    Sparkles, Users,
    // Ola 285 · K6: Canales StarSeed.
    Rss,
    // 2026-09-28: Contactos.
    BookUser,
    // 2026-09-28: apps en vivo.
    FileText, Table2, LayoutDashboard, Gamepad2, AppWindow, Box, Glasses,
    // 2026-10-11: Bots de Astraura (BOT1011Zf).
    Bot,
    // Ola 1010E: Estaciones (transmisiones en directo).
    Cast,
    // Ola 1013F: Fundamento de StarSeed.
    Gem,
    // Protomolécula
    Atom,
    // 2026-12-23: Programas de otros sistemas.
    Boxes,
    // 2026-10-23: Convertir archivos (Filee).
    Replace,
    FileUp,
    // SEM1223: Servidores StarSeed.
    Cloud,
    // TwinDesk — control unificado multiplataforma.
    MousePointer, Cpu, Smartphone, Globe,
} from "lucide-react";
import type { StarseedApp, LauncherCollection } from "./launcher-types";

export const APP_CATALOG: StarseedApp[] = [
    // ── Apps de marca StarSeed ───────────────────────────────────
    {
        id: "nexus",
        name: "StarSeed Nexus",
        short: "Nexus",
        description: "Portal del ecosistema: las 6 áreas + Audiomorphic bajo una cuenta soberana.",
        icon: Globe,
        iconUrl: "/app-icons/nexus.png",
        accent: "#39FF14",
        category: "starseed",
        status: "live",
        // El portal de MARCA StarSeed Nexus es un sitio EXTERNO propio. Antes
        // abría vía la ruta interna `/nexus`, que ahora es solo un redirect a la
        // pestaña «Nexus» de Astraura IA — algo distinto. Se abre por su URL real
        // (ventana embebida con reserva a pestaña), como el resto de apps de marca.
        open: {
            primary: "window",
            allowed: ["window", "tab"],
            href: "https://starseed-nexus.vercel.app",
            embeddable: true,
        },
    },
    {
        id: "cafe",
        name: "StarSeed Café",
        short: "Café",
        description: "Menú vivo, Alquimista 3D, Exocórtex de mesa y economía de Granos.",
        icon: Coffee,
        iconUrl: "/app-icons/cafe.png",
        accent: "#D4AF37",
        category: "starseed",
        status: "live",
        open: {
            primary: "window",
            allowed: ["window", "tab", "popup"],
            href: "https://starseed-nexus.vercel.app/cafe/",
            embeddable: true,
        },
    },
    {
        id: "audiomorphic",
        name: "Audiomorphic",
        short: "Audiomorphic",
        description: "Visualizador matemático de audio con realidad aumentada. Versión oficial en línea, siempre la última, e instalable en tus dispositivos.",
        icon: AudioWaveform,
        iconUrl: "/app-icons/audiomorphic.png",
        accent: "#A855F7",
        category: "starseed",
        // (2026-09-25) La ruta /audiomorphic y su ventana abren la versión OFICIAL en
        // línea (AppOficial: la web que se despliega sola desde su repo), con el port de la
        // Adenda 68 · E como «versión integrada» opcional (sigue moviendo el fondo del OS).
        // El comentario antiguo decía que el modo AR/VR no cabía en el OS por ir con
        // React 18 + R3F 8: ya no es cierto (el OS usa React 19 y R3F 9); el AR llega
        // porque la versión oficial se abre dentro del OS con permiso de cámara y WebXR.
        status: "native",
        vrCapable: false,
        open: {
            primary: "route",
            allowed: ["route", "window", "tab"],
            route: "/audiomorphic",
            href: "https://audiomorphic.vercel.app",
            embeddable: true,
        },
    },
    {
        // Adenda 98: centro completo de la malla P2P (mapa 3D, antenas/bandas,
        // privacidad, peers) — agregable al dock como cualquier app StarSeed.
        id: "red-mesh",
        name: "Red Mesh",
        short: "Mesh",
        description: "Centro de la malla P2P: mapa 3D de neuronas, antenas y bandas inteligentes, privacidad y peers.",
        icon: RadioTower,
        accent: "#34D399",
        category: "starseed",
        status: "native",
        open: {
            primary: "route",
            allowed: ["route", "window", "tab"],
            route: "/red-mesh",
        },
    },
    {
        // Adenda 99b/c: página Señales — antenas de emisión/recepción de la
        // neurona autodetectadas (LoRa mesh, WiFi/TCP, BLE, GPS, NFC, datos…),
        // radar de nodos reales y recomendación de app nativa por SO.
        id: "senales",
        name: "Señales",
        short: "Señales",
        description: "Antenas de la neurona en tiempo real, radar de nodos reales de la malla y acceso completo (app nativa).",
        icon: Antenna,
        accent: "#38BDF8",
        category: "starseed",
        status: "native",
        open: {
            primary: "route",
            allowed: ["route", "window", "tab"],
            route: "/senales",
        },
    },
    {
        // Ola 285 · K6: Canales StarSeed — el directorio abierto de canales de
        // la red. Cualquiera publica el suyo y aparece al instante (lectura
        // pública en RLS). Es un módulo nativo del OS.
        id: "canales",
        name: "Canales StarSeed",
        short: "Canales",
        description: "El directorio abierto de canales de la red: cualquiera publica el suyo y aparece al instante.",
        icon: Rss,
        accent: "#34D399",
        category: "starseed",
        status: "native",
        open: {
            primary: "route",
            allowed: ["route", "window", "tab"],
            route: "/canales",
        },
    },
    {
        // Ola 1010E · ES1010R: Estaciones — transmisiones en directo libres de
        // la red (audio, vídeo, XR, eventos, juegos…), con reproductor
        // autoadaptable, faros por la malla y estudio de producción con IA.
        id: "estaciones",
        name: "Estaciones",
        short: "Estaciones",
        description: "Transmisiones en directo libres de la red: audio, vídeo, XR, eventos, juegos y el estudio de producción con IA.",
        icon: Cast,
        accent: "#FB7185",
        category: "starseed",
        status: "native",
        open: {
            primary: "route",
            allowed: ["route", "window", "tab"],
            route: "/estaciones",
        },
    },
    {
        // Ola 1013F: Fundamento de StarSeed — diamante, piedra filosofal y alquimia.
        id: "fundamento",
        name: "Fundamento de StarSeed",
        short: "Fundamento",
        description: "Diamante, piedra filosofal y alquimia: el fundamento filosófico del OS.",
        icon: Gem,
        accent: "#A855F7",
        category: "starseed",
        status: "native",
        open: {
            primary: "route",
            allowed: ["route", "tab"],
            route: "/fundamento",
        },
    },
    {
        // Ola 228: página Voces — estudio de voces y emisión de voz del OS.
        id: "voces",
        name: "Voces",
        short: "Voces",
        description: "Estudio de voces del OS: voces disponibles, ajustes de emisión y pruebas en vivo.",
        icon: AudioLines,
        accent: "#A78BFA",
        category: "sistema",
        status: "native",
        open: { primary: "route", allowed: ["route"], route: "/voces" },
    },
    {
        // Ola 231: Genesis — consola de producción y desarrollo (solo local).
        id: "mando",
        name: "Genesis",
        short: "Genesis",
        description: "Genesis: cambia tu cuenta (perfil, páginas, apariencia, dock, tableros y agentes) con un agente que propone y tú decides; PoliGenesis para tus grupos y MetaGenesis para quien desarrolla el OS.",
        icon: Gauge,
        accent: "#FFBF00",
        category: "sistema",
        status: "native",
        open: { primary: "route", allowed: ["route"], route: "/genesis" },
    },
    {
        // 2026-10-10: PoliGenesis — el Genesis de los grupos y páginas que gestionas.
        id: "poligenesis",
        name: "PoliGenesis",
        short: "PoliGenesis",
        description: "Gestiona tus grupos y páginas con tu rol: perfil y agentes de la entidad; en modo democrático cada cambio se vota.",
        icon: Users,
        accent: "#22D3EE",
        category: "sistema",
        status: "native",
        ejecucion: ["local", "ramificada"],
        requisitos: { ramMb: 256 },
        open: { primary: "route", allowed: ["route"], route: "/poligenesis" },
    },
    {
        // Ola 234: Mundo de los avatares — escena 3D viva de los habitantes.
        id: "mundo-avatares",
        name: "Mundo de los avatares",
        short: "Mundo avatar",
        description: "Escena 3D viva de la red: cada avatar con su propio gesto, moviéndose según su personalidad.",
        icon: Smile,
        accent: "#A855F7",
        category: "sistema",
        status: "native",
        ejecucion: ["local", "transmitida", "ramificada"],
        requisitos: { ramMb: 1024, gpu: true },
        open: { primary: "route", allowed: ["route"], route: "/mundo-avatares" },
    },
    {
        // Ola 237: Laboratorio de Astraura — genoma de nueve capas fásicas.
        id: "laboratorio",
        name: "Laboratorio de Astraura",
        short: "Laboratorio",
        description: "El genoma de nueve capas fásicas, del núcleo ternario 1,58 bits al contexto. Nada escribe en el OS sin tu confirmación.",
        icon: FlaskConical,
        accent: "#A78BFA",
        category: "sistema",
        status: "native",
        ejecucion: ["local", "ramificada", "transmitida"],
        requisitos: { ramMb: 512 },
        open: { primary: "route", allowed: ["route"], route: "/laboratorio" },
    },
     {
         id: "omnifrecuencias",
         name: "Omnifrecuencias",
         short: "Omni",
         description: "Estudio de frecuencias funcionales: multi-tono, binaural, isocrónico y presets. Versión oficial en línea e instalable.",
         icon: Waves,
         iconUrl: "/app-icons/omnifrecuencias.png",
         accent: "#22D3EE",
         category: "starseed",
         status: "native",
         // (2026-09-25) Ruta y ventana abren la versión OFICIAL en línea (AppOficial); `href`
         // es esa misma web, para «abrir en pestaña» y para quien la abra fuera del OS.
         open: {
             primary: "route",
             allowed: ["route", "window", "tab"],
             route: "/omnifrecuencias",
             href: "https://omnifrecuencias.vercel.app",
             embeddable: true,
         },
     },
     {
         // Protomolécula (PM1010F0I)
         id: "protomolecula",
         name: "Protomolécula",
         short: "Protomolécula",
         description: "Crea y edita imágenes, audio, 3D y más: a mano, por voz o con la IA. Las herramientas llegan por fases.",
         icon: Atom,
         accent: "#FF6B6B",
         category: "starseed",
         status: "native",
         open: {
             primary: "window",
             allowed: ["window", "route", "tab", "popup"],
             route: "/protomolecula",
         },
     },

     // ── Módulos nativos del sistema ──────────────────────────────
    {
        id: "messages",
        name: "Mensajes",
        short: "Mensajes",
        description: "Uplink neural de comunicación e inteligencia.",
        icon: MessageSquare,
        iconUrl: "/app-icons/messages.png",
        accent: "#007FFF",
        category: "sistema",
        status: "native",
        open: { primary: "route", allowed: ["route", "tab"], route: "/messages" },
    },
    {
        // 2026-09-28: la libreta privada de personas (sustituye a «seguir» personas).
        id: "contactos",
        name: "Contactos",
        short: "Contactos",
        description: "Tu libreta privada: personas, relación, categorías, listas y una línea de tiempo que solo ves tú.",
        icon: BookUser,
        accent: "#14B8A6",
        category: "sistema",
        status: "native",
        open: { primary: "route", allowed: ["route", "tab"], route: "/contactos" },
    },
    {
        id: "documentos",
        name: "Documentos y presentaciones",
        short: "Documentos",
        description: "Escribe y presenta a la vez con otras personas: documentos tipo Word y diapositivas.",
        icon: FileText,
        accent: "#60A5FA",
        category: "sistema",
        status: "native",
        open: { primary: "route", allowed: ["route", "tab"], route: "/documentos" },
    },
    {
        id: "otros-sistemas",
        name: "Programas de otros sistemas",
        short: "Otros sistemas",
        description: "Abre aquí programas hechos para otro sistema, con el Linux integrado o con el motor que tengas.",
        icon: Boxes,
        accent: "#10B981",
        category: "sistema",
        status: "native",
        open: { primary: "route", allowed: ["route", "tab"], route: "/otros-sistemas" },
    },
    {
        id: "tabla",
        name: "Tablas de datos",
        short: "Tablas",
        description: "Hojas de datos con tipos, fórmulas y CSV, editables celda a celda entre varias personas.",
        icon: Table2,
        accent: "#10B981",
        category: "sistema",
        status: "native",
        open: { primary: "route", allowed: ["route", "tab"], route: "/tabla" },
    },
    {
        id: "dashboard-compartido",
        name: "Paneles compartidos",
        short: "Paneles",
        description: "Paneles de widgets que un grupo mira y ordena junto.",
        icon: LayoutDashboard,
        accent: "#007FFF",
        category: "sistema",
        status: "native",
        open: { primary: "route", allowed: ["route", "tab"], route: "/dashboard-compartido" },
    },
    {
        id: "juego",
        name: "Juegos en vivo",
        short: "Juegos",
        description: "Tres en raya, Conecta 4, ajedrez y dibujo-adivina con quien quieras, en tiempo real.",
        icon: Gamepad2,
        accent: "#39FF14",
        category: "sistema",
        status: "native",
        ejecucion: ["local", "transmitida", "ramificada"],
        requisitos: { ramMb: 512, gpu: true },
        open: { primary: "route", allowed: ["route", "tab"], route: "/juego" },
    },
    {
        id: "programa",
        name: "Programas compartidos",
        short: "Programas",
        description: "Encuestas, listas, kanban, contadores y formularios con estado compartido.",
        icon: AppWindow,
        accent: "#EC4899",
        category: "sistema",
        status: "native",
        ejecucion: ["local", "ramificada"],
        requisitos: { ramMb: 256 },
        open: { primary: "route", allowed: ["route", "tab"], route: "/programa" },
    },
    {
        id: "escena",
        name: "Escenas 3D",
        short: "Escenas 3D",
        description: "Objetos, luces y avatares en un espacio 3D que todos editan a la vez.",
        icon: Box,
        accent: "#F97316",
        category: "sistema",
        status: "native",
        ejecucion: ["local", "transmitida", "ramificada", "por-bandas"],
        requisitos: { ramMb: 1024, gpu: true },
        open: { primary: "route", allowed: ["route", "tab"], route: "/escena" },
    },
    {
        id: "sala-xr",
        name: "Salas XR",
        short: "Salas XR",
        description: "Realidad virtual o aumentada compartida; sin visor se abre en 3D.",
        icon: Glasses,
        accent: "#DC143C",
        category: "sistema",
        status: "native",
        ejecucion: ["local", "transmitida", "ramificada"],
        requisitos: { ramMb: 1024, gpu: true },
        open: { primary: "route", allowed: ["route", "tab"], route: "/sala-xr" },
    },
    {
        id: "network",
        name: "Red",
        short: "Red",
        description: "Áreas de la Red: Política, Cultura, Educación y topología viva.",
        icon: Network,
        iconUrl: "/app-icons/network.png",
        accent: "#10B981",
        category: "sistema",
        status: "native",
        open: { primary: "route", allowed: ["route", "tab"], route: "/network" },
    },
    {
        id: "library",
        name: "Biblioteca",
        short: "Biblioteca",
        description: "Guarda, instala y organiza apps, archivos y entidades.",
        icon: Library,
        iconUrl: "/app-icons/library.png",
        accent: "#FFBF00",
        category: "sistema",
        status: "native",
        open: { primary: "route", allowed: ["route", "tab"], route: "/library" },
    },
    {
        id: "abrir-con",
        name: "Abrir archivos",
        short: "Abrir",
        description: "Abre cualquier archivo de este aparato: míralo, guárdalo en la Biblioteca de un cerebro o compártelo.",
        icon: FileUp,
        accent: "#7FB8FF",
        category: "utilidad",
        status: "native",
        open: { primary: "route", allowed: ["route", "tab"], route: "/abrir-con" },
    },
    {
        id: "convertir",
        name: "Convertir archivos",
        short: "Convertir",
        description: "Pasa cualquier archivo a otro formato (255) en tu neurona con Filee, sin subirlo a servicios de fuera.",
        icon: Replace,
        accent: "#C9A6FF",
        category: "utilidad",
        status: "native",
        ejecucion: ["local", "por-bandas", "montada", "ramificada"],
        requisitos: { ramMb: 256, volumen: "filee-volumen" },
        open: { primary: "route", allowed: ["route", "tab"], route: "/convertir" },
    },
    {
        id: "agent",
        name: "Exocórtex",
        short: "Exocórtex",
        description: "Tu IA personal (Astraura). Propiedad del usuario, lealtad al usuario.",
        icon: BrainCircuit,
        iconUrl: "/app-icons/agent.png",
        accent: "#6366F1",
        category: "sistema",
        status: "native",
        open: { primary: "route", allowed: ["route", "tab"], route: "/agent" },
    },
    {
        // Adenda 153: Astraura 1.58-bit — el SISTEMA PRIMARIO soberano de inteligencia.
        id: "astraura-158",
        name: "Astraura 1.58",
        short: "Astraura 1.58",
        description: "Sistema primario de inteligencia: tu backend soberano BitNet b1.58 con personalidades, agentes, habilidades y cerebros.",
        icon: Binary,
        accent: "#00F0FF",
        category: "sistema",
        status: "native",
        ejecucion: ["local", "ramificada", "transmitida"],
        requisitos: { ramMb: 2048, gpu: true, motores: ["bitnet"] },
        open: { primary: "route", allowed: ["route", "tab"], route: "/agent?tab=astraura-158" },
    },
    {
        // Ola 6 · Adenda 158: Imaginación Intuitiva, la sala donde se ve pensar
        // al sistema — procesos oníricos siempre activos, ramas y propuestas.
        id: "imaginacion",
        name: "Imaginación Intuitiva",
        short: "Imaginación",
        description: "Always-On: procesos oníricos, troncos de recursos, ramas, propuestas y el Director que lo supervisa.",
        icon: Sparkles,
        accent: "#A855F7",
        category: "sistema",
        status: "native",
        ejecucion: ["local", "ramificada", "transmitida", "por-bandas"],
        requisitos: { ramMb: 1024, gpu: true },
        open: { primary: "route", allowed: ["route", "tab"], route: "/imaginacion" },
    },
    {
        // El enjambre en segundo plano: quién trabaja ahora y en qué.
        id: "enjambre",
        name: "Enjambre de Agentes",
        short: "Enjambre",
        description: "Tareas en segundo plano por agente, con su fase, su CPU y el Director que las renueva.",
        icon: Users,
        accent: "#22D3EE",
        category: "sistema",
        status: "native",
        open: { primary: "route", allowed: ["route", "tab"], route: "/agent?tab=enjambre" },
    },

    {
        id: "servidores-starseed",
        name: "Servidores StarSeed",
        short: "Servidores",
        description: "Simulador de la capacidad extra y opcional con Semillas. Todavía no hay servidores.",
        icon: Cloud,
        accent: "#7DD3FC",
        category: "sistema",
        status: "native",
        open: { primary: "route", allowed: ["route", "tab"], route: "/servidores-starseed" },
    },
    {
        // TwinDesk (REP-inukaasith-twindeskbbbbbb): control unificado multiplataforma.
        // GPL-3.0, app nativa por dispositivo + TwinDesk Web para iOS/TV/servidor.
        id: "twindesk",
        name: "TwinDesk",
        short: "TwinDesk",
        description: "Un solo ratón y teclado para todos tus dispositivos. Comparte portapapeles, archivos, pantallas y notificaciones entre macOS, Windows, Linux, Android, iOS y navegador. Sin cuenta, sin nube, conexiones directas cifradas.",
        icon: MousePointer,
        accent: "#00F0FF",
        category: "sistema",
        status: "native",
        open: { primary: "route", allowed: ["route", "window", "tab"], route: "/twindesk" },
    },

    // ── Apps utilitarias / media ─────────────────────────────────
    {
        id: "clima",
        name: "Clima",
        short: "Clima",
        description: "Atmósfera terrestre y espacial: telemetría viva y vista ampliada.",
        icon: CloudSun,
        iconUrl: "/app-icons/clima.png",
        accent: "#38BDF8",
        category: "utilidad",
        status: "native",
        open: { primary: "route", allowed: ["route", "tab"], route: "/atmosphere" },
    },
    {
        id: "musica",
        name: "Música",
        short: "Música",
        description: "Reproductor con biblioteca, listas y playback. Control en el Menú StarSeed.",
        icon: Music,
        iconUrl: "/app-icons/musica.png",
        accent: "#F472B6",
        category: "media",
        status: "soon", // player estilo Spotify en Fase 2
        open: { primary: "window", allowed: ["window", "route"] },
    },
    {
        id: "radio",
        name: "Radio en vivo",
        short: "Radio",
        description: "Emisoras y streaming en directo con ajustes de salida de medios.",
        icon: Radio,
        iconUrl: "/app-icons/radio.png",
        accent: "#FB923C",
        category: "media",
        // Ola 1010E · ES1010R: «Radio en vivo» abre las estaciones de audio
        // del directorio de transmisiones en directo (/estaciones?tipo=audio).
        status: "native",
        open: { primary: "route", allowed: ["route", "tab"], route: "/estaciones?tipo=audio" },
    },
    {
        id: "camara",
        name: "Cámara",
        short: "Cámara",
        description: "Foto y vídeo real con controles auto y manuales, guardado en tu biblioteca personal.",
        icon: Camera,
        accent: "#FB7185",
        category: "media",
        status: "native",
        open: { primary: "route", allowed: ["route"], route: "/camara" },
    },
    {
        id: "galeria",
        name: "Galería",
        short: "Galería",
        description: "Tus fotos y vídeos por fecha y álbumes, con visor, edición básica e Historias.",
        icon: Images,
        accent: "#F472B6",
        category: "media",
        status: "native",
        open: { primary: "route", allowed: ["route"], route: "/galeria" },
    },
    // BOT1011Zf: Bots de Astraura.
    {
        id: "bots-astral",
        name: "Bots de Astraura",
        short: "Bots",
        description: "La orbe es el bot: bots personales, sincronizados y de grupo con sentidos, permisos y computadora en la nube.",
        icon: Bot,
        accent: "#A78BFA",
        category: "sistema",
        status: "native",
        open: { primary: "route", allowed: ["route"], route: "/genesis#bots" },
    },
    {
        id: "immersive",
        name: "Espacio Inmersivo",
        short: "Inmersivo",
        description: "Espacio VR/AR (WebXR): geometría sagrada y portales 3D a las apps StarSeed.",
        icon: Orbit,
        accent: "#A855F7",
        category: "starseed",
        status: "native",
        vrCapable: true,
        ejecucion: ["local", "transmitida", "ramificada", "por-bandas"],
        requisitos: { ramMb: 2048, gpu: true },
        open: { primary: "route", allowed: ["route", "tab"], route: "/immersive" },
    },
];

const CATALOG_INDEX: Record<string, StarseedApp> = Object.fromEntries(
    APP_CATALOG.map((a) => [a.id, a])
);

export function getApp(id: string): StarseedApp | undefined {
    return CATALOG_INDEX[id];
}

/** Colecciones predeterminadas (presets de origen de un folder). */
export const APP_COLLECTIONS: Record<LauncherCollection, string[]> = {
    // 'starseed' = folder de inicio por defecto (marca + módulos clave)
    starseed: ["nexus", "cafe", "audiomorphic", "omnifrecuencias", "red-mesh", "senales", "canales", "estaciones", "fundamento", "messages", "contactos", "network", "musica", "clima", "imaginacion", "protomolecula"],
    sistema: ["abrir-con", "messages", "contactos", "documentos", "otros-sistemas", "tabla", "dashboard-compartido", "juego", "programa", "escena", "sala-xr", "network", "library", "agent", "astraura-158", "imaginacion", "enjambre", "red-mesh", "senales", "red-feed", "voces", "mando", "poligenesis", "mundo-avatares", "laboratorio", "bots-astral", "protomolecula", "servidores-starseed", "twindesk"],
    media: ["musica", "radio", "estaciones", "omnifrecuencias", "audiomorphic", "immersive", "camara", "galeria"],
    custom: [],
};

/** Resuelve la lista de apps de un folder: ids explícitos o, si vacío, la colección. */
export function resolveApps(appIds: string[] | undefined, collection?: LauncherCollection): StarseedApp[] {
    const ids = appIds && appIds.length > 0 ? appIds : APP_COLLECTIONS[collection ?? "starseed"];
    return ids.map(getApp).filter((a): a is StarseedApp => Boolean(a));
}
