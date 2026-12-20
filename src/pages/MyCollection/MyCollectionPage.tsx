import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, FolderOpen, Archive, Sparkles, MoreVertical, Briefcase, AlertCircle, RefreshCw, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import NewSessionWizard from "@/components/my-collection/NewSessionWizard";
import { computeFunnel, EMPTY_VALUE, MAX_ACTIVE_SESSIONS } from "@/lib/my-collection";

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

const ACTIVE_LIMIT = MAX_ACTIVE_SESSIONS;

export default function MyCollectionPage() {
  const [sessions, setSessions] = useState<MCSession[]>([]);
  const [statsMap, setStatsMap] = useState<Record<string, SessionStats>>({});
  const [loading, setLoading] = useState(true);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const { toast } = useToast();

  async function loadSessions() {
    setLoading(true);
    const { data, error } = await (supabase as any)
      .from("mc_sessions")
      .select("*")
      .neq("status", "deleted")
      .order("updated_at", { ascending: false });
    if (error) {
      // Keep any sessions we already have on screen; only show the error
      // state instead of the misleading "No sessions yet" empty state.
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
      const bySession: Record<string, typeof rows> = {};
      for (const r of rows) (bySession[r.session_id] ??= []).push(r);
      const map: Record<string, SessionStats> = {};
      for (const sid of sessionIds) {
        const f = computeFunnel(bySession[sid] ?? []);
        map[sid] = { discovered: f.total, applied: f.applied, interviews: f.interviews };
      }
      setStatsMap(map);
    } catch {
      // Non-critical, cards just show a dash if this fails.
    }
  }

  useEffect(() => {
    loadSessions();
  }, []);

  const activeSessions = sessions.filter((s) => s.status === "active");
  const archivedSessions = sessions.filter((s) => s.status === "archived");
  const atCap = activeSessions.length >= ACTIVE_LIMIT;

  const matchesQuery = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return () => true;
    return (s: MCSession) => {
      const tp = (s.target_profile ?? {}) as Record<string, unknown>;
      const roles = Array.isArray(tp.target_roles) ? (tp.target_roles as string[]) : [];
      return [s.name, ...roles].some((v) => String(v).toLowerCase().includes(q));
    };
  }, [query]);
  const visibleActive = activeSessions.filter(matchesQuery);
  const visibleArchived = archivedSessions.filter(matchesQuery);

  function openWizard() {
    if (atCap) {
      toast({
        title: "Reached active session limit",
        description: `You can have at most ${ACTIVE_LIMIT} active sessions. Archive one first.`,
        variant: "destructive",
      });
      return;
    }
    setWizardOpen(true);
  }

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

  async function deleteSession(session: MCSession) {
    const id = session.id;
    if (
      !confirm(
        `Delete "${session.name}"?\n\nThis removes all jobs, resumes, and history inside it. Cannot be undone.`,
      )
    )
      return;
    const { error } = await (supabase as any).from("mc_sessions").delete().eq("id", id);
    if (error) {
      toast({ title: "Delete failed", description: error.message, variant: "destructive" });
    } else {
      await loadSessions();
    }
  }

  return (
    <div className="container max-w-6xl mx-auto py-8 px-4 md:px-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between mb-2">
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
        <Button
          onClick={openWizard}
          disabled={atCap}
          title={atCap ? `Archive a session first, ${ACTIVE_LIMIT} active max` : undefined}
          className="shrink-0 self-start"
        >
          <Plus className="w-4 h-4 mr-1" /> New Session
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2 mt-4 mb-6 text-xs text-muted-foreground">
        <Badge variant="outline" className="font-normal">
          {activeSessions.length}/{ACTIVE_LIMIT} active
        </Badge>
        {atCap && <span>Archive a session to start a new one.</span>}
        {archivedSessions.length > 0 && (
          <button
            type="button"
            onClick={() => setShowArchived((s) => !s)}
            className="hover:text-foreground transition-colors underline-offset-2 hover:underline"
          >
            {showArchived ? "Hide" : "Show"} {archivedSessions.length} archived
          </button>
        )}
        {sessions.length > 3 && (
          <div className="relative ml-auto w-full sm:w-64">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search sessions or roles"
              aria-label="Search sessions"
              className="h-8 pl-8 text-xs"
            />
          </div>
        )}
      </div>

      {loading && sessions.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" aria-busy="true">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-44 w-full" />
          ))}
        </div>
      ) : loadError && sessions.length === 0 ? (
        <Card className="p-10 text-center border-dashed">
          <AlertCircle className="w-10 h-10 mx-auto text-destructive/60 mb-3" />
          <h3 className="font-medium mb-1">Couldn't load your sessions</h3>
          <p className="text-sm text-muted-foreground mb-4 max-w-md mx-auto">
            Check your connection and try again. Your data is safe.
          </p>
          <Button variant="outline" onClick={() => loadSessions()}>
            <RefreshCw className="w-4 h-4 mr-1" /> Try again
          </Button>
        </Card>
      ) : activeSessions.length === 0 && archivedSessions.length === 0 ? (
        <Card className="p-12 text-center border-dashed">
          <Briefcase className="w-12 h-12 mx-auto text-muted-foreground/50 mb-3" />
          <h3 className="font-medium mb-1">No sessions yet</h3>
          <p className="text-sm text-muted-foreground mb-4 max-w-md mx-auto">
            A session bundles your resume, target roles, and a job board. Create one to start a focused search.
          </p>
          <Button onClick={openWizard}>
            <Plus className="w-4 h-4 mr-1" /> Create your first session
          </Button>
        </Card>
      ) : (
        <>
          {activeSessions.length === 0 && !query && (
            <Card className="p-8 text-center border-dashed mb-4">
              <p className="text-sm text-muted-foreground mb-3">
                No active sessions. Reactivate an archived one or start a new search.
              </p>
              <Button size="sm" onClick={openWizard}>
                <Plus className="w-4 h-4 mr-1" /> New Session
              </Button>
            </Card>
          )}
          {query && visibleActive.length === 0 && visibleArchived.length === 0 && (
            <p className="text-sm text-muted-foreground py-8 text-center">No sessions match "{query}".</p>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleActive.map((s) => (
              <SessionCard
                key={s.id}
                session={s}
                stats={statsMap[s.id]}
                onOpen={() => navigate(`/my-collection/${s.id}`)}
                onArchive={() => archiveSession(s.id)}
                onDelete={() => deleteSession(s)}
              />
            ))}
          </div>

          {(showArchived || (query && visibleArchived.length > 0)) && visibleArchived.length > 0 && (
            <>
              <h2 className="text-sm font-medium text-muted-foreground mt-10 mb-3 flex items-center gap-2">
                <Archive className="w-4 h-4" /> Archived
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 opacity-75">
                {visibleArchived.map((s) => (
                  <SessionCard
                    key={s.id}
                    session={s}
                    stats={statsMap[s.id]}
                    archived
                    onOpen={() => navigate(`/my-collection/${s.id}`)}
                    onReactivate={() => reactivateSession(s.id)}
                    onDelete={() => deleteSession(s)}
                  />
                ))}
              </div>
            </>
          )}
        </>
      )}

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
        <SessionStat label="On board" value={stats?.discovered ?? EMPTY_VALUE} />
        <SessionStat label="Applied" value={stats?.applied ?? EMPTY_VALUE} />
        <SessionStat label="Interviews" value={stats?.interviews ?? EMPTY_VALUE} />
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
