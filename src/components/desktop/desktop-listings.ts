// ════════════════════════════════════════════════════════════════
// StarSeed OS — Listados publicables de personalización del escritorio
// ----------------------------------------------------------------
// Datos puros (SIN dependencias de la Librería ni de React) para que
// la Librería pueda publicar los cursores y las animaciones de gesto
// como Entidades Únicas instalables. Los ids coinciden con los del
// store de cursor-fx ('starseed.cursorfx.v1').
// ════════════════════════════════════════════════════════════════

import { DISENOS_FABRICA } from "@/lib/mausbot/disenos";

export interface DesktopListing {
    id: string;
    nombre: string;
    descripcion: string;
    /** Vista previa rápida (emoji) para tarjetas de la Librería. */
    preview: string;
    /** Paleta representativa (hex) para el marco/acento de la tarjeta. */
    paleta: string[];
}

/** Prefijo de los diseños de cursor que vienen del catálogo del Mausbot. */
export const PREFIJO_CURSOR_MAUSBOT = "mausbot-" as const;

/** Los diseños de fábrica del Mausbot como diseños de cursor (Biblioteca y ajustes). */
const CURSORES_MAUSBOT: DesktopListing[] = DISENOS_FABRICA.map((diseno) => ({
    id: `${PREFIJO_CURSOR_MAUSBOT}${diseno.cuerpo}`,
    nombre: `Mausbot · ${diseno.nombre}`,
    descripcion: `El diseño «${diseno.nombre}» del Mausbot de Astraura como puntero, con su forma y su degradado.`,
    preview: "🤖",
    paleta: [...diseno.gradiente],
}));

/** Cursores del escritorio (opciones de `cursor` en cursor-fx). */
export const CURSOR_LISTINGS: DesktopListing[] = [
    {
        id: "starseed-ojo",
        nombre: "Cursor StarSeed",
        descripcion: "El símbolo StarSeed sin el círculo del día: el prisma completo es la flecha y su punta el clic; el ojo central parpadea al pulsar, mira hacia donde vas y cambia con lo que tiene debajo (enlace, texto, carga, Astraura). El cursor de fábrica.",
        preview: "👁️",
        paleta: ["#00F0FF", "#CC3737", "#51CC37", "#3636CC", "#E2D640"],
    },
    {
        id: "system",
        nombre: "Cursor del sistema",
        descripcion: "El puntero nativo de tu dispositivo, sin modificaciones. Máxima familiaridad y precisión.",
        preview: "🖱️",
        paleta: ["#E2E8F0", "#94A3B8"],
    },
    {
        id: "starseed-triangle",
        nombre: "Triángulo StarSeed",
        descripcion: "El símbolo original de StarSeed convertido en puntero: triángulo cristalino de punta afilada con borde de neón azur-violeta.",
        preview: "🔺",
        paleta: ["#66E3FF", "#007FFF", "#7C3AED"],
    },
    {
        id: "orb",
        nombre: "Orbe mini",
        descripcion: "Una pequeña esfera de luz líquida con brillo interior. Suave, orgánica y visible sobre cualquier fondo.",
        preview: "🔮",
        paleta: ["#EAF6FF", "#3FB6FF", "#6D28D9"],
    },
    ...CURSORES_MAUSBOT,
];

/** Animaciones de gesto/clic del escritorio (opciones de `click` en cursor-fx). */
export const GESTURE_ANIMATION_LISTINGS: DesktopListing[] = [
    {
        id: "none",
        nombre: "Sin animación",
        descripcion: "Interacción silenciosa: ningún efecto visual al hacer clic o tocar.",
        preview: "∅",
        paleta: ["#64748B"],
    },
    {
        id: "parpadeo",
        nombre: "Parpadeo del ojo",
        descripcion: "El ojo del símbolo StarSeed parpadea al hacer clic: dos veces en el doble clic y un guiño con el botón derecho. La animación de fábrica.",
        preview: "👁️",
        paleta: ["#00F0FF", "#272525", "#FFFFFF"],
    },
    {
        id: "liquid-ripple",
        nombre: "Onda líquida",
        descripcion: "Anillos cristalinos concéntricos que se expanden desde el punto de contacto, como una gota sobre vidrio líquido.",
        preview: "💧",
        paleta: ["#8FE8FF", "#007FFF", "#FFFFFF"],
    },
    {
        id: "star-burst",
        nombre: "Destello estelar",
        descripcion: "Una estrella de 4 puntas que florece y se desvanece con chispas cardinales. El toque StarSeed clásico.",
        preview: "✨",
        paleta: ["#FFFFFF", "#66E3FF", "#FFBF00"],
    },
    {
        id: "neon-bubble",
        nombre: "Burbuja neón",
        descripcion: "Una burbuja de borde neón que asciende, ondula y estalla suavemente. Juguetona y ciberdélica.",
        preview: "🫧",
        paleta: ["#39FF14", "#22D3EE", "#A855F7"],
    },
];
