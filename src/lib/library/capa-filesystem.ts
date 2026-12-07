"use client";

export interface CapaFolderEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  size?: number;
  modified?: string;
  driveLink?: string;
}

export interface CapaFileContent {
  name: string;
  path: string;
  content: string;
  mimeType: string;
  size: number;
  modified: string;
  driveLink?: string;
}

export function normalizePath(input: string): string {
  const cleaned = input.replace(/\\/g, "/").replace(/\/+/g, "/");
  const parts = cleaned.split("/").filter((p) => p !== "" && p !== ".");
  const result: string[] = [];
  for (const part of parts) {
    if (part === "..") {
      if (result.length > 0) result.pop();
    } else {
      result.push(part);
    }
  }
  return result.join("/");
}

export function isPathSafe(path: string): boolean {
  if (path.startsWith("/") || path.includes("\\")) return false;
  const parts = path.split("/");
  for (const part of parts) {
    if (part === "..") return false;
  }
  return true;
}

export function getMimeType(filename: string): string {
  const ext = filename.toLowerCase().split(".").pop() || "";
  const mimeMap: Record<string, string> = {
    md: "text/markdown",
    markdown: "text/markdown",
    txt: "text/plain",
    json: "application/json",
    js: "application/javascript",
    ts: "application/typescript",
    tsx: "application/typescript",
    jsx: "application/javascript",
    html: "text/html",
    css: "text/css",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    svg: "image/svg+xml",
    mp4: "video/mp4",
    webm: "video/webm",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    pdf: "application/pdf",
    py: "text/x-python",
    rs: "text/x-rust",
    go: "text/x-go",
    sh: "application/x-sh",
    yml: "application/x-yaml",
    yaml: "application/x-yaml",
    toml: "application/toml",
  };
  return mimeMap[ext] || "application/octet-stream";
}

export function buildFolderTree(
  entries: CapaFolderEntry[],
  basePath: string
): CapaFolderEntry[] {
  const normalizedBase = normalizePath(basePath);
  return entries
    .filter((e) => {
      const entryPath = normalizePath(e.path);
      if (normalizedBase === "") return !entryPath.includes("/");
      return entryPath.startsWith(normalizedBase + "/") && !entryPath.slice(normalizedBase.length + 1).includes("/");
    })
    .map((e) => ({
      ...e,
      path: normalizePath(e.path),
    }));
}

export function findEntryByPath(entries: CapaFolderEntry[], targetPath: string): CapaFolderEntry | undefined {
  const normalizedTarget = normalizePath(targetPath);
  return entries.find((e) => normalizePath(e.path) === normalizedTarget);
}

export function hasDriveTwin(folderPath: string, driveRoots: string[]): boolean {
  const normalized = normalizePath(folderPath);
  return driveRoots.some((root) => normalized.startsWith(normalizePath(root)));
}