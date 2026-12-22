CREATE OR REPLACE FUNCTION public.vision_refresh_camera_health()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 UPDATE public.cameras SET status=CASE
  WHEN last_frame_at IS NULL OR last_frame_at<now()-interval '10 minutes' THEN 'offline'
  WHEN last_frame_at<now()-make_interval(secs=>greatest(75,sampling_interval_sec*3)) THEN 'delayed'
  ELSE 'online' END
 WHERE demo_image IS NULL AND (source_type='rtsp_agent' OR last_frame_at IS NOT NULL) AND status IS DISTINCT FROM CASE
  WHEN last_frame_at IS NULL OR last_frame_at<now()-interval '10 minutes' THEN 'offline'
  WHEN last_frame_at<now()-make_interval(secs=>greatest(75,sampling_interval_sec*3)) THEN 'delayed'
  ELSE 'online' END;
 RETURN (SELECT jsonb_build_object(
   'online',count(*) FILTER (WHERE status='online'),
   'delayed',count(*) FILTER (WHERE status='delayed'),
   'offline',count(*) FILTER (WHERE status='offline'))
  FROM public.cameras
  WHERE demo_image IS NULL AND (source_type='rtsp_agent' OR last_frame_at IS NOT NULL));
END $function$;