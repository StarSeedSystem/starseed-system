import type { Metadata } from "next";
import { PanelServidoresStarseed } from "@/components/servidores-starseed/panel-servidores-starseed";

export const metadata: Metadata = { title: "Servidores StarSeed" };

export default function ServidoresStarseedPage() {
  return <PanelServidoresStarseed />;
}
