"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  FileJson,
  FileOutput,
  ShieldCheck,
  Sparkles,
  Upload,
  Webhook,
} from "lucide-react";
import {
  buildDefaultTierMappings,
  generateProviderFiles,
  PROVIDER_SPECS,
} from "@/lib/generators";
import { buildMigrationPlan, formatMoneyCents } from "@/lib/plan";
import { SAMPLE_SNAPSHOT } from "@/lib/sample-snapshot";
import type {
  BillingInterval,
  ExitSnapshot,
  ProductTierMapping,
  TargetProvider,
} from "@/lib/types";
import {
  formatValidationErrors,
  parseSnapshotJson,
} from "@/lib/validation";
import { buildZipArchive } from "@/lib/zip";

type WizardStep = 1 | 2 | 3;

const PROVIDERS: Array<{
  id: TargetProvider;
  label: string;
  tagline: string;
  envHint: string;
}> = [
  {
    id: "creem",
    label: "Creem.io",
    tagline: "Fast MoR setup with native license keys and flat-fee pricing.",
    envHint: "CREEM_API_KEY + CREEM_WEBHOOK_SECRET",
  },
  {
    id: "polar",
    label: "Polar",
    tagline: "Developer-first MoR with Standard Webhooks and built-in benefits.",
    envHint: "POLAR_ACCESS_TOKEN + POLAR_WEBHOOK_SECRET",
  },
  {
    id: "paddle",
    label: "Paddle",
    tagline: "Enterprise MoR with granular billing cycles and global tax handling.",
    envHint: "PADDLE_API_KEY + PADDLE_WEBHOOK_SECRET",
  },
];

