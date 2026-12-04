"use client";

/**
 * MiniaturaFondo — vista previa de un fondo (set o efecto) para «Elige tu fondo».
 *
 * FON1129 · CAUSA RAÍZ de las miniaturas vacías: el padre pasaba `size={{ w: 0, h: 0 }}` y este
 * componente lo volcaba en `style` (`width: 0; height: 0`), que gana a `absolute inset-0`: cada vista
 * previa medía 0×0 y solo se veía el marco. Además, sin WebGPU no había imagen de respaldo (ningún set
 * trae `vistaPrevia`), así que aunque midiera algo no había nada que pintar.
 *
 * Ahora:
 *  · Sin `size` la vista rellena a su contenedor (lo normal); con `size` mide justo eso.
 *  · SIEMPRE se pinta debajo un degradado CSS fiel al set (síncrono: visible en el primer fotograma).
 *  · El motor shader solo se monta encima cuando `animar` (cursor, foco, elegido, vista grande) y el
 *    aparato tiene WebGPU; aparece con un fundido cuando está listo. Así una rejilla de 15 opciones no
 *    abre 15 contextos GPU, y «reducir movimiento» / ahorro de batería dejan el fotograma quieto.
 *  · Si el motor falla, se queda el degradado (nunca un recuadro vacío).
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { ShaderInstance } from "shaders/js";
import type { BackgroundLayer } from "@/lib/appearance/background-layers";
import type { SetFondo } from "@/lib/appearance/sets-fondo";
import type { ModoVistaPrevia } from "@/lib/onboarding/fondo-inicial";
import { planFondo, EFECTOS_FONDO, type EfectoFondoId } from "@/lib/protomolecula/atomos/fondo-shader";
import { cn } from "@/lib/utils";
import { degradadoDeSet } from "@/components/onboarding/degradado-fondo";

type Componente = { type?: string; id?: string; props?: Record<string, unknown>; children?: Componente[] };
const aplanar = (cs: Componente[]): Componente[] => cs.flatMap((c) => [c, ...aplanar(c.children ?? [])]);

interface MiniaturaFondoProps {
  /** El set de fondo completo (con capas shader). Sin set se enseña «el fondo actual». */
  set?: SetFondo;
  /** O solo el id del efecto del catálogo */
  efectoId?: EfectoFondoId;
  /** Tamaño fijo; sin él, rellena a su contenedor. */
  size?: { w: number; h: number };
  /** Modo de vista previa calculado por `modoVistaPrevia` (con `activa: true`). */
  modo: ModoVistaPrevia;
  /** Pide el motor vivo: cursor encima, foco, opción elegida o vista grande. */
  animar?: boolean;
  /** Flags para decidir animación en hover/focus (opcionales, para compatibilidad). */
  webgpu?: boolean;
  movimientoReducido?: boolean;
  rendimientoBajo?: boolean;
  className?: string;
  ariaLabel?: string;
}

function MotorShader({ capa, modo }: { capa: BackgroundLayer; modo: ModoVistaPrevia }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const instRef = useRef<ShaderInstance | null>(null);
  const [fallo, setFallo] = useState(false);
  const [listo, setListo] = useState(false);
  const componentes = (capa.preset?.components ?? []) as Componente[];
  const estructura = JSON.stringify(aplanar(componentes).map((c) => [c.type, c.id, c.props]));

  useEffect(() => {
    const lienzo = canvasRef.current;
    if (!lienzo || componentes.length === 0) return;
    let vivo = true;
    let s: ShaderInstance | null = null;
    import("shaders/js")
      .then(async ({ createShader }) => {
        s = await createShader(lienzo, { components: componentes as never, structureVersion: capa.preset?.structureVersion }, {
          disableTelemetry: true, observeElement: false,
          onError: () => { if (s?.getFailureReason()) setFallo(true); },
        });
        if (!vivo) return s.destroy();
        if (s.getFailureReason()) return setFallo(true);
        instRef.current = s;
        s.resize(lienzo.clientWidth, lienzo.clientHeight);
        setListo(true);
      })
      .catch(() => { if (vivo) setFallo(true); });
    const ro = new ResizeObserver(() => instRef.current?.resize(lienzo.clientWidth, lienzo.clientHeight));
    ro.observe(lienzo);
    return () => { vivo = false; ro.disconnect(); instRef.current?.destroy(); instRef.current = null; setListo(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estructura]);

  useEffect(() => {
    const s = instRef.current;
    if (!s) return;
    if (modo === "animada") s.resume(); else s.pause();
  }, [modo, listo]);

  if (fallo) return null;
  const estilo: CSSProperties = { opacity: listo ? 1 : 0, transition: "opacity 400ms ease-out" };
  return <canvas ref={canvasRef} aria-hidden data-modo={modo} data-listo={listo ? "si" : "no"} className="pointer-events-none absolute inset-0 block h-full w-full" style={estilo} />;
}

export function MiniaturaFondo({ set, efectoId, size, modo, animar = false, webgpu, movimientoReducido, rendimientoBajo, className, ariaLabel }: MiniaturaFondoProps) {
  const [enfocado, setEnfocado] = useState(false);

  const conjunto = useMemo<SetFondo | undefined>(() => {
    if (set) return set;
    if (efectoId) return planFondo({ id: `miniatura-${efectoId}`, nombre: EFECTOS_FONDO[efectoId].nombre, autor: "StarSeed", creado: "2026-10-18T00:00:00.000Z", valores: { efecto: efectoId, capas: 1 } });
    return undefined;
  }, [set, efectoId]);

  const degradado = useMemo(() => degradadoDeSet(conjunto), [conjunto]);
  const capa = useMemo<BackgroundLayer | null>(() => {
    const c = conjunto?.capas.find((x) => x.kind === "shader");
    return c ? { ...c, opacity: 1, blend: "normal", visible: true } : null;
  }, [conjunto]);

  const hayWebgpu = webgpu ?? modo !== "imagen";
  const reducido = movimientoReducido ?? false;
  const bajoRendimiento = rendimientoBajo ?? false;

  /** Motor encendido: si hay WebGPU y (modo base animado O hover/focus) y no hay movimiento reducido. */
  const conMotor = hayWebgpu && !!capa && !reducido && (modo === "animada" || animar || enfocado);
  /** Modo que se pasa al MotorShader: en hover/focus anima si hay WebGPU y no hay movimiento reducido. */
  const modoMotor = (animar || enfocado) && hayWebgpu && !reducido ? "animada" : modo;
  const tamano: CSSProperties | undefined = size && size.w > 0 && size.h > 0 ? { width: size.w, height: size.h, flexShrink: 0 } : undefined;

  return (
    <div
      role="img"
      aria-label={ariaLabel ?? (set?.nombre ?? efectoId ?? "Vista previa del fondo")}
      data-vista-previa="fondo"
      className={cn("relative block overflow-hidden bg-[#070816]", !tamano && "h-full w-full", className)}
      style={{ ...tamano, backgroundImage: degradado }}
      onFocus={() => setEnfocado(true)}
      onBlur={() => setEnfocado(false)}
    >
      {conMotor && capa && <MotorShader capa={capa} modo={modoMotor} />}
    </div>
  );
}

export default MiniaturaFondo;
