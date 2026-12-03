"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Search } from "lucide-react";

const EXPLORER_CATEGORIES = [
  { id: "documentos", label: "Documentos", icon: "📄", count: 124 },
  { id: "proyectos", label: "Proyectos", icon: "📁", count: 58 },
  { id: "recursos", label: "Recursos", icon: "🔗", count: 203 },
  { id: "investigacion", label: "Investigación", icon: "🧠", count: 76 },
  { id: "audiovisual", label: "Audiovisual", icon: "🎬", count: 45 },
  { id: "diseño", label: "Diseño", icon: "🎨", count: 89 },
  { id: "código", label: "Código", icon: "💻", count: 167 },
];

export function LibraryExplorer() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Explorador</CardTitle>
        <CardDescription>Descubre recursos públicos de la red</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Buscar recursos..." className="pl-10" />
          </div>
          <div className="grid gap-3">
            {EXPLORER_CATEGORIES.map((cat) => (
              <div key={cat.id} className="flex items-center justify-between p-3 border rounded-lg">
                <div className="flex items-center gap-3">
                  <span className="text-2xl">{cat.icon}</span>
                  <div>
                    <div className="font-medium">{cat.label}</div>
                    <div className="text-xs text-muted-foreground">
                      {cat.count} elementos
                    </div>
                  </div>
                </div>
                <Badge variant="outline">{cat.count}</Badge>
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}