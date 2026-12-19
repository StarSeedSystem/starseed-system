"use client";

import { WebEditor } from "@/components/ide/web-editor";

export default function IdeWebPage() {
  return (
    <div className="flex h-[calc(100vh-4rem)] w-full p-4">
      <div className="flex-1 flex flex-col min-w-0">
        <WebEditor
          initialLanguage="typescript"
          initialCode={`// Bienvenido al editor web de StarSeed OS
// Este editor usa Monaco (el motor de VS Code) y carga
// tus settings.json y keybindings.json desde la nube.

function saludo(nombre: string): string {
  return \`¡Hola, \${nombre}! Bienvenido a StarSeed OS.\`;
}

console.log(saludo("Maggasukha"));

// Prueba a editar el código: el editor respeta tu
// configuración de VS Code (tabs, formato, atajos...).
`}
        />
      </div>
    </div>
  );
}