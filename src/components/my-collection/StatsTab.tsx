import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { BarChart3, Briefcase, FileText, Star } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import {
  STATUS_LABELS,
  TRACKED_STATUSES,
  summarizePipeline,
  type PipelineRow,
  type PipelineSummary,
} from "@/lib/mc-pipeline";

export default function StatsTab({ sessionId }: { sessionId: string }) {
  const { toast } = useToast();
  const [summary, setSummary] = useState<PipelineSummary>(() => summarizePipeline([]));
  const [resumeCount, setResumeCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [jobsResult, resumesResult] = await Promise.all([
          (supabase as any)
            .from("mc_tracked_jobs")
            .select("status,applied_at")
            .eq("session_id", sessionId)
            .is("deleted_at", null),
          (supabase as any)
            .from("mc_tailored_resumes")
            .select("*", { count: "exact", head: true })
            .eq("session_id", sessionId),
        ]);

        if (cancelled) return;

        if (jobsResult.error) throw new Error(jobsResult.error.message);
        if (resumesResult.error) throw new Error(resumesResult.error.message);

        const rows: PipelineRow[] = jobsResult.data ?? [];
        setSummary(summarizePipeline(rows));
        setResumeCount(resumesResult.count ?? 0);
      } catch (e) {
        if (cancelled) return;
        toast({
          title: "Couldn't load stats",
          description: e instanceof Error ? e.message : String(e),
          variant: "destructive",
        });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  const counts = summary;
  const maxBucket = Math.max(1, ...TRACKED_STATUSES.map((st) => summary.byStatus[st]));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          label="On the board"
          value={loading ? "…" : counts.total}
          icon={<Briefcase className="w-4 h-4" />}
        />
        <StatCard
          label="Applied"
          value={loading ? "…" : counts.applied}
          icon={<Star className="w-4 h-4" />}
        />
        <StatCard
          label="Interviews"
          value={loading ? "…" : counts.interviews}
          icon={<BarChart3 className="w-4 h-4" />}
        />
        <StatCard
          label="Tailored resumes"
          value={loading ? "…" : resumeCount}
          icon={<FileText className="w-4 h-4" />}
        />
      </div>

      {!loading && counts.applied > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <StatCard
            label="Offers"
            value={counts.offers}
            icon={<Star className="w-4 h-4 text-emerald-600" />}
          />
          <StatCard
            label="Rejected"
            value={counts.rejected}
            icon={<BarChart3 className="w-4 h-4 text-red-500" />}
          />
          {counts.responseRate !== null && (
            <StatCard
              label="Response rate"
              value={`${counts.responseRate}%`}
              icon={<BarChart3 className="w-4 h-4 text-amber-500" />}
            />
          )}
        </div>
      )}

      {!loading && counts.total > 0 ? (
        <Card className="p-5">
          <h3 className="text-sm font-medium mb-1">Pipeline breakdown</h3>
          <p className="text-xs text-muted-foreground mb-4">Where every card on the board sits right now.</p>
          <ul className="space-y-2">
            {TRACKED_STATUSES.map((st) => {
              const n = summary.byStatus[st];
              return (
                <li key={st} className="grid grid-cols-[88px_1fr_32px] items-center gap-3 text-xs">
                  <span className="text-muted-foreground">{STATUS_LABELS[st]}</span>
                  <div className="h-2 rounded-full bg-muted overflow-hidden" aria-hidden="true">
                    <div
                      className="h-full rounded-full bg-primary/70"
                      style={{ width: `${(n / maxBucket) * 100}%` }}
                    />
                  </div>
                  <span className="text-right tabular-nums font-medium">{n}</span>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : !loading ? (
        <Card className="p-6 text-center border-dashed">
          <BarChart3 className="w-10 h-10 mx-auto text-muted-foreground/50 mb-3" />
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            No jobs on the board yet. Save jobs from Discover or add one manually on the Board to start tracking
            your pipeline.
          </p>
        </Card>
      ) : null}
    </div>
  );
}

function StatCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: string | number;
  icon?: React.ReactNode;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between mb-1">
        <div className="text-xs text-muted-foreground">{label}</div>
        {icon && <span className="text-muted-foreground/60">{icon}</span>}
      </div>
      <div className="text-2xl font-semibold">{value}</div>
    </Card>
  );
}
