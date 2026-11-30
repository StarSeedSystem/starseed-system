import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { tacharTexto, type EstadoTunelMetaGenesis } from "./tunel-metagenesis-tipos";
import {
  combinarLecturasLaunchctl,
  interpretarPlistLaunchctl,
  interpretarTablaLaunchctl,
  ETIQUETA_TUNEL_META_GENESIS,
  type EstadoLaunchctl,
} from "./tunel-launchctl";

// Solo de servidor. El cliente importa de `tunel-metagenesis-tipos.ts` (sin Node).
export { tacharTexto, type EstadoTunelMetaGenesis };

const execFileAsync = promisify(execFile);

/**
 * Ejecuta una función y devuelve un valor por defecto si falla.
 */
export async function intentar<T>(promesa: Promise<T>, porDefecto: T): Promise<T> {
  try {
    return await promesa;
  } catch {
    return porDefecto;
  }
}

/**
 * Obtiene el estado del túnel de MetaGenesis en macOS.
 * En otros sistemas o si falla, devuelve cargado:false.
 */
export async function estadoTunelMetaGenesis(): Promise<EstadoTunelMetaGenesis> {
  // Solo funciona en macOS
  if (process.platform !== "darwin") {
    return {
      cargado: false,
      pid: null,
      ultimasLineas: [],
      medidoEn: new Date().toISOString(),
    };
  }

  try {
    // Estado del servicio launchctl.
    // (2026-11-30, MND1130) `launchctl list <etiqueta>` devuelve un PLIST, no la
    // tabla PID-Status-Label: el parser viejo nunca encontraba el PID y el Mando
    // decia «parado» con el servicio VIVO (pid 26590). Ahora se leen las DOS formas
    // (plist y tabla) y se combinan; la tabla hace de respaldo si el plist no dice nada.
    const plistResult = await intentar(
      execFileAsync("launchctl", ["list", ETIQUETA_TUNEL_META_GENESIS]),
      { stdout: "", stderr: "" }
    );
    const porPlist = interpretarPlistLaunchctl(plistResult.stdout, ETIQUETA_TUNEL_META_GENESIS);

    let porTabla: EstadoLaunchctl = { cargado: false, pid: null };
    if (porPlist.pid === null) {
      const tablaResult = await intentar(
        execFileAsync("launchctl", ["list"]),
        { stdout: "", stderr: "" }
      );
      porTabla = interpretarTablaLaunchctl(tablaResult.stdout, ETIQUETA_TUNEL_META_GENESIS);
    }

    const { cargado, pid } = combinarLecturasLaunchctl(porPlist, porTabla);

    // Obtener últimas líneas del log
    const logResult = await intentar(
      readFile("/tmp/starseed-tunel-metagenesis.log", "utf-8"),
      ""
    );

    const líneas = logResult
      .split("\n")
      .filter((línea) => línea.trim().length > 0)
      .slice(-5)
      .map(tacharTexto);

    return {
      cargado,
      pid,
      ultimasLineas: líneas,
      medidoEn: new Date().toISOString(),
    };
  } catch (error) {
    // En caso de cualquier error, devolver estado no cargado
    return {
      cargado: false,
      pid: null,
      ultimasLineas: [],
      medidoEn: new Date().toISOString(),
    };
  }
}