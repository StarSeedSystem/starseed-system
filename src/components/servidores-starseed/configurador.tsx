"use client";

/** Simulador: se mueven los controles y se ve cuánto costaría al mes. No contrata nada. */
import { useState } from "react";
import {
  HORAS_MES, PLANTILLAS, enSemillas, enTamano, enUsd, estimarMes, type Configuracion,
} from "@/lib/servidores-starseed/tarifas";
import { AvisoEjemplo, AvisoProposito, BotonApagado, Deslizador, Eleccion, Tarjeta } from "./piezas";

/** El almacén salta por tamaños útiles: con un deslizador lineal hasta 8 TB no se podrían elegir 50 GB. */
const TAMANOS = [0, 10, 50, 100, 250, 500, 1000, 2000, 4000, 8000];
const AMBITOS = [["privado", "Privado"], ["grupo", "De un grupo"], ["publico", "Público"]] as const;
const ZONAS = [["cercana", "La más cercana"], ["america", "América"], ["europa", "Europa"], ["asia", "Asia y Pacífico"]] as const;
const ENCENDIDOS = [["suspender", "Suspender sin uso"], ["siempre", "Siempre encendida"]] as const;
const REPARTOS = [["compartido", "Compartido"], ["dedicado", "Dedicado"]] as const;
const GPUS = [["ninguna", "Ninguna"], ["24", "24 GB"], ["80", "80 GB"]] as const;

const EXPLICA_AMBITO: Record<Configuracion["ambito"], string> = {
  privado: "Cifrado con tu llave: el servidor guarda datos que no puede leer.",
  grupo: "Lo abren los miembros del grupo según sus permisos.",
  publico: "Lo puede leer cualquiera, así que no lleva ese cifrado.",
};

