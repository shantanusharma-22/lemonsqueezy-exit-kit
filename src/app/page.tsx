import { FileOutput, Terminal, Webhook } from "lucide-react";

export default function HomePage() {
  return (
    <main className="mx-auto max-w-4xl px-6 py-16">
      <div className="mb-10 space-y-3">
        <span className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300">
          Merchant-of-Record Migration Toolkit
        </span>
        <h1 className="text-4xl font-semibold tracking-tight text-white">
          LemonSqueezy Exit Kit
        </h1>
        <p className="max-w-2xl text-base text-slate-400">
          Export your Lemon Squeezy catalog, active subscribers, and license keys,
          then generate ready-to-run import scripts and a drop-in webhook adapter
          for Creem.io, Polar, or Paddle.
        </p>
      </div>

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <Terminal className="mb-3 h-5 w-5 text-amber-400" />
          <h2 className="mb-1 text-sm font-medium text-white">1. CLI Export</h2>
          <p className="text-sm text-slate-400">
            Pull products, subscribers, and license keys via read-only API into a
            portable JSON snapshot.
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <FileOutput className="mb-3 h-5 w-5 text-sky-400" />
          <h2 className="mb-1 text-sm font-medium text-white">
            2. Import Scripts
          </h2>
          <p className="text-sm text-slate-400">
            Generate provider-specific product, price, and license import scripts
            for Creem, Polar, or Paddle.
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <Webhook className="mb-3 h-5 w-5 text-emerald-400" />
          <h2 className="mb-1 text-sm font-medium text-white">
            3. Webhook Adapter
          </h2>
          <p className="text-sm text-slate-400">
            Drop in a TypeScript adapter that translates new provider webhooks
            into your existing Lemon Squeezy handlers.
          </p>
        </div>
      </section>
    </main>
  );
}
