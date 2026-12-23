"use client";
/**
 * (AUD1117 · F5) Anfitrión web de apps por la malla: escucha `ventana.pedir` de
 * otra neurona de la MISMA cuenta por el mesh compartido y transmite la ventana
 * que la persona presta (diálogo nativo de «Prestar») a la ventana remota del
 * cliente (sesion-cliente.ts / ventanas-remotas.tsx). Sin petición no hace nada:
 * no hay ni capturas ni intervalos. Se monta en `malla-neuronas-mount.tsx`, junto
 * a los demás servicios de la malla.
 * (UNI1223A) También lleva el catálogo: qué apps ofrece cada neurona a las demás.
 */
import { useEffect } from "react";
import { adjuntarAnfitrionMalla, type DepsAnfitrionMalla } from "@/lib/apps-remotas/anfitrion-malla";
import { adjuntarCatalogo, appsPrestables } from "@/lib/apps-remotas/catalogo";
import { snapshotMallaNeuronas } from "@/lib/network/malla-neuronas";
import type { MeshHandle } from "@/lib/network/webrtc-mesh";

/** Cadencia del `tic` de captura: es un tope; cada captura espera a la anterior y a que el canal tenga hueco. */
const TIC_MS = 1000 / 30;
/** Cada cuánto se mira si la malla ya existe o se ha vuelto a crear (al cambiar de cuenta). */
const BUSCAR_MALLA_MS = 2000;

const filaDe = (de: string) => snapshotMallaNeuronas().misDispositivos.find((d) => (d.syncDeviceId ?? d.neuronId) === de);

async function atar(mesh: MeshHandle): Promise<() => void> {
  const [{ esAppNativa, puenteNativo }, nativo, { crearAligerador }] = await Promise.all([
    import("@/lib/nativa/puente"),
    import("@/lib/apps-remotas/nativo"),
    import("@/lib/apps-remotas/aligerar"),
  ]);
  let tic: ReturnType<typeof setInterval> | null = null;
  const pararTic = () => {
    if (tic) clearInterval(tic);
    tic = null;
  };
  const invocar = async (cmd: string, args?: Record<string, unknown>) => {
    const r = await puenteNativo().llamar<unknown>(cmd, args);
    if (!r.ok) throw new Error(r.motivo);
    return r.valor;
  };
  const bajaCatalogo = adjuntarCatalogo(mesh, {
    esPropia: (de) => !!filaDe(de),
    puedePrestar: esAppNativa,
    nucleos: () => navigator.hardwareConcurrency || undefined,
  });
  const deps: Omit<DepsAnfitrionMalla, "enviar"> = {
    cuentaActual: () => mesh.userId,
    cuentaDe: (de) => (filaDe(de) ? mesh.userId : null),
    prestable: (app) => appsPrestables().includes(app),
    explicar: nativo.explicarPrestamo,
    abrir: async ({ de, app }) => {
      if (!esAppNativa()) return null;
      const nativa = await nativo.pedirPrestamo(invocar, { apps: [app], destino: filaDe(de)?.nombre ?? de });
      const elegida = nativa.ventanas.find((v) => v.app_name === app) ?? nativa.ventanas[0];
      const capturar = nativo.crearCapturaNativa(invocar, nativa);
      const aligerar = crearAligerador();
      return {
        ventana: elegida ? String(elegida.id) : app,
        capturar: async (orden) => {
          const r = await capturar(orden);
          return orden.comando === "capturar_ventana" && r && "ancho" in r ? aligerar(r) : r;
        },
        // Los cuadros viajan como mensajes `ventana.cuadro` por el canal de datos;
        // la pista WebRTC del lienzo (canvas.captureStream) la añade la ola nativa.
        crearPista: () => ({ stop() {} }),
        sesionNativa: () => true,
        duracionMs: nativa.duracion_max_ms > 0 ? nativa.duracion_max_ms : undefined,
        soltar: () => { void nativo.dejarDePrestar(invocar).catch(() => { /* ya estaba parada */ }); },
      };
    },
    fps: 30,
    anchoMax: 1280,
    alEmpezar: () => { tic ??= setInterval(() => { void servidor.tic(); }, TIC_MS); },
    alTerminar: pararTic,
  };
  const { servidor, parar } = adjuntarAnfitrionMalla(mesh, deps);
  return () => {
    servidor.cortar("Esta neurona dejó de prestar la ventana.");
    pararTic();
    parar();
    bajaCatalogo();
  };
}

export function MontajeAnfitrion() {
  useEffect(() => {
    let atada: { mesh: MeshHandle; parar: () => void } | null = null;
    let buscando = false;
    let cancelado = false;
    const buscar = async () => {
      if (buscando || cancelado) return;
      buscando = true;
      try {
        const mesh = (await import("@/lib/network/lan-sync")).getSharedMesh();
        if (mesh === (atada?.mesh ?? null)) return;
        atada?.parar();
        atada = null;
        if (!mesh || cancelado) return;
        const parar = await atar(mesh);
        if (cancelado) parar();
        else atada = { mesh, parar };
      } catch {
        /* sin estos módulos no se presta; la malla sigue igual */
      } finally {
        buscando = false;
      }
    };
    void buscar();
    // La malla nace después que este montaje (tras leer la cuenta y las neuronas).
    const cada = setInterval(() => { void buscar(); }, BUSCAR_MALLA_MS);
    return () => {
      cancelado = true;
      clearInterval(cada);
      atada?.parar();
      atada = null;
    };
  }, []);
  return null;
}

export default MontajeAnfitrion;
