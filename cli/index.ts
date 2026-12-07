import { Command } from "commander";

const program = new Command();

program
  .name("exitkit")
  .description("Export Lemon Squeezy data and generate Creem/Polar/Paddle migration scripts")
  .version("0.1.0");

program
  .command("export")
  .description("Export catalog, subscribers, and license keys from Lemon Squeezy")
  .requiredOption("--store <storeId>", "Lemon Squeezy store ID")
  .option("--out <file>", "Output snapshot JSON path", "exitkit-snapshot.json")
  .action((opts) => {
    console.log(`Ready to export store ${opts.store} -> ${opts.out}`);
  });

program
  .command("generate")
  .description("Generate target provider import scripts and webhook adapter")
  .requiredOption("--snapshot <file>", "Path to exitkit snapshot JSON")
  .requiredOption("--target <provider>", "Target provider: creem | polar | paddle")
  .action((opts) => {
    console.log(`Generating ${opts.target} migration kit from ${opts.snapshot}`);
  });

program.parse();
