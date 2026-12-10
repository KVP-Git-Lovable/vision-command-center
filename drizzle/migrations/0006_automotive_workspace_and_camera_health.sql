CREATE OR REPLACE FUNCTION public.vision_create_workspace(workspace_name text,industry_name text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE org uuid; demo uuid:='10000000-0000-4000-8000-000000000001'; m jsonb:='{}'; r record; nid uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
 IF EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid()) THEN RAISE EXCEPTION 'Workspace already exists'; END IF;
 IF length(trim(workspace_name))<2 THEN RAISE EXCEPTION 'Workspace name required'; END IF;
 INSERT INTO public.organizations(name,industry) VALUES(trim(workspace_name),industry_name) RETURNING id INTO org;
 INSERT INTO public.user_roles(user_id,organization_id,role) VALUES(auth.uid(),org,'admin');
 INSERT INTO public.priority_profiles(organization_id) VALUES(org);
 INSERT INTO public.alert_policies(organization_id) VALUES(org);
 IF lower(industry_name)='automotive' THEN
  INSERT INTO public.detections(organization_id,name,goal,primitive,zone,description,exclusions,impact,mode)
  SELECT org,t->>'name',t->>'goal',t->>'primitive',coalesce(t->>'zone',''),coalesce(t->>'description',''),coalesce(t->>'exclusions',''),coalesce((t->>'impact')::numeric,4),'shadow'
  FROM public.industry_packs p CROSS JOIN LATERAL jsonb_array_elements(p.templates) t WHERE p.id='automotive';
  INSERT INTO public.audit_log(organization_id,user_id,action) VALUES(org,auth.uid(),'automotive_workspace_created');
  RETURN org;
 END IF;
 FOR r IN SELECT * FROM public.sites WHERE organization_id=demo LOOP INSERT INTO public.sites(organization_id,name,address,timezone) VALUES(org,r.name,r.address,r.timezone) RETURNING id INTO nid; m:=m||jsonb_build_object(r.id::text,nid); END LOOP;
 FOR r IN SELECT * FROM public.cameras WHERE organization_id=demo LOOP INSERT INTO public.cameras(organization_id,site_id,name,brand,source_type,status,sampling_interval_sec,zone_notes,demo_image,last_frame_at) VALUES(org,(m->>r.site_id::text)::uuid,r.name,r.brand,r.source_type,r.status,r.sampling_interval_sec,r.zone_notes,r.demo_image,r.last_frame_at) RETURNING id INTO nid; m:=m||jsonb_build_object(r.id::text,nid); END LOOP;
 FOR r IN SELECT * FROM public.detections WHERE organization_id=demo LOOP INSERT INTO public.detections(organization_id,name,goal,primitive,zone,schedule,minimum_duration_sec,count_threshold,impact,mode,confidence_alert,confidence_log,temporal_confirmation,is_active,exclusions,description) VALUES(org,r.name,r.goal,r.primitive,r.zone,r.schedule,r.minimum_duration_sec,r.count_threshold,r.impact,r.mode,r.confidence_alert,r.confidence_log,r.temporal_confirmation,r.is_active,r.exclusions,r.description) RETURNING id INTO nid; m:=m||jsonb_build_object(r.id::text,nid); END LOOP;
 INSERT INTO public.camera_detections(camera_id,detection_id,organization_id) SELECT (m->>camera_id::text)::uuid,(m->>detection_id::text)::uuid,org FROM public.camera_detections WHERE organization_id=demo;
 INSERT INTO public.incidents(organization_id,site_id,camera_id,detection_id,severity,status,people_count,confidence,reasoning,summary,recommended_action,demo_image,risk_score,detected_at,reviewed_at) SELECT org,(m->>site_id::text)::uuid,(m->>camera_id::text)::uuid,(m->>detection_id::text)::uuid,severity,status,people_count,confidence,reasoning,summary,recommended_action,demo_image,risk_score,detected_at,reviewed_at FROM public.incidents WHERE organization_id=demo;
 INSERT INTO public.audit_log(organization_id,user_id,action) VALUES(org,auth.uid(),'workspace_created');
 RETURN org;
END $$;
REVOKE ALL ON FUNCTION public.vision_create_workspace(text,text) FROM public,anon; GRANT EXECUTE ON FUNCTION public.vision_create_workspace(text,text) TO authenticated;
CREATE FUNCTION public.vision_refresh_camera_health() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 UPDATE public.cameras SET status=CASE
  WHEN last_frame_at IS NULL OR last_frame_at<now()-interval '10 minutes' THEN 'offline'
  WHEN last_frame_at<now()-make_interval(secs=>greatest(30,sampling_interval_sec*3)) THEN 'delayed'
  ELSE 'online' END
 WHERE demo_image IS NULL AND source_type='rtsp_agent' AND status IS DISTINCT FROM CASE
  WHEN last_frame_at IS NULL OR last_frame_at<now()-interval '10 minutes' THEN 'offline'
  WHEN last_frame_at<now()-make_interval(secs=>greatest(30,sampling_interval_sec*3)) THEN 'delayed'
  ELSE 'online' END;
 RETURN jsonb_build_object('online',(SELECT count(*) FROM public.cameras WHERE demo_image IS NULL AND source_type='rtsp_agent' AND status='online'),'delayed',(SELECT count(*) FROM public.cameras WHERE demo_image IS NULL AND source_type='rtsp_agent' AND status='delayed'),'offline',(SELECT count(*) FROM public.cameras WHERE demo_image IS NULL AND source_type='rtsp_agent' AND status='offline'));
END $$;
REVOKE ALL ON FUNCTION public.vision_refresh_camera_health() FROM public,anon,authenticated; GRANT EXECUTE ON FUNCTION public.vision_refresh_camera_health() TO service_role;
CREATE FUNCTION public.vision_escalate_all_due() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE r record; n integer:=0; BEGIN
 FOR r IN SELECT i.id,i.organization_id FROM public.incidents i JOIN public.detections d ON d.id=i.detection_id JOIN public.priority_profiles pp ON pp.organization_id=i.organization_id WHERE i.status='unreviewed' AND i.demo_image IS NULL AND i.detected_at<now()-make_interval(secs=>greatest(60,coalesce((SELECT min(ap.escalate_after_min) FROM public.alert_policies ap WHERE ap.organization_id=i.organization_id AND (ap.site_id IS NULL OR ap.site_id=i.site_id)),5)*60/greatest(1,coalesce((pp.goals->>d.goal)::integer,1)))) LOOP
  UPDATE public.incidents SET status='escalated' WHERE id=r.id AND status='unreviewed';
  IF FOUND THEN INSERT INTO public.audit_log(organization_id,user_id,entity_id,action) VALUES(r.organization_id,NULL,r.id,'priority_escalation'); n:=n+1; END IF;
 END LOOP; RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.vision_escalate_all_due() FROM public,anon,authenticated; GRANT EXECUTE ON FUNCTION public.vision_escalate_all_due() TO service_role;