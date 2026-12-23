"use client";
/**
 * Los aparatos reales que ve esta neurona, para los radares de los widgets (EST1222B). Es la MISMA cadena que la
 * página Señales (señales detectadas → una entrada por aparato → posición estimada con su fuente), así que un
 * aparato no puede salir en un sitio en Señales y en otro en el widget.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { startBleScan, stopBleScan } from "@/ai/astraura/mesh/signals";
import { useMapaVivo } from "@/components/mesh/mapa-senales/use-mapa-vivo";
import { useAntenasPropias } from "@/components/mesh/mapa-senales/use-antenas-propias";
import { usePerfilCentro } from "@/components/mesh/mapa-senales/use-perfil-centro";
import { useContextoRadar } from "@/components/mesh/mapa-senales/use-contexto-radar";
import { medidasDeGrupo, separarVisibles, type colocarAparatos } from "@/lib/malla/senales/agrupar-aparatos";
import { estimarPosicion, type PosicionEstimada } from "@/lib/malla/senales/posiciones-radar";
import { agruparPorAparato, type GrupoAparato } from "@/lib/network/agrupar-por-aparato";
import { construirModeloMapa } from "@/lib/senales/modelo";
import { leerPreferenciasMapa } from "@/lib/senales/preferencias-mapa";

export type ContextoColocar = NonNullable<Parameters<typeof colocarAparatos>[2]>;

export interface AparatosRadar {
  /** «Tú» y los aparatos oídos hace menos de un día (o todos con `verViejos`). */
  grupos: GrupoAparato[];
  ocultos: number;
  verViejos: boolean;
  setVerViejos: (v: boolean) => void;
  /** De dónde sale la posición de cada aparato. */
  posicionDe: ReadonlyMap<string, PosicionEstimada>;
  contexto: ContextoColocar;
  nombreYo: string;
  bluetooth: { buscando: boolean; detalle: string; alternar: () => void };
}

export function useAparatosRadar(): AparatosRadar {
  // Los filtros de Señales también valen aquí. Se leen al montar: el servidor no los conoce.
  const [prefs, setPrefs] = useState<ReturnType<typeof leerPreferenciasMapa> | null>(null);
  useEffect(() => setPrefs(leerPreferenciasMapa()), []);
  const { detected, senales, vivo, yo, ahora } = useMapaVivo({ verPublicos: prefs?.verPublicos ?? true });
  const perfil = usePerfilCentro();
  const fuentesAntenas = useAntenasPropias();
  const base = useContextoRadar();
  const [verViejos, setVerViejos] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const visibles = useMemo(
    () => construirModeloMapa({
      senales, vivo,
      filtros: { ocultas: prefs?.ocultas ?? [], cuenta: prefs?.cuenta ?? "todas", ocultarDesconectados: prefs?.ocultarDesconectados ?? false },
      altura: "calidad", ahora, fuentesAntenas, avatarPropio: null,
    }).visibles,
    [senales, vivo, prefs, ahora, fuentesAntenas],
  );
  const nombreYo = yo.nombre;
  const todos = useMemo(
    () => agruparPorAparato(visibles, {
      miNeuronaId: yo.neuronaId, vivo, nombreYo, plataformaYo: yo.plataforma ?? null, ahora,
      perfilPropio: perfil ? { nombre: perfil.nombre, usuario: perfil.usuario, foto: null } : null,
    }),
    [visibles, yo.neuronaId, yo.plataforma, vivo, nombreYo, ahora, perfil],
  );
  const { visibles: grupos, ocultas } = useMemo(() => separarVisibles(todos, { ahora, verDesconectados: verViejos }), [todos, ahora, verViejos]);
  const contexto = useMemo<ContextoColocar>(() => ({ enlaces: vivo.enlaces, ...base }), [vivo.enlaces, base]);
  const posicionDe = useMemo(
    () => new Map(grupos.filter((g) => !g.esYo).map((g) => [g.id, estimarPosicion(medidasDeGrupo(g, contexto), { gps: contexto.miGps ?? null })])),
    [grupos, contexto],
  );

  const escaneando = detected.ble.scanning;
  const alternar = useCallback(() => {
    if (escaneando) { stopBleScan(); return; }
    setOcupado(true);
    setAviso(null);
    startBleScan()
      .then((st) => setAviso(st.error ?? (!st.scanning && st.detections.length === 0 ? st.detail : null)))
      .catch((e: unknown) => setAviso(e instanceof Error ? e.message : "No se pudo buscar por Bluetooth"))
      .finally(() => setOcupado(false));
  }, [escaneando]);

  return {
    grupos, ocultos: ocultas.length, verViejos, setVerViejos, posicionDe, contexto, nombreYo,
    bluetooth: { buscando: escaneando || ocupado, detalle: aviso ?? detected.ble.detail, alternar },
  };
}
