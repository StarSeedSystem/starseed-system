import { useState, useMemo } from "react";
import { cn } from "@/lib/utils";

interface RadarSignals2DProps {
  /** Señales-antena de ESTA neurona (opcional). Si no se pasan, se autodetectan. */
  signals?: any[];
  /** Mostrar la leyenda (medios, colores). */
  showLegend?: boolean;
  /** Filtro por medio activo. */
  medioFiltro?: string;
  /** Filtro por frecuencia. */
  frecuenciaFiltro?: number;
  /** Filtro por capa. */
  capaFiltro?: string;
  className?: string;
}

export function RadarSignals2D({
  signals = [],
  showLegend = true,
  medioFiltro,
  frecuenciaFiltro,
  capaFiltro,
  className,
}: RadarSignals2DProps) {
  const reducido = false;
  const [isExpanded, setIsExpanded] = useState(true);
  const [zoom, setZoom] = useState(1);

  const filteredSignals = useMemo(() => {
    return signals.filter((s) => {
      if (medioFiltro && s.medio?.etiqueta !== medioFiltro) return false;
      if (frecuenciaFiltro && Math.round(s.frecuencia) !== frecuenciaFiltro) return false;
      if (capaFiltro && s.capa !== capaFiltro) return false;
      return true;
    });
  }, [signals, medioFiltro, frecuenciaFiltro, capaFiltro]);

  return (
    <div className={cn(
      "border border-border rounded-lg bg-card",
      isExpanded ? "p-4" : "p-2",
      className,
    )}>
      <div className="flex justify-between items-center mb-4">
        <h3 className="font-semibold text-sm">Radar de Señales 2D</h3>
        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className="text-xs text-muted-foreground hover:text-foreground"
          aria-label={isExpanded ? "Plegar radar" : "Desplegar radar"}
        >
          {isExpanded ? "Plegar" : "Desplegar"}
        </button>
      </div>

      {isExpanded && (
        <div className="space-y-4">
          {/* SVG del Radar */}
          <div className="relative w-[200px] h-[200px] mx-auto">
            <svg viewBox="0 0 100 100" className="w-full h-full">
              {/* Fondo */}
              <circle
                cx={50}
                cy={50}
                r={45}
                fill="#38bdf8"
                fillOpacity={0.1}
                stroke="#38bdf8"
                strokeOpacity={0.3}
                strokeWidth={0.35}
              />

              {/* Anillos de distancia con etiquetas */}
              {Array.from({ length: 5 }, (_, i) => {
                const radius = 45 - i * 9;
                const labelPos = 55 + i * 9;
                return (
                  <g key={i}>
                    <circle
                      cx={50}
                      cy={50}
                      r={radius}
                      fill="none"
                      stroke="#22d3ee"
                      strokeOpacity={0.3}
                      strokeWidth={0.4}
                      strokeDasharray={i % 2 === 0 ? "2 2" : "3 1"}
                    />
                    {!reducido && (
                      <text
                        x={50}
                        y={labelPos}
                        textAnchor="middle"
                        fontSize="9"
                        fill="#67e8f9"
                        opacity={0.8}
                      >
                        {i * 10} km
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Señales (marcas) */}
              {filteredSignals.map((s, idx) => {
                const x = 50 + (s.distancia ?? 30) * zoom * Math.cos((s.angulo ?? 0) * Math.PI / 180);
                const y = 50 + (s.distancia ?? 30) * zoom * Math.sin((s.angulo ?? 0) * Math.PI / 180);
                const radio = Math.max(3, (s.intensidad ?? 50) / 2);
                const calidad = s.senal?.quality ?? 0;
                const etiqueta = s.senal?.label ?? "Sin nombre";
                const medio = s.medio?.etiqueta ?? "N/A";
                const cuenta = s.cuenta?.etiqueta ?? "Tú";
                const perfil = s.perfil?.etiqueta ?? "";
                const intensidad = s.intensidad ?? 0;

                return (
                  <g
                    key={idx}
                    className="cursor-pointer"
                    onMouseEnter={() => {
                      if (!reducido) {
                        // Mostrar tooltip con info
                      }
                    }}
                    onMouseLeave={() => {}}
                  >
                    <circle
                      cx={50}
                      cy={50}
                      r={radio}
                      fill={calidad > 50 ? "#38bdf8" : "#a78bfa"}
                      fillOpacity={0.8}
                    />
                    <text
                      x={x}
                      y={y}
                      textAnchor="middle"
                      fontSize={10}
                      fill="#fff"
                    >
                      {etiqueta.slice(0, 12)}
                    </text>
                  </g>
                );
              })}

              {/* Centros / Tú */}
              <g className="cursor-pointer">
                <circle cx={50} cy={50} r={3} fill="#38bdf8" />
                <text
                  x={50}
                  y={60}
                  textAnchor="middle"
                  fontSize="9"
                  fill="#fff"
                >
                  Tú
                </text>
              </g>
            </svg>
          </div>

          {/* Controles de zoom */}
          <div className="flex gap-2">
            <button
              onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
              className="text-xs p-1 rounded hover:bg-border"
              aria-label="Alejar"
            >
              -
            </button>
            <span className="text-xs text-muted-foreground/80">{zoom.toFixed(1)}x</span>
            <button
              onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
              className="text-xs p-1 rounded hover:bg-border"
              aria-label="Acercar"
            >
              +
            </button>
          </div>

          {showLegend && (
            <div className="mt-3 text-xs text-muted-foreground">
              <h4 className="font-semibold mb-1">Leyenda</h4>
              <div className="grid grid-cols-2 gap-2">
                {/* Medium types colors */}
                {["lora", "ble", "wifi", "5g", "rf"].map((m) => (
                  <div key={m} className="flex items-center">
                    <span
                      className="w-2 h-2 rounded"
                      style={{ background: m === "lora" ? "#38bdf8" : m === "ble" ? "#a78bfa" : m === "wifi" ? "#f472b6" : m === "5g" ? "#fbbf24" : "#67e8f9" }}
                    />
                    <span>{m.toUpperCase()}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
