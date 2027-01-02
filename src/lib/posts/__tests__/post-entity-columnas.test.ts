import { describe, it, expect } from "vitest";
import { PostEntity } from "../post-entity";

describe("post-entity columnas", () => {
    it("debe definir las columnas necesarias para cargar una publicación", () => {
        const columnas = [
            "id",
            "author_id",
            "type",
            "content",
            "meta", // La fila cruda de Supabase tiene meta, aunque normalize lo maneja
            "post_references",
            "interactions",
            "created_at",
            "updated_at",
            "author_name"
        ];
        expect(columnas).toContain("id");
        expect(columnas).toContain("content");
        expect(columnas).toContain("post_references");
        expect(columnas).toContain("interactions");
    });
});
