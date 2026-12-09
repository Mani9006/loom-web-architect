import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BarChart3, Briefcase, CalendarCheck, FileText, Send, Trophy, Building2, RotateCcw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { computeFunnel, topCompanies, MC_TRACKED_STATUSES, type McFunnel, type McFunnelRow, type McTrackedStatus } from "@/lib/mc-stats";

const STATUS_LABELS: Record<McTrackedStatus, string> = {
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

interface StatsState {
  funnel: McFunnel;
  companies: { company: string; count: number }[];
  resumes: number;
}

export default function StatsTab({ sessionId }: { sessionId: string }) {
  const [stats, setStats] = useState<StatsState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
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
            .select("id", { count: "exact", head: true })
            .eq("session_id", sessionId),
        ]);
        if (cancelled) return;
        if (jobsResult.error) throw new Error(jobsResult.error.message);
        if (resumesResult.error) throw new Error(resumesResult.error.message);

        const rows: McFunnelRow[] = jobsResult.data ?? [];
        setStats({
          funnel: computeFunnel(rows),
          companies: topCompanies(rows),
          resumes: resumesResult.count ?? 0,
        });
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId, reloadKey]);

  if (error && !stats) {
    return (
      <Card className="p-8 text-center border-dashed">
        <p className="text-sm text-muted-foreground mb-3">Couldn't load stats: {error}</p>
        <Button size="sm" variant="outline" onClick={() => setReloadKey((k) => k + 1)}>
          <RotateCcw className="w-3.5 h-3.5 mr-1" /> Try again
        </Button>
      </Card>
    );
  }

  const f = stats?.funnel;
  const show = (n: number | undefined) => (n === undefined ? "…" : n);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="On the board" value={show(f?.total)} icon={<Briefcase className="w-4 h-4" />} />
        <StatCard
          label="Applied"
          value={show(f?.applied)}
          hint={f ? `${f.appliedLast7Days} in the last 7 days` : undefined}
          icon={<Send className="w-4 h-4" />}
        />
        <StatCard
          label="Interviews"
          value={show(f?.interviews)}
          hint={f && f.interviewRate !== null ? `${f.interviewRate}% of applications` : undefined}
          icon={<CalendarCheck className="w-4 h-4" />}
        />
        <StatCard label="Tailored resumes" value={show(stats?.resumes)} icon={<FileText className="w-4 h-4" />} />
      </div>

      {f && f.total === 0 ? (
        <Card className="p-8 text-center border-dashed">
          <BarChart3 className="w-10 h-10 mx-auto text-muted-foreground/50 mb-3" />
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Stats appear once you save jobs to the board. Use <strong>Discover</strong> to find matches or add one
            manually from the <strong>Board</strong> tab.
          </p>
        </Card>
      ) : f ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="p-5">
            <h3 className="text-sm font-medium mb-4 flex items-center gap-2">
              <Trophy className="w-4 h-4 text-muted-foreground" /> Pipeline funnel
            </h3>
            <div className="space-y-3">
              <FunnelBar label="On the board" value={f.total} max={f.total} />
              <FunnelBar label="Applied" value={f.applied} max={f.total} />
              <FunnelBar label="Interviewing or beyond" value={f.interviews} max={f.total} />
              <FunnelBar label="Offers" value={f.offers} max={f.total} />
            </div>
            <div className="grid grid-cols-3 gap-2 mt-5 pt-4 border-t text-center">
              <MiniStat label="Active" value={f.active} />
              <MiniStat label="Rejected" value={f.rejected} />
              <MiniStat label="Interview rate" value={f.interviewRate === null ? "—" : `${f.interviewRate}%`} />
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="text-sm font-medium mb-4 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-muted-foreground" /> Cards by stage
            </h3>
            <div className="space-y-2">
              {MC_TRACKED_STATUSES.filter((s) => f.byStatus[s] > 0).map((s) => (
                <FunnelBar key={s} label={STATUS_LABELS[s]} value={f.byStatus[s]} max={f.total} compact />
              ))}
            </div>
            {stats && stats.companies.length > 0 && (
              <>
                <h3 className="text-sm font-medium mt-6 mb-3 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-muted-foreground" /> Top companies
                </h3>
                <ul className="space-y-1.5 text-sm">
                  {stats.companies.map((c) => (
                    <li key={c.company} className="flex items-center justify-between gap-2">
                      <span className="truncate">{c.company}</span>
                      <span className="text-muted-foreground tabular-nums">{c.count}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        </div>
      ) : null}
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

function FunnelBar({ label, value, max, compact = false }: { label: string; value: number; max: number; compact?: boolean }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div>
      <div className={`flex items-center justify-between ${compact ? "text-xs" : "text-sm"} mb-1`}>
        <span>{label}</span>
        <span className="text-muted-foreground tabular-nums">{value}</span>
      </div>
      <div
        className={`${compact ? "h-1.5" : "h-2"} rounded-full bg-muted overflow-hidden`}
        role="progressbar"
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={max}
      >
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <div className="text-base font-semibold tabular-nums">{value}</div>
      <div className="text-[10px] text-muted-foreground uppercase tracking-wider">{label}</div>
    </div>
  );
}
