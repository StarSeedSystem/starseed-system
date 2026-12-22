"use client";
/** Diseño «Mínimo»: la Protomolécula todo lo grande que quepa, su estado y una línea para preguntar. */
import * as React from "react";
import { EscenaAstraura } from "./escena-astraura";
import type { PropsDiseno } from "@/lib/widgets/astraura/disenos";

export default function DisenoMinimo(props: PropsDiseno) {
    return <EscenaAstraura diseno="minimo" props={props} pie={props.preguntar} />;
}
