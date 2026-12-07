import { describe, it, expect } from "vitest";
import {
  normalizePath,
  isPathSafe,
  getMimeType,
  buildFolderTree,
  findEntryByPath,
  hasDriveTwin,
} from "../capa-filesystem";

describe("capa-filesystem", () => {
  describe("normalizePath", () => {
    it("normalizes simple paths", () => {
      expect(normalizePath("folder/file.txt")).toBe("folder/file.txt");
      expect(normalizePath("folder//file.txt")).toBe("folder/file.txt");
      expect(normalizePath("./folder/file.txt")).toBe("folder/file.txt");
    });

    it("resolves parent directory references", () => {
      expect(normalizePath("folder/../file.txt")).toBe("file.txt");
      expect(normalizePath("a/b/../c")).toBe("a/c");
      expect(normalizePath("a/b/../../c")).toBe("c");
      expect(normalizePath("../file.txt")).toBe("file.txt");
    });

    it("handles backslashes", () => {
      expect(normalizePath("folder\\file.txt")).toBe("folder/file.txt");
      expect(normalizePath("a\\b\\c")).toBe("a/b/c");
    });

    it("handles empty and root paths", () => {
      expect(normalizePath("")).toBe("");
      expect(normalizePath("/")).toBe("");
      expect(normalizePath("./")).toBe("");
    });
  });

  describe("isPathSafe", () => {
    it("allows safe relative paths", () => {
      expect(isPathSafe("folder/file.txt")).toBe(true);
      expect(isPathSafe("a/b/c")).toBe(true);
      expect(isPathSafe("")).toBe(true);
    });

    it("rejects paths with parent traversal attempts", () => {
      expect(isPathSafe("../file.txt")).toBe(false);
      expect(isPathSafe("folder/../../etc/passwd")).toBe(false);
    });

    it("rejects absolute paths", () => {
      expect(isPathSafe("/etc/passwd")).toBe(false);
      expect(isPathSafe("/home/user/file.txt")).toBe(false);
    });

    it("rejects paths with backslashes", () => {
      expect(isPathSafe("folder\\file.txt")).toBe(false);
      expect(isPathSafe("C:\\Windows\\System32")).toBe(false);
    });
  });

  describe("getMimeType", () => {
    it("returns correct MIME types for common extensions", () => {
      expect(getMimeType("file.md")).toBe("text/markdown");
      expect(getMimeType("file.txt")).toBe("text/plain");
      expect(getMimeType("file.json")).toBe("application/json");
      expect(getMimeType("file.js")).toBe("application/javascript");
      expect(getMimeType("file.ts")).toBe("application/typescript");
      expect(getMimeType("file.html")).toBe("text/html");
      expect(getMimeType("file.png")).toBe("image/png");
      expect(getMimeType("file.jpg")).toBe("image/jpeg");
      expect(getMimeType("file.mp4")).toBe("video/mp4");
      expect(getMimeType("file.pdf")).toBe("application/pdf");
    });

    it("returns default for unknown extensions", () => {
      expect(getMimeType("file.xyz")).toBe("application/octet-stream");
      expect(getMimeType("file")).toBe("application/octet-stream");
    });

    it("is case insensitive", () => {
      expect(getMimeType("FILE.MD")).toBe("text/markdown");
      expect(getMimeType("File.Png")).toBe("image/png");
    });
  });

  describe("buildFolderTree", () => {
    const entries = [
      { name: "file1.txt", path: "file1.txt", isDirectory: false },
      { name: "folder1", path: "folder1", isDirectory: true },
      { name: "file2.txt", path: "folder1/file2.txt", isDirectory: false },
      { name: "subfolder", path: "folder1/subfolder", isDirectory: true },
      { name: "file3.txt", path: "folder1/subfolder/file3.txt", isDirectory: false },
      { name: "folder2", path: "folder2", isDirectory: true },
      { name: "file4.txt", path: "folder2/file4.txt", isDirectory: false },
    ];

    it("returns root entries when basePath is empty", () => {
      const result = buildFolderTree(entries, "");
      expect(result).toHaveLength(3);
      expect(result.map((e) => e.name)).toEqual(["file1.txt", "folder1", "folder2"]);
    });

    it("returns children of a folder", () => {
      const result = buildFolderTree(entries, "folder1");
      expect(result).toHaveLength(2);
      expect(result.map((e) => e.name)).toEqual(["file2.txt", "subfolder"]);
    });

    it("returns children of nested folder", () => {
      const result = buildFolderTree(entries, "folder1/subfolder");
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe("file3.txt");
    });

    it("returns empty for non-existent path", () => {
      const result = buildFolderTree(entries, "nonexistent");
      expect(result).toHaveLength(0);
    });

    it("normalizes paths in results", () => {
      const result = buildFolderTree(entries, "folder1");
      expect(result[0].path).toBe("folder1/file2.txt");
      expect(result[1].path).toBe("folder1/subfolder");
    });
  });

  describe("findEntryByPath", () => {
    const entries = [
      { name: "file1.txt", path: "file1.txt", isDirectory: false },
      { name: "folder1", path: "folder1", isDirectory: true },
      { name: "file2.txt", path: "folder1/file2.txt", isDirectory: false },
    ];

    it("finds entry by exact path", () => {
      const result = findEntryByPath(entries, "file1.txt");
      expect(result).toBeDefined();
      expect(result?.name).toBe("file1.txt");
    });

    it("finds folder by path", () => {
      const result = findEntryByPath(entries, "folder1");
      expect(result).toBeDefined();
      expect(result?.isDirectory).toBe(true);
    });

    it("finds nested file by path", () => {
      const result = findEntryByPath(entries, "folder1/file2.txt");
      expect(result).toBeDefined();
      expect(result?.name).toBe("file2.txt");
    });

    it("returns undefined for non-existent path", () => {
      const result = findEntryByPath(entries, "nonexistent.txt");
      expect(result).toBeUndefined();
    });

    it("normalizes target path before matching", () => {
      const result = findEntryByPath(entries, "./folder1/../folder1/file2.txt");
      expect(result).toBeDefined();
      expect(result?.name).toBe("file2.txt");
    });
  });

  describe("hasDriveTwin", () => {
    it("returns true when folder path starts with a drive root", () => {
      expect(hasDriveTwin("produccion-starseed/4 - Identidad y personajes/Avatares de Astraura/Aurora", ["produccion-starseed"])).toBe(true);
      expect(hasDriveTwin("4 - Identidad y personajes/Avatares de Astraura/Aurora", ["4 - Identidad y personajes"])).toBe(true);
    });

    it("returns false when folder path does not match any drive root", () => {
      expect(hasDriveTwin("otra-carpeta/archivo.txt", ["produccion-starseed"])).toBe(false);
      expect(hasDriveTwin("", ["produccion-starseed"])).toBe(false);
    });

    it("normalizes paths before checking", () => {
      expect(hasDriveTwin("produccion-starseed//4 - Identidad", ["produccion-starseed"])).toBe(true);
    });
  });
});