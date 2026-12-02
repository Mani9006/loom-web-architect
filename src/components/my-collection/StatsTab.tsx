import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { BarChart3, Briefcase, FileText, Send, Trophy, XCircle, TrendingUp } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { computeCollectionStats, type CollectionStats } from "@/lib/mc-collection";

const PIPELINE: { id: string; label: string; bar: string }[] = [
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

interface JobRow {
  status: string;
  applied_at: string | null;
  company: string;
}

export default function StatsTab({ sessionId }: { sessionId: string }) {
  const { toast } = useToast();
  const [rows, setRows] = useState<JobRow[]>([]);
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

        setRows((jobsResult.data as JobRow[]) ?? []);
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
    // toast is a stable enough reference; re-running on it would refetch needlessly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const counts: CollectionStats = computeCollectionStats(rows);
  const show = (v: number | string) => (loading ? "…" : v);

  const byStatus = new Map<string, number>();
  for (const r of rows) byStatus.set(r.status, (byStatus.get(r.status) ?? 0) + 1);
  const maxInColumn = Math.max(1, ...byStatus.values());

  const companyCounts = new Map<string, number>();
  for (const r of rows) {
    const name = (r.company ?? "").trim();
    if (name) companyCounts.set(name, (companyCounts.get(name) ?? 0) + 1);
  }
  const topCompanies = [...companyCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="On the board" value={show(counts.total)} icon={<Briefcase className="w-4 h-4" />} />
        <StatCard
          label="Applications sent"
          value={show(counts.applied)}
          hint="Includes cards that moved on to later stages"
          icon={<Send className="w-4 h-4" />}
        />
        <StatCard label="In interviews" value={show(counts.interviews)} icon={<BarChart3 className="w-4 h-4" />} />
        <StatCard label="Tailored resumes" value={show(resumes)} icon={<FileText className="w-4 h-4" />} />
      </div>

      {!loading && counts.applied > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <StatCard label="Offers" value={counts.offers} icon={<Trophy className="w-4 h-4 text-emerald-600" />} />
          <StatCard label="Rejected" value={counts.rejected} icon={<XCircle className="w-4 h-4 text-red-500" />} />
          {counts.responseRate !== null && (
            <StatCard
              label="Response rate"
              value={`${counts.responseRate}%`}
              hint="Applications that reached an interview or offer"
              icon={<TrendingUp className="w-4 h-4 text-amber-500" />}
            />
          )}
        </div>
      )}

      {!loading && counts.total === 0 ? (
        <Card className="p-6 text-center border-dashed">
          <BarChart3 className="w-10 h-10 mx-auto text-muted-foreground/50 mb-3" />
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Stats appear once you save jobs to the Board. Use Discover to find matches, or add a job manually.
          </p>
        </Card>
      ) : (
        !loading && (
          <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Card className="p-5">
              <h3 className="text-sm font-medium mb-4">Pipeline</h3>
              <ul className="space-y-2.5">
                {PIPELINE.filter((p) => (byStatus.get(p.id) ?? 0) > 0).map((p) => {
                  const n = byStatus.get(p.id) ?? 0;
                  return (
                    <li key={p.id} className="grid grid-cols-[6.5rem_minmax(0,1fr)_2rem] items-center gap-3 text-xs">
                      <span className="text-muted-foreground">{p.label}</span>
                      <span className="h-2 rounded-full bg-muted overflow-hidden">
                        <span
                          className={`block h-full rounded-full ${p.bar}`}
                          style={{ width: `${Math.max(4, (n / maxInColumn) * 100)}%` }}
                        />
                      </span>
                      <span className="text-right font-medium tabular-nums">{n}</span>
                    </li>
                  );
                })}
              </ul>
            </Card>
            <Card className="p-5">
              <h3 className="text-sm font-medium mb-4">Top companies</h3>
              <ul className="space-y-2 text-xs">
                {topCompanies.map(([name, n]) => (
                  <li key={name} className="flex items-center justify-between gap-2">
                    <span className="truncate">{name}</span>
                    <span className="text-muted-foreground tabular-nums">{n}</span>
                  </li>
                ))}
              </ul>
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
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
    </Card>
  );
}
