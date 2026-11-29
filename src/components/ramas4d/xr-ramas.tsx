'use client';

/**
 * Ramas 4D dentro del shell XR (MV1125V): escena de ramas en el visor, selección con las manos o los
 * mandos y panel de detalle flotante. Reutiliza `panel-cristal`, `menu-mano` y `comodidad`; se importa
 * con next/dynamic({ ssr: false }). El panel muestra referencia y facetas del nodo, nunca su contenido.
 */

import { useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { XR, XROrigin, type XRStore } from '@react-three/xr';
import { OrbitControls } from '@react-three/drei';
import type { Grafo4D, Nodo } from '@/lib/ramas4d/modelo';
import { seleccionarVisibles, topesEscena } from '@/lib/ramas4d/topes';
import type { EntradaXR, ModoXR, NivelCalidad } from '@/lib/xr/tipos';
import { disponerTrinity } from '@/lib/xr/espacio-trinity';
import { PanelCristal, NivelCalidadContext, Texto3D } from '@/components/xr/shell/panel-cristal';
import { MenuMano } from '@/components/xr/shell/menu-mano';
import { Comodidad } from '@/components/xr/shell/comodidad';
import { usePrefsXR } from '@/components/xr/shell/use-prefs-xr';
import type { ContextoAcciones } from '@/components/xr/shell/acciones-xr';
import { NodosInstanciados, type Cuerpo } from './nodos-instanciados';
import { AristasRamas, construirSegmentos } from './aristas-ramas';
import { SenalesParticulas } from './senales-particulas';

export function detalleDeNodo(nodo: Nodo | null) {
  return nodo
    ? { titulo: nodo.titulo, tipo: nodo.tipo, formato: nodo.formato, alcance: nodo.alcance, ref: nodo.ref }
    : null;
}

export function cuerposXR(
  grafo: Grafo4D,
  posiciones: Float32Array | null,
  capas: readonly string[],
  tope: number,
  seleccionado: string | null,
): Cuerpo[] {
  if (!posiciones) return [];
  const todos: Cuerpo[] = [];
  let i = 0;
  for (const n of grafo.nodos.values()) {
    const o = i++ * 3;
    if (o + 2 >= posiciones.length) break;
    if (capas.length > 0 && !n.capas.some((c) => capas.some((v) => c.startsWith(v)))) continue;
    todos.push({ id: n.id, tipo: n.tipo, titulo: n.titulo, peso: n.peso, pos: [posiciones[o], posiciones[o + 1], posiciones[o + 2]] });
  }
  const forzado = todos.findIndex((c) => c.id === seleccionado);
  return seleccionarVisibles(todos.map((c) => c.peso), tope, forzado >= 0 ? [forzado] : []).map((k) => todos[k]);
}

export function instruccionSeleccion(entradas: readonly EntradaXR[]): string {
  const manos = entradas.includes('manos');
  const mandos = entradas.includes('mandos') || entradas.includes('mirada-pellizco');
  if (manos && mandos) return 'Selecciona con las manos o los mandos.';
  if (manos) return 'Selecciona con las manos.';
  if (mandos) return 'Selecciona con el mando.';
  return 'Selecciona un cuerpo para ver su detalle.';
}

export function tierDeNivel(nivel: NivelCalidad): 'high' | 'mid' | 'low' {
  if (nivel === 'alta' || nivel === 'maxima') return 'high';
  if (nivel === 'baja' || nivel === 'minima') return 'low';
  return 'mid';
}

export interface PropsXRRamas {
  grafo: Grafo4D;
  posiciones: Float32Array | null;
  capasVisibles?: readonly string[];
  modo: ModoXR;
  nivel?: NivelCalidad;
  alturaOjos?: number;
  entradas?: readonly EntradaXR[];
  almacen: XRStore;
  onSalir?: () => void;
}

export default function XRRamas({
  grafo, posiciones, capasVisibles = [], modo, nivel = 'media', alturaOjos = 1.6,
  entradas = ['mandos'], almacen, onSalir,
}: PropsXRRamas) {
  const { confort } = usePrefsXR();
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [giro, setGiro] = useState(0);
  const topes = useMemo(() => topesEscena({ tier: tierDeNivel(nivel), modo: 'auto', sinUso: false }), [nivel]);
  const cuerpos = useMemo(() => cuerposXR(grafo, posiciones, capasVisibles, topes.maxCuerpos, seleccionado), [grafo, posiciones, capasVisibles, topes.maxCuerpos, seleccionado]);
  const porId = useMemo(() => new Map(cuerpos.map((c) => [c.id, c])), [cuerpos]);
  const segmentos = useMemo(() => construirSegmentos(grafo.aristas, porId, topes.maxAristas), [grafo, porId, topes.maxAristas]);
  const detalle = detalleDeNodo(seleccionado ? grafo.nodos.get(seleccionado) ?? null : null);
  const menu = useMemo(() => disponerTrinity({ alturaOjos, postura: 'de-pie', manoDominante: 'derecha', modo }).nodos.menuMano, [alturaOjos, modo]);
  const acciones = useMemo<ContextoAcciones>(() => ({
    recentrar: () => setGiro(0),
    salir: async () => { await almacen.getState().session?.end(); onSalir?.(); },
    abrirMenuMano: () => setMenuAbierto((v) => !v), abrirDock: () => setMenuAbierto(false),
    hablar: () => setMenuAbierto(false), atras: () => setMenuAbierto(false),
    seleccionar: () => undefined, agarrar: () => undefined, teletransporte: () => undefined,
    girar: (dir) => setGiro((g) => g + dir * (Math.PI / 6)),
  }), [almacen, onSalir]);
  return (
    <div className="relative h-full w-full bg-background" data-testid="xr-ramas">
      <Canvas>
        <XR store={almacen}><XROrigin rotation={[0, -giro, 0]} /></XR>
        <NivelCalidadContext.Provider value={nivel}>
          <group rotation={[0, -giro, 0]}>
            <AristasRamas segmentos={segmentos} />
            <SenalesParticulas segmentos={segmentos} max={topes.maxParticulas} reducido={confort.movimientoReducido} />
            <NodosInstanciados cuerpos={cuerpos} seleccionado={seleccionado} hover={hover} onSeleccionar={setSeleccionado} onHover={setHover} />
            {detalle && (
              <group position={[0, 1.4, -1.15]}>
                <PanelCristal nodo="logic" ancho={0.62} alto={0.3} curvatura={2}>
                  <Texto3D distancia={1.2} fontSize={14}>{detalle.titulo}</Texto3D>
                  <Texto3D distancia={1.2} fontSize={11} tono="textoSecundario">{detalle.tipo} · {detalle.formato} · {detalle.alcance}</Texto3D>
                  <Texto3D distancia={1.2} fontSize={10} tono="textoSecundario">{detalle.ref}</Texto3D>
                </PanelCristal>
              </group>
            )}
            <MenuMano nodo={menu} contexto={acciones} postura="de-pie" nivel={nivel} abierto={menuAbierto} />
          </group>
          <Comodidad modo={modo} alturaOjos={alturaOjos} yawActual={() => giro} alGirar={setGiro} acciones={acciones} />
        </NivelCalidadContext.Provider>
        {!almacen.getState().session && <OrbitControls />}
      </Canvas>
      <p className="pointer-events-none absolute inset-x-0 bottom-4 z-10 text-center text-sm text-foreground" role="status">
        {instruccionSeleccion(entradas)}
      </p>
    </div>
  );
}
