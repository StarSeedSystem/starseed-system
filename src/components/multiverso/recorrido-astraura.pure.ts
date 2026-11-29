/**
 * recorrido-astraura.pure.ts — Lógica pura para recorridos guiados del Multiverso 5D.
 * "Explícame esta galaxia": vuelos de cámara por pasos con texto generado por Astraura.
 * Si no hay IA disponible, el recorrido funciona sin texto generado.
 */

import type { Grafo4D, Nodo } from '@/lib/ramas4d/modelo';

export type TipoPaso = 'introduccion' | 'acercamiento' | 'detalle' | 'contexto' | 'conexiones' | 'cierre';

export interface PasoRecorrido {
  id: string;
  tipo: TipoPaso;
  titulo: string;
  nodoObjetivo?: string;
  posicionObjetivo?: [number, number, number];
  duracionMs: number;
  texto?: string;
  textoGenerado?: boolean;
}

export interface RecorridoCompleto {
  id: string;
  titulo: string;
  descripcion: string;
  pasos: PasoRecorrido[];
  duracionTotalMs: number;
}

export interface ContextoRecorrido {
  grafo: Grafo4D;
  nodoCentral?: string;
  perspectiva: 'yo' | 'grupo' | 'comunidad' | 'neurona' | 'universo';
  idioma: 'es' | 'en';
}

const TEXTOS_BASE: Record<TipoPaso, { es: string; en: string }> = {
  introduccion: {
    es: 'Bienvenido a esta galaxia. Cada estrella es una neurona, cada sistema planetario un cerebro.',
    en: 'Welcome to this galaxy. Each star is a neuron, each planetary system a brain.',
  },
  acercamiento: {
    es: 'Nos acercamos a {nodo}. Observa cómo las conexiones se hacen visibles.',
    en: 'We approach {nodo}. Observe how connections become visible.',
  },
  detalle: {
    es: '{nodo} es un {tipo} de formato {formato}. Su actividad reciente le da un brillo de {peso}.',
    en: '{nodo} is a {tipo} of format {formato}. Its recent activity gives it a brightness of {peso}.',
  },
  contexto: {
    es: 'Este nodo pertenece a las capas: {capas}. Se conecta con {vecinos} nodos cercanos.',
    en: 'This node belongs to layers: {capas}. It connects to {vecinos} nearby nodes.',
  },
  conexiones: {
    es: 'Las aristas muestran {aristas} tipos de relación: {tipos}. La afinidad dibuja la distancia.',
    en: 'Edges show {aristas} relationship types: {tipos}. Affinity draws the distance.',
  },
  cierre: {
    es: 'Has recorrido esta galaxia. Puedes explorar cualquier nodo pulsando sobre él.',
    en: 'You have toured this galaxy. You can explore any node by clicking on it.',
  },
};

function obtenerNodoRepresentativo(grafo: Grafo4D, perspectiva: ContextoRecorrido['perspectiva']): string | null {
  if (perspectiva === 'universo' || grafo.nodos.size === 0) return null;
  const nodos = [...grafo.nodos.values()];
  if (nodos.length === 0) return null;
  return nodos.reduce((max, n) => (n.peso > (grafo.nodos.get(max)?.peso ?? 0) ? n.id : max), nodos[0].id);
}

function obtenerVecinos(grafo: Grafo4D, nodoId: string, max = 5): string[] {
  const vecinos = new Set<string>();
  for (const arista of grafo.aristas) {
    if (arista.de === nodoId) vecinos.add(arista.a);
    if (arista.a === nodoId) vecinos.add(arista.de);
    if (vecinos.size >= max) break;
  }
  return [...vecinos];
}

function obtenerTiposArista(grafo: Grafo4D, nodoId: string): string[] {
  const tipos = new Set<string>();
  for (const arista of grafo.aristas) {
    if (arista.de === nodoId || arista.a === nodoId) {
      tipos.add(arista.tipo);
    }
  }
  return [...tipos];
}

function interpolarTexto(plantilla: string, valores: Record<string, string>): string {
  return plantilla.replace(/\{(\w+)\}/g, (_, clave) => valores[clave] ?? `{${clave}}`);
}

