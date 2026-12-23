// «Programas de otros sistemas» (CMP1223A). Toda la lógica vive en <PaginaOtrosSistemas/>.

import type { Metadata } from "next";
import { PaginaOtrosSistemas } from "@/components/compat/pagina-otros-sistemas";

export const metadata: Metadata = {
    title: "Programas de otros sistemas · StarSeed",
    description: "Abre en tu aparato programas hechos para otro sistema, con el Linux integrado o con el contenedor que tengas.",
};

export default function OtrosSistemasPage() {
    return <PaginaOtrosSistemas />;
}
