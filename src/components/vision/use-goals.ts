import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { toast } from "sonner";
import { useVisionAuth } from "./auth";

/** Saves a change to the workspace's goals, starting from what is stored now, not from the page. */
export function useGoalsUpdate() {
  const auth = useVisionAuth(),
    qc = useQueryClient(),
    [saving, setSaving] = useState(false);
  async function update(
    change: (goals: Json | undefined) => { [key: string]: Json | undefined } | null,
  ) {
    setSaving(true);
    try {
      const { data, error } = await supabase
        .from("priority_profiles")
        .select("goals")
        .eq("organization_id", auth.org)
        .maybeSingle();
      if (error) throw new Error(error.message);
      const goals = change(data?.goals);
      if (!goals) return false;
      const saved = await supabase
        .from("priority_profiles")
        .upsert({ organization_id: auth.org, goals }, { onConflict: "organization_id" });
      if (saved.error) throw new Error(saved.error.message);
      await qc.invalidateQueries({ queryKey: ["vision", auth.org] });
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
      return false;
    } finally {
      setSaving(false);
    }
  }
  return { update, saving };
}
