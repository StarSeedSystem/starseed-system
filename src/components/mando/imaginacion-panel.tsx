// Imaginación · panel del medidor para la ventana de Imaginación (solo vista, nunca filtra).
// Muestra los propuestos filtrados de Astraura hoy según la Ola 1102A.
import { etiquetaFiltradasAstraura, type FiltroAstraura } from "@/lib/mando/imaginacion-tipos";

export default function ImaginacionPanel() {
  const filtro: FiltroAstraura = {
    fecha: new Date().toISOString().split("T")[0],
    tope_dia: 3,
    ventana_dias: 7,
    vistas: 690,
    entran: 8,
    filtradas: {
      "familia repetida": 303,
      "tipo de archivo": 320,
      tope: 59,
      credenciales: 1,
    },
    autorizacion_inventada: 1,
  };

  const etiqueta = etiquetaFiltradasAstraura(filtro, filtro.fecha);

  return (
    <div className="cursor-pointer rounded-lg border bg-card p-4 shadow-sm transition-colors hover:bg-accent/50">
      <h3 className="text-lg font-semibold">Medidor de Imaginación</h3>
      <p className="text-sm text-muted-foreground">{etiqueta ?? "Sin datos de filtrado"}</p>
    </div>
  );
}