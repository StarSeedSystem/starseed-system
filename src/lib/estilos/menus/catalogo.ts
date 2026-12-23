/**
 * Catálogo de estilos del Menú StarSeed (EST1222B) — PURO.
 *
 * Los ids son parte del contrato con los presets de cuentas nuevas (`SeleccionEstilos.menus`): no se renombran.
 * El diseño de siempre no está aquí: es la AUSENCIA de estilo.
 */

import type { OrillaMenu } from "../seleccion";
import type { EstiloMenu, MotivoMenu } from "./modelo";

type Cuatro<T> = readonly [zenith: T, horizon: T, logic: T, anchor: T];
const cuatro = <T,>([zenith, horizon, logic, anchor]: Cuatro<T>): Record<OrillaMenu, T> => ({ zenith, horizon, logic, anchor });

type Entrada = Omit<EstiloMenu, "acentos" | "motivos" | "fondo"> & {
  fondo: readonly [desde: string, hasta: string, angulo: number];
  acentos: Cuatro<string>;
  motivos: Cuatro<MotivoMenu>;
};
const estilo = ({ fondo: [desde, hasta, angulo], acentos, motivos, ...e }: Entrada): EstiloMenu => ({
  ...e, fondo: { desde, hasta, angulo }, acentos: cuatro(acentos), motivos: cuatro(motivos),
});

