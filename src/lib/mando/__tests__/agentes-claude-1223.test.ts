import { describe, expect, it } from "vitest";
import { carpetasDeLsof, escritoresDePs, pidsDeClaude } from "../lector-local";
import { claveLatido, latidosFrescos } from "../ramificacion";

// (VIS1223A) Maggasukha: «¿por qué no hay agentes ni tareas en progreso?», con dos Claude escribiendo en la Mac.
const ps = [
    "23834   21:52 /Users/alex/.local/bin/claude -p --model claude-opus-5-6 --output-format text",
    "23900   00:40 /Users/alex/.local/bin/claude -p --model claude-sonnet-5-6",
    "23901   00:40 /Users/alex/.local/bin/claude auth status",
    "14675   13:11 /Users/alex/.opencode/bin/opencode run RAIZ: /Users/alex/Documents/starseed-wt/OPC1",
].join("\n");
const lsof = "p23834\nfcwd\nn/Users/alex/Documents/starseed-wt/FFL1222C\np23900\nfcwd\nn/Users/alex/Documents/starseed-os-main\n";

describe("los escritores Claude cuentan como agentes", () => {
    it("reconoce los `claude -p` y no otras órdenes de claude", () => {
        expect(pidsDeClaude(ps)).toEqual([23834, 23900]);
    });

    it("ata cada uno a su tarea por la carpeta de trabajo", () => {
        const e = escritoresDePs(ps, carpetasDeLsof(lsof));
        expect(Object.keys(e).sort()).toEqual(["FFL1222C", "OPC1"]);
        expect(e.FFL1222C).toEqual({ pid: 23834, minutos: 22 });
    });
});

describe("latidos frescos", () => {
    const callada = { cola: "c", tarea: "A", quietoSegundos: 900 };
    it("una tarea de aquí sigue en curso aunque su registro calle", () => {
        expect(latidosFrescos([callada], new Set([claveLatido("c", "A")]))).toEqual([callada]);
    });
    it("un latido congelado de otra máquina no cuenta", () => {
        expect(latidosFrescos([callada], new Set())).toEqual([]);
    });
});
