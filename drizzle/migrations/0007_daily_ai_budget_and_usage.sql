ALTER TABLE public.organizations ADD COLUMN daily_ai_budget numeric NOT NULL DEFAULT 10 CHECK (daily_ai_budget >= 0);
ALTER TABLE public.frame_checks ADD COLUMN stage text NOT NULL DEFAULT 'full' CHECK (stage IN ('first_look','full'));
CREATE INDEX IF NOT EXISTS frame_checks_camera_checked_idx ON public.frame_checks (camera_id, checked_at DESC);

CREATE TABLE public.camera_daily_usage (
  camera_id uuid NOT NULL REFERENCES public.cameras(id) ON DELETE CASCADE,
  usage_day date NOT NULL,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  frames_received integer NOT NULL DEFAULT 0,
  first_looks integer NOT NULL DEFAULT 0,
  full_checks integer NOT NULL DEFAULT 0,
  held_frames integer NOT NULL DEFAULT 0,
  failed_checks integer NOT NULL DEFAULT 0,
  ai_cost numeric NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (camera_id, usage_day)
);
CREATE INDEX camera_daily_usage_org_day_idx ON public.camera_daily_usage (organization_id, usage_day);
CREATE INDEX camera_daily_usage_site_idx ON public.camera_daily_usage (site_id);
GRANT SELECT ON public.camera_daily_usage TO authenticated;
GRANT ALL ON public.camera_daily_usage TO service_role;
ALTER TABLE public.camera_daily_usage ENABLE ROW LEVEL SECURITY;
CREATE POLICY usage_read ON public.camera_daily_usage FOR SELECT TO authenticated USING (public.vision_site_access(organization_id, site_id));

CREATE OR REPLACE FUNCTION public.vision_usage_today(p_camera uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c record; d date; r jsonb;
BEGIN
  SELECT cam.id, cam.organization_id, coalesce(s.timezone,'Asia/Kolkata') AS tz, o.daily_ai_budget
    INTO c FROM public.cameras cam JOIN public.sites s ON s.id=cam.site_id JOIN public.organizations o ON o.id=cam.organization_id WHERE cam.id=p_camera;
  IF NOT FOUND THEN RAISE EXCEPTION 'Camera unavailable'; END IF;
  d := (now() AT TIME ZONE c.tz)::date;
  SELECT jsonb_build_object(
    'day', d,
    'budget', c.daily_ai_budget,
    'frames', coalesce((SELECT u.frames_received FROM public.camera_daily_usage u WHERE u.camera_id=p_camera AND u.usage_day=d),0),
    'camera_cost', coalesce((SELECT u.ai_cost FROM public.camera_daily_usage u WHERE u.camera_id=p_camera AND u.usage_day=d),0),
    'org_cost', coalesce((SELECT sum(u.ai_cost) FROM public.camera_daily_usage u WHERE u.organization_id=c.organization_id AND u.usage_day=d),0),
    'cameras', greatest(1,(SELECT count(DISTINCT cd.camera_id) FROM public.camera_detections cd WHERE cd.organization_id=c.organization_id))
  ) INTO r;
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION public.vision_record_usage(p_camera uuid, p_frames integer, p_first integer, p_full integer, p_held integer, p_failed integer, p_cost numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c record;
BEGIN
  SELECT cam.organization_id, cam.site_id, coalesce(s.timezone,'Asia/Kolkata') AS tz INTO c
    FROM public.cameras cam JOIN public.sites s ON s.id=cam.site_id WHERE cam.id=p_camera;
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO public.camera_daily_usage(camera_id, usage_day, organization_id, site_id, frames_received, first_looks, full_checks, held_frames, failed_checks, ai_cost)
  VALUES (p_camera, (now() AT TIME ZONE c.tz)::date, c.organization_id, c.site_id, p_frames, p_first, p_full, p_held, p_failed, coalesce(p_cost,0))
  ON CONFLICT (camera_id, usage_day) DO UPDATE SET
    frames_received = camera_daily_usage.frames_received + excluded.frames_received,
    first_looks = camera_daily_usage.first_looks + excluded.first_looks,
    full_checks = camera_daily_usage.full_checks + excluded.full_checks,
    held_frames = camera_daily_usage.held_frames + excluded.held_frames,
    failed_checks = camera_daily_usage.failed_checks + excluded.failed_checks,
    ai_cost = camera_daily_usage.ai_cost + excluded.ai_cost,
    updated_at = now();
END $$;

REVOKE ALL ON FUNCTION public.vision_usage_today(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.vision_record_usage(uuid, integer, integer, integer, integer, integer, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vision_usage_today(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.vision_record_usage(uuid, integer, integer, integer, integer, integer, numeric) TO service_role;

CREATE OR REPLACE FUNCTION public.vision_refresh_camera_health()
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
 UPDATE public.cameras SET status=CASE
  WHEN last_frame_at IS NULL OR last_frame_at<now()-interval '10 minutes' THEN 'offline'
  WHEN last_frame_at<now()-make_interval(secs=>greatest(75,sampling_interval_sec*3)) THEN 'delayed'
  ELSE 'online' END
 WHERE demo_image IS NULL AND source_type='rtsp_agent' AND status IS DISTINCT FROM CASE
  WHEN last_frame_at IS NULL OR last_frame_at<now()-interval '10 minutes' THEN 'offline'
  WHEN last_frame_at<now()-make_interval(secs=>greatest(75,sampling_interval_sec*3)) THEN 'delayed'
  ELSE 'online' END;
 RETURN jsonb_build_object('online',(SELECT count(*) FROM public.cameras WHERE demo_image IS NULL AND source_type='rtsp_agent' AND status='online'),'delayed',(SELECT count(*) FROM public.cameras WHERE demo_image IS NULL AND source_type='rtsp_agent' AND status='delayed'),'offline',(SELECT count(*) FROM public.cameras WHERE demo_image IS NULL AND source_type='rtsp_agent' AND status='offline'));
END $function$;