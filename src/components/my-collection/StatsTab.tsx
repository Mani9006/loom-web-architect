import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { BarChart3, Briefcase, FileText, Send, Trophy, MessageSquare } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { BOARD_COLUMNS, computePipelineStats, type PipelineStats } from "@/lib/mc-collection";

interface JobRow {
  status: string;
  applied_at: string | null;
  company: string;
}

interface StatsState {
  pipeline: PipelineStats;
  resumes: number;
  topCompanies: { company: string; count: number }[];
  appliedLast7Days: number;
}

export default function StatsTab({ sessionId }: { sessionId: string }) {
  const { toast } = useToast();
  const [stats, setStats] = useState<StatsState | null>(null);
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

        const rows: JobRow[] = jobsResult.data ?? [];

        const companyCounts = new Map<string, { company: string; count: number }>();
        for (const row of rows) {
          const name = (row.company || "").trim();
          if (!name) continue;
          const key = name.toLowerCase();
          const entry = companyCounts.get(key);
          if (entry) entry.count += 1;
          else companyCounts.set(key, { company: name, count: 1 });
        }
        const topCompanies = [...companyCounts.values()]
          .filter((c) => c.count > 1)
          .sort((a, b) => b.count - a.count)
          .slice(0, 5);

        const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
        const appliedLast7Days = rows.filter(
          (r) => r.applied_at && new Date(r.applied_at).getTime() >= weekAgo,
        ).length;

        setStats({
          pipeline: computePipelineStats(rows),
          resumes: resumesResult.count ?? 0,
          topCompanies,
          appliedLast7Days,
        });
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

  if (loading) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
    );
  }

  if (!stats) {
    return (
      <Card className="p-6 text-center border-dashed text-sm text-muted-foreground">
        Stats are unavailable right now. Try again in a moment.
      </Card>
    );
  }

  const { pipeline } = stats;
  const maxStage = Math.max(1, ...BOARD_COLUMNS.map((c) => pipeline.byStatus[c.id]));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="On the board" value={pipeline.total} icon={<Briefcase className="w-4 h-4" />} />
        <StatCard
          label="Applied"
          value={pipeline.applied}
          hint={stats.appliedLast7Days > 0 ? `${stats.appliedLast7Days} in the last 7 days` : undefined}
          icon={<Send className="w-4 h-4" />}
        />
        <StatCard
          label="Interviews"
          value={pipeline.interviews}
          hint={pipeline.responseRate !== null ? `${pipeline.responseRate}% response rate` : undefined}
          icon={<MessageSquare className="w-4 h-4" />}
        />
        <StatCard label="Tailored resumes" value={stats.resumes} icon={<FileText className="w-4 h-4" />} />
      </div>

      {pipeline.applied > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <StatCard label="Offers" value={pipeline.offers} icon={<Trophy className="w-4 h-4 text-emerald-600" />} />
          <StatCard label="Still in play" value={pipeline.active} hint="Applied and awaiting an outcome" />
          <StatCard label="Rejected" value={pipeline.rejected} />
        </div>
      )}

      {pipeline.total === 0 ? (
        <Card className="p-6 text-center border-dashed">
          <BarChart3 className="w-10 h-10 mx-auto text-muted-foreground/50 mb-3" />
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Save jobs from Discover or add them on the Board and your pipeline breakdown will show up here.
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="p-5 md:col-span-2">
            <h3 className="text-sm font-medium mb-4">Pipeline by stage</h3>
            <ul className="space-y-2">
              {BOARD_COLUMNS.map((col) => {
                const count = pipeline.byStatus[col.id];
                return (
                  <li key={col.id} className="grid grid-cols-[88px_1fr_32px] items-center gap-3 text-xs">
                    <span className="text-muted-foreground">{col.label}</span>
                    <div className="h-2 rounded-full bg-muted overflow-hidden" aria-hidden="true">
                      <div
                        className={`h-full rounded-full ${col.bar}`}
                        style={{ width: `${(count / maxStage) * 100}%` }}
                      />
                    </div>
                    <span className="text-right font-medium tabular-nums">{count}</span>
                  </li>
                );
              })}
            </ul>
          </Card>
          <Card className="p-5">
            <h3 className="text-sm font-medium mb-4">Most-tracked companies</h3>
            {stats.topCompanies.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Every card is at a different company so far.
              </p>
            ) : (
              <ul className="space-y-2 text-xs">
                {stats.topCompanies.map((c) => (
                  <li key={c.company} className="flex items-center justify-between gap-2">
                    <span className="truncate">{c.company}</span>
                    <span className="font-medium tabular-nums">{c.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: React.ReactNode;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between mb-1">
        <div className="text-xs text-muted-foreground">{label}</div>
        {icon && <span className="text-muted-foreground/60">{icon}</span>}
      </div>
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground mt-1">{hint}</div>}
    </Card>
  );
}
