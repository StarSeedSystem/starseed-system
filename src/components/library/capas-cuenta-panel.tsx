// src/components/library/capas-cuenta-panel.tsx
import * as React from "react";
import { fetchCapasCuenta, type CapaCuenta } from "@/lib/library/capas-cuenta";

export function CapasCuentaPanel() {
  const [capas, setCapas] = React.useState<CapaCuenta[]>([]);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    void (async () => {
      const capasData = await fetchCapasCuenta("maggasukha");
      setCapas(capasData);
      setLoading(false);
    })();
  }, []);

  if (loading) {
    return (
      <div className="p-4 rounded-lg bg-background border border-border">
        <h2 className="text-lg font-medium text-foreground">Capas de mi cuenta</h2>
        <p className="text-sm text-muted-foreground">Cargando...</p>
      </div>
    );
  }

  return (
    <div className="p-4 rounded-lg bg-background border border-border">
      <h2 className="text-lg font-medium text-foreground">Capas de mi cuenta</h2>
      <p className="text-sm text-muted-foreground">
        Árbol vivo de producción StarSeed.
      </p>
      <div className="mt-4 space-y-2">
        {capas.map((capa) => (
          <div
            key={capa.id}
            className="p-3 rounded bg-muted/30 border border-muted/20 hover:bg-muted/20 transition-colors"
          >
            <h3 className="font-medium text-foreground">{capa.nombre}</h3>
            <p className="text-xs text-muted-foreground">
              Tipo: {capa.tipo}
            </p>
            <a
              href={capa.manifiestoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover underline cursor-pointer mt-1 block"
            >
              Ver manifiesto
            </a>
          </div>
        ))}
        {capas.length === 0 && (
          <p className="text-xs text-muted-foreground">
            No hay capas registradas. Se detectará "Producción StarSeed" al iniciar sesión.
          </p>
        )}
      </div>
    </div>
  );
}
