"use client";

/*
 * ConsolaMetaGenesis — la consola de los desarrolladores dentro de /genesis (nivel MetaGenesis).
 * Combina `MetaGenesisAutonoma` (disponible en cualquier neurona, Oracle A1 y malla mesh aun
 * sin la Mac) con `MetaGenesisRemoto` (motor local :9002, túnel cifrado o entornos alternos).
 */

import { CentroMando } from "@/components/mando/centro-mando";
import { MetaGenesisRemoto } from "@/components/mando/metagenesis-remoto";
import { MetaGenesisAutonoma } from "@/components/metagenesis/metagenesis-autonoma";
import { FranjaDireccionAhora, ProveedorFranjaDireccion } from "@/components/mando/franja-direccion";

export function ConsolaMetaGenesis() {
    return (
        <div className="space-y-4">
            {/* (MGX1220P1) La misma franja «Dirección ahora» que en /metagenesis. */}
            <ProveedorFranjaDireccion>
                <FranjaDireccionAhora>
                    <MetaGenesisAutonoma />
                </FranjaDireccionAhora>
                <MetaGenesisRemoto>
                    <CentroMando />
                </MetaGenesisRemoto>
            </ProveedorFranjaDireccion>
        </div>
    );
}
