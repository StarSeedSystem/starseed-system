"use client";

/** Lo que hay en la Biblioteca de la persona o en la Librería para un área, y la importación de archivos (EST1222B). */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { FileUp } from "lucide-react";
import { toast } from "sonner";
import { AvisoSesion } from "@/components/auth/aviso-sesion";
import { Button } from "@/components/ui/button";
import { useMyLibraryDestinations } from "@/lib/library/entity-library";
import { piezasGuardadas, piezasPublicas, type EstiloGuardado } from "@/lib/estilos/biblioteca";
import { MAX_ESTILO_CARACTERES, leerPieza, type AreaEstilo, type PiezaEstilo } from "@/lib/estilos/paquete";
import { Aviso, REJILLA } from "./piezas-ui";

export function Coleccion({ area, origen, pintar }: { area: AreaEstilo; origen: "biblioteca" | "libreria"; pintar: (e: EstiloGuardado) => ReactNode }) {
  const { destinations, loading } = useMyLibraryDestinations();
  const ref = destinations[0]?.ref;
  const clave = ref ? `${ref.kind}:${ref.id}` : "";
  const [lista, setLista] = useState<EstiloGuardado[] | null>(null);
  useEffect(() => {
    if (origen === "biblioteca" && (loading || !ref)) return;
    let vivo = true;
    setLista(null);
    (origen === "biblioteca" ? piezasGuardadas(ref!, area) : piezasPublicas(area)).catch(() => []).then((l) => { if (vivo) setLista(l); });
    return () => { vivo = false; };
    // `ref` se rehace en cada lectura; lo que cambia de verdad es `clave`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area, origen, clave, loading]);

  if (origen === "biblioteca" && !loading && !ref) return <AvisoSesion compacto texto="Inicia sesión para ver los estilos de tu Biblioteca" />;
  if (!lista) return <Aviso cargando>Buscando estilos…</Aviso>;
  if (!lista.length) return <Aviso>{origen === "biblioteca" ? "Aún no has guardado ninguno. Elige un estilo y pulsa «Compartir»." : "Todavía no hay ninguno publicado. El tuyo puede ser el primero: pulsa «Compartir» en un estilo."}</Aviso>;
  return <ul className={REJILLA}>{lista.map(pintar)}</ul>;
}

export function ImportarEstilo({ alImportar }: { alImportar: (p: PiezaEstilo) => void }) {
  const entrada = useRef<HTMLInputElement>(null);
  const leer = async (f: File | undefined) => {
    if (!f) return;
    const l = f.size > MAX_ESTILO_CARACTERES * 4 ? { motivo: "El archivo es demasiado grande para ser un estilo." } : leerPieza(await f.text());
    if ("motivo" in l) toast.error(l.motivo);
    else alImportar(l.pieza);
  };
  return (
    <>
      <Button type="button" variant="outline" onClick={() => entrada.current?.click()} className="min-h-11 cursor-pointer"><FileUp aria-hidden /> Importar archivo</Button>
      <input ref={entrada} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-label="Elegir un archivo de estilo" onChange={(e) => { void leer(e.target.files?.[0]); e.target.value = ""; }} />
    </>
  );
}
