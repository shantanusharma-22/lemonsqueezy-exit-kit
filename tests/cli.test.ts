import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { parseSnapshotJson } from "../src/lib/validation";

const execFileAsync = promisify(execFile);

function runCli(args: string[], cwd: string) {
  const tsxBin = path.resolve(
    process.cwd(),
    "node_modules",
    ".bin",
    process.platform === "win32" ? "tsx.cmd" : "tsx"
  );
  const cliEntry = path.resolve(process.cwd(), "cli", "index.ts");
  return execFileAsync(tsxBin, [cliEntry, ...args], {
    cwd,
    shell: process.platform === "win32",
  });
}

describe("exitkit CLI commands", () => {
  it("runs export --mock, plan, and generate cleanly", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "exitkit-cli-test-"));
    try {
      const snapshotPath = path.join(tmpDir, "snapshot.json");
      await runCli(["export", "--mock", "--out", snapshotPath], tmpDir);

      const snapshotRaw = await readFile(snapshotPath, "utf8");
      const validated = parseSnapshotJson(snapshotRaw);
      expect(validated.ok).toBe(true);

      const planOut = await runCli(
        ["plan", "--snapshot", snapshotPath, "--target", "polar"],
        tmpDir
      );
      expect(planOut.stdout).toContain("Target: POLAR");
      expect(planOut.stdout).toContain("Estimated Active MRR");

      const genOutDir = path.join(tmpDir, "out-paddle");
      await runCli(
        [
          "generate",
          "--snapshot",
          snapshotPath,
          "--target",
          "paddle",
          "--out",
          genOutDir,
        ],
        tmpDir
      );

      const mappingText = await readFile(
        path.join(genOutDir, "tier-mapping.json"),
        "utf8"
      );
      expect(JSON.parse(mappingText).targetProvider).toBe("paddle");
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  }, 20000);
});
