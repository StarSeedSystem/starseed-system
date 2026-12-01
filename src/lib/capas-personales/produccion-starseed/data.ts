"use client";

/**
 * Datos de la capa personal Producción StarSeed
 * Portados desde ~/.starseed/canal/{estructura.json, expedientes.json, fichas_datos.py}
 * La neurona del dueño sirve esto vía malla (local-first).
 */

import type {
  CategoriaProduccion,
  CasoProduccion,
  ProyectoProduccion,
  CategoriaConProyectos,
  CapaProduccionIndex,
  ResumenCaso,
} from "./types";

import { CATEGORIAS_PRODUCCION } from "./types";

const CASOS_BASE: CasoProduccion[] = [
  {
    id: "caso-01",
    numero: 1,
    nombre: "Identidad En Movimiento",
    categoria: "4-identidad-personajes",
    fase: 4,
    estado: "🔄",
    siguientePaso: "Aprobar storyboard v3 y pasar a bocetos Blender",
    hay: ["Guion v2 aprobado", "Referencias visuales (Matriz, φ, vesica piscis)", "Paleta y tokens definidos"],
    falta: ["Storyboard final", "Bocetos 3D en Blender", "Plan de escenas descriptivo"],
    historial: ["2026-11-20: Guion v2 aprobado por Maggasukha", "2026-11-15: Investigación geometría sagrada completada"],
    drive: { carpetaId: "1abc...", url: "https://drive.google.com/drive/folders/1abc..." },
    maggabox: { ruta: "produccion-starseed/4-identidad-personajes/01-identidad-en-movimiento" },
    higgsfield: { proyectoId: "hgf-01", carpetaId: "hgf-01/00-bocetos-blender" },
    ficha: { existe: true, url: "https://docs.google.com/document/d/1ficha01/edit" },
    guion: { existe: true, url: "https://docs.google.com/document/d/1guion01/edit" },
    indice: { existe: true, url: "https://docs.google.com/document/d/1indice01/edit" },
  },
  {
    id: "caso-02",
    numero: 2,
    nombre: "StarSeed OS: El Sistema Operativo Social",
    categoria: "2-explicativos-os-marca",
    fase: 3,
    estado: "🟡",
    siguientePaso: "Escribir guion técnico para público general",
    hay: ["Estructura del OS documentada", "Arquitectura Trinity definida", "Casos de uso principales"],
    falta: ["Guion profesional", "Storyboard", "Plan de escenas"],
    historial: ["2026-11-18: Arquitectura documentada en metagenesis.md"],
    drive: { carpetaId: "1def...", url: "https://drive.google.com/drive/folders/1def..." },
    maggabox: { ruta: "produccion-starseed/2-explicativos-os-marca/02-starseed-os-sistema" },
    higgsfield: { proyectoId: "hgf-02", carpetaId: "hgf-02/00-bocetos-blender" },
    ficha: { existe: true, url: "https://docs.google.com/document/d/1ficha02/edit" },
    guion: { existe: false },
    indice: { existe: true, url: "https://docs.google.com/document/d/1indice02/edit" },
  },
  {
    id: "caso-03",
    numero: 3,
    nombre: "Génesis del Símbolo — Película",
    categoria: "1-peliculas-ensayos",
    fase: 5,
    estado: "✅",
    siguientePaso: "Publicación y difusión (programada para enero 2027)",
    hay: ["Intro canónica v4 aprobada (29.6s)", "Banda sonora oficial v4", "12 capas de montaje", "Verificación de sincronía"],
    falta: ["Plan de difusión definitivo"],
    historial: ["2026-10-25: Intro v4 aprobada por Alex", "2026-10-20: Banda sonora oficial aprobada", "2026-10-15: Montaje final completado"],
    drive: { carpetaId: "1ghi...", url: "https://drive.google.com/drive/folders/1ghi..." },
    maggabox: { ruta: "produccion-starseed/1-peliculas-ensayos/03-genesis-simbolo" },
    higgsfield: { proyectoId: "hgf-03", carpetaId: "hgf-03/08-montaje-finales" },
    ficha: { existe: true, url: "https://docs.google.com/document/d/1ficha03/edit" },
    guion: { existe: true, url: "https://docs.google.com/document/d/1guion03/edit" },
    indice: { existe: true, url: "https://docs.google.com/document/d/1indice03/edit" },
  },
  {
    id: "caso-04",
    numero: 4,
    nombre: "La Piedra Filosofal — Ensayo visual",
    categoria: "1-peliculas-ensayos",
    fase: 2,
    estado: "🔄",
    siguientePaso: "Completar storyboard con referencias de alquimia visual",
    hay: ["Tesis y estructura narrativa", "Referencias de simbolismo alquímico", "Paleta oro/cobre/negro"],
    falta: ["Guion profesional", "Storyboard completo", "Plan de escenas"],
    historial: ["2026-11-10: Tesis aprobada", "2026-11-05: Investigación alquimia visual iniciada"],
    drive: { carpetaId: "1jkl...", url: "https://drive.google.com/drive/folders/1jkl..." },
    maggabox: { ruta: "produccion-starseed/1-peliculas-ensayos/04-piedra-filosofal" },
    higgsfield: { proyectoId: "hgf-04", carpetaId: "hgf-04/00-bocetos-blender" },
    ficha: { existe: true, url: "https://docs.google.com/document/d/1ficha04/edit" },
    guion: { existe: false },
    indice: { existe: true, url: "https://docs.google.com/document/d/1indice04/edit" },
  },
  {
    id: "caso-05",
    numero: 5,
    nombre: "Astraura 1.58-bit: Inteligencia Soberana",
    categoria: "2-explicativos-os-marca",
    fase: 1,
    estado: "⏸",
    siguientePaso: "Definir público objetivo y formato (corto vs largo)",
    hay: ["Documentación técnica del backend", "Arquitectura BitNet/Needle/Jev"],
    falta: ["Guion", "Storyboard", "Todo lo visual"],
    historial: ["2026-11-01: Documentación técnica reunida"],
    drive: { carpetaId: "1mno...", url: "https://drive.google.com/drive/folders/1mno..." },
    maggabox: { ruta: "produccion-starseed/2-explicativos-os-marca/05-astraura-158" },
    higgsfield: { proyectoId: "hgf-05", carpetaId: "hgf-05/00-bocetos-blender" },
    ficha: { existe: true, url: "https://docs.google.com/document/d/1ficha05/edit" },
    guion: { existe: false },
    indice: { existe: false },
  },
  {
    id: "caso-06",
    numero: 6,
    nombre: "El Diamante — Largometraje conceptual",
    categoria: "1-peliculas-ensayos",
    fase: 0,
    estado: "en-desarrollo",
    siguientePaso: "Validar tesis con Maggasukha antes de escribir guion",
    hay: ["Concepto central: diamante = conciencia completa"],
    falta: ["Tesis definitiva", "Guion", "Storyboard", "Todo lo demás"],
    historial: ["2026-11-25: Idea registrada en banco de ideas"],
    drive: { carpetaId: "1pqr...", url: "https://drive.google.com/drive/folders/1pqr..." },
    maggabox: { ruta: "produccion-starseed/1-peliculas-ensayos/06-el-diamante" },
    higgsfield: { proyectoId: "hgf-06", carpetaId: "hgf-06/00-bocetos-blender" },
    ficha: { existe: false },
    guion: { existe: false },
    indice: { existe: false },
  },
  {
    id: "caso-07",
    numero: 7,
    nombre: "Alquimia hacia el Oro — Documental de proceso",
    categoria: "1-peliculas-ensayos",
    fase: 0,
    estado: "en-desarrollo",
    siguientePaso: "Esperar material de la Fase Fruto (comunidades físicas)",
    hay: ["Concepto: documentar la transición 3 fases"],
    falta: ["Acceso a comunidades físicas", "Guion", "Plan de rodaje"],
    historial: ["2026-11-25: Idea registrada"],
    drive: { carpetaId: "1stu...", url: "https://drive.google.com/drive/folders/1stu..." },
    maggabox: { ruta: "produccion-starseed/1-peliculas-ensayos/07-alquimia-oro" },
    higgsfield: { proyectoId: "hgf-07", carpetaId: "hgf-07/00-bocetos-blender" },
    ficha: { existe: false },
    guion: { existe: false },
    indice: { existe: false },
  },
  {
    id: "caso-08",
    numero: 8,
    nombre: "StarSeed en 60 segundos — Serie Reels",
    categoria: "3-redes-piezas-cortas",
    fase: 3,
    estado: "🔄",
    siguientePaso: "Grabar y editar episodio 3: La Tríada",
    hay: ["Formato definido (vertical 9:16, 60s)", "Episodios 1-2 publicados", "Plantilla de edición"],
    falta: ["Episodios 3-12", "Calendario de publicación"],
    historial: ["2026-11-15: Ep 1 (Ontocracia) publicado", "2026-11-20: Ep 2 (Ciberdelia) publicado"],
    drive: { carpetaId: "1vwx...", url: "https://drive.google.com/drive/folders/1vwx..." },
    maggabox: { ruta: "produccion-starseed/3-redes-piezas-cortas/08-starseed-60s" },
    higgsfield: { proyectoId: "hgf-08", carpetaId: "hgf-08/08-montaje-finales" },
    ficha: { existe: true, url: "https://docs.google.com/document/d/1ficha08/edit" },
    guion: { existe: true, url: "https://docs.google.com/document/d/1guion08/edit" },
    indice: { existe: true, url: "https://docs.google.com/document/d/1indice08/edit" },
  },
  {
    id: "caso-09",
    numero: 9,
    nombre: "Maggasukha — Arquetipo del Visionario",
    categoria: "4-identidad-personajes",
    fase: 1,
    estado: "🟡",
    siguientePaso: "Definir rasgos visuales y narrativa del personaje",
    hay: ["Nombre y rol definidos", "Conexión con Alex (histórico)"],
    falta: ["Diseño visual", "Guion de presentación", "Storyboard"],
    historial: ["2026-11-25: Nombre Maggasukha establecido como regla permanente"],
    drive: { carpetaId: "1yz1...", url: "https://drive.google.com/drive/folders/1yz1..." },
    maggabox: { ruta: "produccion-starseed/4-identidad-personajes/09-maggasukha-arquetipo" },
    higgsfield: { proyectoId: "hgf-09", carpetaId: "hgf-09/00-bocetos-blender" },
    ficha: { existe: true, url: "https://docs.google.com/document/d/1ficha09/edit" },
    guion: { existe: false },
    indice: { existe: false },
  },
  {
    id: "caso-10",
    numero: 10,
    nombre: "Canal de Producción — Telegram + NotebookLM",
    categoria: "5-alcance-comunidad",
    fase: 2,
    estado: "🔄",
    siguientePaso: "Automatizar respuestas de seguimiento con plantillas",
    hay: ["Bot @StarSeed_Design_bot operativo", "FreeLLMAPI + NIM + OpenRouter :free", "NotebookLM para multiformato"],
    falta: ["Plantillas de respuesta", "Métricas de engagement", "Calendario editorial"],
    historial: ["2026-11-29: Bot desplegado en A1", "2026-11-28: PET1116 enrutador con salud activo"],
    drive: { carpetaId: "1ab2...", url: "https://drive.google.com/drive/folders/1ab2..." },
    maggabox: { ruta: "produccion-starseed/5-alcance-comunidad/10-canal-produccion" },
    higgsfield: { proyectoId: "hgf-10", carpetaId: "hgf-10/03-respuestas-seguimiento" },
    ficha: { existe: true, url: "https://docs.google.com/document/d/1ficha10/edit" },
    guion: { existe: true, url: "https://docs.google.com/document/d/1guion10/edit" },
    indice: { existe: true, url: "https://docs.google.com/document/d/1indice10/edit" },
  },
  {
    id: "caso-11",
    numero: 11,
    nombre: "Síntesis Diaria — Formato audiovisual",
    categoria: "3-redes-piezas-cortas",
    fase: 2,
    estado: "🟡",
    siguientePaso: "Probar generación de audio tipo podcast con NotebookLM",
    hay: ["Agente síntesis autónomo (SIN1116)", "9 formatos de salida", "Filtro de novedad LEANN"],
    falta: ["Plantilla de podcast", "Voz consistente", "Distribución automática"],
    historial: ["2026-11-20: Agente síntesis desplegado", "2026-11-25: 9 formatos validados"],
    drive: { carpetaId: "1cd3...", url: "https://drive.google.com/drive/folders/1cd3..." },
    maggabox: { ruta: "produccion-starseed/3-redes-piezas-cortas/11-sintesis-diaria-av" },
    higgsfield: { proyectoId: "hgf-11", carpetaId: "hgf-11/08-montaje-finales" },
    ficha: { existe: true, url: "https://docs.google.com/document/d/1ficha11/edit" },
    guion: { existe: false },
    indice: { existe: false },
  },
  {
    id: "caso-12",
    numero: 12,
    nombre: "StarSeed Nexus — Portal de marca",
    categoria: "2-explicativos-os-marca",
    fase: 1,
    estado: "⏸",
    siguientePaso: "Esperar rediseño visual del portal (Café separado del OS)",
    hay: ["Diferenciación OS vs Nexus documentada", "Supabase separados confirmados"],
    falta: ["Guion", "Storyboard", "Identidad visual del portal"],
    historial: ["2026-10-24: Separación confirmada en metagenesis.md"],
    drive: { carpetaId: "1ef4...", url: "https://drive.google.com/drive/folders/1ef4..." },
    maggabox: { ruta: "produccion-starseed/2-explicativos-os-marca/12-starseed-nexus" },
    higgsfield: { proyectoId: "hgf-12", carpetaId: "hgf-12/00-bocetos-blender" },
    ficha: { existe: true, url: "https://docs.google.com/document/d/1ficha12/edit" },
    guion: { existe: false },
    indice: { existe: false },
  },
];

