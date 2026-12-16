import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BarChart3, Briefcase, FileText, Star, Trophy, XCircle, TrendingUp, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { summarizePipeline, type PipelineRow, type PipelineSummary } from "@/lib/mc-pipeline";

const STAGES: { id: string; label: string; bar: string }[] = [
  { id: "discovered", label: "Discovered", bar: "bg-slate-400" },
  { id: "saved", label: "Saved", bar: "bg-blue-500" },
  { id: "applied", label: "Applied", bar: "bg-indigo-500" },
  { id: "viewed", label: "Viewed", bar: "bg-purple-500" },
  { id: "interview", label: "Interview", bar: "bg-amber-500" },
  { id: "take_home", label: "Take-home", bar: "bg-orange-500" },
  { id: "offer", label: "Offer", bar: "bg-emerald-500" },
  { id: "hold", label: "Hold", bar: "bg-slate-300" },
  { id: "rejected", label: "Rejected", bar: "bg-red-500" },
  { id: "withdrawn", label: "Withdrawn", bar: "bg-slate-500" },
];

export default function StatsTab({ sessionId }: { sessionId: string }) {
  const [rows, setRows] = useState<PipelineRow[]>([]);
  const [resumes, setResumes] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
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
        setRows(jobsResult.data ?? []);
        setResumes(resumesResult.count ?? 0);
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
  }, [sessionId, reloadKey]);

  if (error) {
    return (
      <Card className="p-8 text-center border-dashed">
        <p className="text-sm text-muted-foreground mb-4">Couldn't load stats: {error}</p>
        <Button variant="outline" size="sm" onClick={() => setReloadKey((k) => k + 1)}>
          <RefreshCw className="w-3.5 h-3.5 mr-1" /> Try again
        </Button>
      </Card>
    );
  }

  const s: PipelineSummary = summarizePipeline(rows);
  const v = (n: number | string) => (loading ? "…" : n);
  const stageCounts = STAGES.map((st) => ({ ...st, count: rows.filter((r) => r.status === st.id).length }));
  const maxStage = Math.max(1, ...stageCounts.map((st) => st.count));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="On the board" value={v(s.total)} icon={<Briefcase className="w-4 h-4" />} />
        <StatCard label="Applied" value={v(s.applied)} icon={<Star className="w-4 h-4" />} />
        <StatCard label="Interviews" value={v(s.interviews)} icon={<BarChart3 className="w-4 h-4" />} />
        <StatCard label="Tailored resumes" value={v(resumes)} icon={<FileText className="w-4 h-4" />} />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <StatCard label="Offers" value={v(s.offers)} icon={<Trophy className="w-4 h-4 text-emerald-600" />} />
        <StatCard label="Rejected" value={v(s.rejected)} icon={<XCircle className="w-4 h-4 text-red-500" />} />
        <StatCard
          label="Response rate"
          value={v(s.responseRate === null ? "–" : `${s.responseRate}%`)}
          hint={s.responseRate === null ? "Apply to a job to start tracking" : "Applications that reached interview or offer"}
          icon={<TrendingUp className="w-4 h-4 text-amber-500" />}
        />
      </div>

      <Card className="p-5">
        <h3 className="text-sm font-medium mb-4">Pipeline by stage</h3>
        {loading ? (
          <div className="text-xs text-muted-foreground">Loading…</div>
        ) : s.total === 0 ? (
          <p className="text-sm text-muted-foreground">
            No jobs on the board yet. Save jobs from Discover or add one manually to see your pipeline here.
          </p>
        ) : (
          <ul className="space-y-2">
            {stageCounts.map((st) => (
              <li key={st.id} className="flex items-center gap-3 text-xs">
                <span className="w-20 shrink-0 text-muted-foreground">{st.label}</span>
                <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                  <div
                    className={`h-full rounded-full ${st.bar}`}
                    style={{ width: `${(st.count / maxStage) * 100}%` }}
                  />
                </div>
                <span className="w-8 text-right tabular-nums font-medium">{st.count}</span>
              </li>
            ))}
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
