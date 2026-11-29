import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "fs";
import { join } from "path";

const SKILL_ROOT = join(process.cwd(), ".agent", "skills", "coop-qa");

describe("coop-qa skill — documentation and structure", () => {
  it("should have SKILL.md file", () => {
    const skillPath = join(SKILL_ROOT, "SKILL.md");
    expect(existsSync(skillPath)).toBe(true);

    const content = readFileSync(skillPath, "utf-8");
    expect(content).toContain("name: coop-qa");
    expect(content).toContain("description:");
    expect(content).toContain("Automated co-op QA");
  });

  it("should have README.md file with proper structure", () => {
    const readmePath = join(SKILL_ROOT, "README.md");
    expect(existsSync(readmePath)).toBe(true);

    const content = readFileSync(readmePath, "utf-8");
    expect(content).toContain("# Automated Co-op QA Skill");
    expect(content).toContain("## Install");
    expect(content).toContain("## Example Prompt");
    expect(content).toContain("## Skill Structure");
    expect(content).toContain("## How it Works");
    expect(content).toContain("## StarSeed OS Adaptation");
    expect(content).toContain("## Ready-Made Tools");
    expect(content).toContain("## Usage in the Swarm");
    expect(content).toContain("## Key Principles");
    expect(content).toContain("## References");
  });

  it("should have referencias/automated-qa.md file", () => {
    const refPath = join(SKILL_ROOT, "referencias", "automated-qa.md");
    expect(existsSync(refPath)).toBe(true);

    const content = readFileSync(refPath, "utf-8");
    expect(content).toContain("# Automated QA: prove co-op works without anyone playing");
    expect(content).toContain("## Policy");
    expect(content).toContain("## The harness shape that keeps working");
    expect(content).toContain("## Rules learned the hard way");
  });

  it("should have examples directory with example test file", () => {
    const examplePath = join(SKILL_ROOT, "examples", "sala-coop-qa.test.ts");
    expect(existsSync(examplePath)).toBe(true);

    const content = readFileSync(examplePath, "utf-8");
    expect(content).toContain("import { describe, it, expect");
    expect(content).toContain("from \"vitest\"");
    expect(content).toContain("Sala Co-op QA");
    expect(content).toContain("createTestHarness");
    expect(content).toContain("assertSharedState");
    expect(content).toContain("mutation check");
  });

  it("should have LICENSE file", () => {
    const licensePath = join(SKILL_ROOT, "LICENSE");
    expect(existsSync(licensePath)).toBe(true);
  });

  it("should have LEEME-StarSeed.md file", () => {
    const leemePath = join(SKILL_ROOT, "LEEME-StarSeed.md");
    expect(existsSync(leemePath)).toBe(true);

    const content = readFileSync(leemePath, "utf-8");
    expect(content).toContain("# Copia para StarSeed OS");
    expect(content).toContain("coop-anything");
    expect(content).toContain("vitest");
  });
});

describe("coop-qa skill — example test structure validation", () => {
  const examplePath = join(SKILL_ROOT, "examples", "sala-coop-qa.test.ts");
  const content = readFileSync(examplePath, "utf-8");

  it("should define TestClient and SalaTestHarness interfaces", () => {
    expect(content).toContain("interface TestClient");
    expect(content).toContain("interface SalaTestHarness");
  });

  it("should have createTestHarness factory function", () => {
    expect(content).toContain("function createTestHarness");
    expect(content).toContain("clientCount: number");
  });

  it("should have simulateAction helper", () => {
    expect(content).toContain("function simulateAction");
  });

  it("should have assertSharedState assertion helper", () => {
    expect(content).toContain("function assertSharedState");
  });

  it("should test initialization", () => {
    expect(content).toContain("should initialize with all clients connected");
  });

  it("should test state synchronization from host", () => {
    expect(content).toContain("should synchronize state changes from host to all clients");
  });

  it("should test state synchronization from client", () => {
    expect(content).toContain("should synchronize state changes from any client to all others");
  });

  it("should test disconnect/reconnect with state sync", () => {
    expect(content).toContain("should handle client disconnect and reconnect with state sync");
  });

  it("should test crash detection", () => {
    expect(content).toContain("should detect crash when client stops responding");
  });

  it("should test network lag with eventual consistency", () => {
    expect(content).toContain("should handle network lag simulation with eventual consistency");
  });

  it("should test mutation check verification", () => {
    expect(content).toContain("should verify mutation check: test fails when fix is disabled");
  });

  it("should test player count assertion", () => {
    expect(content).toContain("should assert correct player count before testing co-op actions");
  });

  it("should test game logs usage", () => {
    expect(content).toContain("should use game's own logs for verification, not desktop capture");
  });

  it("should have network chaos tests", () => {
    expect(content).toContain("Network Chaos Tests");
    expect(content).toContain("should handle packet loss simulation");
    expect(content).toContain("should handle packet reordering");
    expect(content).toContain("should handle high latency with timeout-based assertions");
  });

  it("should have mutation twin verification tests", () => {
    expect(content).toContain("Mutation Twin Verification");
    expect(content).toContain("should demonstrate that test catches the bug when fix is reverted");
    expect(content).toContain("should verify each fix has a corresponding mutation twin");
  });
});