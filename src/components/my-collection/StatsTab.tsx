import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BarChart3, Briefcase, Building2, FileText, Star } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { computePipelineStats, type PipelineStats } from "@/lib/mc-stats";

const EMPTY_STATS: PipelineStats = computePipelineStats([]);

// Board columns in pipeline order, for the status breakdown.
const STATUS_ORDER: { id: string; label: string }[] = [
  { id: "discovered", label: "Discovered" },
  { id: "saved", label: "Saved" },
  { id: "applied", label: "Applied" },
  { id: "viewed", label: "Viewed" },
  { id: "interview", label: "Interview" },
  { id: "take_home", label: "Take-home" },
  { id: "offer", label: "Offer" },
  { id: "hold", label: "Hold" },
  { id: "rejected", label: "Rejected" },
  { id: "withdrawn", label: "Withdrawn" },
];

export default function StatsTab({ sessionId }: { sessionId: string }) {
  const [stats, setStats] = useState<PipelineStats>(EMPTY_STATS);
  const [resumeCount, setResumeCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [jobsResult, resumesResult] = await Promise.all([
          (supabase as any)
            .from("mc_tracked_jobs")
            .select("status,applied_at,company")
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

        setStats(computePipelineStats(jobsResult.data ?? []));
        setResumeCount(resumesResult.count ?? 0);
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId, reloadNonce]);

  if (error) {
    return (
      <Card className="p-8 text-center border-dashed">
        <p className="text-sm font-medium mb-1">Couldn't load stats</p>
        <p className="text-sm text-muted-foreground mb-4">{error}</p>
        <Button variant="outline" size="sm" onClick={() => setReloadNonce((n) => n + 1)}>
          Try again
        </Button>
      </Card>
    );
  }

  const v = (n: number | string) => (loading ? "…" : n);
  const maxStatus = Math.max(1, ...Object.values(stats.byStatus));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="On the board" value={v(stats.total)} icon={<Briefcase className="w-4 h-4" />} />
        <StatCard
          label="Applied"
          value={v(stats.applied)}
          hint="Includes cards that moved on to later stages"
          icon={<Star className="w-4 h-4" />}
        />
        <StatCard label="Interviews" value={v(stats.interviews)} icon={<BarChart3 className="w-4 h-4" />} />
        <StatCard label="Tailored resumes" value={v(resumeCount)} icon={<FileText className="w-4 h-4" />} />
      </div>

      {!loading && stats.applied > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <StatCard label="Offers" value={stats.offers} icon={<Star className="w-4 h-4 text-emerald-600" />} />
          <StatCard label="Rejected" value={stats.rejected} icon={<BarChart3 className="w-4 h-4 text-red-500" />} />
          {stats.responseRate !== null && (
            <StatCard
              label="Interview rate"
              value={`${stats.responseRate}%`}
              hint="Interviews or better, divided by applications"
              icon={<BarChart3 className="w-4 h-4 text-amber-500" />}
            />
          )}
        </div>
      )}

      {!loading && stats.total === 0 ? (
        <Card className="p-6 text-center border-dashed">
          <BarChart3 className="w-10 h-10 mx-auto text-muted-foreground/50 mb-3" />
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Save jobs from Discover or add them on the Board to see your pipeline here.
          </p>
        </Card>
      ) : (
        !loading && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="p-5">
              <h3 className="text-sm font-medium mb-3">Pipeline by stage</h3>
              <ul className="space-y-2">
                {STATUS_ORDER.filter((s) => (stats.byStatus[s.id] ?? 0) > 0).map((s) => {
                  const count = stats.byStatus[s.id] ?? 0;
                  return (
                    <li key={s.id} className="grid grid-cols-[88px_1fr_32px] items-center gap-2 text-xs">
                      <span className="text-muted-foreground">{s.label}</span>
                      <span className="h-2 rounded-full bg-muted overflow-hidden" aria-hidden>
                        <span
                          className="block h-full rounded-full bg-primary/70"
                          style={{ width: `${(count / maxStatus) * 100}%` }}
                        />
                      </span>
                      <span className="text-right tabular-nums font-medium">{count}</span>
                    </li>
                  );
                })}
              </ul>
            </Card>
            <Card className="p-5">
              <h3 className="text-sm font-medium mb-3">Top companies</h3>
              {stats.topCompanies.length === 0 ? (
                <p className="text-xs text-muted-foreground">No companies yet.</p>
              ) : (
                <ul className="space-y-2">
                  {stats.topCompanies.map((c) => (
                    <li key={c.company} className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Building2 className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        <span className="truncate">{c.company}</span>
                      </span>
                      <span className="tabular-nums font-medium">
                        {c.count} {c.count === 1 ? "card" : "cards"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        )
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  icon,
  hint,
}: {
  label: string;
  value: string | number;
  icon?: React.ReactNode;
  hint?: string;
}) {
  return (
    <Card className="p-5" title={hint}>
      <div className="flex items-center justify-between mb-1">
        <div className="text-xs text-muted-foreground">{label}</div>
        {icon && <span className="text-muted-foreground/60">{icon}</span>}
      </div>
      <div className="text-2xl font-semibold">{value}</div>
    </Card>
  );
}
