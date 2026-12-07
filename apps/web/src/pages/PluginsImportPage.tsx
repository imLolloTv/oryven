import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
  Textarea,
  useToast,
} from "@oryven/ui";
import { Check, Upload } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";

interface ImportJobItem {
  id: string;
  source: string;
  status: string;
  dryRun: boolean;
  totalItems: number;
  importedItems: number;
  skippedItems: number;
  failedItems: number;
  createdAt: string;
}

export function PluginsImportPage() {
  const { notify } = useToast();

  const [jobs, setJobs] = useState<ImportJobItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [ryotJsonText, setRyotJsonText] = useState("");
  const [dryRun, setDryRun] = useState(true);
  const [importing, setImporting] = useState(false);

  const loadJobs = useCallback(async () => {
    setLoading(true);
    try {
      const jobsRes = await fetch("/api/v1/imports/jobs", { credentials: "include" });
      if (jobsRes.ok) {
        const data = (await jobsRes.json()) as { items: ImportJobItem[] };
        setJobs(data.items);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  const handleRunRyotImport = async (event: FormEvent) => {
    event.preventDefault();
    let parsed: unknown;
    try {
      parsed = JSON.parse(ryotJsonText);
    } catch {
      notify("Paste valid Ryot export JSON first.", "error");
      return;
    }

    setImporting(true);
    try {
      const res = await fetch("/api/v1/imports/ryot", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ payload: parsed, dryRun }),
      });
      const json = (await res.json()) as {
        importedItems?: number;
        skippedItems?: number;
        failedItems?: number;
        error?: { message?: string };
      };
      if (!res.ok) {
        notify(json.error?.message ?? "Import failed.", "error");
        return;
      }
      notify(
        `${dryRun ? "Dry run" : "Import"} complete: ${json.importedItems ?? 0} imported, ${json.skippedItems ?? 0} skipped, ${json.failedItems ?? 0} failed.`,
        "success",
      );
      await loadJobs();
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-7">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-[#f4f4f6] sm:text-3xl">
          Plugins &amp; Importers
        </h1>
        <p className="text-sm text-[#9c9caa]">
          Import your personal media library and watch history idempotently via installed importer
          plugins (PD-042).
        </p>
      </header>

      {/* Ryot Importer Runner */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Upload className="h-4 w-4 text-[#8ad8d0]" />
            Import from Ryot (JSON)
          </CardTitle>
          <CardDescription>
            Paste your Ryot JSON export below. Run a Dry Run first to preview counts before writing
            idempotently to your personal library.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleRunRyotImport(e)} className="space-y-4">
            <Textarea
              rows={6}
              value={ryotJsonText}
              onChange={(e) => setRyotJsonText(e.target.value)}
              placeholder='{"media": [{"source_id": "27205", "lot": "movie", "title": "Inception", "seen_history": [{"ended_on": "2025-01-10T20:00:00Z"}]}]}'
            />
            <label className="flex cursor-pointer items-center gap-2 text-sm text-[#d4d4dc]">
              <input
                type="checkbox"
                checked={dryRun}
                onChange={(e) => setDryRun(e.target.checked)}
                className="h-4 w-4 rounded accent-[#8c7ae6]"
              />
              Dry run only (preview without saving)
            </label>
            <Button type="submit" disabled={importing || !ryotJsonText.trim()}>
              <Check className="h-4 w-4" />
              {importing ? "Processing…" : dryRun ? "Run dry-run preview" : "Run idempotent import"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Import History */}
      {loading ? (
        <Skeleton className="h-24 w-full rounded-xl" />
      ) : (
        jobs.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Recent Import Jobs</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {jobs.map((job) => (
                <div
                  key={job.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#0c0c12] px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <Badge variant={job.dryRun ? "info" : "success"}>
                      {job.dryRun ? "Dry Run" : job.source.toUpperCase()}
                    </Badge>
                    <span className="text-[#f4f4f6]">
                      {job.importedItems} imported · {job.skippedItems} skipped · {job.failedItems}{" "}
                      failed
                    </span>
                  </div>
                  <span className="text-[#6b6b7a]">{new Date(job.createdAt).toLocaleString()}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        )
      )}
    </div>
  );
}
