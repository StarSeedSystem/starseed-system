"use client";

/*
 * PanelWifiGratis — emitir el Wi-Fi gratis desde esta neurona (INT1222-V).
 * En un nodo Linux: encenderlo, vincular el teléfono que le da internet y ponerlo al día. En Android: las dos
 * pantallas del sistema para darle internet a ese nodo. En el resto no se pinta nada, ni antes de aceptar los
 * términos en un nodo. Contrato: architecture/internet-gratuito-malla-1222.md.
 */

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Info, Loader2, Wifi } from "lucide-react";
import { puenteNativo } from "@/lib/nativa/puente";
import { gratuitoActivo, leerGratuito } from "@/lib/malla/internet-gratuito/ajustes";
import { sabeCompartirWifi } from "@/lib/nativa/permisos-inicio-ejecutor";
import { normalizarEmitir, telefonoPara, vistaEmitir, type EstadoEmitir } from "@/lib/malla/internet-gratuito/emitir";

const BOTON = "min-h-11 cursor-pointer rounded-xl border px-3 text-left text-xs transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40";
const SUAVE = `${BOTON} border-white/15 bg-white/[0.03] text-white/80 hover:bg-white/[0.07]`;
const FUERTE = `${BOTON} border-[#39FF14]/40 bg-[#39FF14]/10 text-[#39FF14] hover:bg-[#39FF14]/20`;

export function PanelWifiGratis() {
  const puente = useMemo(() => puenteNativo(), []);
  const [estado, setEstado] = useState<EstadoEmitir | null>(null);
  const [telefono, setTelefono] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState("");

  const enNodo = !!estado;

  const cargar = useCallback(async () => {
    if (!puente.disponible) return;
    if (/Android/i.test(navigator.userAgent)) {
      const s = await puente.llamar<{ paneles?: unknown }>("permisos_sistema_estado");
      return setTelefono(s.ok && sabeCompartirWifi(s.valor?.paneles));
    }
    if (!gratuitoActivo(leerGratuito())) return;
    const r = await puente.llamar<unknown>("wifi_gratis_estado", { detalle: true });
    if (r.ok) setEstado(normalizarEmitir(r.valor));
  }, [puente]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    if (!enNodo) return;
    let vivo = true;
    let quitar = () => {};
    void puente.escuchar("wifi-gratis:linea", (linea) => setMensaje(String(linea))).then((q) => (vivo ? (quitar = q) : q()));
    return () => {
      vivo = false;
      quitar();
    };
  }, [puente, enNodo]);

  const abrir = async (id: string) => {
    const r = await puente.llamar("permisos_sistema_abrir", { id });
    setMensaje(r.ok ? "" : r.motivo);
  };

  if (telefono) {
    return (
      <Marco titulo="Dar internet a un nodo por Bluetooth" resumen="Para un nodo StarSeed con Linux que emite el Wi-Fi gratis y no tiene cable. Este teléfono le pasa el Wi-Fi de casa." mensaje={mensaje}
        pasos={["En el nodo, pulsa «Vincular un teléfono». Aquí, vincúlalo desde los ajustes de Bluetooth.", "Después enciende «Anclaje de Bluetooth», con el Wi-Fi encendido y los datos móviles apagados."]}>
        <button type="button" className={SUAVE} onClick={() => void abrir("vincular-bluetooth")}>1 · Abrir Bluetooth</button>
        <button type="button" className={FUERTE} onClick={() => void abrir("compartir-wifi")}>2 · Abrir anclaje a red</button>
      </Marco>
    );
  }
  if (!estado?.antena) return null;
  const vista = vistaEmitir(estado);

  const hacer = async (que: string, orden: string, args?: Record<string, unknown>) => {
    setOcupado(que);
    setMensaje("");
    const r = await puente.llamar<unknown>(orden, args);
    setMensaje(!r.ok ? r.motivo : r.valor === false ? "No se cambió nada: el diálogo se cerró sin aceptar." : "");
    await cargar();
    setOcupado(null);
  };
  const fijar = (que: string, activo: boolean) => hacer(que, "wifi_gratis_fijar", { activo, telefono: telefonoPara(estado.detalle) });

  return (
    <Marco titulo="Emitir el Wi-Fi gratis" resumen={vista.resumen} pasos={vista.pasos} mensaje={ocupado ? mensaje || ocupado : mensaje} ocupado={!!ocupado}>
      {vista.vincular && (
        <button type="button" disabled={!!ocupado} className={SUAVE} onClick={() => void hacer("Buscando el teléfono…", "wifi_gratis_vincular")}>Vincular un teléfono</button>
      )}
      {vista.actualizar && (
        <button type="button" disabled={!!ocupado} className={SUAVE} onClick={() => void fijar("Actualizando el nodo…", true)}>Actualizar el nodo</button>
      )}
      <button type="button" disabled={!!ocupado} className={estado.activo ? SUAVE : FUERTE} onClick={() => void fijar(estado.activo ? "Apagando…" : "Encendiendo… Escribe la contraseña de administrador si Linux la pide.", !estado.activo)}>
        {estado.activo ? "Apagar" : "Encender"}
      </button>
    </Marco>
  );
}

function Marco({ titulo, resumen, pasos, mensaje, ocupado, children }: { titulo: string; resumen: string; pasos: string[]; mensaje: string; ocupado?: boolean; children: ReactNode }) {
  return (
    <section aria-label={titulo} data-testid="panel-wifi-gratis" className="mt-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-white backdrop-blur-xl">
      <header className="flex items-start gap-3">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-[#39FF14]/30 bg-[#39FF14]/10 text-[#39FF14]">
          <Wifi className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">{titulo}</h3>
          <p className="mt-0.5 text-xs leading-relaxed text-white/60">{resumen}</p>
        </div>
      </header>
      {pasos.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {pasos.map((p) => (
            <li key={p} className="flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-xs leading-relaxed text-white/75">
              <Info className="mt-0.5 size-4 shrink-0 text-amber-300" aria-hidden /> <span className="min-w-0 break-words">{p}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap gap-2">{children}</div>
      {mensaje && (
        <p role="status" className="mt-2 flex items-start gap-2 text-xs leading-relaxed text-white/70">
          {ocupado && <Loader2 className="mt-0.5 size-3.5 shrink-0 animate-spin text-[#39FF14]" aria-hidden />} <span className="min-w-0 break-words">{mensaje}</span>
        </p>
      )}
    </section>
  );
}