export function Configurador() {
  const [c, setC] = useState<Configuracion>(PLANTILLAS[1].config);
  const poner = (cambio: Partial<Configuracion>) => setC((antes) => ({ ...antes, ...cambio }));
  const e = estimarMes(c);
  const ahorro = c.encendido === "siempre" && c.vcpu + c.ramGb > 0
    ? e.mes - estimarMes({ ...c, encendido: "suspender", horasMes: 240 }).mes : 0;

  return (
    <div className="space-y-5">
      <AvisoEjemplo>Es un simulador con una tarifa de ejemplo. La real saldrá de lo que cuesten los servidores que se consigan.</AvisoEjemplo>

      <Tarjeta titulo="Empieza por una plantilla">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {PLANTILLAS.map((p) => (
            <button key={p.id} type="button" aria-pressed={c === p.config} onClick={() => setC(p.config)}
              className="min-w-0 cursor-pointer rounded-xl border border-border/60 p-3 text-left transition-colors duration-150 hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-pressed:border-primary/60 aria-pressed:bg-primary/15">
              <span className="block text-sm font-semibold text-foreground">{p.nombre}</span>
              <span className="block text-xs text-muted-foreground">{p.para}</span>
              <span className="mt-1.5 block text-xs leading-relaxed text-foreground/80">{p.incluye}</span>
              <span className="mt-2 block text-sm tabular-nums text-foreground">{enSemillas(estimarMes(p.config).mes)} al mes</span>
            </button>
          ))}
        </div>
      </Tarjeta>

      {/* En pantallas estrechas el desglose queda al final: el total acompaña a los controles. */}
      <p aria-hidden className="sticky top-2 z-10 flex items-baseline justify-between gap-3 rounded-xl border border-border/60 bg-background/90 px-4 py-2.5 text-sm backdrop-blur-xl lg:hidden">
        <span className="text-muted-foreground">Costaría al mes</span><span className="font-semibold tabular-nums text-foreground">{enSemillas(e.mes)}</span>
      </p>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-5">
          <Tarjeta titulo="Almacén para tus cerebros">
            <div className="space-y-4">
              <Deslizador id="ss-almacen" etiqueta="Tamaño" max={TAMANOS.length - 1} valor={Math.max(0, TAMANOS.indexOf(c.almacenGb))} texto={enTamano(c.almacenGb)} alCambiar={(i) => poner({ almacenGb: TAMANOS[i] })} />
              <Deslizador id="ss-copias" etiqueta="Copias" min={1} max={3} valor={c.copias} texto={c.copias === 1 ? "1 copia" : `${c.copias} copias`} alCambiar={(copias) => poner({ copias })} />
              <Eleccion etiqueta="Quién lo usa" opciones={AMBITOS} valor={c.ambito} alCambiar={(ambito) => poner({ ambito })} />
              <p className="text-sm text-muted-foreground">{EXPLICA_AMBITO[c.ambito]}</p>
            </div>
          </Tarjeta>

          <Tarjeta titulo="Neurona virtual">
            <div className="space-y-4">
              <Deslizador id="ss-vcpu" etiqueta="Procesadores" max={32} valor={c.vcpu} texto={String(c.vcpu)} alCambiar={(vcpu) => poner({ vcpu })} />
              <Deslizador id="ss-ram" etiqueta="Memoria" max={128} paso={2} valor={c.ramGb} texto={`${c.ramGb} GB`} alCambiar={(ramGb) => poner({ ramGb })} />
              <Eleccion etiqueta="Procesador y memoria" opciones={REPARTOS} valor={c.reparto} alCambiar={(reparto) => poner({ reparto })} />
              <p className="text-sm text-muted-foreground">{c.reparto === "dedicado" ? "Reservados solo para ti: rinden siempre igual y cuestan más." : "Se reparten con otras personas: basta para casi todo."}</p>
              <Deslizador id="ss-disco" etiqueta="Disco rápido" max={500} paso={10} valor={c.discoGb} texto={`${c.discoGb} GB`} alCambiar={(discoGb) => poner({ discoGb })} />
              <Eleccion etiqueta="Encendido" opciones={ENCENDIDOS} valor={c.encendido} alCambiar={(encendido) => poner({ encendido })} />
              {c.encendido === "suspender" && (
                <Deslizador id="ss-horas" etiqueta="Horas de uso al mes" max={HORAS_MES} paso={10} valor={c.horasMes} texto={`${c.horasMes} h`} alCambiar={(horasMes) => poner({ horasMes })} />
              )}
              {ahorro > 0 && <p className="text-sm text-emerald-200">Si se suspende sola y la usas 240 h al mes, ahorras {enSemillas(ahorro)}.</p>}
            </div>
          </Tarjeta>

          <Tarjeta titulo="GPU, datos y lugar">
            <div className="space-y-4">
              <Eleccion etiqueta="Memoria de la GPU" opciones={GPUS} valor={c.gpu} alCambiar={(gpu) => poner({ gpu })} />
              {c.gpu !== "ninguna" && (
                <Deslizador id="ss-gpu-horas" etiqueta="Horas de GPU al mes" max={HORAS_MES} paso={5} valor={c.gpuHorasMes} texto={`${c.gpuHorasMes} h`} alCambiar={(gpuHorasMes) => poner({ gpuHorasMes })} />
              )}
              <Deslizador id="ss-salida" etiqueta="Datos que salen, tras lo incluido" max={2000} paso={50} valor={c.salidaGb} texto={enTamano(c.salidaGb)} alCambiar={(salidaGb) => poner({ salidaGb })} />
              <Eleccion etiqueta="Dónde preferirías el servidor" opciones={ZONAS} valor={c.zona} alCambiar={(zona) => poner({ zona })} />
              <p className="text-sm text-muted-foreground">Aún no hay servidores en ninguna zona. Cuando los haya, aquí saldrán sus países, su velocidad medida desde tu aparato y su precio.</p>
            </div>
          </Tarjeta>
        </div>

        <div className="min-w-0 space-y-4 lg:sticky lg:top-4 lg:self-start">
          <Tarjeta titulo="Costaría al mes">
            <p aria-live="polite" className="text-2xl font-bold tabular-nums text-foreground">{enSemillas(e.mes)}</p>
            <p className="text-sm tabular-nums text-muted-foreground">{enUsd(e.mes)} · valor de partida, puede cambiar</p>
            {e.conceptos.length === 0
              ? <p className="mt-4 text-sm text-muted-foreground">Sube algún control para ver su coste.</p>
              : (
                <dl className="mt-4 space-y-2.5 text-sm">
                  {e.conceptos.map((x) => (
                    <div key={x.id} className="flex items-start justify-between gap-3">
                      <dt className="min-w-0"><span className="block text-foreground">{x.nombre}</span><span className="block text-xs text-muted-foreground">{x.detalle}</span></dt>
                      <dd className="shrink-0 tabular-nums text-foreground">{x.semillas.toLocaleString("es-MX")}</dd>
                    </div>
                  ))}
                </dl>
              )}
            <div className="mt-5"><BotonApagado>Contratar</BotonApagado></div>
          </Tarjeta>
          <AvisoProposito />
        </div>
      </div>
    </div>
  );
}
