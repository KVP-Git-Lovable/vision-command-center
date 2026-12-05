UPDATE public.incidents SET reviewed_at=detected_at+interval '4 minutes' WHERE status<>'unreviewed' AND reviewed_at IS NULL;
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
 FOR r IN SELECT * FROM public.sites WHERE organization_id=demo LOOP INSERT INTO public.sites(organization_id,name,address,timezone) VALUES(org,r.name,r.address,r.timezone) RETURNING id INTO nid; m:=m||jsonb_build_object(r.id::text,nid); END LOOP;
 FOR r IN SELECT * FROM public.cameras WHERE organization_id=demo LOOP INSERT INTO public.cameras(organization_id,site_id,name,brand,source_type,status,sampling_interval_sec,zone_notes,demo_image,last_frame_at) VALUES(org,(m->>r.site_id::text)::uuid,r.name,r.brand,r.source_type,r.status,r.sampling_interval_sec,r.zone_notes,r.demo_image,r.last_frame_at) RETURNING id INTO nid; m:=m||jsonb_build_object(r.id::text,nid); END LOOP;
 FOR r IN SELECT * FROM public.detections WHERE organization_id=demo LOOP INSERT INTO public.detections(organization_id,name,goal,primitive,zone,schedule,minimum_duration_sec,count_threshold,impact,mode,confidence_alert,confidence_log,temporal_confirmation,is_active,exclusions,description) VALUES(org,r.name,r.goal,r.primitive,r.zone,r.schedule,r.minimum_duration_sec,r.count_threshold,r.impact,r.mode,r.confidence_alert,r.confidence_log,r.temporal_confirmation,r.is_active,r.exclusions,r.description) RETURNING id INTO nid; m:=m||jsonb_build_object(r.id::text,nid); END LOOP;
 INSERT INTO public.camera_detections(camera_id,detection_id,organization_id) SELECT (m->>camera_id::text)::uuid,(m->>detection_id::text)::uuid,org FROM public.camera_detections WHERE organization_id=demo;
 INSERT INTO public.incidents(organization_id,site_id,camera_id,detection_id,severity,status,people_count,confidence,reasoning,summary,recommended_action,demo_image,risk_score,detected_at,reviewed_at) SELECT org,(m->>site_id::text)::uuid,(m->>camera_id::text)::uuid,(m->>detection_id::text)::uuid,severity,status,people_count,confidence,reasoning,summary,recommended_action,demo_image,risk_score,detected_at,reviewed_at FROM public.incidents WHERE organization_id=demo;
 INSERT INTO public.audit_log(organization_id,user_id,action) VALUES(org,auth.uid(),'workspace_created');
 RETURN org;
END $$;
CREATE FUNCTION public.vision_review_incident(_incident uuid,_action text,_reason text,_notes text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record;
BEGIN
 SELECT organization_id,site_id INTO r FROM public.incidents WHERE id=_incident;
 IF r IS NULL OR NOT public.vision_site_access(r.organization_id,r.site_id) THEN RAISE EXCEPTION 'You cannot review this incident'; END IF;
 IF _action NOT IN('verified','false_positive','escalated','resolved') THEN RAISE EXCEPTION 'Unknown review action'; END IF;
 IF _action='false_positive' AND coalesce(_reason,'') NOT IN('lighting_glare','normal_activity','wrong_zone','misclassified') THEN RAISE EXCEPTION 'Choose a false-positive reason'; END IF;
 UPDATE public.incidents SET status=_action,reviewed_at=coalesce(reviewed_at,now()) WHERE id=_incident;
 INSERT INTO public.incident_reviews(organization_id,incident_id,reviewer_id,action,fp_reason,notes) VALUES(r.organization_id,_incident,auth.uid(),_action,CASE WHEN _action='false_positive' THEN _reason END,left(coalesce(_notes,''),2000));
 INSERT INTO public.audit_log(organization_id,user_id,entity_id,action,detail) VALUES(r.organization_id,auth.uid(),_incident,'incident_'||_action,jsonb_build_object('reason',_reason));
END $$;
REVOKE ALL ON FUNCTION public.vision_review_incident(uuid,text,text,text) FROM public,anon; GRANT EXECUTE ON FUNCTION public.vision_review_incident(uuid,text,text,text) TO authenticated;