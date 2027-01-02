import { describe, expect, it } from "vitest";

import {
  SENSES,
  permisoParaTecnologiaAsistiva,
  type PermisoTecnologiaAsistiva,
} from "@/lib/senses/senses";

describe("permisoParaTecnologiaAsistiva · nombres claros de permisos", () => {
  it("debe devolver un nombre descriptivo para cada permiso de tecnología asistiva", () => {
    const microfono = permisoParaTecnologiaAsistiva("microfono");
    expect(microfono.nombre).toBe("Micrófono");
    expect(microfono.descripcion).toContain("comando de voz");
    expect(microfono.destino).toBe("asistencia");

    const camara = permisoParaTecnologiaAsistiva("camara");
    expect(camara.nombre).toBe("Cámara");
    expect(camara.descripcion).toContain("análisis visual");
    expect(camara.destino).toBe("asistencia");

    const pantalla = permisoParaTecnologiaAsistiva("pantalla");
    expect(pantalla.nombre).toBe("Compartir pantalla");
    expect(pantalla.descripcion).toContain("ver lo que ves");
  });

  it("cubre todos los sentidos del catálogo", () => {
    for (const sentido of SENSES) {
      const permiso = permisoParaTecnologiaAsistiva(sentido.id);
      expect(permiso).toBeDefined();
      expect(permiso.id).toBe(sentido.id);
      expect(permiso.nombre).toBeTruthy();
      expect(permiso.descripcion).toBeTruthy();
    }
  });

  it("devuelve permiso desconocido con placeholder para ids no reconocidos", () => {
    const desconocido = permisoParaTecnologiaAsistiva("xyz123");
    expect(desconocido.id).toBe("xyz123");
    expect(desconocido.nombre).toBe("Permiso desconocido");
  });
});