-- ============================================================================
-- My Collection: bump a session's updated_at when its board changes
-- ============================================================================
-- The My Collection list orders sessions by updated_at and shows "Updated
-- <date>" on each card, but until now that only moved when the session row
-- itself was edited (rename/settings). Adding, moving, or trashing a job card
-- left the session looking stale. This additive trigger touches the parent
-- session whenever one of its tracked jobs is inserted or updated.
--
-- Runs as the invoking user (SECURITY INVOKER), so the existing
-- mc_sessions_owner_all RLS policy still applies: users can only touch
-- sessions they own.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.mc_touch_session_from_tracked_job() RETURNS trigger AS $$
BEGIN
  UPDATE public.mc_sessions
     SET updated_at = now()
   WHERE id = NEW.session_id
     AND updated_at < now() - interval '1 second';
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY INVOKER SET search_path = public;

DROP TRIGGER IF EXISTS mc_tracked_jobs_touch_session ON public.mc_tracked_jobs;
CREATE TRIGGER mc_tracked_jobs_touch_session
  AFTER INSERT OR UPDATE ON public.mc_tracked_jobs
  FOR EACH ROW EXECUTE FUNCTION public.mc_touch_session_from_tracked_job();
