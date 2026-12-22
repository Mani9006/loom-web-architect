import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { BarChart3, Briefcase, FileText, Star } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import LoadErrorCard from "./LoadErrorCard";
import { computeCollectionStats, TRACKED_STATUSES } from "@/lib/my-collection";

const STATUS_LABELS: Record<string, string> = {
  discovered: "Discovered",
  saved: "Saved",
  applied: "Applied",
  viewed: "Viewed",
  interview: "Interview",
  take_home: "Take-home",
  offer: "Offer",
  hold: "Hold",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

interface StatusCounts {
  total: number;
  saved: number;
  applied: number;
  interview: number;
  offer: number;
  rejected: number;
  resumes: number;
  byStatus: Record<string, number>;
}

const EMPTY_COUNTS: StatusCounts = {
  total: 0,
  saved: 0,
  applied: 0,
  interview: 0,
  offer: 0,
  rejected: 0,
  resumes: 0,
  byStatus: {},
};

export default function StatsTab({ sessionId }: { sessionId: string }) {
  const { toast } = useToast();
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [counts, setCounts] = useState<StatusCounts>(EMPTY_COUNTS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLoadError(false);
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

        const rows: { status: string; applied_at: string | null }[] = jobsResult.data ?? [];
        // "Applied" counts every card that has been applied to, including
        // those now in interview/offer/rejected, so the response rate is a
        // real ratio (it used to exceed 100% once cards moved past Applied).
        const stats = computeCollectionStats(rows);
        setCounts({
          total: stats.total,
          saved: stats.saved,
          applied: stats.applied,
          interview: stats.interviews,
          offer: stats.offers,
          rejected: stats.rejected,
          resumes: resumesResult.count ?? 0,
          byStatus: rows.reduce<Record<string, number>>((acc, r) => {
            acc[r.status] = (acc[r.status] ?? 0) + 1;
            return acc;
          }, {}),
        });
      } catch (e) {
        if (cancelled) return;
        setLoadError(true);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, reloadKey]);

  const responseRate =
    counts.applied > 0 ? Math.min(100, Math.round((counts.interview / counts.applied) * 100)) : null;

  if (loadError) return <LoadErrorCard what="your stats" onRetry={() => setReloadKey((k) => k + 1)} />;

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
          value={loading ? "…" : counts.interview}
          icon={<BarChart3 className="w-4 h-4" />}
        />
        <StatCard
          label="Tailored resumes"
          value={loading ? "…" : counts.resumes}
          icon={<FileText className="w-4 h-4" />}
        />
      </div>

      {!loading && counts.applied > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <StatCard
            label="Offers"
            value={counts.offer}
            icon={<Star className="w-4 h-4 text-emerald-600" />}
          />
          <StatCard
            label="Rejected"
            value={counts.rejected}
            icon={<BarChart3 className="w-4 h-4 text-red-500" />}
          />
          {responseRate !== null && (
            <StatCard
              label="Interview rate"
              value={`${responseRate}%`}
              icon={<BarChart3 className="w-4 h-4 text-amber-500" />}
            />
          )}
        </div>
      )}

      {!loading && counts.total > 0 ? (
        <Card className="p-5">
          <h3 className="text-sm font-medium mb-4">Pipeline by column</h3>
          <ul className="space-y-2">
            {TRACKED_STATUSES.filter((st) => (counts.byStatus[st] ?? 0) > 0).map((st) => {
              const n = counts.byStatus[st] ?? 0;
              const pct = Math.max(2, Math.round((n / counts.total) * 100));
              return (
                <li key={st} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-3 text-xs">
                  <span className="text-muted-foreground">{STATUS_LABELS[st] ?? st}</span>
                  <span className="h-2 rounded-full bg-muted overflow-hidden" aria-hidden="true">
                    <span className="block h-full rounded-full bg-primary/70" style={{ width: `${pct}%` }} />
                  </span>
                  <span className="text-right font-medium tabular-nums">{n}</span>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : !loading ? (
        <Card className="p-6 text-center border-dashed">
          <BarChart3 className="w-10 h-10 mx-auto text-muted-foreground/50 mb-3" />
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Save jobs to the Board and move them through the columns to see your pipeline here.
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
