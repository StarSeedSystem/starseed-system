"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BrainCircuit, Zap, Globe, Database } from "lucide-react";
import { useLibraryStore } from "@/lib/library/store";

const BUILTIN_ITEMS = [
  {
    id: "ai-groq",
    name: "Groq Free",
    description: "Modelo gratuito de texto de Groq. Límites generosos, respuesta rápida.",
    tags: ["ia", "gratis", "groq"],
    kind: "builtin" as const,
    category: "ia",
    installed: true,
  },
  {
    id: "ai-gemini",
    name: "Gemini Free",
    description: "Modelo multimodal de Google. Acceso sin clave limitado.",
    tags: ["ia", "gratis", "gemini"],
    kind: "builtin" as const,
    category: "ia",
    installed: true,
  },
  {
    id: "ai-openrouter",
    name: "OpenRouter Free",
    description: "Múltiples modelos gratuitos vía OpenRouter.",
    tags: ["ia", "gratis", "openrouter"],
    kind: "builtin" as const,
    category: "ia",
    installed: false,
  },
  {
    id: "ai-local",
    name: "SmolLM3 Local",
    description: "Modelo 3B corriendo en local con WebGPU. Instalación requerida.",
    tags: ["ia", "local", "webgpu"],
    kind: "builtin" as const,
    category: "ia",
    installed: false,
  },
];

export function LibraryBuiltins() {
  const agregarItem = useLibraryStore((state) => state.agregarItem);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BrainCircuit className="h-5 w-5" />
          Fuentes de IA Gratis
        </CardTitle>
        <CardDescription>Modelos gratuitos para usar con Aurora</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid gap-3">
          {BUILTIN_ITEMS.map((item) => (
            <div key={item.id} className="flex items-center justify-between p-3 border rounded-lg">
              <div>
                <h4 className="text-sm font-medium">{item.name}</h4>
                <p className="text-xs text-muted-foreground">{item.description}</p>
                <div className="flex gap-1 mt-2">
                  {item.tags.map((tag) => (
                    <Badge key={tag} variant="outline" className="text-xs">
                      {tag}
                    </Badge>
                  ))}
                </div>
              </div>
              {!item.installed && (
                <Button size="sm" onClick={() => agregarItem(item as any)}>
                  Instalar
                </Button>
              )}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}