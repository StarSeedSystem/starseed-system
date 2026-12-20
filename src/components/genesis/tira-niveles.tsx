/*
 * TiraNivelesGenesis — las tres pestañas de Genesis como enlaces, para /metagenesis (GEN1220A, §A.1b).
 * Quien entra a la consola por un enlace (?pestana=, la app nativa, Telegram) sigue viendo
 * Genesis · PoliGenesis · MetaGenesis y puede volver a lo suyo con un toque.
 */

import Link from "next/link";
import { Code2, UserCog, Users2 } from "lucide-react";
import { NIVELES_GENESIS, rutaDeNivel, type NivelGenesis } from "./niveles";

const ICONOS: Record<NivelGenesis, typeof UserCog> = { mi: UserCog, poli: Users2, meta: Code2 };

export function TiraNivelesGenesis({ actual }: { actual: NivelGenesis }) {
    return (
        <nav aria-label="Nivel de Genesis" className="mb-4 flex flex-wrap gap-2" data-testid="tira-niveles-genesis">
            {NIVELES_GENESIS.map((n) => {
                const Icono = ICONOS[n.id];
                const activo = n.id === actual;
                return (
                    <Link
                        key={n.id}
                        href={rutaDeNivel(n.id)}
                        aria-current={activo ? "page" : undefined}
                        title={n.que}
                        data-testid={`tira-nivel-${n.id}`}
                        className={
                            "flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors duration-200 " +
                            (activo ? "border-emerald-300/60 bg-emerald-500/15 text-white" : "border-white/15 text-white/65 hover:border-white/30 hover:text-white")
                        }
                    >
                        <Icono className="h-4 w-4" aria-hidden /> {n.nombre}
                    </Link>
                );
            })}
        </nav>
    );
}
