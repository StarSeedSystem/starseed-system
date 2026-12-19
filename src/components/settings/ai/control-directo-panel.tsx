"use client";

// ════════════════════════════════════════════════════════════════
// ControlDirectoPanel — Control directo de Astraura (contrato
// architecture/control-directo-freefall-1217.md). Ajustes › IA.
// Modelo y lugar de cada capa (reflejo, decisor, anclaje,
// planificador), «nada sale del equipo», modo por defecto,
// confirmaciones por destino, destinos permitidos, medio, orbe
// (pulsar/mantener) y perfiles de control guardables y compartibles.
// ════════════════════════════════════════════════════════════════

import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  Bot, CircleDot, Cpu, Globe, Hand, MousePointer2, Save, Share2, ShieldCheck,
  Target, Wand2, Zap, Lock, Radio, Copy, Pencil, Layers,
} from "lucide-react";
import {
  CONTROL_DIRECTO_KEY,
  DESTINOS_CONTROL,
  MODOS_CONTROL,
  CAPAS_CONTROL,
  leerControlDirecto,
  guardarControlDirecto,
  type AjustesControlDirecto,
  type CapaId,
  type DestinoControl,
  type ModoControl,
} from "@/lib/astraura/control-directo";
import { PerfilesControl } from "./control-directo-perfiles";

export function ControlDirectoPanel() {
  return null;
}
