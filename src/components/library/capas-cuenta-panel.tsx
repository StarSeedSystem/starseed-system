"use client";

// src/components/library/capas-cuenta-panel.tsx
// «Capas de mi cuenta» (BIB1201Bd): registro por cuenta en entity_state y árbol vivo
// leído del manifiesto.json de cada capa. Maggabox por el transporte de neurona ya
// registrado; sin nodo, de Drive con el token del usuario. Nunca una lista vacía fingida.

import { useEffect, useState } from "react";
import { ChevronRight, CloudOff, FileText, Folder, HardDrive } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { currentUserRef, getEntityStateChecked, setEntityStateChecked } from "@/lib/sync/entity-state";
import { tokenVigente } from "@/lib/storage/carpetas-remotas";
import { descargar, listarArchivosDeCarpeta } from "@/lib/storage/gdrive-driver";
import { transporteNeuronaRegistrado } from "@/lib/storage/backends";
import { crearDriverNeurona } from "@/lib/storage/neurona-driver";
import {
  CLAVE_ENTITY_STATE, construirArbol, contarArchivos, estadoCapa, fusionarEntradas,
  insigniaDeEntrada, normalizarRegistro, parsearManifiesto, serializarRegistro,
  type CapaCuentaPuntero, type EntradaManifiesto, type ManifiestoCapa, type NodoArbol, type TonoEstado,
} from "@/lib/library/capas-cuenta";

export interface CargaCapa {
  capa: CapaCuentaPuntero;
  nodoEnLinea: boolean;
  driveConectado: boolean;
  entradas: EntradaManifiesto[];
  mensaje: string;
  tono: TonoEstado;
}

export interface CapasCuentaPanelProps {
  userId?: string;
  capasIniciales?: CapaCuentaPuntero[];
  cargarCapa?: (capa: CapaCuentaPuntero) => Promise<CargaCapa>;
}

async function leerManifiestoNodo(capa: CapaCuentaPuntero): Promise<ManifiestoCapa | null> {
  const transporte = transporteNeuronaRegistrado(capa.nodo);
  if (!transporte) return null;
  try {
    const res = await crearDriverNeurona(transporte).obtener(`${capa.rutaRelativa}/manifiesto.json`);
    if (!res.ok || !res.bytes) return null;
    const leido = parsearManifiesto(new TextDecoder().decode(res.bytes));
    return leido.ok ? leido.manifiesto : null;
  } catch {
    return null;
  }
}

async function leerManifiestoDrive(capa: CapaCuentaPuntero): Promise<ManifiestoCapa | null> {
  if (!capa.driveFolderId) return null;
  try {
    const token = await tokenVigente("google-drive");
    if (!token) return null;
    const lista = await listarArchivosDeCarpeta(token, capa.driveFolderId);
    if (!lista.ok) return null;
    const archivo = lista.archivos.find((a) => a.name === "manifiesto.json");
    if (!archivo) return null;
    const desc = await descargar(token, archivo.id);
    if (!desc.ok || !desc.contenido) return null;
    const leido = parsearManifiesto(desc.contenido);
    return leido.ok ? leido.manifiesto : null;
  } catch {
    return null;
  }
}

export async function cargarCapaRemota(capa: CapaCuentaPuntero): Promise<CargaCapa> {
  const [nodo, drive] = await Promise.all([leerManifiestoNodo(capa), leerManifiestoDrive(capa)]);
  const entradas = nodo && drive
    ? fusionarEntradas(nodo.entradas, drive.entradas)
    : nodo ? nodo.entradas : drive ? drive.entradas : [];
  const estado = estadoCapa({ nodoEnLinea: !!nodo, driveConectado: !!drive, totalEntradas: entradas.length });
  return { capa, nodoEnLinea: !!nodo, driveConectado: !!drive, entradas, mensaje: estado.mensaje, tono: estado.tono };
}

async function cargarRegistro(userId: string): Promise<CapaCuentaPuntero[]> {
  const ref = { kind: "user" as const, id: userId };
  const leido = await getEntityStateChecked<unknown>(ref, CLAVE_ENTITY_STATE);
  const registro = normalizarRegistro(leido.row?.value ?? null);
  if (!leido.row) await setEntityStateChecked(ref, CLAVE_ENTITY_STATE, serializarRegistro(registro.capas));
  return registro.capas;
}

