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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      countries: {
        Row: {
          created_at: string
          id: string
          iso_code: string
          name_en: string
          name_es: string
          region: string
          slug_en: string
          slug_es: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          iso_code: string
          name_en: string
          name_es: string
          region: string
          slug_en: string
          slug_es: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          iso_code?: string
          name_en?: string
          name_es?: string
          region?: string
          slug_en?: string
          slug_es?: string
          updated_at?: string
        }
        Relationships: []
      }
      profile_desks: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          desk: Database["public"]["Enums"]["editorial_desk"]
          ends_at: string | null
          id: string
          profile_id: string
          starts_at: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          desk: Database["public"]["Enums"]["editorial_desk"]
          ends_at?: string | null
          id?: string
          profile_id: string
          starts_at?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          desk?: Database["public"]["Enums"]["editorial_desk"]
          ends_at?: string | null
          id?: string
          profile_id?: string
          starts_at?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profile_desks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profile_desks_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profile_desks_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          active: boolean
          created_at: string
          full_name: string | null
          id: string
          role: Database["public"]["Enums"]["user_role"] | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          created_at?: string
          full_name?: string | null
          id: string
          role?: Database["public"]["Enums"]["user_role"] | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          full_name?: string | null
          id?: string
          role?: Database["public"]["Enums"]["user_role"] | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      ensure_my_profile: {
        Args: { p_full_name?: string }
        Returns: {
          active: boolean
          created_at: string
          full_name: string | null
          id: string
          role: Database["public"]["Enums"]["user_role"] | null
          updated_at: string
          updated_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "profiles"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      has_active_role: {
        Args: {
          _roles: Database["public"]["Enums"]["user_role"][]
          _uid: string
        }
        Returns: boolean
      }
      is_admin: { Args: { _uid: string }; Returns: boolean }
      is_http_url: { Args: { p: string }; Returns: boolean }
      is_privileged_context: { Args: never; Returns: boolean }
      is_safe_html: { Args: { p: string }; Returns: boolean }
      is_valid_bcp47: { Args: { p: string }; Returns: boolean }
      is_valid_hostname: { Args: { p: string }; Returns: boolean }
      normalize_hostname: { Args: { p: string }; Returns: string }
      normalize_url: { Args: { p: string }; Returns: string }
      sanitize_html: { Args: { p: string }; Returns: string }
    }
    Enums: {
      article_format:
        | "brief"
        | "news"
        | "analysis"
        | "interview"
        | "profile"
        | "release"
      article_language: "en" | "es"
      article_nature: "editorial" | "partner"
      article_state:
        | "draft"
        | "pending_verification"
        | "in_review"
        | "pending_translation"
        | "scheduled"
        | "published"
        | "corrected"
        | "retired"
      company_fact_storage: "core_column" | "dynamic"
      company_fact_value_type:
        | "text"
        | "integer"
        | "numeric"
        | "boolean"
        | "date"
        | "url"
        | "country"
        | "company"
        | "json"
      company_status: "active" | "suspended" | "closed" | "acquired"
      domain_status: "unverified" | "verified" | "rejected"
      domain_type: "corporate" | "market" | "legacy" | "other"
      editorial_desk:
        | "direction"
        | "global_monitoring"
        | "latam"
        | "asia_pacific"
        | "legal_compliance"
      editorial_risk: "routine" | "enhanced"
      evidence_policy:
        | "official_company"
        | "authoritative_external"
        | "official_or_authoritative"
      figure_basis: "audited" | "company_reported" | "editorially_estimated"
      market_status: "operating" | "announced" | "pre_launch" | "withdrawn"
      partner_type:
        | "sponsored_article"
        | "sponsored_interview"
        | "press_release_distribution"
        | "company_profile"
        | "event_coverage"
      person_type:
        | "executive"
        | "founder"
        | "field_leader"
        | "distributor"
        | "specialist"
        | "other"
      response_status: "requested" | "received" | "declined" | "no_response"
      signal_priority: "routine" | "elevated" | "immediate"
      signal_status: "new" | "triaged" | "discarded" | "converted"
      source_role:
        | "primary"
        | "attribution"
        | "supporting"
        | "document"
        | "statement"
        | "data"
        | "background"
      source_tier: "tier_a" | "tier_b" | "tier_c" | "tier_d" | "tier_e"
      source_type:
        | "official_site"
        | "newsroom"
        | "regulator"
        | "court"
        | "financial_report"
        | "securities_filing"
        | "business_registry"
        | "trademark_registry"
        | "association"
        | "self_regulatory"
        | "media"
        | "press_release_service"
        | "direct_interview"
        | "company_statement"
        | "app_store"
        | "job_board"
        | "social_account"
        | "other"
      source_verification_status: "unverified" | "verified" | "rejected"
      user_role:
        | "admin"
        | "editor"
        | "author"
        | "reviewer"
        | "translator"
        | "commercial"
      watch_cadence: "daily" | "weekly" | "monthly" | "quarterly" | "ad_hoc"
      watch_check_result: "findings" | "no_findings" | "error"
      watch_kind:
        | "company_newsroom"
        | "investor_relations"
        | "securities_filing"
        | "regulator"
        | "court_docket"
        | "business_registry"
        | "trademark_registry"
        | "association_report"
        | "self_regulatory_body"
        | "app_store_listing"
        | "job_board"
        | "market_selector_page"
        | "social_account"
        | "compensation_plan_page"
        | "event_calendar"
        | "media_outlet"
        | "other"
      watch_status: "active" | "paused" | "retired"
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
      article_format: [
        "brief",
        "news",
        "analysis",
        "interview",
        "profile",
        "release",
      ],
      article_language: ["en", "es"],
      article_nature: ["editorial", "partner"],
      article_state: [
        "draft",
        "pending_verification",
        "in_review",
        "pending_translation",
        "scheduled",
        "published",
        "corrected",
        "retired",
      ],
      company_fact_storage: ["core_column", "dynamic"],
      company_fact_value_type: [
        "text",
        "integer",
        "numeric",
        "boolean",
        "date",
        "url",
        "country",
        "company",
        "json",
      ],
      company_status: ["active", "suspended", "closed", "acquired"],
      domain_status: ["unverified", "verified", "rejected"],
      domain_type: ["corporate", "market", "legacy", "other"],
      editorial_desk: [
        "direction",
        "global_monitoring",
        "latam",
        "asia_pacific",
        "legal_compliance",
      ],
      editorial_risk: ["routine", "enhanced"],
      evidence_policy: [
        "official_company",
        "authoritative_external",
        "official_or_authoritative",
      ],
      figure_basis: ["audited", "company_reported", "editorially_estimated"],
      market_status: ["operating", "announced", "pre_launch", "withdrawn"],
      partner_type: [
        "sponsored_article",
        "sponsored_interview",
        "press_release_distribution",
        "company_profile",
        "event_coverage",
      ],
      person_type: [
        "executive",
        "founder",
        "field_leader",
        "distributor",
        "specialist",
        "other",
      ],
      response_status: ["requested", "received", "declined", "no_response"],
      signal_priority: ["routine", "elevated", "immediate"],
      signal_status: ["new", "triaged", "discarded", "converted"],
      source_role: [
        "primary",
        "attribution",
        "supporting",
        "document",
        "statement",
        "data",
        "background",
      ],
      source_tier: ["tier_a", "tier_b", "tier_c", "tier_d", "tier_e"],
      source_type: [
        "official_site",
        "newsroom",
        "regulator",
        "court",
        "financial_report",
        "securities_filing",
        "business_registry",
        "trademark_registry",
        "association",
        "self_regulatory",
        "media",
        "press_release_service",
        "direct_interview",
        "company_statement",
        "app_store",
        "job_board",
        "social_account",
        "other",
      ],
      source_verification_status: ["unverified", "verified", "rejected"],
      user_role: [
        "admin",
        "editor",
        "author",
        "reviewer",
        "translator",
        "commercial",
      ],
      watch_cadence: ["daily", "weekly", "monthly", "quarterly", "ad_hoc"],
      watch_check_result: ["findings", "no_findings", "error"],
      watch_kind: [
        "company_newsroom",
        "investor_relations",
        "securities_filing",
        "regulator",
        "court_docket",
        "business_registry",
        "trademark_registry",
        "association_report",
        "self_regulatory_body",
        "app_store_listing",
        "job_board",
        "market_selector_page",
        "social_account",
        "compensation_plan_page",
        "event_calendar",
        "media_outlet",
        "other",
      ],
      watch_status: ["active", "paused", "retired"],
    },
  },
} as const
