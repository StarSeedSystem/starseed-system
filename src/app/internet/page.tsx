import type { Metadata } from "next";

import { VentanaInternet } from "./ventana-internet";

export const metadata: Metadata = {
    title: "Internet gratis de StarSeed",
    description: "Wi-Fi gratuito compartido entre vecinos con StarSeed OS: conócelo, instálalo, crea tu cuenta o usa solo el Wi-Fi.",
};

export default function PaginaInternet() {
    return <VentanaInternet />;
}
