// src/hooks/use-gov-vote.ts
// ─────────────────────────────────────────────────────────────────────────────
// Hook de votación de gobernanza con persistencia REAL en Supabase (tabla
// os_gov_votes + RPC os_gov_tally). Lectura pública de recuentos; la escritura
// exige sesión (RLS user_id = auth.uid()).
//
// Solo cuenta votos de verdad: antes se sembraban recuentos inventados (40-240 por
// opción) y un voto que fallaba se daba por registrado. Ahora se parte de cero y, si
// el voto no se guarda, se deshace y se dice.
// ─────────────────────────────────────────────────────────────────────────────
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";

export interface GovVoteState {
    tally: Record<string, number>;
    myChoice: string | null;
    total: number;
    loading: boolean;
    needsAuth: boolean;
    vote: (choice: string) => Promise<{ ok?: boolean; needsAuth?: boolean; error?: string }>;
    error: string | null;
}

export function useGovVote(
    ballotKey: string | undefined,
    opts?: { ballotType?: string; options?: string[] },
): GovVoteState {
    const optionsKey = (opts?.options ?? []).join("|");

    const base = useMemo(
        () => Object.fromEntries((optionsKey ? optionsKey.split("|") : []).map((o) => [o, 0])) as Record<string, number>,
        [optionsKey],
    );

    const [tally, setTally] = useState<Record<string, number>>(base);
    const [myChoice, setMyChoice] = useState<string | null>(null);
    const [loading, setLoading] = useState<boolean>(!!ballotKey);
    const [needsAuth, setNeedsAuth] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const mounted = useRef(true);

    const load = useCallback(async () => {
        if (!ballotKey) {
            setTally(base);
            setLoading(false);
            return;
        }
        try {
            const supabase = createClient();
            const { data: rows, error: e } = await supabase.rpc("os_gov_tally", { p_ballot_key: ballotKey });
            if (e) throw e;
            const t: Record<string, number> = { ...base };
            (rows as { choice: string; votes: number }[] | null ?? []).forEach((r) => {
                t[r.choice] = (t[r.choice] ?? 0) + Number(r.votes);
            });
            const { data: auth } = await supabase.auth.getUser();
            const uid = auth?.user?.id;
            if (!mounted.current) return;
            setTally(t);
            setNeedsAuth(!uid);
            if (uid) {
                const { data: mine } = await supabase
                    .from("os_gov_votes")
                    .select("choice")
                    .eq("ballot_key", ballotKey)
                    .eq("user_id", uid)
                    .maybeSingle();
                if (mounted.current) setMyChoice(mine?.choice ?? null);
            }
        } catch {
            if (mounted.current) setError("No se pudo leer el recuento.");
        } finally {
            if (mounted.current) setLoading(false);
        }
    }, [ballotKey, base]);

    useEffect(() => {
        mounted.current = true;
        load();
        return () => {
            mounted.current = false;
        };
    }, [load]);

    const ballotType = opts?.ballotType ?? "general";
    const vote = useCallback(
        async (choice: string) => {
            const fallo = { error: "Tu voto no se ha guardado. Prueba otra vez." };
            if (!ballotKey) return fallo;
            setError(null);
            try {
                const supabase = createClient();
                const { data: auth } = await supabase.auth.getUser();
                const uid = auth?.user?.id;
                if (!uid) {
                    setNeedsAuth(true);
                    return { needsAuth: true };
                }
                const { error: e } = await supabase.from("os_gov_votes").upsert(
                    { ballot_key: ballotKey, choice, ballot_type: ballotType, user_id: uid, updated_at: new Date().toISOString() },
                    { onConflict: "ballot_key,user_id" },
                );
                if (e) throw e;
                if (mounted.current) setMyChoice(choice);
                await load();
                return { ok: true };
            } catch {
                if (mounted.current) setError(fallo.error);
                return fallo;
            }
        },
        [ballotKey, ballotType, load],
    );

    const total = Object.values(tally).reduce((s, n) => s + n, 0);
    return { tally, myChoice, total, loading, needsAuth, error, vote };
}
