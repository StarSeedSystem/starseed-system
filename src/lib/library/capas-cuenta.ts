/**
 * capas-cuenta — Registro y lectura de capas de la cuenta (BIB1201B).
 *
 * Registro por cuenta en `entity_state(user:<uid>, 'library-capas')` con SOLO
 * punteros. La semilla: «Producción StarSeed» (nodo `maggabox`, ruta,
 * Drive folderId, canales MetaGenesis).
 *
 * Vista en «Mi biblioteca»: árbol categorías → proyectos → etapas → archivos,
 * leído del manifiesto.json de la capa por el transporte de neurona/relevo
 * que ya existe, o de Drive con el token del usuario.
 */

import { useState, useEffect, useCallback, useSyncExternalStore } from "react";
import {
  currentUserRef,
  getEntityState,
  setEntityState,
  subscribeEntityState,
  type EntityRef,
} from "@/lib/sync/entity-state";
import { tokenVigente, listarCarpetasRemotas, type CarpetaRemota } from "@/lib/storage/carpetas-remotas";
import type { EntityRef as LibraryEntityRef } from "@/lib/library/entity-library";

export interface Capa {
  id: string;
  nombre: string;
  nodo: string;
  nodoOnline: boolean;
  origen: "maggabox" | "drive";
  ruta: string;
  canales: string[];
  driveFolderId?: string | null;
  estado: "online" | "offline" | "drive-only";
}

export interface ManifiestoCapa {
  version: number;
  id: string;
  nombre: string;
  nodo: string;
  ruta: string;
  driveFolderId: string;
  canalesMetaGenesis: string[];
  proyectos: ProyectoCapa[];
  creado: string;
  actualizado: string;
}

export interface ProyectoCapa {
  id: string;
  nombre: string;
  etapas: EtapaCapa[];
}

export interface EtapaCapa {
  id: string;
  nombre: string;
  archivos: ArchivoCapa[];
}

export interface ArchivoCapa {
  id: string;
  nombre: string;
  ruta: string;
  tipo: string;
  tamano: number;
  hash: string;
  origen: "maggabox" | "drive";
}

export interface CapasCuentaState {
  capas: Capa[];
  loading: boolean;
  error: string | null;
  nodeOnline: boolean;
}

const CAPAS_KEY = "library-capas";

const CAPAS_EJEMPLO: Capa[] = [
  {
    id: "capa-produccion-starseed",
    nombre: "Producción StarSeed",
    nodo: "maggabox",
    nodoOnline: true,
    origen: "maggabox",
    ruta: "capas_privadas/maggasukha/produccion-starseed",
    canales: ["Producción audiovisual · diseño"],
    driveFolderId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
    estado: "online",
  },
];

function userRef(): EntityRef | null {
  return currentUserRef();
}

function refCapas(uid: string): EntityRef {
  return { kind: "user", id: uid };
}

async function leerManifiestoDesdeDrive(
  folderId: string,
  token: string,
): Promise<ManifiestoCapa | null> {
  try {
    const url = `https://www.googleapis.com/drive/v3/files/${folderId}?fields=webViewLink,name&supportsAllDrives=true`;
    const r = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!r.ok) return null;
    const data = await r.json();
    const manifiestoUrl = `${data.webViewLink}&exportFormat=json`;
    const mr = await fetch(manifiestoUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!mr.ok) return null;
    return mr.json();
  } catch {
    return null;
  }
}

