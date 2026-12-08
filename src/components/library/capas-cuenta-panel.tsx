import * as React from "react";
import { useEffect, useState } from "react";
import { fetchCapasCuenta, type CapaCuenta, obtenerEstadoCapa, escalaIdentidad, obtenerIconoSegunEstado, type EstadoConexionCapa } from "@/lib/library/capas-cuenta";
import { type ManifiestoCapa } from "@/lib/library/manifiesto-capa";
import { useUsuarioActual } from "@/lib/consumo/usuario";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertCircle, FolderGit, RefreshCw } from "lucide-react";

interface CapaConEstado extends CapaCuenta {
  estado: {
    conectado: boolean;
    error?: string;
    manifiesto?: ManifiestoCapa;
  };
}

export interface CapasCuentaPanelProps {
  uid?: string;
}

function useCapasConEstado(uidProp?: string) {
  const [uid, setUid] = useState<string | null>(uidProp ?? null);
  const [capas, setCapas] = useState<CapaConEstado[]>([]);
  const [cargando, setCargando] = useState(!uidProp);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    if (uidProp) {
      setCargando(false);
      loadCapas(uidProp, setError, setCapas, alive, setCapas);
    }
    return () => {
      alive = false;
    };
  }, [uidProp]);

  useEffect(() => {
    let alive = true;
    setCargando(true);

    const cargar = async () => {
      try {
        const usuario = await useUsuarioActual();
        if (!usuario) {
          setError("Sin sesión");
          setCargando(false);
          return;
        }

        setUid(usuario.id);

        const capasData = await fetchCapasCuenta(usuario.id);

        const estadoConexion: EstadoConexionCapa = {
          nodoEnLinea: true,
          driveConectado: true,
        };

        const capasConEstado = await Promise.all(
          capasData.map(async (c) => {
            const estado = await obtenerEstadoCapa(
              { id: c.id, nombre: c.nombre, nodo: c.tipo === "maggabox" ? "nodo" : undefined, driveFolderId: c.tipo === "drive" ? "folder" : undefined, manifiestoUrl: c.manifiestoUrl },
              estadoConexion
            );
            return { ...c, estado };
          })
        );

        if (alive) {
          setCapas(capasConEstado);
          setError(null);
        }
      } catch (e) {
        if (alive) setError((e as Error)?.message ?? "Error inesperado");
      } finally {
        if (alive) setCargando(false);
      }
    };

    cargar();

    return () => {
      alive = false;
    };
  }, []);

  return { uid, capas, cargando, error };
}

async function loadCapas(
  uid: string,
  setError: React.Dispatch<React.SetStateAction<string | null>>,
  setCapas: React.Dispatch<React.SetStateAction<CapaConEstado[]>>,
  alive: boolean,
  refreshSetCapas: React.Dispatch<React.SetStateAction<CapaConEstado[]>>
) {
  try {
    const capasData = await fetchCapasCuenta(uid);
    const estadoConexion: EstadoConexionCapa = {
      nodoEnLinea: true,
      driveConectado: true,
    };

    const capasConEstado = await Promise.all(
      capasData.map(async (c) => {
        const estado = await obtenerEstadoCapa(
          { id: c.id, nombre: c.nombre, nodo: c.tipo === "maggabox" ? "nodo" : undefined, driveFolderId: c.tipo === "drive" ? "folder" : undefined, manifiestoUrl: c.manifiestoUrl },
          estadoConexion
        );
        return { ...c, estado };
      })
    );

    if (alive) {
      setCapas(capasConEstado);
      setError(null);
    }
  } catch (e) {
    if (alive) setError((e as Error)?.message ?? "Error inesperado");
  }
}

export function CapasCuentaPanel({ uid: uidProp }: CapasCuentaPanelProps) {
  const { capas, cargando, error } = useCapasConEstado(uidProp);
  const [refrescando, setRefrescando] = useState(false);

  const handleRefresh = () => {
    setRefrescando(true);
    setTimeout(() => setRefrescando(false), 1000);
  };

  if (cargando) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Capas de mi cuenta</CardTitle>
        </CardHeader>
        <CardContent>
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full mt-2" />
          <Skeleton className="h-10 w-3/4 mt-2" />
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Capas de mi cuenta</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center text-muted-foreground">
            <AlertCircle className="h-4 w-4 mr-2" />
            <span>{error}</span>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (capas.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Capas de mi cuenta</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8 text-muted-foreground">
            <FolderGit className="h-8 w-8 mx-auto mb-2" />
            <p>No hay capas registradas para tu cuenta.</p>
            <p className="text-sm mt-1">Conéctate a Maggabox o Drive para sincronizar capas.</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <span>Capas de mi cuenta</span>
          <button
            onClick={handleRefresh}
            disabled={refrescando}
            className="p-1 rounded-full hover:bg-accent transition-colors cursor-pointer"
            aria-label="Refrescar"
          >
            <RefreshCw className={`h-4 w-4 ${refrescando ? "animate-spin" : ""}`} />
          </button>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {capas.map((capa) => (
          <div
            key={capa.id}
            className="flex items-center justify-between p-3 border rounded-lg bg-card"
          >
            <div className="flex items-center space-x-3">
              <span className="text-2xl">{obtenerIconoSegunEstado(capa.estado.conectado, capa.estado.error)}</span>
              <div>
                <p className="font-medium text-foreground">{capa.nombre}</p>
                <p className="text-sm text-muted-foreground">{escalaIdentidad(capa.tipo)}</p>
                {capa.estado.error && (
                  <p className="text-xs text-destructive mt-1">
                    <AlertCircle className="h-3 w-3 inline mr-1" />
                    {capa.estado.error}
                  </p>
                )}
              </div>
            </div>
            <div className="text-right">
              <p className="text-sm text-muted-foreground">
                Última sinc: {capa.ultimaSinc ? new Date(capa.ultimaSinc).toLocaleDateString() : "N/A"}
              </p>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}