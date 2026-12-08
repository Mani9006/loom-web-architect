import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { BarChart3, Briefcase, FileText, Send, Trophy, MessageSquare } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { computePipelineStats, type PipelineStats, type TrackedStatus } from "@/lib/mc-collection";

const STAGE_LABELS: { id: TrackedStatus; label: string }[] = [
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
  const { toast } = useToast();
  const [stats, setStats] = useState<PipelineStats>(() => computePipelineStats([]));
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
            .select("*", { count: "exact", head: true })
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
    // toast is a stable-enough reference; re-running on it would refetch needlessly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const v = (n: number | string) => (loading ? "…" : n);
  const maxStage = Math.max(1, ...STAGE_LABELS.map((s) => stats.byStatus[s.id]));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="On the board" value={v(stats.total)} icon={<Briefcase className="w-4 h-4" />} />
        <StatCard
          label="Applied"
          value={v(stats.applied)}
          hint="Includes cards that moved on to interview or offer"
          icon={<Send className="w-4 h-4" />}
        />
        <StatCard
          label="Interviewing"
          value={v(stats.interviewing)}
          icon={<MessageSquare className="w-4 h-4" />}
        />
        <StatCard label="Tailored resumes" value={v(resumes)} icon={<FileText className="w-4 h-4" />} />
      </div>

      {!loading && stats.applied > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <StatCard label="Offers" value={stats.offers} icon={<Trophy className="w-4 h-4 text-emerald-600" />} />
          <StatCard label="Rejected" value={stats.rejected} icon={<BarChart3 className="w-4 h-4 text-red-500" />} />
          {stats.responseRate !== null && (
            <StatCard
              label="Response rate"
              value={`${stats.responseRate}%`}
              hint="Applications that reached interview, take-home, or offer"
              icon={<BarChart3 className="w-4 h-4 text-amber-500" />}
            />
          )}
        </div>
      )}

      {!loading && stats.total > 0 ? (
        <Card className="p-5">
          <h3 className="text-sm font-medium mb-4">Pipeline by stage</h3>
          <ul className="space-y-2">
            {STAGE_LABELS.map((stage) => {
              const count = stats.byStatus[stage.id];
              return (
                <li key={stage.id} className="grid grid-cols-[88px_1fr_32px] items-center gap-3 text-xs">
                  <span className="text-muted-foreground">{stage.label}</span>
                  <div className="h-2 rounded-full bg-muted overflow-hidden" aria-hidden="true">
                    <div
                      className="h-full rounded-full bg-primary/70"
                      style={{ width: `${(count / maxStage) * 100}%` }}
                    />
                  </div>
                  <span className="text-right tabular-nums font-medium">{count}</span>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : (
        !loading && (
          <Card className="p-6 text-center border-dashed">
            <BarChart3 className="w-10 h-10 mx-auto text-muted-foreground/50 mb-3" />
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Save jobs from Discover or add them to the Board to see your pipeline here.
            </p>
          </Card>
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