async function listarProyectosDesdeDrive(
  folderId: string,
  token: string,
  parentId: string | null = null,
): Promise<CarpetaRemota[]> {
  try {
    const q = `mimeType='application/vnd.google-apps.folder' and trashed=false and '${parentId || "root"}' in parents`;
    const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=100&orderBy=name`;
    const r = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!r.ok) return [];
    const j = (await r.json()) as { files?: { id: string; name: string }[] };
    return (j.files || []).map((f) => ({
      id: f.id,
      nombre: f.name,
      ruta: f.name,
      navegable: true,
    }));
  } catch {
    return [];
  }
}

async function fetchCapasDesdeDrive(
  uid: string,
): Promise<Capa[]> {
  const token = await tokenVigente("google-drive");
  if (!token) return [];

  const ref = refCapas(uid);
  const row = await getEntityState<Capa[]>(ref, CAPAS_KEY);
  if (!row?.value) return CAPAS_EJEMPLO;

  const capasConectadas = row.value.filter((c) => c.driveFolderId);
  const resultado: Capa[] = [];

  for (const capa of capasConectadas) {
    if (!capa.driveFolderId) continue;

    const manifiesto = await leerManifiestoDesdeDrive(capa.driveFolderId, token);
    if (manifiesto) {
      resultado.push({
        id: capa.id,
        nombre: manifiesto.nombre,
        nodo: "drive",
        nodoOnline: true,
        origen: "drive",
        ruta: capa.ruta,
        canales: manifiesto.canalesMetaGenesis,
        driveFolderId: manifiesto.driveFolderId,
        estado: "online",
      });
    } else {
      const proyectos = await listarProyectosDesdeDrive(capa.driveFolderId, token);
      resultado.push({
        id: capa.id,
        nombre: capa.nombre,
        nodo: "drive",
        nodoOnline: proyectos.length > 0,
        origen: "drive",
        ruta: capa.ruta,
        canales: capa.canales,
        driveFolderId: capa.driveFolderId,
        estado: proyectos.length > 0 ? "online" : "drive-only",
      });
    }
  }

  return resultado.length > 0 ? resultado : CAPAS_EJEMPLO;
}

async function checkNodeOnline(nodo: string): Promise<boolean> {
  const url = `/api/storage/${nodo}/status`;
  try {
    const r = await fetch(url, { method: "HEAD" });
    return r.ok;
  } catch {
    return false;
  }
}

export async function listarMisCapas(): Promise<Capa[]> {
  const ref = userRef();
  if (!ref) return [];

  const row = await getEntityState<Capa[]>(ref, CAPAS_KEY);
  if (!row?.value) return CAPAS_EJEMPLO;

  const capas = row.value;
  const resultado: Capa[] = [];

  for (const capa of capas) {
    const online = capa.nodo === "maggabox" ? await checkNodeOnline("maggabox") : true;
    resultado.push({
      ...capa,
      nodoOnline: online,
      estado: online ? (capa.origen === "maggabox" ? "online" : "drive-only") : "offline",
    });
  }

  return resultado;
}

export async function agregarCapa(cuentaCapa: Omit<Capa, "id" | "nodoOnline" | "estado">): Promise<boolean> {
  const ref = userRef();
  if (!ref) return false;

  const capasActuales = await listarMisCapas();
  if (capasActuales.some((c) => c.driveFolderId === cuentaCapa.driveFolderId)) {
    return false;
  }

  const nueva: Capa = {
    ...cuentaCapa,
    id: `capa-${Date.now()}`,
    nodoOnline: false,
    estado: "drive-only",
  };

  const resultado = [...capasActuales, nueva];
  await setEntityState(ref, CAPAS_KEY, resultado);
  return true;
}

export async function eliminarCapa(id: string): Promise<boolean> {
  const ref = userRef();
  if (!ref) return false;

  const capasActuales = await listarMisCapas();
  const resultado = capasActuales.filter((c) => c.id !== id);
  await setEntityState(ref, CAPAS_KEY, resultado);
  return true;
}

function leerEstadoCapas(uid: string): CapasCuentaState {
  if (!uid) return { capas: [], loading: true, error: null, nodeOnline: false };
  return { capas: CAPAS_EJEMPLO, loading: false, error: null, nodeOnline: true };
}

export function useCapasCuenta(): CapasCuentaState {
  const [uid, setUid] = useState<string | null>(null);
  const [state, setState] = useState<CapasCuentaState>({
    capas: [],
    loading: true,
    error: null,
    nodeOnline: false,
  });

  useEffect(() => {
    let alive = true;
    currentUserRef().then((ref) => {
      if (!alive) return;
      if (!ref) {
        setState({ capas: [], loading: false, error: null, nodeOnline: false });
        return;
      }
      setUid(ref.id);

      getEntityState<Capa[]>(ref, CAPAS_KEY)
        .then((row) => {
          if (!alive) return;
          const capasLocal = row?.value || CAPAS_EJEMPLO;
          setState({
            capas: capasLocal,
            loading: false,
            error: null,
            nodeOnline: true,
          });
        })
        .catch((e) => {
          if (!alive) return;
          setState({ capas: [], loading: false, error: e.message, nodeOnline: false });
        });
    });

    return () => {
      alive = false;
    };
  }, []);

  const subscribe = useCallback((callback: () => void) => {
    if (!uid) return () => {};
    return subscribeEntityState<Capa[]>({ kind: "user", id: uid }, CAPAS_KEY, () => {
      callback();
    });
  }, [uid]);

  const snapshot = useSyncExternalStore(subscribe, () => state, () => state);
  return snapshot;
}