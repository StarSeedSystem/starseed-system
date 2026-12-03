"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Package, Download, ExternalLink } from "lucide-react";
import { useLibraryStore } from "@/lib/library/store";

const STORE_ITEMS = [
  {
    id: "app-navegador",
    name: "Navegador Estelar",
    description: "El navegador integrado del OS con pestañas soberanas.",
    tags: ["app", "navegador", "web"],
    kind: "store" as const,
    category: "apps",
    installed: true,
    route: "/navegador",
  },
  {
    id: "app-camara",
    name: "Cámara",
    description: "Cámara real del OS con controles auto y manuales.",
    tags: ["app", "foto", "video"],
    kind: "store" as const,
    category: "apps",
    installed: false,
    route: "/camara",
  },
  {
    id: "app-galeria",
    name: "Galería",
    description: "Tus fotos y vídeos organizados con visor e Historias.",
    tags: ["app", "fotos", "videos"],
    kind: "store" as const,
    category: "apps",
    installed: false,
    route: "/galeria",
  },
  {
    id: "app-red-mesh",
    name: "Red Mesh",
    description: "Centro P2P LoRa: mapa 3D de neuronas y topología.",
    tags: ["app", "mesh", "lora", "p2p"],
    kind: "store" as const,
    category: "redes",
    installed: false,
    route: "/red-mesh",
  },
];

export function LibraryStore() {
  const agregarItem = useLibraryStore((state) => state.agregarItem);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Package className="h-5 w-5" />
          Tienda en vivo
        </CardTitle>
        <CardDescription>Apps y recursos instalables del sistema</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid gap-3">
          {STORE_ITEMS.map((item) => (
            <div key={item.id} className="flex items-start justify-between p-3 border rounded-lg">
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
              {item.installed ? (
                <Button size="sm" variant="ghost">
                  <ExternalLink className="h-3 w-3" />
                </Button>
              ) : (
                <Button size="sm" onClick={() => agregarItem(item as any)}>
                  <Download className="h-3 w-3 mr-1" />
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