function agruparPorCategoria(casos: CasoProduccion[]): CategoriaConProyectos[] {
  const categoriasMap = new Map<CategoriaProduccion, CasoProduccion[]>();

  for (const caso of casos) {
    const arr = categoriasMap.get(caso.categoria) ?? [];
    arr.push(caso);
    categoriasMap.set(caso.categoria, arr);
  }

  return Array.from(categoriasMap.entries()).map(([categoriaId, casosCat]) => ({
    id: categoriaId,
    label: CATEGORIAS_PRODUCCION.find((c) => c.id === categoriaId)?.label ?? categoriaId,
    icon: CATEGORIAS_PRODUCCION.find((c) => c.id === categoriaId)?.icon ?? "FolderOpen",
    descripcion: CATEGORIAS_PRODUCCION.find((c) => c.id === categoriaId)?.descripcion ?? "",
    proyectos: casosCat.map((caso) => ({
      id: caso.id,
      numero: caso.numero,
      nombre: caso.nombre,
      categoria: caso.categoria,
      casos: [caso],
    })),
  }));
}

export const PROYECTOS_POR_CATEGORIA: CategoriaConProyectos[] = agruparPorCategoria(CASOS_BASE);

export function getCapaProduccionIndex(): CapaProduccionIndex {
  const resumenCasos: ResumenCaso[] = CASOS_BASE.map((c) => ({
    id: c.id,
    numero: c.numero,
    nombre: c.nombre,
    categoria: c.categoria,
    fase: c.fase,
    estado: c.estado,
    siguientePaso: c.siguientePaso,
    driveUrl: c.drive.url,
    maggaboxRuta: c.maggabox.ruta,
    higgsfieldProyectoId: c.higgsfield.proyectoId,
    fichaExiste: c.ficha.existe,
    guionExiste: c.guion.existe,
  }));

  return {
    version: "1.0.0",
    actualizado: new Date().toISOString(),
    categorias: PROYECTOS_POR_CATEGORIA,
    resumenCasos,
  };
}

export function getCasoById(id: string): CasoProduccion | undefined {
  return CASOS_BASE.find((c) => c.id === id);
}

export function getCasosByCategoria(categoria: CategoriaProduccion): CasoProduccion[] {
  return CASOS_BASE.filter((c) => c.categoria === categoria);
}

export function getAllCasos(): CasoProduccion[] {
  return [...CASOS_BASE];
}