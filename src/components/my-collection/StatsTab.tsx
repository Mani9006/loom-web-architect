import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { BarChart3, Briefcase, FileText, Star, Trophy, XCircle, TrendingUp } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { computeSessionFunnel, TRACKED_STATUSES, type SessionFunnel } from "@/lib/mc-collection";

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

interface StatsRow {
  status: string;
  company: string | null;
  applied_at: string | null;
}

interface StatsState {
  funnel: SessionFunnel;
  byStatus: Record<string, number>;
  topCompanies: { company: string; count: number }[];
  appliedLast7Days: number;
  resumes: number;
}

const EMPTY_STATE: StatsState = {
  funnel: computeSessionFunnel([]),
  byStatus: {},
  topCompanies: [],
  appliedLast7Days: 0,
  resumes: 0,
};

export default function StatsTab({ sessionId }: { sessionId: string }) {
  const { toast } = useToast();
  const [stats, setStats] = useState<StatsState>(EMPTY_STATE);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [jobsResult, resumesResult] = await Promise.all([
          (supabase as any)
            .from("mc_tracked_jobs")
            .select("status,company,applied_at")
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

        const rows: StatsRow[] = jobsResult.data ?? [];
        const byStatus: Record<string, number> = {};
        const companies = new Map<string, number>();
        const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
        let appliedLast7Days = 0;
        for (const row of rows) {
          byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
          const company = row.company?.trim();
          if (company) companies.set(company, (companies.get(company) ?? 0) + 1);
          if (row.applied_at && new Date(row.applied_at).getTime() >= weekAgo) appliedLast7Days++;
        }
        const topCompanies = Array.from(companies.entries())
          .map(([company, count]) => ({ company, count }))
          .filter((c) => c.count > 1)
          .sort((a, b) => b.count - a.count || a.company.localeCompare(b.company))
          .slice(0, 5);

        setStats({
          funnel: computeSessionFunnel(rows),
          byStatus,
          topCompanies,
          appliedLast7Days,
          resumes: resumesResult.count ?? 0,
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
    // toast is stable enough; re-running on its identity would refetch needlessly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const { funnel } = stats;
  const v = (n: number | string) => (loading ? "…" : n);
  const maxStatusCount = Math.max(1, ...Object.values(stats.byStatus));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="On the board" value={v(funnel.total)} icon={<Briefcase className="w-4 h-4" />} />
        <StatCard
          label="Applied"
          value={v(funnel.applied)}
          hint={!loading && stats.appliedLast7Days > 0 ? `${stats.appliedLast7Days} in the last 7 days` : undefined}
          icon={<Star className="w-4 h-4" />}
        />
        <StatCard label="Interviews" value={v(funnel.interviews)} icon={<BarChart3 className="w-4 h-4" />} />
        <StatCard label="Tailored resumes" value={v(stats.resumes)} icon={<FileText className="w-4 h-4" />} />
      </div>

      {!loading && funnel.applied > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <StatCard label="Offers" value={funnel.offers} icon={<Trophy className="w-4 h-4 text-emerald-600" />} />
          <StatCard label="Rejected" value={funnel.rejected} icon={<XCircle className="w-4 h-4 text-red-500" />} />
          {funnel.responseRate !== null && (
            <StatCard
              label="Interview rate"
              value={`${funnel.responseRate}%`}
              hint="Applications that reached an interview or better"
              icon={<TrendingUp className="w-4 h-4 text-amber-500" />}
            />
          )}
        </div>
      )}

      {loading ? null : funnel.total === 0 ? (
        <Card className="p-6 text-center border-dashed">
          <BarChart3 className="w-10 h-10 mx-auto text-muted-foreground/50 mb-3" />
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Save jobs from Discover or add them on the Board, and your pipeline will show up here.
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Card className="p-5">
            <h3 className="text-sm font-medium mb-3">Pipeline by stage</h3>
            <div className="space-y-2">
              {TRACKED_STATUSES.filter((s) => stats.byStatus[s]).map((status) => {
                const count = stats.byStatus[status] ?? 0;
                return (
                  <div key={status} className="flex items-center gap-3 text-xs">
                    <span className="w-20 shrink-0 text-muted-foreground">{STATUS_LABELS[status]}</span>
                    <div className="h-2 flex-1 rounded-full bg-muted overflow-hidden" aria-hidden>
                      <div
                        className="h-full rounded-full bg-primary/70"
                        style={{ width: `${Math.max(4, (count / maxStatusCount) * 100)}%` }}
                      />
                    </div>
                    <span className="w-6 text-right tabular-nums font-medium">{count}</span>
                  </div>
                );
              })}
            </div>
          </Card>
          <Card className="p-5">
            <h3 className="text-sm font-medium mb-3">Companies you're targeting most</h3>
            {stats.topCompanies.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No company appears more than once yet. Spreading out is fine, too.
              </p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {stats.topCompanies.map((c) => (
                  <li key={c.company} className="flex items-center justify-between gap-2">
                    <span className="truncate">{c.company}</span>
                    <span className="tabular-nums text-muted-foreground">{c.count} roles</span>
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
  icon,
  hint,
}: {
  label: string;
  value: string | number;
  icon?: React.ReactNode;
  hint?: string;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between mb-1">
        <div className="text-xs text-muted-foreground">{label}</div>
        {icon && <span className="text-muted-foreground/60">{icon}</span>}
      </div>
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="text-[10px] text-muted-foreground mt-1">{hint}</div>}
    </Card>
  );
}