function InsigniaArchivo({ entrada, nodoEnLinea }: { entrada: EntradaManifiesto; nodoEnLinea: boolean }) {
  const insignia = insigniaDeEntrada(entrada, { nodoEnLinea });
  const clase = insignia === "difiere" ? "border-amber-400/40 text-amber-300"
    : insignia === "fuera de línea" ? "border-rose-400/40 text-rose-300"
    : insignia === "en ambos" ? "border-emerald-400/40 text-emerald-300"
    : "border-white/15 text-foreground/70";
  return <Badge variant="outline" className={`text-[10px] ${clase}`}>{insignia}</Badge>;
}

function Rama({ nodo, nodoEnLinea }: { nodo: NodoArbol; nodoEnLinea: boolean }) {
  if (nodo.tipo === "archivo") {
    const enlace = nodo.entrada?.driveId ? `https://drive.google.com/file/d/${nodo.entrada.driveId}/view` : null;
    return (
      <li className="flex items-center gap-2 py-0.5 text-sm">
        <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        {enlace
          ? <a href={enlace} target="_blank" rel="noopener noreferrer" className="truncate hover:underline cursor-pointer">{nodo.nombre}</a>
          : <span className="truncate">{nodo.nombre}</span>}
        {nodo.entrada && <InsigniaArchivo entrada={nodo.entrada} nodoEnLinea={nodoEnLinea} />}
      </li>
    );
  }
  return (
    <li>
      <details open className="group">
        <summary className="flex cursor-pointer items-center gap-1.5 py-0.5 text-sm font-medium">
          <ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" />
          <Folder className="h-3.5 w-3.5 text-primary/80" />
          <span className="truncate">{nodo.nombre}</span>
        </summary>
        <ul className="ml-5 border-l border-white/10 pl-3">
          {nodo.hijos.map((hijo) => <Rama key={hijo.ruta} nodo={hijo} nodoEnLinea={nodoEnLinea} />)}
        </ul>
      </details>
    </li>
  );
}

export function CapasCuentaPanel({ userId, capasIniciales, cargarCapa }: CapasCuentaPanelProps = {}) {
  const [cargas, setCargas] = useState<CargaCapa[]>([]);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const uid = userId ?? (await currentUserRef())?.id;
        const capas = capasIniciales ?? (uid ? await cargarRegistro(uid) : normalizarRegistro(null).capas);
        const loader = cargarCapa ?? cargarCapaRemota;
        const resultados = await Promise.all(capas.map((capa) => loader(capa)));
        if (vivo) setCargas(resultados);
      } catch {
        if (vivo) setCargas([]);
      } finally {
        if (vivo) setCargando(false);
      }
    })();
    return () => { vivo = false; };
    // El registro se carga una vez por cuenta; los cargadores pueden ser inyectados en pruebas.
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Card className="border-white/10 bg-white/[0.03] backdrop-blur-md">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <HardDrive className="h-4 w-4 text-primary" /> Capas de mi cuenta
        </CardTitle>
        <CardDescription>Árbol vivo de Producción StarSeed y las áreas, desde Maggabox y Drive.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {cargando ? (
          <p className="text-sm text-muted-foreground">Cargando las capas de tu cuenta…</p>
        ) : cargas.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay capas registradas en tu cuenta.</p>
        ) : cargas.map((carga) => {
          const arbol = construirArbol(carga.entradas, { baseRuta: carga.capa.rutaRelativa, nombreRaiz: carga.capa.nombre });
          const total = contarArchivos(arbol);
          return (
            <section key={carga.capa.id} className="rounded-xl border border-white/10 bg-black/20 p-3">
              <header className="mb-2 flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold">{carga.capa.nombre}</h3>
                {carga.capa.canal && <Badge variant="secondary" className="text-[10px]">{carga.capa.canal}</Badge>}
                {!carga.nodoEnLinea && (
                  <Badge variant="outline" className="text-[10px] text-rose-300">
                    <CloudOff className="mr-1 h-3 w-3" />Maggabox fuera de línea
                  </Badge>
                )}
                <span className="ml-auto text-[11px] text-muted-foreground">{total} archivo{total === 1 ? "" : "s"}</span>
              </header>
              <p className={`mb-2 text-xs ${carga.tono === "error" ? "text-rose-300" : carga.tono === "aviso" ? "text-amber-300" : "text-emerald-300"}`}>
                {carga.mensaje}
              </p>
              {total > 0 && (
                <ul className="space-y-0.5">
                  {arbol.hijos.map((hijo) => <Rama key={hijo.ruta} nodo={hijo} nodoEnLinea={carga.nodoEnLinea} />)}
                </ul>
              )}
            </section>
          );
        })}
      </CardContent>
    </Card>
  );
}
