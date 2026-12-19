"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { EntityEditorDialog, type EntityEditorType } from "@/components/social/entity-editor-dialog";

type CreateEntityParam =
    | "proyecto"
    | "grupo"
    | "pagina"
    | "partido"
    | "entidad-federativa"
    | "asamblea"
    | "comunidad"
    | "evento"
    | "page"
    | "group"
    | "event";

const PARAM_TO_TYPE: Record<CreateEntityParam, { type: EntityEditorType; kind?: string }> = {
    proyecto: { type: "page", kind: "proyecto" },
    grupo: { type: "group", kind: "colectivo" },
    pagina: { type: "page", kind: "pagina" },
    partido: { type: "page", kind: "pagina" },
    "entidad-federativa": { type: "page", kind: "comunidad" },
    asamblea: { type: "group", kind: "asamblea" },
    comunidad: { type: "page", kind: "comunidad" },
    evento: { type: "event", kind: "encuentro" },
    // Compatibilidad con valores en inglés
    page: { type: "page", kind: "pagina" },
    group: { type: "group", kind: "colectivo" },
    event: { type: "event", kind: "encuentro" },
};

function EntityCreatorLogic() {
    const searchParams = useSearchParams();
    const router = useRouter();
    const pathname = usePathname();
    const [open, setOpen] = useState(false);
    const [type, setType] = useState<EntityEditorType>("page");
    const [initialKind, setInitialKind] = useState<string | undefined>();

    useEffect(() => {
        const createParam = searchParams.get("createEntity") as CreateEntityParam | null;
        if (createParam && PARAM_TO_TYPE[createParam]) {
            const mapping = PARAM_TO_TYPE[createParam];
            setType(mapping.type);
            setInitialKind(mapping.kind);
            setOpen(true);
        } else {
            setOpen(false);
        }
    }, [searchParams]);

    const handleOpenChange = (isOpen: boolean) => {
        setOpen(isOpen);
        if (!isOpen) {
            // Remove the query param when closing
            const current = new URLSearchParams(Array.from(searchParams.entries()));
            current.delete("createEntity");
            const search = current.toString();
            const query = search ? `?${search}` : "";
            router.push(`${pathname}${query}`, { scroll: false });
        }
    };

    return (
        <EntityEditorDialog
            open={open}
            onOpenChange={handleOpenChange}
            mode="create"
            defaultType={type}
            initialKind={initialKind}
        />
    );
}

export function GlobalEntityCreator() {
    return (
        <Suspense fallback={null}>
            <EntityCreatorLogic />
        </Suspense>
    );
}
