"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Info } from "lucide-react";
import type { ComponentType } from "react";

interface MonacoEditorProps {
  height: string;
  language: string;
  theme: string;
  defaultValue: string;
  onMount: (editor: unknown, monaco: unknown) => void;
  onChange?: (value: string, event: unknown) => void;
  options: Record<string, unknown>;
  className?: string;
}

const MonacoEditor = dynamic<MonacoEditorProps>(
  () => {
    const mod = "@monaco-editor/react";
    return new Promise<ComponentType<MonacoEditorProps>>((resolve) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const req = (window as any).__webpack_require__ || (window as any).require;
      if (req) {
        try {
          const m = req(mod);
          resolve(m.Editor);
          return;
        } catch { }
      }
      import(mod)
        .then((m) => resolve(m.Editor))
        .catch(() => {
          resolve(function MonacoFallback({ className, ..._props }: MonacoEditorProps) {
            return (
              <textarea
                className={`${className || ""} h-full w-full bg-background border rounded p-4 font-mono text-sm`}
                placeholder="Editor Monaco no disponible. Instala @monaco-editor/react para la experiencia completa."
              />
            );
          });
        });
    });
  },
  { ssr: false, loading: () => <div className="h-full flex items-center justify-center text-muted-foreground">Cargando editor…</div> }
);

interface WebEditorProps {
  onOpenFile?: (file: { path: string; content: string }) => void;
  initialLanguage?: string;
  initialCode?: string;
}

export function WebEditor({ onOpenFile, initialLanguage = "typescript", initialCode = "" }: WebEditorProps) {
  const editorRef = useRef<any>(null);
  const [mounted, setMounted] = useState(false);
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  useEffect(() => {
    setMounted(true);
    loadVscodeSettings();
  }, []);

  const loadVscodeSettings = async () => {
    try {
      const res = await fetch("/api/user/settings/vscode");
      if (res.ok) {
        const { settings, keybindings } = await res.json();
        if (editorRef.current && settings) {
          const monaco = (window as any).monaco;
          if (monaco) {
            Object.entries(settings).forEach(([key, value]) => {
              try {
                monaco.editor.updateEditorOptions({ [key]: value });
              } catch { }
            });
          }
        }
      }
    } catch { }
    setSettingsLoaded(true);
  };

  const handleEditorMount = (editor: any, monaco: any) => {
    editorRef.current = editor;
    editor.onDidChangeModelContent(() => {
      if (onOpenFile) {
        onOpenFile({ path: "untitled.ts", content: editor.getValue() });
      }
    });

    if (settingsLoaded) {
      loadVscodeSettings();
    }
  };

  const handleEditorDidMount = (editor: any, monaco: any) => {
    if (initialCode) {
      editor.setValue(initialCode);
    }
    monaco.languages.setMonarchTokensProvider(initialLanguage, {
      tokenizer: { root: [] },
    });
  };

  return (
    <div className="flex flex-col h-full">
      <div className="mb-2 flex items-center gap-2 p-3 bg-amber-50/50 border border-amber-200 rounded-lg">
        <Info className="w-4 h-4 text-amber-600 flex-shrink-0" />
        <span className="text-sm text-amber-800">
          RSCode no corre en web; este editor respeta tus ajustes VS Code (settings.json, keybindings.json).
        </span>
      </div>
      <MonacoEditor
        height="100%"
        language={initialLanguage}
        theme="vs-dark"
        defaultValue={initialCode}
        onMount={handleEditorMount}
        options={{
          minimap: { enabled: false },
          fontSize: 14,
          lineNumbers: "on",
          scrollBeyondLastLine: false,
          automaticLayout: true,
          tabSize: 2,
          insertSpaces: true,
          wordWrap: "on",
          bracketPairColorization: { enabled: true },
          guides: { bracketPairs: true },
        }}
      />
    </div>
  );
}