export function generarRecorridoBase(contexto: ContextoRecorrido): RecorridoCompleto {
  const { grafo, perspectiva, idioma } = contexto;
  const nodoCentral = contexto.nodoCentral ?? obtenerNodoRepresentativo(grafo, perspectiva);
  const ahora = Date.now();
  const id = `recorrido-${perspectiva}-${ahora}`;

  if (!nodoCentral || grafo.nodos.size === 0) {
    return {
      id,
      titulo: idioma === 'es' ? 'Recorrido vacío' : 'Empty tour',
      descripcion: idioma === 'es' ? 'No hay nodos para mostrar en esta perspectiva.' : 'No nodes to show in this perspective.',
      pasos: [],
      duracionTotalMs: 0,
    };
  }

  const nodo = grafo.nodos.get(nodoCentral)!;
  const vecinos = obtenerVecinos(grafo, nodoCentral);
  const tiposArista = obtenerTiposArista(grafo, nodoCentral);

  const pasos: PasoRecorrido[] = [
    {
      id: 'intro',
      tipo: 'introduccion',
      titulo: idioma === 'es' ? 'Introducción' : 'Introduction',
      duracionMs: 3000,
      texto: TEXTOS_BASE.introduccion[idioma],
    },
    {
      id: 'acercamiento',
      tipo: 'acercamiento',
      titulo: idioma === 'es' ? `Acercamiento a ${nodo.titulo}` : `Approaching ${nodo.titulo}`,
      nodoObjetivo: nodoCentral,
      duracionMs: 4000,
      texto: interpolarTexto(TEXTOS_BASE.acercamiento[idioma], { nodo: nodo.titulo }),
    },
    {
      id: 'detalle',
      tipo: 'detalle',
      titulo: idioma === 'es' ? `Detalle de ${nodo.titulo}` : `Detail of ${nodo.titulo}`,
      nodoObjetivo: nodoCentral,
      duracionMs: 4000,
      texto: interpolarTexto(TEXTOS_BASE.detalle[idioma], {
        nodo: nodo.titulo,
        tipo: nodo.tipo,
        formato: nodo.formato,
        peso: nodo.peso.toFixed(2),
      }),
    },
    {
      id: 'contexto',
      tipo: 'contexto',
      titulo: idioma === 'es' ? 'Contexto y capas' : 'Context and layers',
      nodoObjetivo: nodoCentral,
      duracionMs: 3000,
      texto: interpolarTexto(TEXTOS_BASE.contexto[idioma], {
        capas: nodo.capas.join(', ') || (idioma === 'es' ? 'ninguna' : 'none'),
        vecinos: vecinos.length.toString(),
      }),
    },
    {
      id: 'conexiones',
      tipo: 'conexiones',
      titulo: idioma === 'es' ? 'Conexiones y afinidad' : 'Connections and affinity',
      nodoObjetivo: nodoCentral,
      duracionMs: 4000,
      texto: interpolarTexto(TEXTOS_BASE.conexiones[idioma], {
        aristas: grafo.aristas.filter((a) => a.de === nodoCentral || a.a === nodoCentral).length.toString(),
        tipos: tiposArista.join(', ') || (idioma === 'es' ? 'ninguno' : 'none'),
      }),
    },
    {
      id: 'cierre',
      tipo: 'cierre',
      titulo: idioma === 'es' ? 'Fin del recorrido' : 'End of tour',
      duracionMs: 2000,
      texto: TEXTOS_BASE.cierre[idioma],
    },
  ];

  const duracionTotalMs = pasos.reduce((sum, p) => sum + p.duracionMs, 0);

  return { id, titulo: nodo.titulo, descripcion: `Recorrido por ${nodo.titulo} desde la perspectiva ${perspectiva}`, pasos, duracionTotalMs };
}

export type GeneradorTextoIA = (prompt: string, contexto: ContextoRecorrido) => Promise<string | null>;

async function generarTextoParaPaso(
  paso: PasoRecorrido,
  generador: GeneradorTextoIA | null,
  contexto: ContextoRecorrido,
): Promise<PasoRecorrido> {
  if (!generador) return { ...paso, textoGenerado: false };

  const nodo = paso.nodoObjetivo ? contexto.grafo.nodos.get(paso.nodoObjetivo) : null;
  const prompt = `Genera una descripción breve (máx. 2 frases) para el paso "${paso.tipo}" del recorrido guiado.
Nodo: ${nodo?.titulo ?? 'desconocido'} (${nodo?.tipo ?? '?'} / ${nodo?.formato ?? '?'})
Perspectiva: ${contexto.perspectiva}
Capas del nodo: ${nodo?.capas.join(', ') ?? 'ninguna'}
Idioma: ${contexto.idioma === 'es' ? 'español' : 'english'}
Tono: poético, accesible, coherente con la metáfora de galaxia/neuronas.`;

  try {
    const texto = await generador(prompt, contexto);
    if (texto && texto.trim()) {
      return { ...paso, texto: texto.trim(), textoGenerado: true };
    }
  } catch {
    // Silencioso: usamos el texto base
  }
  return { ...paso, textoGenerado: false };
}

export async function enriquecerRecorridoConIA(
  recorrido: RecorridoCompleto,
  generador: GeneradorTextoIA | null,
  contexto: ContextoRecorrido,
): Promise<RecorridoCompleto> {
  if (!generador) return { ...recorrido, pasos: recorrido.pasos.map((p) => ({ ...p, textoGenerado: false })) };

  const pasosEnriquecidos = await Promise.all(
    recorrido.pasos.map((paso) => generarTextoParaPaso(paso, generador, contexto)),
  );

  return { ...recorrido, pasos: pasosEnriquecidos };
}

export function calcularPosicionCamara(grafo: Grafo4D, nodoId: string, paso: number, totalPasos: number): [number, number, number] | null {
  const nodo = grafo.nodos.get(nodoId);
  if (!nodo) return null;

  const progreso = paso / Math.max(1, totalPasos - 1);
  const radioInicial = 50;
  const radioFinal = 5;
  const radio = radioInicial + (radioFinal - radioInicial) * progreso;

  return [radio, radio * 0.3, radio * 0.5];
}

export function obtenerPasosPorTipo(recorrido: RecorridoCompleto, tipo: TipoPaso): PasoRecorrido[] {
  return recorrido.pasos.filter((p) => p.tipo === tipo);
}

export function duracionRecorrido(recorrido: RecorridoCompleto): number {
  return recorrido.duracionTotalMs;
}