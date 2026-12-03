"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Film, Network, BookOpen, Users, Settings, FileQuestion } from "lucide-react";

const PROJECT_CATEGORIES = [
  { id: "peliculas", label: "Películas y ensayos", icon: Film, color: "purple" },
  { id: "explicativos", label: "Explicativos del OS", icon: BookOpen, color: "cyan" },
  { id: "redes", label: "Redes y piezas cortas", icon: Network, color: "emerald" },
  { id: "identidad", label: "Identidad y personajes", icon: Users, color: "amber" },
  { id: "alcance", label: "Alcance y comunidad", icon: Settings, color: "red" },
  { id: "banco-ideas", label: "Banco de ideas", icon: FileQuestion, color: "default" },
];

export function LibraryProjects() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Producción StarSeed</CardTitle>
        <CardDescription>Casos de proyecto y su estado de producción</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid gap-4">
          {PROJECT_CATEGORIES.map((cat) => (
            <div key={cat.id} className="border rounded-lg p-4">
              <div className="flex items-center gap-3 mb-3">
                <div className="p-2 rounded-full bg-popover text-muted-foreground">
                  <cat.icon className="h-5 w-5" />
                </div>
                <h3 className="font-medium">{cat.label}</h3>
                <Badge variant="outline">En desarrollo</Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                Categoría de producción StarSeed personal. Accede a las fuentes y documentación específica.
              </p>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}