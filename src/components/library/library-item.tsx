"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Download, ExternalLink, Package, Play } from "lucide-react";
import type { LibraryItem } from "@/lib/library/store";

interface LibraryItemProps {
  item: LibraryItem;
}

export function LibraryItem({ item }: LibraryItemProps) {
  const handleInstalar = () => {
    console.log("Instalar:", item.id);
  };

  const handleAbrir = () => {
    if (item.url) {
      window.open(item.url, "_blank");
    } else if (item.packageData?.payload?.route) {
      window.location.href = item.packageData.payload.route as string;
    }
  };

  return (
    <Card className="hover:shadow-md transition-shadow cursor-pointer">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center justify-between">
          {item.name}
          {item.installed && (
            <Badge variant="secondary" className="text-xs">
              Instalado
            </Badge>
          )}
        </CardTitle>
        <CardDescription className="text-xs line-clamp-2">
          {item.description}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap gap-1 mb-3">
          {item.tags.slice(0, 3).map((tag) => (
            <Badge key={tag} variant="outline" className="text-xs">
              {tag}
            </Badge>
          ))}
        </div>
        <div className="flex gap-2">
          {item.kind === "builtin" && (
            <Button size="sm" onClick={handleAbrir} className="flex-1">
              <Play className="h-3 w-3 mr-1" />
              Usar
            </Button>
          )}
          {!item.installed && (
            <Button size="sm" variant="outline" onClick={handleInstalar} className="flex-1">
              <Download className="h-3 w-3 mr-1" />
              Instalar
            </Button>
          )}
<<<<<<< HEAD
           {Boolean(item.url || item.packageData?.payload?.externalUrl) && (
=======
          {(item.url || (item.packageData?.payload?.externalUrl as string)) && (
>>>>>>> c3fcccdd2 (1020U · PDF1020Ab: Stirling-PDF · el cliente ofrece solo las operaciones que la instancia tiene (rotar, dividir, páginas, comprimir, OCR, marca de agua))
            <Button size="sm" variant="ghost" onClick={handleAbrir}>
              <ExternalLink className="h-3 w-3" />
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}