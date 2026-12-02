"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GlassCard } from "@/components/ui/glass-card";
import { HardDrive, Folder, Search, ExternalLink, Database, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

type CaseItem = {
  id: string;
  nombre: string;
  estado: string;
  fase: number;
  hay: string[];
  falta: string[];
  driveLink?: string;
  maggaboxPath?: string;
};

type ProduccionData = {
  capa: "maggabox" | "drive" | "no-respuesta";
  neuronStatus: "activa" | "inactiva" | "desconocida";
  casos: CaseItem[];
};

async function fetchProduccionData(): Promise<ProduccionData> {
  try {
    const response = await fetch("http://localhost:8000/produccion/capelipa", {
      signal: AbortSignal.timeout(3000),
    });
    if (response.ok) {
      const data = await response.json();
      return {
        capa: data.capa || "maggabox",
        neuronStatus: data.neuronStatus || "activa",
        casos: data.casos || [],
      };
    }
  } catch {
    // neurona no responde
  }
  return {
    capa: "no-respuesta",
    neuronStatus: "inactiva",
    casos: [],
  };
}

async function fetchDriveCases(): Promise<CaseItem[]> {
  try {
    const response = await fetch("https://drive.google.com/file/d/1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY/view");
    if (response.ok) {
      const text = await response.text();
      if (text.includes("Producción StarSeed") || text.includes("casos")) {
        return [];
      }
    }
  } catch {
    // no hay acceso
  }
  return [];
}

function formatPhase(fase: number): string {
  const phases = ["Ficha", "Guion", "Storyboard", "Bocetos", "Higgsfield", "Montaje"];
  return phases[fase] || `Etapa ${fase + 1}`;
}

const STATE_LABELS: Record<string, string> = {
  "✅": "Listo",
  "🟡": "En progreso",
  "🔄": "Revisión",
  "⏸": "Pausado",
};

export default function LibraryPage() {
  const [data, setData] = useState<ProduccionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      const data = await fetchProduccionData();
      if (data.capa === "no-respuesta") {
        const driveCases = await fetchDriveCases();
        setData({
          ...data,
          casos: driveCases,
        });
      } else {
        setData(data);
      }
      setLoading(false);
    };
    loadData();
  }, []);

  const filteredCases = data?.casos.filter((c) =>
    c.nombre.toLowerCase().includes(search.toLowerCase())
  ) || [];

  if (loading) {
    return (
      <main className="min-h-screen bg-background text-foreground px-4 py-8">
        <div className="mx-auto max-w-4xl">
          <h1 className="text-3xl font-bold mb-4">Biblioteca de Producción StarSeed</h1>
          <GlassCard className="p-8 text-center">
            <HardDrive className="w-12 h-12 mx-auto mb-4 text-muted-foreground animate-pulse" />
            <p className="text-muted-foreground">Cargando datos de producción...</p>
          </GlassCard>
        </div>
      </main>
    );
  }

  const showDriveLinks = data?.capa === "no-respuesta";

  return (
    <main className="min-h-screen bg-background text-foreground px-4 py-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <header>
          <h1 className="text-3xl font-bold mb-2">Biblioteca de Producción StarSeed</h1>
          <p className="text-muted-foreground max-w-2xl">
            Capa personal local-first desde la neurona del dueño. Acceso a casos, fichas y proyectos.
          </p>
        </header>

        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
          <Input
            placeholder="Buscar proyectos..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-12 max-w-md"
          />
        </div>

        {showDriveLinks && (
          <GlassCard className="p-4 bg-amber-500/10 border-amber-500/20">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-400 shrink-0" />
              <div>
                <p className="font-semibold text-amber-800">Neurona no responde</p>
                <p className="text-sm text-amber-700">
                  La capa personal no está disponible en este momento. Accede directamente a los enlaces de Drive:
                </p>
                <a
                  href="https://drive.google.com/file/d/1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY/view"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 mt-2 text-amber-800 hover:underline cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4" />
                  Ver estructura y casos en Drive
                </a>
              </div>
            </div>
          </GlassCard>
        )}

        {loading ? (
          <GlassCard className="p-8 text-center">
            <p className="text-muted-foreground">Cargando...</p>
          </GlassCard>
        ) : filteredCases.length === 0 ? (
          <GlassCard className="p-8 text-center">
            <Database className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
            <h3 className="font-semibold mb-2">Sin casos disponibles</h3>
            <p className="text-muted-foreground text-sm">
              {showDriveLinks
                ? "La neurona no responde y no hay datos disponibles desde Drive."
                : "No hay proyectos que coincidan con tu búsqueda."}
            </p>
          </GlassCard>
        ) : (
          <div className="grid gap-4">
            {filteredCases.map((caso) => (
              <GlassCard key={caso.id} className="p-4">
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-lg">{caso.id} · {caso.nombre}</span>
                      {caso.estado && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 text-muted-foreground">
                          {caso.estado === "✅" ? "✅ Listo" : caso.estado === "🟡" ? "🟡 Activo" : caso.estado}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Fase: {formatPhase(caso.fase)}
                      {caso.hay.length > 0 && " · Hay: " + caso.hay.join(", ")}
                      {caso.falta.length > 0 && " · Falta: " + caso.falta.join(", ")}
                    </p>
                  </div>
                  {caso.driveLink && (
                    <Button asChild size="sm" variant="outline" className="cursor-pointer">
                      <a href={caso.driveLink} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="w-4 h-4 mr-2" />
                        Abrir
                      </a>
                    </Button>
                  )}
                </div>
              </GlassCard>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}