const INTERVAL_OPTIONS: BillingInterval[] = [
  "month",
  "year",
  "week",
  "day",
  "one_time",
];

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function MigrationWizard() {
  const [step, setStep] = useState<WizardStep>(1);
  const [snapshot, setSnapshot] = useState<ExitSnapshot | null>(null);
  const [snapshotLabel, setSnapshotLabel] = useState<string>("");
  const [rawJsonInput, setRawJsonInput] = useState<string>("");
  const [validationError, setValidationError] = useState<string | null>(null);

  const [target, setTarget] = useState<TargetProvider>("creem");
  const [mappingsByTarget, setMappingsByTarget] = useState<
    Partial<Record<TargetProvider, ProductTierMapping[]>>
  >({});
  const [copiedFile, setCopiedFile] = useState<string | null>(null);
  const [extraFileTab, setExtraFileTab] = useState<string>("tier-mapping.json");

  const activeMappings = useMemo(() => {
    if (!snapshot) return [];
    return (
      mappingsByTarget[target] ?? buildDefaultTierMappings(snapshot, target)
    );
  }, [snapshot, target, mappingsByTarget]);

  const plan = useMemo(() => {
    if (!snapshot) return null;
    return buildMigrationPlan(snapshot, target);
  }, [snapshot, target]);

  const generatedFiles = useMemo(() => {
    if (!snapshot) return [];
    return generateProviderFiles(snapshot, target, activeMappings);
  }, [snapshot, target, activeMappings]);

  const importScriptFile = generatedFiles.find(
    (f) => f.path === "import-catalog.ts"
  );
  const webhookAdapterFile = generatedFiles.find(
    (f) => f.path === "webhook-adapter.ts"
  );
  const extraFiles = generatedFiles.filter(
    (f) => f.path !== "import-catalog.ts" && f.path !== "webhook-adapter.ts"
  );
  const selectedExtraFile =
    extraFiles.find((f) => f.path === extraFileTab) ?? extraFiles[0];

  function applySnapshot(nextSnapshot: ExitSnapshot, label: string) {
    setSnapshot(nextSnapshot);
    setSnapshotLabel(label);
    setValidationError(null);
    setMappingsByTarget({
      creem: buildDefaultTierMappings(nextSnapshot, "creem"),
      polar: buildDefaultTierMappings(nextSnapshot, "polar"),
      paddle: buildDefaultTierMappings(nextSnapshot, "paddle"),
    });
    setStep(2);
  }

  function handleLoadSample() {
    applySnapshot(SAMPLE_SNAPSHOT, "fixtures/sample-snapshot.json");
  }

  function handleJsonTextLoad(text: string, label: string) {
    const parsed = parseSnapshotJson(text);
    if (!parsed.ok) {
      setValidationError(formatValidationErrors(parsed.errors));
      return;
    }
    applySnapshot(parsed.snapshot, label);
  }

  async function handleFileUpload(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    setRawJsonInput(text);
    handleJsonTextLoad(text, file.name);
  }

  function handleTargetChange(nextTarget: TargetProvider) {
    setTarget(nextTarget);
    if (snapshot && !mappingsByTarget[nextTarget]) {
      setMappingsByTarget((prev) => ({
        ...prev,
        [nextTarget]: buildDefaultTierMappings(snapshot, nextTarget),
      }));
    }
  }

  function updateMapping(
    sourceVariantId: string,
    patch: Partial<ProductTierMapping>
  ) {
    setMappingsByTarget((prev) => {
      const current =
        prev[target] ??
        (snapshot ? buildDefaultTierMappings(snapshot, target) : []);
      return {
        ...prev,
        [target]: current.map((row) =>
          row.sourceVariantId === sourceVariantId ? { ...row, ...patch } : row
        ),
      };
    });
  }

  async function handleCopy(key: string, content: string) {
    await navigator.clipboard.writeText(content);
    setCopiedFile(key);
    setTimeout(() => {
      setCopiedFile((prev) => (prev === key ? null : prev));
    }, 1800);
  }

  function handleDownloadSingle(filename: string, content: string) {
    const mime = filename.endsWith(".json")
      ? "application/json"
      : "text/plain;charset=utf-8";
    triggerBlobDownload(new Blob([content], { type: mime }), filename);
  }

  function handleDownloadZip() {
    if (generatedFiles.length === 0) return;
    const archive = buildZipArchive(
      generatedFiles.map((f) => ({ name: f.path, content: f.content }))
    );
    const buffer = Uint8Array.from(archive).buffer;
    triggerBlobDownload(
      new Blob([buffer], { type: "application/zip" }),
      `exitkit-${target}-bundle.zip`
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/70 px-5 py-4">
        <nav aria-label="Migration wizard steps" className="flex flex-wrap gap-2">
          {[
            { num: 1 as const, label: "1. Load Snapshot" },
            { num: 2 as const, label: "2. Provider & Tier Mapping" },
            { num: 3 as const, label: "3. Preview & Download Bundle" },
          ].map((item) => {
            const disabled = item.num > 1 && !snapshot;
            const active = step === item.num;
            return (
              <button
                key={item.num}
                type="button"
                disabled={disabled}
                onClick={() => setStep(item.num)}
                className={`rounded-lg px-3.5 py-2 text-xs font-medium transition ${
                  active
                    ? "bg-amber-500 text-slate-950"
                    : disabled
                      ? "cursor-not-allowed bg-slate-950/60 text-slate-600"
                      : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="inline-flex items-center gap-2 text-xs text-emerald-300">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>Runs 100% in browser memory — no keys or emails stored</span>
        </div>
      </div>

      {step === 1 && (
        <section
          aria-label="Step 1: Load Snapshot"
          className="grid gap-6 lg:grid-cols-2"
        >
          <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-6">
            <div className="flex items-center gap-2.5">
              <Upload className="h-5 w-5 text-amber-400" />
              <h2 className="text-lg font-medium text-white">
                Upload exitkit-snapshot.json
              </h2>
            </div>
            <p className="text-sm text-slate-400">
              Generate a snapshot locally with{" "}
              <code className="rounded bg-slate-800 px-1.5 py-0.5 text-xs text-amber-300">
                npm run cli -- export --store &lt;id&gt;
              </code>{" "}
              or load our anonymized SaaS fixture to test the full flow.
            </p>

            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-8 text-center transition hover:border-amber-500/60">
              <FileJson className="h-8 w-8 text-amber-400" />
              <span className="text-sm font-medium text-slate-200">
                Choose an exitkit-snapshot.json file
              </span>
              <span className="text-xs text-slate-500">
                Validated locally against canonical ExitSnapshot v1.0 schema
              </span>
              <input
                type="file"
                accept=".json,application/json"
                className="sr-only"
                onChange={(e) => void handleFileUpload(e.target.files?.[0])}
              />
            </label>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleLoadSample}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-amber-400"
              >
                <Sparkles className="h-4 w-4" />
                Load Sample Snapshot
              </button>
              {snapshot && (
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3.5 py-2 text-sm text-slate-200 hover:bg-slate-800"
                >
                  Continue with {snapshotLabel}
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-6">
            <h2 className="text-lg font-medium text-white">
              Or Paste Snapshot JSON
            </h2>
            <textarea
              aria-label="Paste ExitSnapshot JSON"
              value={rawJsonInput}
              onChange={(e) => setRawJsonInput(e.target.value)}
              placeholder='{"schemaVersion": "1.0", "storeId": "...", ...}'
              rows={9}
              className="w-full rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-slate-200 placeholder:text-slate-600 focus:border-amber-500 focus:outline-none"
            />
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() =>
                  handleJsonTextLoad(rawJsonInput, "pasted-snapshot.json")
                }
                disabled={rawJsonInput.trim().length === 0}
                className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-4 py-2 text-sm font-medium text-sky-300 transition hover:bg-sky-500/20 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Validate &amp; Load Pasted JSON
              </button>
              {snapshotLabel && (
                <span className="text-xs text-slate-400">
                  Loaded: {snapshotLabel}
                </span>
              )}
            </div>

            {validationError && (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200"
              >
                <p className="mb-1 font-semibold text-rose-300">
                  Snapshot validation failed:
                </p>
                <pre className="whitespace-pre-wrap font-mono">
                  {validationError}
                </pre>
              </div>
            )}
          </div>
        </section>
      )}

      {step === 2 && snapshot && plan && (
        <section
          aria-label="Step 2: Choose Provider and Map Product Tiers"
          className="space-y-6"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <p className="text-xs text-slate-400">Source Store</p>
              <p className="mt-1 text-base font-semibold text-white">
                {snapshot.store.name}
              </p>
              <p className="text-xs text-slate-500">ID: {snapshot.storeId}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <p className="text-xs text-slate-400">Catalog Tiers</p>
              <p className="mt-1 text-base font-semibold text-white">
                {plan.counts.products} products / {plan.counts.variants} variants
              </p>
              <p className="text-xs text-slate-500">{snapshotLabel}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <p className="text-xs text-slate-400">Active Subscribers</p>
              <p className="mt-1 text-base font-semibold text-white">
                {plan.counts.activeSubscribers} active ({plan.counts.pausedSubscribers}{" "}
                paused)
              </p>
              <p className="text-xs text-emerald-400">
                Est. MRR: {formatMoneyCents(plan.estimatedMrrCents, plan.currency)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <p className="text-xs text-slate-400">License Keys</p>
              <p className="mt-1 text-base font-semibold text-white">
                {plan.counts.licenseKeys} keys
              </p>
              <p className="text-xs text-slate-500">
                {plan.counts.customers} customers
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="text-base font-medium text-white">
              Select Target Merchant of Record
            </h2>
            <div className="grid gap-4 md:grid-cols-3">
              {PROVIDERS.map((p) => {
                const selected = target === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleTargetChange(p.id)}
                    className={`rounded-xl border p-4 text-left transition ${
                      selected
                        ? "border-amber-500 bg-amber-500/10"
                        : "border-slate-800 bg-slate-900/60 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-white">
                        {p.label}
                      </span>
                      {selected && (
                        <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                          Selected
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs text-slate-400">{p.tagline}</p>
                    <p className="mt-2 font-mono text-[11px] text-slate-500">
                      Env: {p.envHint}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-medium text-white">
                Product &amp; Interval Mapping ({PROVIDER_SPECS[target].displayName})
              </h2>
              <span className="text-xs text-slate-400">
                {activeMappings.filter((m) => m.include).length} of{" "}
                {activeMappings.length} tiers included
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2.5 pr-3">Include</th>
                    <th className="py-2.5 pr-3">Source Variant</th>
                    <th className="py-2.5 pr-3">Price</th>
                    <th className="py-2.5 pr-3">Target Name</th>
                    <th className="py-2.5 pr-3">Target Interval</th>
                    <th className="py-2.5 pr-3">Target Mapping ID</th>
                    <th className="py-2.5">Review Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {activeMappings.map((row) => (
                    <tr key={row.sourceVariantId} className="align-top">
                      <td className="py-3 pr-3">
                        <input
                          type="checkbox"
                          aria-label={`Include ${row.sourceName}`}
                          checked={row.include}
                          onChange={(e) =>
                            updateMapping(row.sourceVariantId, {
                              include: e.target.checked,
                            })
                          }
                          className="h-4 w-4 rounded border-slate-700 bg-slate-950 accent-amber-500"
                        />
                      </td>
                      <td className="py-3 pr-3">
                        <p className="font-medium text-slate-200">
                          {row.sourceName}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {row.sourceVariantId}
                        </p>
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap text-slate-200">
                        {formatMoneyCents(row.priceCents, row.currency)}
                      </td>
                      <td className="py-3 pr-3">
                        <input
                          type="text"
                          aria-label={`Target name for ${row.sourceVariantId}`}
                          value={row.targetName}
                          onChange={(e) =>
                            updateMapping(row.sourceVariantId, {
                              targetName: e.target.value,
                            })
                          }
                          className="w-48 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                        />
                      </td>
                      <td className="py-3 pr-3">
                        <select
                          aria-label={`Target interval for ${row.sourceVariantId}`}
                          value={row.targetInterval}
                          onChange={(e) =>
                            updateMapping(row.sourceVariantId, {
                              targetInterval: e.target.value as BillingInterval,
                            })
                          }
                          className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                        >
                          {INTERVAL_OPTIONS.map((intOpt) => (
                            <option key={intOpt} value={intOpt}>
                              {intOpt} (
                              {PROVIDER_SPECS[target].intervalMap[intOpt]})
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 pr-3">
                        <input
                          type="text"
                          aria-label={`Target product ID for ${row.sourceVariantId}`}
                          value={row.targetProductId}
                          onChange={(e) =>
                            updateMapping(row.sourceVariantId, {
                              targetProductId: e.target.value,
                            })
                          }
                          className="w-44 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
                        />
                      </td>
                      <td className="py-3">
                        {row.notes.length === 0 ? (
                          <span className="text-slate-500">Clean mapping</span>
                        ) : (
                          <ul className="space-y-1 text-[11px] text-amber-300">
                            {row.notes.map((note, idx) => (
                              <li key={idx}>{note}</li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {plan.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
              <div className="mb-2 flex items-center gap-2 text-sm font-medium text-amber-300">
                <AlertTriangle className="h-4 w-4" />
                <span>Migration Warnings ({plan.warnings.length})</span>
              </div>
              <ul className="space-y-1 text-xs text-slate-300">
                {plan.warnings.map((w, idx) => (
                  <li key={`${w.code}-${idx}`}>
                    <span className="font-mono text-amber-400">
                      [{w.severity.toUpperCase()}]
                    </span>{" "}
                    {w.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-amber-400"
            >
              Generate &amp; Preview Bundle
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      {step === 3 && snapshot && (
        <section
          aria-label="Step 3: Preview and Download Migration Bundle"
          className="space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
            <div>
              <h2 className="text-lg font-medium text-white">
                {PROVIDER_SPECS[target].displayName} Migration Bundle Ready
              </h2>
              <p className="text-xs text-slate-400">
                Generated {generatedFiles.length} files for{" "}
                <span className="text-slate-200">{snapshot.store.name}</span>.
                API keys are read only from environment variables when executed.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3.5 py-2 text-sm text-slate-200 hover:bg-slate-800"
              >
                <ArrowLeft className="h-4 w-4" />
                Edit Mapping
              </button>
              <button
                type="button"
                onClick={handleDownloadZip}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-amber-400"
              >
                <Download className="h-4 w-4" />
                Download Bundle (.zip)
              </button>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {importScriptFile && (
              <div className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/70">
                <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <FileOutput className="h-4 w-4 text-sky-400" />
                    <span className="font-mono text-xs font-medium text-white">
                      {importScriptFile.path}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(
                          importScriptFile.path,
                          importScriptFile.content
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                    >
                      {copiedFile === importScriptFile.path ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleDownloadSingle(
                          importScriptFile.path,
                          importScriptFile.content
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Save
                    </button>
                  </div>
                </div>
                <pre className="max-h-[420px] overflow-auto p-4 font-mono text-[11px] leading-relaxed text-slate-200">
                  {importScriptFile.content}
                </pre>
              </div>
            )}

            {webhookAdapterFile && (
              <div className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/70">
                <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Webhook className="h-4 w-4 text-emerald-400" />
                    <span className="font-mono text-xs font-medium text-white">
                      {webhookAdapterFile.path}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(
                          webhookAdapterFile.path,
                          webhookAdapterFile.content
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                    >
                      {copiedFile === webhookAdapterFile.path ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleDownloadSingle(
                          webhookAdapterFile.path,
                          webhookAdapterFile.content
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Save
                    </button>
                  </div>
                </div>
                <pre className="max-h-[420px] overflow-auto p-4 font-mono text-[11px] leading-relaxed text-slate-200">
                  {webhookAdapterFile.content}
                </pre>
              </div>
            )}
          </div>

          {selectedExtraFile && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/70">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
                <div className="flex flex-wrap gap-2">
                  {extraFiles.map((file) => (
                    <button
                      key={file.path}
                      type="button"
                      onClick={() => setExtraFileTab(file.path)}
                      className={`rounded-md px-3 py-1 font-mono text-xs transition ${
                        selectedExtraFile.path === file.path
                          ? "bg-slate-800 text-amber-300"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {file.path}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(
                        selectedExtraFile.path,
                        selectedExtraFile.content
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                  >
                    {copiedFile === selectedExtraFile.path ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadSingle(
                        selectedExtraFile.path,
                        selectedExtraFile.content
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Save
                  </button>
                </div>
              </div>
              <pre className="max-h-72 overflow-auto p-4 font-mono text-[11px] leading-relaxed text-slate-300">
                {selectedExtraFile.content}
              </pre>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
