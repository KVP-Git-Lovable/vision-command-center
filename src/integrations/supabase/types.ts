export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      alert_policies: {
        Row: {
          channel: string
          enabled: boolean
          escalate_after_min: number
          id: string
          name: string
          organization_id: string
          quiet_hours: string
          recipients: string[]
          sender: string
          severity: string
          site_id: string | null
        }
        ComputedFields: never
        Insert: {
          channel?: string
          enabled?: boolean
          escalate_after_min?: number
          id?: string
          name?: string
          organization_id: string
          quiet_hours?: string
          recipients?: string[]
          sender?: string
          severity?: string
          site_id?: string | null
        }
        Update: {
          channel?: string
          enabled?: boolean
          escalate_after_min?: number
          id?: string
          name?: string
          organization_id?: string
          quiet_hours?: string
          recipients?: string[]
          sender?: string
          severity?: string
          site_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "alert_policies_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alert_policies_site_id_organization_id_fkey"
            columns: ["site_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          created_at: string
          detail: NonNullable<Json>
          entity_id: string | null
          id: string
          organization_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          detail?: NonNullable<Json>
          entity_id?: string | null
          id?: string
          organization_id: string
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          detail?: NonNullable<Json>
          entity_id?: string | null
          id?: string
          organization_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      camera_daily_usage: {
        Row: {
          ai_cost: number
          camera_id: string
          failed_checks: number
          first_looks: number
          frames_received: number
          full_checks: number
          held_frames: number
          organization_id: string
          site_id: string
          updated_at: string
          usage_day: string
        }
        ComputedFields: never
        Insert: {
          ai_cost?: number
          camera_id: string
          failed_checks?: number
          first_looks?: number
          frames_received?: number
          full_checks?: number
          held_frames?: number
          organization_id: string
          site_id: string
          updated_at?: string
          usage_day: string
        }
        Update: {
          ai_cost?: number
          camera_id?: string
          failed_checks?: number
          first_looks?: number
          frames_received?: number
          full_checks?: number
          held_frames?: number
          organization_id?: string
          site_id?: string
          updated_at?: string
          usage_day?: string
        }
        Relationships: [
          {
            foreignKeyName: "camera_daily_usage_camera_id_fkey"
            columns: ["camera_id"]
            isOneToOne: false
            referencedRelation: "cameras"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "camera_daily_usage_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "camera_daily_usage_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      camera_detections: {
        Row: {
          camera_id: string
          detection_id: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          camera_id: string
          detection_id: string
          organization_id: string
        }
        Update: {
          camera_id?: string
          detection_id?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "camera_detections_camera_id_organization_id_fkey"
            columns: ["camera_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "cameras"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "camera_detections_detection_id_organization_id_fkey"
            columns: ["detection_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "detections"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "camera_detections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      cameras: {
        Row: {
          baseline_path: string | null
          brand: string
          daily_check_limit: number
          demo_image: string | null
          gateway_id: string | null
          id: string
          last_frame_at: string | null
          last_snapshot_path: string | null
          monitoring_end: string
          monitoring_start: string
          name: string
          organization_id: string
          sampling_interval_sec: number
          site_id: string
          source_type: string
          status: string
          zone_notes: string
        }
        ComputedFields: never
        Insert: {
          baseline_path?: string | null
          brand?: string
          daily_check_limit?: number
          demo_image?: string | null
          gateway_id?: string | null
          id?: string
          last_frame_at?: string | null
          last_snapshot_path?: string | null
          monitoring_end?: string
          monitoring_start?: string
          name: string
          organization_id: string
          sampling_interval_sec?: number
          site_id: string
          source_type?: string
          status?: string
          zone_notes?: string
        }
        Update: {
          baseline_path?: string | null
          brand?: string
          daily_check_limit?: number
          demo_image?: string | null
          gateway_id?: string | null
          id?: string
          last_frame_at?: string | null
          last_snapshot_path?: string | null
          monitoring_end?: string
          monitoring_start?: string
          name?: string
          organization_id?: string
          sampling_interval_sec?: number
          site_id?: string
          source_type?: string
          status?: string
          zone_notes?: string
        }
        Relationships: [
          {
            foreignKeyName: "cameras_gateway_id_organization_id_fkey"
            columns: ["gateway_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "edge_gateways"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "cameras_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cameras_site_id_organization_id_fkey"
            columns: ["site_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      detection_primitives: {
        Row: {
          description: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          description: string
          id: string
          name: string
        }
        Update: {
          description?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      detections: {
        Row: {
          confidence_alert: number
          confidence_log: number
          count_threshold: number
          created_at: string
          description: string
          exclusions: string
          goal: string
          id: string
          impact: number
          is_active: boolean
          minimum_duration_sec: number
          mode: string
          name: string
          organization_id: string
          primitive: string
          schedule: string
          temporal_confirmation: boolean
          version: number
          zone: string
        }
        ComputedFields: never
        Insert: {
          confidence_alert?: number
          confidence_log?: number
          count_threshold?: number
          created_at?: string
          description?: string
          exclusions?: string
          goal?: string
          id?: string
          impact?: number
          is_active?: boolean
          minimum_duration_sec?: number
          mode?: string
          name: string
          organization_id: string
          primitive?: string
          schedule?: string
          temporal_confirmation?: boolean
          version?: number
          zone?: string
        }
        Update: {
          confidence_alert?: number
          confidence_log?: number
          count_threshold?: number
          created_at?: string
          description?: string
          exclusions?: string
          goal?: string
          id?: string
          impact?: number
          is_active?: boolean
          minimum_duration_sec?: number
          mode?: string
          name?: string
          organization_id?: string
          primitive?: string
          schedule?: string
          temporal_confirmation?: boolean
          version?: number
          zone?: string
        }
        Relationships: [
          {
            foreignKeyName: "detections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      edge_gateways: {
        Row: {
          id: string
          ingest_secret_hash: string
          key_scope: string
          last_rejection_reason: string | null
          last_seen_at: string | null
          name: string
          organization_id: string
          revoked: boolean
          site_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          ingest_secret_hash: string
          key_scope?: string
          last_rejection_reason?: string | null
          last_seen_at?: string | null
          name: string
          organization_id: string
          revoked?: boolean
          site_id: string
        }
        Update: {
          id?: string
          ingest_secret_hash?: string
          key_scope?: string
          last_rejection_reason?: string | null
          last_seen_at?: string | null
          name?: string
          organization_id?: string
          revoked?: boolean
          site_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "edge_gateways_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "edge_gateways_site_id_organization_id_fkey"
            columns: ["site_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      frame_checks: {
        Row: {
          camera_id: string
          checked_at: string
          cost_estimate: number | null
          disposition: string
          id: string
          latency_ms: number
          model: string
          organization_id: string
          raw_json: NonNullable<Json>
          site_id: string
          stage: string
        }
        ComputedFields: never
        Insert: {
          camera_id: string
          checked_at?: string
          cost_estimate?: number | null
          disposition?: string
          id?: string
          latency_ms?: number
          model: string
          organization_id: string
          raw_json?: NonNullable<Json>
          site_id: string
          stage?: string
        }
        Update: {
          camera_id?: string
          checked_at?: string
          cost_estimate?: number | null
          disposition?: string
          id?: string
          latency_ms?: number
          model?: string
          organization_id?: string
          raw_json?: NonNullable<Json>
          site_id?: string
          stage?: string
        }
        Relationships: [
          {
            foreignKeyName: "frame_checks_camera_id_organization_id_site_id_fkey"
            columns: ["camera_id", "organization_id", "site_id"]
            isOneToOne: false
            referencedRelation: "cameras"
            referencedColumns: ["id", "organization_id", "site_id"]
          },
          {
            foreignKeyName: "frame_checks_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      golden_frames: {
        Row: {
          camera_id: string
          detection_id: string
          id: string
          image_path: string
          label: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          camera_id: string
          detection_id: string
          id?: string
          image_path: string
          label: string
          organization_id: string
        }
        Update: {
          camera_id?: string
          detection_id?: string
          id?: string
          image_path?: string
          label?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golden_frames_camera_id_organization_id_fkey"
            columns: ["camera_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "cameras"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "golden_frames_detection_id_organization_id_fkey"
            columns: ["detection_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "detections"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "golden_frames_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      incident_reviews: {
        Row: {
          action: string
          created_at: string
          fp_reason: string | null
          id: string
          incident_id: string
          notes: string
          organization_id: string
          reviewer_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          fp_reason?: string | null
          id?: string
          incident_id: string
          notes?: string
          organization_id: string
          reviewer_id: string
        }
        Update: {
          action?: string
          created_at?: string
          fp_reason?: string | null
          id?: string
          incident_id?: string
          notes?: string
          organization_id?: string
          reviewer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "incident_reviews_incident_id_fkey"
            columns: ["incident_id"]
            isOneToOne: false
            referencedRelation: "incidents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incident_reviews_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      incidents: {
        Row: {
          camera_id: string
          confidence: number
          demo_image: string | null
          detected_at: string
          detection_id: string | null
          id: string
          organization_id: string
          people_count: number
          raw_json: NonNullable<Json>
          reasoning: string
          recommended_action: string
          reviewed_at: string | null
          risk_score: number
          severity: string
          site_id: string
          snapshot_path: string | null
          status: string
          summary: string
        }
        ComputedFields: never
        Insert: {
          camera_id: string
          confidence?: number
          demo_image?: string | null
          detected_at?: string
          detection_id?: string | null
          id?: string
          organization_id: string
          people_count?: number
          raw_json?: NonNullable<Json>
          reasoning?: string
          recommended_action?: string
          reviewed_at?: string | null
          risk_score?: number
          severity: string
          site_id: string
          snapshot_path?: string | null
          status?: string
          summary: string
        }
        Update: {
          camera_id?: string
          confidence?: number
          demo_image?: string | null
          detected_at?: string
          detection_id?: string | null
          id?: string
          organization_id?: string
          people_count?: number
          raw_json?: NonNullable<Json>
          reasoning?: string
          recommended_action?: string
          reviewed_at?: string | null
          risk_score?: number
          severity?: string
          site_id?: string
          snapshot_path?: string | null
          status?: string
          summary?: string
        }
        Relationships: [
          {
            foreignKeyName: "incidents_camera_id_organization_id_site_id_fkey"
            columns: ["camera_id", "organization_id", "site_id"]
            isOneToOne: false
            referencedRelation: "cameras"
            referencedColumns: ["id", "organization_id", "site_id"]
          },
          {
            foreignKeyName: "incidents_detection_id_organization_id_fkey"
            columns: ["detection_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "detections"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "incidents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      industry_packs: {
        Row: {
          goals: NonNullable<Json>
          id: string
          name: string
          templates: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          goals: NonNullable<Json>
          id: string
          name: string
          templates: NonNullable<Json>
        }
        Update: {
          goals?: NonNullable<Json>
          id?: string
          name?: string
          templates?: NonNullable<Json>
        }
        Relationships: []
      }
      organizations: {
        Row: {
          created_at: string
          daily_ai_budget: number
          id: string
          industry: string
          is_demo: boolean
          name: string
          retention_days: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          daily_ai_budget?: number
          id?: string
          industry?: string
          is_demo?: boolean
          name: string
          retention_days?: number
        }
        Update: {
          created_at?: string
          daily_ai_budget?: number
          id?: string
          industry?: string
          is_demo?: boolean
          name?: string
          retention_days?: number
        }
        Relationships: []
      }
      priority_profiles: {
        Row: {
          goals: NonNullable<Json>
          id: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          goals?: NonNullable<Json>
          id?: string
          organization_id: string
        }
        Update: {
          goals?: NonNullable<Json>
          id?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "priority_profiles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string
          id: string
          preferences: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string
          id: string
          preferences?: NonNullable<Json>
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string
          id?: string
          preferences?: NonNullable<Json>
        }
        Relationships: []
      }
      sites: {
        Row: {
          address: string
          id: string
          name: string
          organization_id: string
          status: string
          timezone: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          id?: string
          name: string
          organization_id: string
          status?: string
          timezone?: string
        }
        Update: {
          address?: string
          id?: string
          name?: string
          organization_id?: string
          status?: string
          timezone?: string
        }
        Relationships: [
          {
            foreignKeyName: "sites_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          organization_id: string
          role: Database["public"]["Enums"]["app_role"]
          site_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          organization_id: string
          role: Database["public"]["Enums"]["app_role"]
          site_id?: string | null
          user_id: string
        }
        Update: {
          id?: string
          organization_id?: string
          role?: Database["public"]["Enums"]["app_role"]
          site_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_site_fk"
            columns: ["site_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "user_roles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      vision_can_manage: {
        Args: { org: string; safety?: boolean }
        Returns: boolean
      }
      vision_create_workspace: {
        Args: { industry_name: string; workspace_name: string }
        Returns: string
      }
      vision_escalate_all_due: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      vision_escalate_due: { Args: { _org: string }; Returns: number }
      vision_orgs: { Args: Record<PropertyKey, never>; Returns: string[] }
      vision_record_usage: {
        Args: {
          p_camera: string
          p_cost: number
          p_failed: number
          p_first: number
          p_frames: number
          p_full: number
          p_held: number
        }
        Returns: undefined
      }
      vision_refresh_camera_health: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      vision_review_incident: {
        Args: {
          _action: string
          _incident: string
          _notes: string
          _reason: string
        }
        Returns: undefined
      }
      vision_site_access: {
        Args: { org: string; site: string }
        Returns: boolean
      }
      vision_usage_today: { Args: { p_camera: string }; Returns: Json }
    }
    Enums: {
      app_role: "admin" | "safety_lead" | "operator" | "site_manager" | "viewer"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "safety_lead", "operator", "site_manager", "viewer"],
    },
  },
} as const
