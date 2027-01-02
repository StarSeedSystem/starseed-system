import { describe, it, expect } from "vitest";
import { POST_COLUMNS } from "@/lib/posts/post-entity";

describe("POST_COLUMNS constant", () => {
    it("exists and is a non-empty string", () => {
        expect(POST_COLUMNS).toBeDefined();
        expect(typeof POST_COLUMNS).toBe("string");
        expect(POST_COLUMNS.length).toBeGreaterThan(0);
    });

    it("contains all columns needed by normalize()", () => {
        const requiredColumns = [
            "id",
            "author_id",
            "type",
            "content",
            "meta",
            "post_references",
            "interactions",
            "created_at",
            "updated_at",
            "author_name",
        ];
        for (const col of requiredColumns) {
            expect(POST_COLUMNS).toContain(col);
        }
    });

    it("does not contain wildcard", () => {
        expect(POST_COLUMNS).not.toContain("*");
    });
});
