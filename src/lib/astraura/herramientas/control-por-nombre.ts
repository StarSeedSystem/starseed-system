/** Del nombre que dice la persona al aparato que se va a controlar. No abre nada ni da permisos. */
import { neuronasParaElegir } from "@/lib/neurons/aparatos-de-neurona";
import { buscarNeurona } from "./neuronas-remotas";

export type NeuronaPedida = { ok: true; id: string; nombre: string } | { ok: false; motivo: string };

export function resolverNeurona(pedida: string, lista: readonly { id: string; nombre: string }[]): NeuronaPedida {
    if (!lista.length) return { ok: false, motivo: "No veo otro aparato tuyo con StarSeed OS. Ábrelo en él con tu misma cuenta." };
    const nombres = lista.map((n) => n.nombre).join(", ");
    const n = pedida ? buscarNeurona(pedida, lista.map((x) => ({ ...x, configurarADistancia: false, terminal: "ninguno" as const }))) : lista.length === 1 ? lista[0] : null;
    if (n === "ambigua") return { ok: false, motivo: `Hay varios aparatos que se llaman parecido. Dime cuál: ${nombres}.` };
    return n ? { ok: true, id: n.id, nombre: n.nombre } : { ok: false, motivo: `Dime qué aparato quieres controlar: ${nombres}.` };
}

export async function neuronaParaControlar(pedida: string): Promise<NeuronaPedida> {
    try {
        const nn = await import("@/lib/neurons/neurons");
        const yo = nn.thisDeviceId();
        const otras = (await nn.listNeurons()).filter((x) => x.id !== yo && !x.isThisDevice);
        return resolverNeurona(pedida, neuronasParaElegir(otras.map((x) => ({ id: x.id, name: x.name, capabilities: x.capabilities })), yo));
    } catch {
        return { ok: false, motivo: "No pude leer la lista de tus aparatos. Inténtalo otra vez en un momento." };
    }
}
