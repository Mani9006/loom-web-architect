import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, FolderOpen, Archive, Sparkles, MoreVertical, Briefcase, Search, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ACTIVE_SESSION_LIMIT, computePipelineStats } from "@/lib/mc-collection";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import NewSessionWizard from "@/components/my-collection/NewSessionWizard";

interface MCSession {
  id: string;
  name: string;
  status: "active" | "archived" | "deleted";
  master_resume_id: string | null;
  target_profile: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

interface SessionStats {
  discovered: number;
  applied: number;
  interviews: number;
}

const ACTIVE_LIMIT = ACTIVE_SESSION_LIMIT;

export default function MyCollectionPage() {
  const [sessions, setSessions] = useState<MCSession[]>([]);
  const [statsMap, setStatsMap] = useState<Record<string, SessionStats>>({});
  const [loading, setLoading] = useState(true);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [pendingDelete, setPendingDelete] = useState<MCSession | null>(null);
  const navigate = useNavigate();
  const { toast } = useToast();

  async function loadSessions() {
    setLoading(true);
    const { data, error } = await (supabase as any)
      .from("mc_sessions")
      .select("*")
      .order("updated_at", { ascending: false });
    if (error) {
      setLoadError(error.message);
      toast({ title: "Couldn't load sessions", description: error.message, variant: "destructive" });
    } else {
      setLoadError(null);
      const rows: MCSession[] = data ?? [];
      setSessions(rows);
      // Load per-session job counts in parallel, non-blocking.
      void loadStats(rows.map((s) => s.id));
    }
    setLoading(false);
  }

  async function loadStats(sessionIds: string[]) {
    if (sessionIds.length === 0) return;
    try {
      const { data } = await (supabase as any)
        .from("mc_tracked_jobs")
        .select("session_id,status,applied_at")
        .in("session_id", sessionIds)
        .is("deleted_at", null);
      const rows: { session_id: string; status: string; applied_at: string | null }[] = data ?? [];
      const grouped: Record<string, typeof rows> = {};
      for (const sid of sessionIds) grouped[sid] = [];
      for (const row of rows) grouped[row.session_id]?.push(row);
      const map: Record<string, SessionStats> = {};
      for (const sid of sessionIds) {
        // Shared pipeline math: a card that moved on to interview/offer
        // still counts as "applied", so the funnel never shrinks.
        const stats = computePipelineStats(grouped[sid]);
        map[sid] = {
          discovered: stats.total,
          applied: stats.applied,
          interviews: stats.interviewing,
        };
      }
      setStatsMap(map);
    } catch {
      // Non-critical, cards just show "–" if this fails.
    }
  }

  useEffect(() => {
    loadSessions();
  }, []);

  const allActive = sessions.filter((s) => s.status === "active");
  const allArchived = sessions.filter((s) => s.status === "archived");
  const atCap = allActive.length >= ACTIVE_LIMIT;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((s) => {
      const tp = (s.target_profile ?? {}) as Record<string, unknown>;
      const roles = Array.isArray(tp.target_roles) ? (tp.target_roles as string[]) : [];
      return [s.name, ...roles].some((v) => String(v ?? "").toLowerCase().includes(q));
    });
  }, [sessions, query]);
  const activeSessions = filtered.filter((s) => s.status === "active");
  const archivedSessions = filtered.filter((s) => s.status === "archived");

  async function archiveSession(id: string) {
    const { error } = await (supabase as any)
      .from("mc_sessions")
      .update({ status: "archived" })
      .eq("id", id);
    if (error) {
      toast({ title: "Archive failed", description: error.message, variant: "destructive" });
    } else {
      await loadSessions();
    }
  }

  async function reactivateSession(id: string) {
    if (atCap) {
      toast({
        title: "Reached active session limit",
        description: `You can have at most ${ACTIVE_LIMIT} active sessions. Archive one first.`,
        variant: "destructive",
      });
      return;
    }
    const { error } = await (supabase as any)
      .from("mc_sessions")
      .update({ status: "active" })
      .eq("id", id);
    if (error) {
      toast({ title: "Reactivate failed", description: error.message, variant: "destructive" });
    } else {
      await loadSessions();
    }
  }

  async function deleteSession(id: string) {
    const { error } = await (supabase as any).from("mc_sessions").delete().eq("id", id);
    if (error) {
      toast({ title: "Delete failed", description: error.message, variant: "destructive" });
    } else {
      toast({ title: "Session deleted" });
      await loadSessions();
    }
  }

  return (
    <div className="container max-w-6xl mx-auto py-8 px-4 md:px-8">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <FolderOpen className="w-6 h-6 text-primary" />
            My Collection
          </h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            Each session is a self-contained job search, its own resume, target profile, board, and tailored
            applications. Run multiple at once for different roles or industries.
          </p>
        </div>
        <div className="flex flex-col items-start sm:items-end gap-1 shrink-0">
          <Button onClick={() => setWizardOpen(true)} disabled={atCap || loading}>
            <Plus className="w-4 h-4 mr-1" /> New Session
          </Button>
          {atCap && (
            <span className="text-[11px] text-muted-foreground">
              Archive a session to start a new one.
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 mt-4 mb-6 text-xs text-muted-foreground">
        <Badge variant="outline" className="font-normal">
          {allActive.length}/{ACTIVE_LIMIT} active
        </Badge>
        {allArchived.length > 0 && (
          <button
            type="button"
            onClick={() => setShowArchived((s) => !s)}
            className="hover:text-foreground transition-colors"
            aria-expanded={showArchived}
          >
            {showArchived ? "Hide" : "Show"} {allArchived.length} archived
          </button>
        )}
        {sessions.length > 3 && (
          <div className="relative ml-auto w-full max-w-[220px]">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter sessions"
              aria-label="Filter sessions by name or role"
              className="h-8 pl-8 text-xs"
            />
          </div>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-44 w-full" />
          ))}
        </div>
      ) : loadError && sessions.length === 0 ? (
        <Card className="p-10 text-center border-dashed">
          <h3 className="font-medium mb-1">Couldn't load your sessions</h3>
          <p className="text-sm text-muted-foreground mb-4">{loadError}</p>
          <Button variant="outline" onClick={() => loadSessions()}>
            <RefreshCw className="w-4 h-4 mr-1" /> Try again
          </Button>
        </Card>
      ) : sessions.length > 0 && activeSessions.length === 0 && archivedSessions.length === 0 && query.trim() ? (
        <Card className="p-10 text-center border-dashed text-sm text-muted-foreground">
          No sessions match "{query.trim()}".
        </Card>
      ) : allActive.length === 0 && allArchived.length === 0 ? (
        <Card className="p-12 text-center border-dashed">
          <Briefcase className="w-12 h-12 mx-auto text-muted-foreground/50 mb-3" />
          <h3 className="font-medium mb-1">No sessions yet</h3>
          <p className="text-sm text-muted-foreground mb-4 max-w-md mx-auto">
            A session bundles your resume, target roles, and a job board. Create one to start a focused search.
          </p>
          <Button onClick={() => setWizardOpen(true)}>
            <Plus className="w-4 h-4 mr-1" /> Create your first session
          </Button>
        </Card>
      ) : (
        <>
          {allActive.length === 0 && (
            <Card className="p-8 text-center border-dashed">
              <p className="text-sm text-muted-foreground mb-4">
                No active sessions. Reactivate an archived one or start a new search.
              </p>
              <div className="flex justify-center gap-2">
                {!showArchived && allArchived.length > 0 && (
                  <Button variant="outline" onClick={() => setShowArchived(true)}>
                    <Archive className="w-4 h-4 mr-1" /> Show archived
                  </Button>
                )}
                <Button onClick={() => setWizardOpen(true)} disabled={atCap}>
                  <Plus className="w-4 h-4 mr-1" /> New Session
                </Button>
              </div>
            </Card>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {activeSessions.map((s) => (
              <SessionCard
                key={s.id}
                session={s}
                stats={statsMap[s.id]}
                onOpen={() => navigate(`/my-collection/${s.id}`)}
                onArchive={() => archiveSession(s.id)}
                onDelete={() => setPendingDelete(s)}
              />
            ))}
          </div>

          {(showArchived || !!query.trim()) && archivedSessions.length > 0 && (
            <>
              <h2 className="text-sm font-medium text-muted-foreground mt-10 mb-3 flex items-center gap-2">
                <Archive className="w-4 h-4" /> Archived
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 opacity-75">
                {archivedSessions.map((s) => (
                  <SessionCard
                    key={s.id}
                    session={s}
                    stats={statsMap[s.id]}
                    archived
                    onOpen={() => navigate(`/my-collection/${s.id}`)}
                    onReactivate={() => reactivateSession(s.id)}
                    onDelete={() => setPendingDelete(s)}
                  />
                ))}
              </div>
            </>
          )}
        </>
      )}

      <AlertDialog open={!!pendingDelete} onOpenChange={(v) => !v && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{pendingDelete?.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes every job, tailored resume, and status history inside this session. If you
              might come back to it, archive it instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                const target = pendingDelete;
                setPendingDelete(null);
                if (target) void deleteSession(target.id);
              }}
            >
              Delete session
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <NewSessionWizard
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onCreated={(id) => {
          setWizardOpen(false);
          navigate(`/my-collection/${id}`);
        }}
      />
    </div>
  );
}

