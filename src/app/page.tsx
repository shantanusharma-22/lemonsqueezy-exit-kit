import { FileOutput, Terminal, Webhook } from "lucide-react";
import { MigrationWizard } from "@/components/MigrationWizard";

export default function HomePage() {
  return (
    <main className="mx-auto max-w-6xl px-6 py-12">
      <header className="mb-10 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="space-y-3">
          <span className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300">
            Merchant-of-Record Migration Toolkit
          </span>
          <h1 className="text-4xl font-semibold tracking-tight text-white">
            LemonSqueezy Exit Kit
          </h1>
          <p className="max-w-2xl text-base text-slate-400">
            Export your Lemon Squeezy catalog, active subscribers, and license
            keys, then generate ready-to-run import scripts and a drop-in
            webhook adapter for Creem.io, Polar, or Paddle.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2 text-xs text-slate-300">
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2">
            <Terminal className="h-3.5 w-3.5 text-amber-400" />
            <span>CLI Export</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2">
            <FileOutput className="h-3.5 w-3.5 text-sky-400" />
            <span>Import Kit</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2">
            <Webhook className="h-3.5 w-3.5 text-emerald-400" />
            <span>Adapter</span>
          </div>
        </div>
      </header>

      <MigrationWizard />
    </main>
  );
}
