import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { Command } from "commander";
import { exportLemonSqueezyStore } from "../src/lib/exporters/lemonsqueezy";
import { generateProviderFiles } from "../src/lib/generators";
import { buildMigrationPlan, formatMigrationPlanText } from "../src/lib/plan";
import type { TargetProvider } from "../src/lib/types";
import {
  formatValidationErrors,
  parseSnapshotJson,
} from "../src/lib/validation";

const TARGET_PROVIDERS: ReadonlySet<string> = new Set([
  "creem",
  "polar",
  "paddle",
]);

function assertTargetProvider(value: string): TargetProvider {
  const normalized = value.trim().toLowerCase();
  if (!TARGET_PROVIDERS.has(normalized)) {
    throw new Error(
      `Unsupported target "${value}". Expected one of: creem, polar, paddle.`
    );
  }
  return normalized as TargetProvider;
}

async function loadSnapshotFromFile(filePath: string) {
  const resolved = path.resolve(process.cwd(), filePath);
  const raw = await readFile(resolved, "utf8");
  const result = parseSnapshotJson(raw);
  if (!result.ok) {
    throw new Error(
      `Invalid snapshot file (${resolved}):\n${formatValidationErrors(result.errors)}`
    );
  }
  return result.snapshot;
}

const program = new Command();

program
  .name("exitkit")
  .description(
    "Export Lemon Squeezy data and generate Creem/Polar/Paddle migration scripts"
  )
  .version("0.1.0");

program
  .command("export")
  .description("Export catalog, subscribers, and license keys from Lemon Squeezy")
  .option("--store <storeId>", "Lemon Squeezy store ID")
  .option("--api-key <key>", "Lemon Squeezy API key (defaults to LEMONSQUEEZY_API_KEY)")
  .option("--out <file>", "Output snapshot JSON path", "exitkit-snapshot.json")
  .option("--mock", "Use anonymized sample fixture without calling the API", false)
  .action(
    async (opts: {
      store?: string;
      apiKey?: string;
      out: string;
      mock?: boolean;
    }) => {
      const outPath = path.resolve(process.cwd(), opts.out);
      await mkdir(path.dirname(outPath), { recursive: true });

      if (opts.mock) {
        const fixturePath = path.resolve(
          __dirname,
          "..",
          "fixtures",
          "sample-snapshot.json"
        );
        const fixtureText = await readFile(fixturePath, "utf8");
        const parsed = parseSnapshotJson(fixtureText);
        if (!parsed.ok) {
          throw new Error(
            `Sample fixture failed validation:\n${formatValidationErrors(parsed.errors)}`
          );
        }
        const snapshot = opts.store
          ? {
              ...parsed.snapshot,
              storeId: opts.store,
              store: { ...parsed.snapshot.store, id: opts.store },
            }
          : parsed.snapshot;
        await writeFile(outPath, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");
        console.log(`Wrote mock ExitSnapshot to ${outPath}`);
        return;
      }

      const apiKey = opts.apiKey ?? process.env.LEMONSQUEEZY_API_KEY;
      if (!apiKey || apiKey.trim().length === 0) {
        console.error(
          [
            "Error: Missing Lemon Squeezy API key.",
            "Provide an API key using one of:",
            "  1. Environment variable: export LEMONSQUEEZY_API_KEY=lsq_...",
            "  2. CLI flag: --api-key lsq_...",
            "  3. Dry run with sample data: npm run cli -- export --mock",
          ].join("\n")
        );
        process.exitCode = 1;
        return;
      }

      if (!opts.store || opts.store.trim().length === 0) {
        console.error(
          "Error: Missing --store <storeId>. Pass your Lemon Squeezy store ID or use --mock."
        );
        process.exitCode = 1;
        return;
      }

      const snapshot = await exportLemonSqueezyStore({
        storeId: opts.store.trim(),
        apiKey: apiKey.trim(),
      });

      await writeFile(outPath, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");
      console.log(`Exported ExitSnapshot to ${outPath}`);
    }
  );

program
  .command("plan")
  .description(
    "Summarize counts, active MRR items, and edge-case warnings for a migration snapshot"
  )
  .option("--snapshot <file>", "Path to exitkit snapshot JSON", "exitkit-snapshot.json")
  .option("--target <provider>", "Target provider: creem | polar | paddle", "creem")
  .action(async (opts: { snapshot: string; target: string }) => {
    const target = assertTargetProvider(opts.target);
    const snapshot = await loadSnapshotFromFile(opts.snapshot);
    const plan = buildMigrationPlan(snapshot, target);
    console.log(formatMigrationPlanText(plan));
  });

program
  .command("generate")
  .description("Generate target provider import scripts and webhook adapter")
  .requiredOption("--snapshot <file>", "Path to exitkit snapshot JSON")
  .requiredOption("--target <provider>", "Target provider: creem | polar | paddle")
  .option("--out <dir>", "Output directory for generated migration kit")
  .action(async (opts: { snapshot: string; target: string; out?: string }) => {
    const target = assertTargetProvider(opts.target);
    const snapshot = await loadSnapshotFromFile(opts.snapshot);
    const outDir = path.resolve(
      process.cwd(),
      opts.out ?? path.join("exitkit-output", target)
    );
    await mkdir(outDir, { recursive: true });

    const files = generateProviderFiles(snapshot, target);
    for (const file of files) {
      const dest = path.join(outDir, file.path);
      await mkdir(path.dirname(dest), { recursive: true });
      await writeFile(dest, file.content, "utf8");
    }

    console.log(
      `Generated ${files.length} ${target} migration file(s) in ${outDir}:`
    );
    for (const file of files) {
      console.log(`  - ${file.path}`);
    }
  });

program.parseAsync(process.argv).catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