export const ESTILOS_MENU: readonly EstiloMenu[] = [
  estilo({
    id: "menu-bruma", nombre: "Bruma", caracter: "Claro y sereno, como una mañana con niebla.",
    personalidad: ["tranquila", "minimalista", "lectura"],
    fondo: ["#f4f7fa", "#e6edf3", 165], tinta: "#1b2733", opacidad: 0.92, desenfoque: 28,
    acentos: ["#2f7ea3", "#3c8568", "#a2752b", "#a94f6a"], motivos: ["olas", "olas", "olas", "ninguno"],
    fuerzaMotivo: 0.22, brillo: 0.15, borde: "fino", esquinas: "amplias", entrada: "fundir", tirador: "linea", letra: "redonda", densidad: "amplia",
  }),
  estilo({
    id: "menu-papel", nombre: "Papel", caracter: "Cuaderno de tinta y renglones para escribir y estudiar.",
    personalidad: ["estudio", "escritura", "clásica"],
    fondo: ["#faf5e9", "#f1e8d3", 175], tinta: "#2c2418", opacidad: 1, desenfoque: 0,
    acentos: ["#2d5f8a", "#50702f", "#a0591c", "#9b3131"], motivos: ["renglones", "rejilla", "renglones", "puntos"],
    fuerzaMotivo: 0.3, brillo: 0, borde: "doble", esquinas: "rectas", entrada: "desplegar", tirador: "linea", letra: "serif", densidad: "normal",
  }),
  estilo({
    id: "menu-bosque", nombre: "Bosque", caracter: "Verde profundo con hojas; vivo y en calma.",
    personalidad: ["naturaleza", "comunidad", "tranquila"],
    fondo: ["#0e2117", "#16301f", 150], tinta: "#ecf5e8", opacidad: 0.92, desenfoque: 18,
    acentos: ["#7fd1c0", "#9bd66b", "#e3b95f", "#e58a6a"], motivos: ["hojas", "hojas", "montanas", "hojas"],
    fuerzaMotivo: 0.4, brillo: 0.25, borde: "fino", esquinas: "hoja", entrada: "flotar", tirador: "hoja", letra: "redonda", densidad: "normal",
  }),
  estilo({
    id: "menu-terracota", nombre: "Terracota", caracter: "Barro cocido, arcos y luz de tarde.",
    personalidad: ["cálida", "hogar", "artesana"],
    fondo: ["#3b1d14", "#532a1b", 160], tinta: "#fdf0e4", opacidad: 0.95, desenfoque: 14,
    acentos: ["#8fc7c1", "#c3cf7c", "#f2b45c", "#ff9471"], motivos: ["arcos", "tejido", "arcos", "tejido"],
    fuerzaMotivo: 0.32, brillo: 0.2, borde: "grabado", esquinas: "arco", entrada: "desplegar", tirador: "linea", letra: "redonda", densidad: "normal",
  }),
  estilo({
    id: "menu-neon", nombre: "Neón", caracter: "Ciudad de noche: tubos de luz y rejilla.",
    personalidad: ["nocturna", "juego", "energía"],
    fondo: ["#0b0418", "#1a0830", 145], tinta: "#f7edff", opacidad: 0.88, desenfoque: 22,
    acentos: ["#26f0ff", "#4dff9a", "#ffd23d", "#ff3da5"], motivos: ["rejilla", "circuito", "lineas", "ninguno"],
    fuerzaMotivo: 0.4, brillo: 1, borde: "neon", esquinas: "suaves", entrada: "deslizar", tirador: "pildora", letra: "geometrica", densidad: "normal",
  }),
  estilo({
    id: "menu-obsidiana", nombre: "Obsidiana", caracter: "Negro pulido con filo de oro.",
    personalidad: ["elegante", "sobria", "ceremonial"],
    fondo: ["#08080a", "#15130f", 135], tinta: "#f7f1e1", opacidad: 0.96, desenfoque: 16,
    acentos: ["#e6cf98", "#d9bf7a", "#efc763", "#e2ab74"], motivos: ["rombos", "rombos", "rombos", "ninguno"],
    fuerzaMotivo: 0.25, brillo: 0.35, borde: "doble", esquinas: "corte", entrada: "fundir", tirador: "gema", letra: "serif", densidad: "amplia",
  }),
  estilo({
    id: "menu-grafito", nombre: "Grafito", caracter: "Sin adornos: lo justo para trabajar.",
    personalidad: ["enfoque", "trabajo", "minimalista"],
    fondo: ["#17191d", "#1c1f24", 180], tinta: "#eceff3", opacidad: 1, desenfoque: 0,
    acentos: ["#9ab4cc", "#9fc2ac", "#cdb68c", "#cf9ba3"], motivos: ["ninguno", "ninguno", "ninguno", "ninguno"],
    fuerzaMotivo: 0, brillo: 0, borde: "fino", esquinas: "rectas", entrada: "fundir", tirador: "linea", letra: "sistema", densidad: "compacta",
  }),
  estilo({
    id: "menu-cosmos", nombre: "Cosmos", caracter: "Cielo nocturno con constelaciones.",
    personalidad: ["soñadora", "curiosa", "astronomía"],
    fondo: ["#070b22", "#1b1440", 150], tinta: "#eef0ff", opacidad: 0.88, desenfoque: 26,
    acentos: ["#8fb8ff", "#7be0d0", "#ffd58a", "#ff9ac8"], motivos: ["constelacion", "constelacion", "constelacion", "constelacion"],
    fuerzaMotivo: 0.6, brillo: 0.45, borde: "fino", esquinas: "amplias", entrada: "flotar", tirador: "gema", letra: "geometrica", densidad: "normal",
  }),
  estilo({
    id: "menu-aurora", nombre: "Aurora", caracter: "Cortinas de luz del norte sobre noche fría.",
    personalidad: ["creativa", "soñadora", "suave"],
    fondo: ["#04191f", "#1c1239", 135], tinta: "#ecfbf7", opacidad: 0.84, desenfoque: 32,
    acentos: ["#6ff0d9", "#8af59a", "#f3df7c", "#d99bff"], motivos: ["aurora", "aurora", "aurora", "aurora"],
    fuerzaMotivo: 0.55, brillo: 0.6, borde: "ninguno", esquinas: "amplias", entrada: "fundir", tirador: "pildora", letra: "redonda", densidad: "normal",
  }),
  estilo({
    id: "menu-oceano", nombre: "Océano", caracter: "Azul hondo, olas y burbujas.",
    personalidad: ["fresca", "tranquila", "viajera"],
    fondo: ["#04202f", "#073a4c", 170], tinta: "#e8f8fc", opacidad: 0.88, desenfoque: 24,
    acentos: ["#62d3f5", "#66e0b8", "#ffcf7d", "#ff9d8b"], motivos: ["olas", "burbujas", "olas", "olas"],
    fuerzaMotivo: 0.38, brillo: 0.3, borde: "fino", esquinas: "amplias", entrada: "flotar", tirador: "pildora", letra: "redonda", densidad: "normal",
  }),
  estilo({
    id: "menu-templo", nombre: "Templo", caracter: "Geometría sagrada en índigo y cobre.",
    personalidad: ["espiritual", "ceremonial", "contemplativa"],
    fondo: ["#1a1033", "#291b45", 180], tinta: "#f6effb", opacidad: 0.94, desenfoque: 18,
    acentos: ["#b9a4ff", "#9fdcb4", "#f0b878", "#f29aa8"], motivos: ["flor", "flor", "flor", "rombos"],
    fuerzaMotivo: 0.36, brillo: 0.35, borde: "doble", esquinas: "arco", entrada: "desplegar", tirador: "gema", letra: "serif", densidad: "amplia",
  }),
  estilo({
    id: "menu-terminal", nombre: "Terminal", caracter: "Pantalla de fósforo y letra de máquina.",
    personalidad: ["programación", "retro", "enfoque"],
    fondo: ["#030a05", "#07130b", 180], tinta: "#d5fbdc", opacidad: 0.97, desenfoque: 0,
    acentos: ["#6fe3ff", "#4dff7c", "#ffc64a", "#ff7a7a"], motivos: ["lineas", "lineas", "lineas", "lineas"],
    fuerzaMotivo: 0.3, brillo: 0.4, borde: "punteado", esquinas: "rectas", entrada: "desplegar", tirador: "puntos", letra: "maquina", densidad: "compacta",
  }),
];

export function estiloMenuDeSerie(id: string | null | undefined): EstiloMenu | null {
  return ESTILOS_MENU.find((e) => e.id === id) ?? null;
}