function SessionCard({
  session,
  stats,
  archived = false,
  onOpen,
  onArchive,
  onReactivate,
  onDelete,
}: {
  session: MCSession;
  stats?: SessionStats;
  archived?: boolean;
  onOpen: () => void;
  onArchive?: () => void;
  onReactivate?: () => void;
  onDelete: () => void;
}) {
  const tp = (session.target_profile ?? {}) as Record<string, unknown>;
  const targetRoles = Array.isArray(tp.target_roles) ? (tp.target_roles as string[]) : [];

  return (
    <Card
      role="link"
      tabIndex={0}
      aria-label={`Open session ${session.name}`}
      className="p-5 hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors cursor-pointer relative group"
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
    >
      <div className="flex items-start justify-between mb-3">
        <h3 className="font-medium text-[15px] leading-tight pr-8 line-clamp-2">{session.name}</h3>
        <DropdownMenu>
          <DropdownMenuTrigger
            asChild
            onClick={(e) => e.stopPropagation()}
            className="absolute top-3 right-3"
          >
            <Button
              variant="ghost"
              size="icon"
              aria-label="Session actions"
              className="h-7 w-7 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
            >
              <MoreVertical className="w-4 h-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
            {!archived && onArchive && (
              <DropdownMenuItem onClick={onArchive}>Archive</DropdownMenuItem>
            )}
            {archived && onReactivate && (
              <DropdownMenuItem onClick={onReactivate}>Reactivate</DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={onDelete} className="text-destructive">
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {targetRoles.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-3">
          {targetRoles.slice(0, 3).map((role) => (
            <Badge key={role} variant="secondary" className="text-[10px] font-normal">
              {role}
            </Badge>
          ))}
          {targetRoles.length > 3 && (
            <Badge variant="outline" className="text-[10px] font-normal">
              +{targetRoles.length - 3}
            </Badge>
          )}
        </div>
      )}

      <div className="grid grid-cols-3 gap-2 text-center mt-4 pt-3 border-t">
        <SessionStat label="On board" value={stats?.discovered ?? "–"} />
        <SessionStat label="Applied" value={stats?.applied ?? "–"} />
        <SessionStat label="Interviews" value={stats?.interviews ?? "–"} />
      </div>

      <div className="text-[10px] text-muted-foreground mt-3 flex items-center gap-1">
        <Sparkles className="w-3 h-3" />
        Updated {new Date(session.updated_at).toLocaleDateString()}
      </div>
    </Card>
  );
}

function SessionStat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <div className="text-base font-semibold">{value}</div>
      <div className="text-[10px] text-muted-foreground uppercase tracking-wider">{label}</div>
    </div>
  );
}
