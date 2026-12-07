"use client";

// Capas de mi cuenta (BIB1201B) — panel de «Mi biblioteca».
// Registro por cuenta en entity_state(user:<uid>, "library-capas") con SOLO
// punteros; los árboles se leen del manifiesto de cada capa por el transporte de
// neurona (/api/mando/canal-preview) o de Drive con el token del usuario.
// Nunca finge una lista vacía: si falta una fuente, lo dice.

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, ChevronRight, Cloud, Download, FolderTree, HardDrive,
  Layers, Loader2, RefreshCw, Server, ExternalLink,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { cn } from "@/lib/utils";
import {
  CLAVE_CAPAS, CAPA_PRODUCCION_STARSEED, cargarCapasCuenta,
  type ArbolCapa, type ArchivoFusionado, type CapaCuenta, type EstadoDrive,
  type InsigniaArchivo, type ResultadoCapas,
} from "@/lib/library/capas-cuenta";
import { currentUserRef, getEntityState } from "@/lib/sync/entity-state";
import { tokenVigente } from "@/lib/storage/carpetas-remotas";
import { cuentaDe } from "@/lib/storage/oauth-almacenamiento";
import { transporteNeuronaRegistrado } from "@/lib/storage/backends";
import { crearDriverNeurona } from "@/lib/storage/neurona-driver";

const RUTA_NODO = "/api/mando/canal-preview?archivo=";

async function leerJsonNodo(capa: CapaCuenta): Promise<unknown | null> {
  // 1) Transporte de neurona/relevo ya registrado por la malla o el daemon.
  const transporte = transporteNeuronaRegistrado(capa.nodo);
  if (transporte) {
    try {
      const resultado = await crearDriverNeurona(transporte).obtener(capa.manifiesto);
      if (resultado.ok && resultado.bytes) {
        return JSON.parse(new TextDecoder().decode(resultado.bytes)) as unknown;
      }
    } catch {
      /* cae al canal local del control remoto */
    }
  }
  // 2) Canal local existente del control remoto del OS (Mac/Maggabox).
  try {
    const r = await fetch(`${RUTA_NODO}${encodeURIComponent(capa.manifiesto)}`, { cache: "no-store" });
    if (!r.ok) return null;
    return (await r.json()) as unknown;
  } catch {
    return null;
  }
}

async function leerJsonDrive(capa: CapaCuenta, token: string): Promise<unknown | null> {
  try {
    const q = encodeURIComponent(`name='manifiesto.json' and '${capa.driveId}' in parents and trashed=false`);
    const lista = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=1`,
      { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" },
    );
    if (!lista.ok) return null;
    const json = (await lista.json()) as { files?: { id?: string }[] };
    const id = json.files?.[0]?.id;
    if (!id) return null;
    const contenido = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`,
      { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" },
    );
    if (!contenido.ok) return null;
    return (await contenido.json()) as unknown;
  } catch {
    return null;
  }
}

function estadoDrive(token: string | null): EstadoDrive {
  if (token) return "conectado";
  return cuentaDe("google-drive") ? "sesion-caducada" : "sin-cuenta";
}

