/**
 * Estilos con la IA de Astraura (EST1222B) — la parte PURA: qué se le pide y cómo se lee lo que contesta.
 * El modelo solo devuelve DATOS (JSON con colores, números y opciones de listas cerradas); cada propuesta pasa por el
 * normalizador de su área y lo que no vale se descarta.
 */

import { FORMAS_ICONO, crearIdPlantilla, leerPlantilla, type PlantillaIconos } from "@/lib/dock/iconos/modelo";
import { FAMILIA_DE_ICONO } from "@/lib/dock/iconos/plantillas-serie";
import { BORDES_MENU, DENSIDADES_MENU, ENTRADAS_MENU, ESQUINAS_MENU, LETRAS_MENU, MOTIVOS_MENU, TIRADORES_MENU, normalizarEstiloMenu, type EstiloMenu } from "./menus/modelo";
import { componerMaterial, idTono, idTransparencia } from "./material/material";
import type { PiezaEstilo } from "./paquete";

export type AreaIA = "iconos" | "menus" | "material";
export type PropuestaIA = PiezaEstilo | { area: "iconos"; plantilla: PlantillaIconos };
export const PROPUESTAS_IA = 3;
export const MAX_PETICION = 500;

const COLOR = '"#rrggbb"';
const FORMATO: Record<AreaIA, string> = {
  menus: `Diseñas los cuatro menús de un sistema operativo: zenith (arriba, chat de la IA), horizon (izquierda, crear), logic (derecha, control) y anchor (abajo, dock). Cada propuesta:
{"nombre":"…","caracter":"una frase","personalidad":["…"],"fondo":{"desde":${COLOR},"hasta":${COLOR},"angulo":0-360},"tinta":${COLOR},"opacidad":0.55-1,"desenfoque":0-48,"acentos":{"zenith":${COLOR},"horizon":${COLOR},"logic":${COLOR},"anchor":${COLOR}},"motivos":{"zenith":M,"horizon":M,"logic":M,"anchor":M},"fuerzaMotivo":0-1,"brillo":0-1,"borde":B,"esquinas":E,"entrada":N,"tirador":T,"letra":L,"densidad":D}
M: ${MOTIVOS_MENU.join(", ")}. B: ${BORDES_MENU.join(", ")}. E: ${ESQUINAS_MENU.join(", ")}. N: ${ENTRADAS_MENU.join(", ")}. T: ${TIRADORES_MENU.join(", ")}. L: ${LETRAS_MENU.join(", ")}. D: ${DENSIDADES_MENU.join(", ")}.
Los dos colores del fondo son parecidos en luz y la tinta contrasta mucho con ambos.`,
  material: `Diseñas cómo de transparentes son las ventanas y tarjetas de un sistema operativo y su tono en modo oscuro y en modo claro. Cada propuesta:
{"nombre":"…","opacidad":0.1-1,"desenfoque":0-48,"oscuro":{"h":0-359,"s":0-70,"l":0-16},"claro":{"h":0-359,"s":0-70,"l":88-99}}`,
  iconos: `Diseñas el vestido de los iconos de las apps de un sistema operativo (el dibujo de cada icono ya existe y no cambia). Cada propuesta:
{"nombre":"…","descripcion":"una frase","porDefecto":D,"familias":{"comunicacion":D,"conocimiento":D,"sistema":D,"mundo":D}}
D = {"forma":F,"fondo":X,"colorGlifo":${COLOR},"escala":0.4-0.8,"brillo":0-1,"borde":{"color":${COLOR},"ancho":0-6}}
X = {"tipo":"color","color":${COLOR}} | {"tipo":"degradado","desde":${COLOR},"hasta":${COLOR},"angulo":0-360} | {"tipo":"cristal","tinte":${COLOR},"intensidad":0-1} | {"tipo":"ninguno"}
F: ${FORMAS_ICONO.join(", ")}. El dibujo se distingue con claridad del fondo.`,
};

export function encargoEstilo(area: AreaIA, peticion: string): { role: "system" | "user"; content: string }[] {
  const limpia = peticion.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_PETICION);
  return [
    { role: "system", content: `Eres Astraura, diseñadora de StarSeed OS. ${FORMATO[area]}\nResponde SOLO con JSON: {"propuestas":[…]}. Nombres cortos en español, sin emojis.` },
    { role: "user", content: `Haz ${PROPUESTAS_IA} propuestas muy distintas entre sí para esta persona: ${limpia || "sorpréndeme"}` },
  ];
}

/** El primer objeto JSON de la respuesta, aunque venga entre comillas de código o con texto alrededor. */
function sacarJson(t: string): unknown {
  const inicio = t.indexOf("{"), fin = t.lastIndexOf("}");
  if (inicio < 0 || fin <= inicio) return null;
  try { return JSON.parse(t.slice(inicio, fin + 1)); } catch { return null; }
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const n = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : NaN);

function leerMenu(p: Obj, id: string): EstiloMenu | null {
  return normalizarEstiloMenu({ ...p, id, autor: "Astraura" });
}

function leerMaterialIA(p: Obj): PiezaEstilo | null {
  const o = obj(p.oscuro), c = obj(p.claro);
  const nums = [p.opacidad, p.desenfoque, o.h, o.s, o.l, c.h, c.s, c.l].map(n);
  if (nums.some(Number.isNaN) || typeof p.nombre !== "string" || !p.nombre.trim()) return null;
  const material = componerMaterial({
    transparencia: idTransparencia(nums[0], nums[1]),
    oscuro: idTono("oscuro", nums[2], nums[3], nums[4]),
    claro: idTono("claro", nums[5], nums[6], nums[7]),
  });
  return material ? { area: "material", nombre: p.nombre.replace(/[<>]/g, "").trim().slice(0, 40), material, autor: "Astraura" } : null;
}

function leerIconos(p: Obj): PlantillaIconos | null {
  const familias = obj(p.familias);
  const conGlifo = (d: unknown) => ({ ...obj(d), glifo: { tipo: "lucide", clave: "auto" }, origen: "ia" });
  const disenos = Object.fromEntries(Object.entries(FAMILIA_DE_ICONO).filter(([, f]) => familias[f]).map(([k, f]) => [k, conGlifo(familias[f])]));
  const nombre = typeof p.nombre === "string" ? p.nombre : "";
  if (!p.porDefecto || !nombre.trim()) return null;
  return leerPlantilla({ v: 1, id: crearIdPlantilla(nombre), nombre, descripcion: p.descripcion, autor: "Astraura", porDefecto: conGlifo(p.porDefecto), disenos, etiquetas: ["ia"] }).plantilla;
}

export function leerPropuestas(area: AreaIA, respuesta: string, nuevoId: () => string): PropuestaIA[] {
  const lista = obj(sacarJson(respuesta)).propuestas;
  if (!Array.isArray(lista)) return [];
  return lista.slice(0, PROPUESTAS_IA).flatMap((x): PropuestaIA[] => {
    const p = obj(x);
    if (area === "menus") { const estilo = leerMenu(p, nuevoId()); return estilo ? [{ area, estilo }] : []; }
    if (area === "material") { const m = leerMaterialIA(p); return m ? [m] : []; }
    const plantilla = leerIconos(p);
    return plantilla ? [{ area, plantilla }] : [];
  });
}
