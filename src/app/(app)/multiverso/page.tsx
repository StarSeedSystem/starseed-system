"use client";

import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";

// Todo lo 3D solo corre en el navegador: se carga con ssr:false para no romper el build.
const Multiverso5D = dynamic(() => import("@/components/multiverso/multiverso-5d"), {
  ssr: false,
  loading: () => (
    <div className="flex min-h-[60vh] w-full items-center justify-center gap-2 text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin" /> Abriendo el Multiverso…
    </div>
  ),
});

export default function MultiversoPage() {
  return <Multiverso5D />;
}
