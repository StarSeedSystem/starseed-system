'use client';

/**
 * Ramas 4D en XR (MV1125V): escena de ramas adaptada al shell XR existente.
 * Se usa dentro del Canvas de escena-os (ya con XROrigin).
 * Usa InstancedMesh para nodos, LineSegments para aristas, buffer para partículas.
 * Selección por rayo desde manos/mandos; panel de detalle flotante con panel-cristal.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useXR } from '@react-three/xr';
import * as THREE from 'three';
import type { Grafo4D } from '@/lib/ramas4d/modelo';
import { seleccionarVisibles, topesEscena } from '@/lib/ramas4d/topes';
import { PERF_CHANGED_EVENT, detectTier, modoEfectivo } from '@/lib/perf/device-tier';
import { MODO_CHANGED_EVENT } from '@/lib/perf/modo-rendimiento';
import { NodosInstanciados, type Cuerpo } from './nodos-instanciados';
import { AristasRamas, construirSegmentos } from './aristas-ramas';
import { SenalesParticulas } from './senales-particulas';
import { EtiquetasCercanas } from './etiquetas-cercanas';
import { PanelCristal, Texto3D, NivelCalidadContext } from '@/components/xr/shell/panel-cristal';
import type { ModoXR, NivelCalidad, Vec3 } from '@/lib/xr/tipos';
import { topesXR, panelDetalleDe, posicionPanelFlotante, nodoVisibleEnCapas, type ModoXR as ModoXRPure } from './xr-ramas.pure';
import { CRISTAL } from '@/lib/xr/tokens-3d';

const IDLE_MS = 60_000;
const RAYO_LONGITUD = 30;

interface XRRamasProps {
  grafo: Grafo4D;
  posiciones: Float32Array | null;
  seleccionado: string | null;
  onSeleccionar: (id: string | null) => void;
  capasVisibles: string[];
  modo: ModoXR;
  nivel: NivelCalidad;
  alturaOjosMedida?: number | null;
  /** Posición y dirección de la cabeza/cámara para el panel flotante. */
  cabezaPos?: Vec3;
  cabezaDir?: Vec3;
  /** Callback cuando se selecciona un nodo (para panel detalle). */
  onDetalle?: (panel: ReturnType<typeof panelDetalleDe> | null) => void;
}

function usePerfil() {
  const [tier, setTier] = useState<'high' | 'mid' | 'low'>('mid');
  const [modo, setModo] = useState<'auto' | 'alto' | 'eco' | 'eficiente'>('auto');
  const [sinUso, setSinUso] = useState(false);
  const [reducido, setReducido] = useState(false);
  useEffect(() => {
    const leer = () => { setTier(detectTier()); setModo(modoEfectivo()); };
    leer();
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducido(mq.matches);
    const alMq = () => setReducido(mq.matches);
    let idle: ReturnType<typeof setTimeout>;
    const vivo = () => { setSinUso(document.hidden); clearTimeout(idle); idle = setTimeout(() => setSinUso(true), IDLE_MS); };
    vivo();
    const eventos = ['pointermove', 'pointerdown', 'wheel', 'keydown', 'visibilitychange'] as const;
    eventos.forEach((e) => window.addEventListener(e, vivo, { passive: true }));
    window.addEventListener(PERF_CHANGED_EVENT, leer);
    window.addEventListener(MODO_CHANGED_EVENT, leer);
    mq.addEventListener('change', alMq);
    return () => {
      clearTimeout(idle);
      eventos.forEach((e) => window.removeEventListener(e, vivo));
      window.removeEventListener(PERF_CHANGED_EVENT, leer);
      window.removeEventListener(MODO_CHANGED_EVENT, leer);
      mq.removeEventListener('change', alMq);
    };
  }, []);
  return { tier, modo, sinUso, reducido };
}

function RitmoCuadros({ cuadros, reducido }: { cuadros: number; reducido: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (reducido || cuadros <= 0) return;
    const id = setInterval(invalidate, 1000 / cuadros);
    return () => clearInterval(id);
  }, [cuadros, reducido, invalidate]);
  return null;
}

/** Raycaster para selección con manos/mandos en XR. */
function useSeleccionXR(
  cuerpos: Cuerpo[],
  grafo: Grafo4D,
  onSeleccionar: (id: string | null) => void,
  onDetalle?: (panel: ReturnType<typeof panelDetalleDe> | null) => void
) {
  const { scene } = useThree();
  const gl = useThree((s) => s.gl);
  const session = useXR((s) => s.session);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  raycaster.far = RAYO_LONGITUD;

  useFrame(() => {
    const xrFrame = gl.xr.getFrame();
    const refSpace = gl.xr.getReferenceSpace();
    if (!xrFrame || !refSpace || !session) return;

    const sources = session.inputSources;
    let mejor: { id: string; distancia: number } | null = null;

    for (const source of sources) {
      if (!source.targetRaySpace) continue;
      const pose = xrFrame.getPose(source.targetRaySpace, refSpace);
      if (!pose) continue;

      const origen = new THREE.Vector3(pose.transform.position.x, pose.transform.position.y, pose.transform.position.z);
      const direccion = new THREE.Vector3(0, 0, -1).applyQuaternion(
        new THREE.Quaternion(pose.transform.orientation.x, pose.transform.orientation.y, pose.transform.orientation.z, pose.transform.orientation.w)
      );

      raycaster.set(origen, direccion);

      const meshes: THREE.InstancedMesh[] = [];
      scene.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) meshes.push(obj);
      });

      for (const mesh of meshes) {
        const intersects = raycaster.intersectObject(mesh, false);
        if (intersects.length > 0) {
          const instanceId = intersects[0].instanceId;
          if (instanceId !== undefined) {
            const distancia = intersects[0].distance;
            if (!mejor || distancia < mejor.distancia) {
              mejor = { id: String(instanceId), distancia };
            }
          }
        }
      }
    }

    if (mejor) {
      const cuerpo = cuerpos[Number(mejor.id)];
      if (cuerpo) {
        onSeleccionar(cuerpo.id);
        const nodo = grafo.nodos.get(cuerpo.id);
        if (nodo && onDetalle) {
          const pos: [number, number, number] = [cuerpo.pos[0], cuerpo.pos[1], cuerpo.pos[2]];
          onDetalle(panelDetalleDe(nodo, pos));
        }
      }
    } else {
      onSeleccionar(null);
      onDetalle?.(null);
    }
  });
}

