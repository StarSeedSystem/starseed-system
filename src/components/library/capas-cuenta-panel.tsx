import React from 'react';

interface CapasCuentaPanelProps {
  userId: string;
}

export function CapasCuentaPanel({ userId }: CapasCuentaPanelProps) {
  return (
    <div className="p-4 border rounded-xl glass-trinity">
      <h2 className="text-xl font-bold mb-4">Capas de mi cuenta</h2>
      <div className="text-sm text-gray-500">Cargando capas...</div>
    </div>
  );
}
