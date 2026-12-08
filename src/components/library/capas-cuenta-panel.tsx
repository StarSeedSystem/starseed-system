"use client";

import React, { useEffect, useState } from 'react';
import { listLibrary } from '@/lib/library/entity-library';
import { actualizarCapasCuenta, obtenerBadges, tieneContenido, type CapaPuntero } from '@/lib/library/capas-cuenta';
import { currentUserRef } from '@/lib/sync/entity-state';

interface CapasCuentaPanelProps {
  userId: string;
}

function badgesToClassNames(badges: string[]): string {
  const mapa: Record<string, string> = {
    Maggabox: 'bg-blue-100 text-blue-800',
    Drive: 'bg-green-100 text-green-800',
    ambos: 'bg-purple-100 text-purple-800',
    difiere: 'bg-yellow-100 text-yellow-800',
    'fuera-de-línea': 'bg-gray-200 text-gray-700',
  };
  return badges.map((b) => mapa[b] || '').filter((c) => c).join(' ');
}

export function CapasCuentaPanel({ userId }: CapasCuentaPanelProps) {
  const [capas, setCapas] = useState<CapaPuntero[]>([]);
  const [badges, setBadges] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    const cargar = async () => {
      try {
        const ref = await currentUserRef();
        if (ref) {
          const result = await actualizarCapasCuenta(ref);
          if (result.ok) {
            setCapas(result.capas);
            setError(null);
          } else {
            setError(result.error ?? 'Error al cargar capas');
          }
        }
        if (capas.length > 0) {
          setBadges(obtenerBadges(capas[capas.length - 1]));
        }
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setCargando(false);
      }
    };
    cargar();
  }, [userId, capas]);

  useEffect(() => {
    if (!userId) return;
    const timer = setTimeout(async () => {
      try {
        const ref = { kind: 'user' as const, id: userId };
        const doc = await listLibrary(ref);
        const capasConDoc: CapaPuntero[] = capas.map((c) => ({ ...c, tamanio: undefined }));
        setCapas(capasConDoc);
      } catch {
        // Ignore sync errors in panel
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [userId, capas]);

  if (cargando) {
    return (
      <div className="p-4 border rounded-xl glass-trinity">
        <h2 className="text-xl font-bold mb-4">Capas de mi cuenta</h2>
        <div className="text-sm text-gray-500">Cargando capas...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 border rounded-xl glass-trinity">
        <h2 className="text-xl font-bold mb-4">Capas de mi cuenta</h2>
        <div className="text-sm text-red-600">Error: {error}</div>
      </div>
    );
  }

  return (
    <div className="p-4 border rounded-xl glass-trinity">
      <h2 className="text-xl font-bold mb-4">Capas de mi cuenta</h2>
      {capas.length === 0 ? (
        <div className="text-sm text-gray-500">Cargando capas...</div>
      ) : (
        <div className="space-y-4">
          {capas.map((cap) => (
            <div key={cap.id} className={`p-3 rounded border ${badgesToClassNames(badges)}`}>
              <h3 className="font-medium truncate">{cap.nombre}</h3>
              <p className="text-xs text-gray-500 truncate">{cap.categoria} • {cap.archivo}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}