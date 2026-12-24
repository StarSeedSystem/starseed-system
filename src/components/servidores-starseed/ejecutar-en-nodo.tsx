"use client";

/** «En servidores StarSeed» para un archivo: qué sale del aparato, cuánto cuesta, ejecutarlo y ver el resultado. */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { ArchivoEjecutar } from "@/lib/servidores-starseed/abrir";
import { refrescarCuenta, type NodoStarseed } from "@/lib/servidores-starseed/cuenta";
import { costeHora, crear, ejecutarArchivo, encender, fichaDe, mio, nuevoId, type ConfigRecurso, type Ficha, type Recurso, type SalidaOrden } from "@/lib/servidores-starseed/nodo";
import { enSemillasFino } from "@/lib/servidores-starseed/tarifas";
import { Boton, CAMPO, Campo, MensajeError, useAccion } from "./piezas";

const NUEVA: ConfigRecurso = { vcpu: 0.5, ramMb: 512, discoMb: 512, apagarMin: 15, internet: true };

export function EjecutarEnNodo({ nodo, archivo, alVolver }: { nodo: NodoStarseed; archivo: ArchivoEjecutar; alVolver: () => void }) {
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [neuronas, setNeuronas] = useState<Recurso[]>([]);
  const [cual, setCual] = useState("");
  const [paso, setPaso] = useState("");
  const [salida, setSalida] = useState<SalidaOrden | null>(null);
  const id = useRef(nuevoId());
  const { ocupado, error, hacer } = useAccion();
  const { url } = nodo;
  useEffect(() => {
    void hacer(async () => {
      const [f, m] = await Promise.all([fichaDe({ url }), mio({ url })]);
      const n = m.recursos.filter((r) => r.tipo === "neurona");
      setFicha(f); setNeuronas(n); setCual((n.find((r) => r.estado === "encendido") ?? n[0])?.id ?? "nueva");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una lectura por nodo
  }, [url]);
  const elegida = neuronas.find((r) => r.id === cual);
  const ejecutar = () => hacer(async () => {
    setSalida(null);
    try {
      setPaso("Leyendo el archivo…");
      const datos = await archivo.leer();
      if (datos.size > 64 * 1_048_576) throw new Error("El archivo pasa de 64 MB, el máximo de este nodo.");
      let r = elegida;
      if (!r) {
        setPaso("Creando la neurona virtual…");
        r = await crear(nodo, id.current, "neurona", "Ejecuciones", NUEVA);
        setNeuronas((a) => [...a, r!]); setCual(r.id);
      }
      if (r.estado !== "encendido") { setPaso("Encendiéndola…"); r = await encender(nodo, r.id); }
      setPaso("Ejecutando…");
      setSalida(await ejecutarArchivo(nodo, r.id, archivo.nombre, datos));
    } finally { setPaso(""); void refrescarCuenta(); }
  });
  return (
    <div className="space-y-4">
      {ficha && (
        <Campo id="ss-ej-donde" etiqueta="Neurona virtual">
          <select id="ss-ej-donde" value={cual} disabled={ocupado} onChange={(e) => setCual(e.target.value)} className={CAMPO}>
            {neuronas.map((r) => <option key={r.id} value={r.id}>{r.nombre}{r.estado === "encendido" ? "" : " (apagada: se encenderá)"}</option>)}
            <option value="nueva">Una nueva, que se apaga sola a los 15 minutos</option>
          </select>
        </Campo>
      )}
      <p className="text-sm leading-relaxed text-muted-foreground">
        Sale de este aparato solo «{archivo.nombre}», hacia {nodo.nombre}.{ficha && ` Encendida gasta ${enSemillasFino(elegida?.porHora ?? costeHora("neurona", NUEVA, true, ficha.tarifa))} por hora; tu máximo aquí es de ${nodo.topeDia} al día.`} Se detiene a los 5 minutos si no ha terminado.
      </p>
      <div className="flex flex-wrap gap-2">
        <Boton tono="principal" disabled={!ficha || ocupado} onClick={() => void ejecutar()}>{paso || (salida ? "Ejecutar otra vez" : "Ejecutar")}</Boton>
        <Boton disabled={ocupado} onClick={alVolver}>Volver</Boton>
      </div>
      <MensajeError>{error}</MensajeError>
      {salida && (
        <div aria-live="polite" className="space-y-2">
          <p className="text-sm font-semibold text-foreground">{salida.agotado ? "Se detuvo a los 5 minutos" : salida.codigo ? `Terminó con el código ${salida.codigo}` : "Terminó bien"}</p>
          <pre tabIndex={0} aria-label="Resultado" className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-black/60 p-3 font-mono text-xs text-zinc-100">{salida.texto || "Sin salida."}</pre>
        </div>
      )}
      <Link href="/servidores-starseed" className="inline-flex min-h-11 items-center text-sm font-semibold text-foreground underline underline-offset-4">Abrir «Mi servidor»</Link>
    </div>
  );
}
