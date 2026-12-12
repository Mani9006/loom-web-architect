import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { BarChart3, Briefcase, FileText, Send, Trophy, XCircle, TrendingUp } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { computePipelineStats, type PipelineStats } from "@/lib/my-collection";

const PIPELINE_ORDER: { id: string; label: string; bar: string }[] = [
  { id: "discovered", label: "Discovered", bar: "bg-slate-400" },
  { id: "saved", label: "Saved", bar: "bg-blue-500" },
  { id: "applied", label: "Applied", bar: "bg-indigo-500" },
  { id: "viewed", label: "Viewed", bar: "bg-purple-500" },
  { id: "interview", label: "Interview", bar: "bg-amber-500" },
  { id: "take_home", label: "Take-home", bar: "bg-orange-500" },
  { id: "offer", label: "Offer", bar: "bg-emerald-500" },
  { id: "hold", label: "Hold", bar: "bg-stone-400" },
  { id: "rejected", label: "Rejected", bar: "bg-red-500" },
  { id: "withdrawn", label: "Withdrawn", bar: "bg-slate-300" },
];

const EMPTY_STATS: PipelineStats = computePipelineStats([]);

export default function StatsTab({ sessionId }: { sessionId: string }) {
  const { toast } = useToast();
  const [stats, setStats] = useState<PipelineStats>(EMPTY_STATS);
  const [resumes, setResumes] = useState(0);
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
            .select("id", { count: "exact", head: true })
            .eq("session_id", sessionId),
        ]);

        if (cancelled) return;

        if (jobsResult.error) throw new Error(jobsResult.error.message);
        if (resumesResult.error) throw new Error(resumesResult.error.message);

        setStats(computePipelineStats(jobsResult.data ?? []));
        setResumes(resumesResult.count ?? 0);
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
    // toast is an unstable reference; only refetch when the session changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const show = (n: number | string) => (loading ? "…" : n);
  const maxCount = Math.max(1, ...PIPELINE_ORDER.map((c) => stats.byStatus[c.id] ?? 0));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="On the board" value={show(stats.total)} icon={<Briefcase className="w-4 h-4" />} />
        <StatCard
          label="Applied"
          hint="Includes cards that moved further along"
          value={show(stats.applied)}
          icon={<Send className="w-4 h-4" />}
        />
        <StatCard label="Interviewing" value={show(stats.interviewing)} icon={<BarChart3 className="w-4 h-4" />} />
        <StatCard label="Tailored resumes" value={show(resumes)} icon={<FileText className="w-4 h-4" />} />
      </div>

      {!loading && stats.applied > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <StatCard label="Offers" value={stats.offers} icon={<Trophy className="w-4 h-4 text-emerald-600" />} />
          <StatCard label="Rejected" value={stats.rejected} icon={<XCircle className="w-4 h-4 text-red-500" />} />
          {stats.responseRate !== null && (
            <StatCard
              label="Response rate"
              hint="Applied cards that reached interview or offer"
              value={`${stats.responseRate}%`}
              icon={<TrendingUp className="w-4 h-4 text-amber-500" />}
            />
          )}
        </div>
      )}

      <Card className="p-5">
        <h3 className="text-sm font-medium mb-4">Pipeline breakdown</h3>
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : stats.total === 0 ? (
          <p className="text-sm text-muted-foreground">
            No cards yet. Save jobs from Discover or add one manually on the Board to see your pipeline here.
          </p>
        ) : (
          <ul className="space-y-2">
            {PIPELINE_ORDER.map((col) => {
              const count = stats.byStatus[col.id] ?? 0;
              return (
                <li key={col.id} className="flex items-center gap-3 text-xs">
                  <span className="w-20 shrink-0 text-muted-foreground">{col.label}</span>
                  <div className="flex-1 h-2.5 rounded-full bg-muted overflow-hidden" aria-hidden="true">
                    <div
                      className={`h-full rounded-full ${col.bar}`}
                      style={{ width: `${(count / maxCount) * 100}%` }}
                    />
                  </div>
                  <span className="w-8 text-right tabular-nums font-medium">{count}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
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
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
    </Card>
  );
}
