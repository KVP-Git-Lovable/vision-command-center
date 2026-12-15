ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'viewer';

CREATE OR REPLACE FUNCTION public.vision_review_incident(_incident uuid, _action text, _reason text, _notes text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r record;
BEGIN
 SELECT organization_id,site_id INTO r FROM public.incidents WHERE id=_incident;
 IF r IS NOT NULL
    AND EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND organization_id=r.organization_id AND role::text='viewer')
    AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND organization_id=r.organization_id AND role::text<>'viewer')
 THEN RAISE EXCEPTION 'Viewers cannot review incidents'; END IF;
 IF r IS NULL OR NOT public.vision_site_access(r.organization_id,r.site_id) THEN RAISE EXCEPTION 'You cannot review this incident'; END IF;
 IF _action NOT IN('verified','false_positive','escalated','resolved') THEN RAISE EXCEPTION 'Unknown review action'; END IF;
 IF _action='false_positive' AND coalesce(_reason,'') NOT IN('lighting_glare','normal_activity','wrong_zone','misclassified') THEN RAISE EXCEPTION 'Choose a false-positive reason'; END IF;
 UPDATE public.incidents SET status=_action,reviewed_at=coalesce(reviewed_at,now()) WHERE id=_incident;
 INSERT INTO public.incident_reviews(organization_id,incident_id,reviewer_id,action,fp_reason,notes) VALUES(r.organization_id,_incident,auth.uid(),_action,CASE WHEN _action='false_positive' THEN _reason END,left(coalesce(_notes,''),2000));
 INSERT INTO public.audit_log(organization_id,user_id,entity_id,action,detail) VALUES(r.organization_id,auth.uid(),_incident,'incident_'||_action,jsonb_build_object('reason',_reason));
END $function$;

CREATE OR REPLACE FUNCTION public.vision_create_workspace(workspace_name text, industry_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE org uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
 IF EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid()) THEN RAISE EXCEPTION 'Workspace already exists'; END IF;
 IF length(trim(workspace_name))<2 THEN RAISE EXCEPTION 'Workspace name required'; END IF;
 INSERT INTO public.organizations(name,industry) VALUES(trim(workspace_name),industry_name) RETURNING id INTO org;
 INSERT INTO public.user_roles(user_id,organization_id,role) VALUES(auth.uid(),org,'admin');
 INSERT INTO public.priority_profiles(organization_id) VALUES(org);
 INSERT INTO public.alert_policies(organization_id) VALUES(org);
 RETURN org;
END $function$;