import { LibraryPage } from "@/components/library/library-page";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Biblioteca · StarSeed OS",
  description: "Tu biblioteca personal y el catálogo público del sistema. Descubre apps, recursos, proyectos y más.",
};

export default function LibraryPageRoute() {
  return <LibraryPage />;
}