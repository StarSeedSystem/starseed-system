import { describe, it, expect } from "vitest";
import { tsc_sin_terminar } from "../scripts/enjambre/starseed-enjambre";

describe("tsc_sin_terminar - root cause analysis", () => {
  it("should identify when tsc has errors but terminates normally", () => {
    // This simulates the scenario where tsc finds errors but doesn't terminate abnormally
    const rc = 1;
    const salida = "error TS2322: Type 'string' is not assignable to type 'number'";
    const errores = ["error TS2322: Type 'string' is not assignable to type 'number'"];
    const resultado = tsc_sin_terminar(rc, salida, errores);
    // Should return None since rc != 0 but there are errors, NOT "salió con rc=..."
    // The current logic: if rc == 0 or errores: return None
    // So with errores present, it returns None
    expect(resultado).toBeNull();
  });

  it("should handle the persistent error scenario", () => {
    // Simulate the loop scenario: tsc finds 1 error, repair is attempted, tsc finds same error again
    let errs = ["error TS2322: Type 'string' is not assignable to type 'number'"];
    let tsc_roto = false;
    const TOPE_REPARACIONES_TSC = 3;
    
    // This simulates the repair loop
    for (let intento_tsc = 1; intento_tsc < TOPE_REPARACIONES_TSC; intento_tsc++) {
      if (!(errs && !tsc_roto)) break;
      
      // Simulate repair attempt - in reality this would call escribir()
      // But the "repair" doesn't actually fix the error
      console.log(`Intento ${intento_tsc}: ${errs.length} errores tsc`);
      
      // Run tsc again - simulates getting same error
      // In real code: rc, errs = tsc(wt, log)
      // Here we just keep the same error to simulate the bug
      if (intento_tsc < TOPE_REPARACIONES_TSC - 1) {
        // After repair, tsc still finds 1 error
        // This is the root cause: repairs don't fix the error
        console.log(`  -> tsc still finds ${errs.length} errors after repair`);
      }
    }
    
    // After all attempts, errors still exist - this is the bug
    expect(errs.length).toBe(1); // Bug: error persists after repairs
  });
});