/** Panel de detalle flotante que sigue a la cabeza. */
function PanelDetalleFlotante({
  panel,
  cabezaPos,
  cabezaDir,
  alturaOjos,
  modo,
  nivel,
}: {
  panel: ReturnType<typeof panelDetalleDe> | null;
  cabezaPos: Vec3 | undefined;
  cabezaDir: Vec3 | undefined;
  alturaOjos: number;
  modo: ModoXR;
  nivel: NivelCalidad;
}) {
  if (!panel || !cabezaPos || !cabezaDir) return null;

  const pos = useMemo(() => posicionPanelFlotante(cabezaPos, cabezaDir, 1.2, alturaOjos), [cabezaPos, cabezaDir, alturaOjos]);

  return (
    <group position={pos}>
      <PanelCristal nodo="zenith" ancho={0.5} alto={0.4} curvatura={1.2} opacidadMinima={modo === 'ar-passthrough' ? 0.82 : undefined} nivel={nivel}>
        <Texto3D distancia={1.2} tono="texto" fontSize={0.035}>{panel.titulo}</Texto3D>
        <Texto3D distancia={1.2} tono="textoSecundario" fontSize={0.025}>{panel.tipo} · {panel.formato}</Texto3D>
        <Texto3D distancia={1.2} tono="textoSecundario" fontSize={0.025}>Alcance: {panel.alcance}</Texto3D>
      </PanelCristal>
    </group>
  );
}

export default function XRRamas({
  grafo,
  posiciones,
  seleccionado,
  onSeleccionar,
  capasVisibles,
  modo,
  nivel,
  alturaOjosMedida = null,
  cabezaPos,
  cabezaDir,
  onDetalle,
}: XRRamasProps) {
  const { tier, modo: modoRendimiento, sinUso, reducido } = usePerfil();
  const topes = useMemo(() => topesXR(nivel, modo as ModoXRPure), [nivel, modo]);
  const [hover, setHover] = useState<string | null>(null);
  const [detalle, setDetalle] = useState<ReturnType<typeof panelDetalleDe> | null>(null);

  const cuerpos = useMemo<Cuerpo[]>(() => {
    if (!posiciones) return [];
    const todos: Cuerpo[] = [];
    let i = 0;
    for (const n of grafo.nodos.values()) {
      const o = i++ * 3;
      if (o + 2 >= posiciones.length) break;
      if (!nodoVisibleEnCapas(n, capasVisibles)) continue;
      todos.push({ id: n.id, tipo: n.tipo, titulo: n.titulo, peso: n.peso, pos: [posiciones[o], posiciones[o + 1], posiciones[o + 2]] });
    }
    const forzado = todos.findIndex((c) => c.id === seleccionado);
    const indices = seleccionarVisibles(todos.map((c) => c.peso), topes.maxCuerpos, forzado >= 0 ? [forzado] : []);
    return indices.map((k) => todos[k]);
  }, [grafo, posiciones, capasVisibles, seleccionado, topes.maxCuerpos]);

  const porId = useMemo(() => new Map(cuerpos.map((c) => [c.id, c])), [cuerpos]);
  const segmentos = useMemo(() => construirSegmentos(grafo.aristas, porId, topes.maxAristas), [grafo, porId, topes.maxAristas]);
  const radio = useMemo(() => cuerpos.reduce((m, c) => Math.max(m, Math.hypot(...c.pos)), 10), [cuerpos]);

  // Selección XR (manos/mandos)
  useSeleccionXR(cuerpos, grafo, (id) => {
    onSeleccionar(id);
    if (id) {
      const cuerpo = porId.get(id);
      const nodo = grafo.nodos.get(id);
      if (cuerpo && nodo && onDetalle) {
        setDetalle(panelDetalleDe(nodo, [cuerpo.pos[0], cuerpo.pos[1], cuerpo.pos[2]]));
      }
    } else {
      setDetalle(null);
      onDetalle?.(null);
    }
  }, onDetalle);

  return (
    <NivelCalidadContext.Provider value={nivel}>
      <group>
        <RitmoCuadros cuadros={topes.cuadros} reducido={reducido} />
        <AristasRamas segmentos={segmentos} />
        <SenalesParticulas segmentos={segmentos} max={topes.maxParticulas} reducido={reducido || topes.cuadros < 0} />
        <NodosInstanciados
          cuerpos={cuerpos}
          seleccionado={seleccionado}
          hover={hover}
          onSeleccionar={onSeleccionar}
          onHover={setHover}
        />
        <EtiquetasCercanas cuerpos={cuerpos} seleccionado={seleccionado} hover={hover} max={topes.maxEtiquetas} radio={18} />
        <PanelDetalleFlotante
          panel={detalle}
          cabezaPos={cabezaPos}
          cabezaDir={cabezaDir}
          alturaOjos={alturaOjosMedida ?? 1.6}
          modo={modo}
          nivel={nivel}
        />
      </group>
    </NivelCalidadContext.Provider>
  );
}