const TONO: Record<InsigniaArchivo, { texto: string; clase: string }> = {
  maggabox: { texto: "Maggabox", clase: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200" },
  drive: { texto: "Drive", clase: "border-cyan-400/40 bg-cyan-400/10 text-cyan-200" },
  ambos: { texto: "En ambos", clase: "border-violet-400/40 bg-violet-400/10 text-violet-200" },
  difiere: { texto: "Difiere", clase: "border-amber-400/40 bg-amber-400/10 text-amber-200" },
  "fuera-de-linea": { texto: "Fuera de línea", clase: "border-white/15 bg-white/5 text-muted-foreground" },
};

function tamano(bytes?: number): string | null {
  if (typeof bytes !== "number" || bytes <= 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function urlAbrir(capa: CapaCuenta, a: ArchivoFusionado): string | null {
  if (a.enlace) return a.enlace;
  if (a.docId) return `https://drive.google.com/file/d/${encodeURIComponent(a.docId)}/view`;
  if (a.enMaggabox) return `${RUTA_NODO}${encodeURIComponent(`${capa.id}/${a.ruta}`)}`;
  return null;
}

function FilaArchivo({ capa, archivo }: { capa: CapaCuenta; archivo: ArchivoFusionado }) {
  const href = urlAbrir(capa, archivo);
  const tono = TONO[archivo.insignia];
  const peso = tamano(archivo.bytes);
  return (
    <li className="flex items-center gap-2 rounded-lg border border-white/5 bg-white/[0.03] px-3 py-2">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-foreground">{archivo.nombre}</span>
        <span className="block truncate text-[11px] text-muted-foreground">{archivo.ruta}{peso ? ` · ${peso}` : ""}</span>
      </span>
      <Badge variant="outline" className={cn("shrink-0 gap-1", tono.clase)}>
        {archivo.insignia === "drive" ? <Cloud className="h-3 w-3" aria-hidden /> : null}
        {archivo.insignia === "maggabox" ? <Server className="h-3 w-3" aria-hidden /> : null}
        {tono.texto}
      </Badge>
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 cursor-pointer rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"
          aria-label={`Abrir ${archivo.nombre}`}
        >
          {archivo.enMaggabox && !archivo.enDrive ? <Download className="h-4 w-4" aria-hidden /> : <ExternalLink className="h-4 w-4" aria-hidden />}
        </a>
      ) : null}
    </li>
  );
}

function ArbolCapaView({ arbol }: { arbol: ArbolCapa }) {
  const { capa, manifiesto, error } = arbol;
  return (
    <GlassCard intensity="low" className="p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <FolderTree className="h-4 w-4 text-emerald-300" aria-hidden />
        <h3 className="text-sm font-semibold text-foreground">{capa.nombre}</h3>
        <Badge variant="outline" className="border-white/10 text-[11px] text-muted-foreground">{capa.canal}</Badge>
      </div>
      {error ? (
        <p className="rounded-lg border border-amber-400/30 bg-amber-400/5 px-3 py-2 text-xs text-amber-200">{error}</p>
      ) : !manifiesto || manifiesto.categorias.length === 0 ? (
        <p className="text-xs text-muted-foreground">La capa todavía no tiene archivos legibles.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {manifiesto.categorias.map((cat, i) => (
            <details key={cat.nombre} open={i === 0} className="rounded-lg border border-white/5 bg-black/10">
              <summary className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-foreground marker:content-none">
                <ChevronRight className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden />
                <span className="truncate">{cat.nombre}</span>
              </summary>
              <div className="flex flex-col gap-2 px-2 pb-2 sm:px-3">
                {cat.proyectos.map((proy) => (
                  <div key={proy.nombre} className="rounded-lg border border-white/5 px-2 py-1.5">
                    <p className="truncate px-1 text-xs font-semibold uppercase tracking-wide text-cyan-200/80">{proy.nombre}</p>
                    {proy.etapas.map((etapa) => (
                      <div key={etapa.nombre} className="mt-1.5">
                        <p className="px-1 text-[11px] text-muted-foreground">{etapa.nombre}</p>
                        <ul className="mt-1 flex flex-col gap-1">
                          {etapa.archivos.map((a) => <FilaArchivo key={a.ruta} capa={capa} archivo={a} />)}
                        </ul>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </details>
          ))}
        </div>
      )}
    </GlassCard>
  );
}

function contar(m: ArbolCapa["manifiesto"]): number {
  if (!m) return 0;
  return m.categorias.reduce(
    (n, c) => n + c.proyectos.reduce(
      (x, p) => x + p.etapas.reduce((y, e) => y + e.archivos.length, 0), 0,
    ), 0,
  );
}

export function CapasCuentaPanel() {
  const [resultado, setResultado] = useState<ResultadoCapas | null>(null);
  const [cargando, setCargando] = useState(true);
  const [sinSesion, setSinSesion] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const ref = await currentUserRef();
      setSinSesion(!ref);
      let registro: unknown = null;
      if (ref) {
        const row = await getEntityState<unknown>(ref, CLAVE_CAPAS);
        registro = row?.value ?? null;
      }
      const token = await tokenVigente("google-drive");
      const drive = estadoDrive(token);
      const nodo = await leerJsonNodo(CAPA_PRODUCCION_STARSEED);
      const r = await cargarCapasCuenta({
        leerRegistro: async () => registro,
        leerManifiestoNodo: leerJsonNodo,
        leerManifiestoDrive: async (capa) => (token ? leerJsonDrive(capa, token) : null),
        nodoEnLinea: nodo !== null,
        drive,
      });
      setResultado(ref ? r : { ...r, avisos: ["Inicia sesión para que tus capas viajen con tu cuenta.", ...r.avisos] });
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);

  const total = useMemo(
    () => resultado?.arboles.reduce((n, a) => n + contar(a.manifiesto), 0) ?? 0,
    [resultado],
  );

  return (
    <GlassCard className="p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-cyan-300" aria-hidden />
            <h2 className="text-lg font-bold text-foreground">Capas de mi cuenta</h2>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Árbol vivo de Producción StarSeed y de tus áreas, sincronizado desde la Maggabox y Drive.
            {resultado ? ` ${resultado.registro.capas.length} capa(s) · ${total} archivo(s).` : ""}
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void cargar()}
          disabled={cargando}
          className="cursor-pointer"
        >
          {cargando ? <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="mr-1 h-4 w-4" aria-hidden />}
          Refrescar
        </Button>
      </div>

      {resultado && resultado.avisos.length > 0 ? (
        <ul className="mb-4 flex flex-col gap-1.5">
          {resultado.avisos.map((aviso) => (
            <li key={aviso} className="flex items-start gap-2 rounded-lg border border-amber-400/30 bg-amber-400/5 px-3 py-2 text-xs text-amber-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{aviso}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {sinSesion ? (
        <p className="mb-4 flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-muted-foreground">
          <HardDrive className="h-3.5 w-3.5" aria-hidden />
          Sin sesión: no se puede leer el registro de tu cuenta.
        </p>
      ) : null}

      {cargando && !resultado ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Leyendo las capas de tu cuenta…
        </div>
      ) : resultado ? (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {resultado.arboles.map((arbol) => <ArbolCapaView key={arbol.capa.id} arbol={arbol} />)}
        </div>
      ) : null}
    </GlassCard>
  );
}
