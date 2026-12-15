import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

describe("Claves en ajustes", () => {
  const rutas = [
    {
      archivo: "accessibility-settings.tsx",
      id: "accesibilidad"
    },
    {
      archivo: "typography-settings.tsx",
      id: "tipografia"
    }
  ];

  rutas.forEach(({ archivo, id }) => {
    it(`contiene las importaciones y clave correctas en ${archivo}`, () => {
      const ruta = join(
        process.cwd(),
        "src",
        "components",
        "settings",
        "appearance",
        archivo
      );
      const contenido = readFileSync(ruta, "utf-8");

      expect(contenido).toContain(
        'import { ConClave } from "@/components/variaciones/con-clave"'
      );
      expect(contenido).toContain(
        'import { claveDeAjuste } from "@/lib/variaciones/claves-ajustes"'
      );
      expect(contenido).toContain(`claveDeAjuste("${id}")`);
    });
  });
});