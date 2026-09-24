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
      companies: {
        Row: {
          category: string | null
          created_at: string
          created_by: string | null
          founded_year: number | null
          id: string
          is_public: boolean
          last_reviewed_at: string | null
          last_reviewed_by: string | null
          legal_name: string
          origin_country_id: string | null
          parent_company_id: string | null
          slug: string
          status: Database["public"]["Enums"]["company_status"]
          trade_name: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          category?: string | null
          created_at?: string
          created_by?: string | null
          founded_year?: number | null
          id?: string
          is_public?: boolean
          last_reviewed_at?: string | null
          last_reviewed_by?: string | null
          legal_name: string
          origin_country_id?: string | null
          parent_company_id?: string | null
          slug: string
          status?: Database["public"]["Enums"]["company_status"]
          trade_name?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          category?: string | null
          created_at?: string
          created_by?: string | null
          founded_year?: number | null
          id?: string
          is_public?: boolean
          last_reviewed_at?: string | null
          last_reviewed_by?: string | null
          legal_name?: string
          origin_country_id?: string | null
          parent_company_id?: string | null
          slug?: string
          status?: Database["public"]["Enums"]["company_status"]
          trade_name?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "companies_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "companies_last_reviewed_by_fkey"
            columns: ["last_reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "companies_origin_country_id_fkey"
            columns: ["origin_country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "companies_parent_company_id_fkey"
            columns: ["parent_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "companies_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      company_domains: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          domain_type: Database["public"]["Enums"]["domain_type"]
          evidence_url: string | null
          id: string
          normalized_domain: string
          status: Database["public"]["Enums"]["domain_status"]
          updated_at: string
          updated_by: string | null
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          domain_type: Database["public"]["Enums"]["domain_type"]
          evidence_url?: string | null
          id?: string
          normalized_domain: string
          status?: Database["public"]["Enums"]["domain_status"]
          updated_at?: string
          updated_by?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          domain_type?: Database["public"]["Enums"]["domain_type"]
          evidence_url?: string | null
          id?: string
          normalized_domain?: string
          status?: Database["public"]["Enums"]["domain_status"]
          updated_at?: string
          updated_by?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_domains_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_domains_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_domains_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_domains_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      company_fact_fields: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          display_order: number
          evidence_policy: Database["public"]["Enums"]["evidence_policy"]
          key: string
          label_en: string
          label_es: string
          required_for_publication: boolean
          storage: Database["public"]["Enums"]["company_fact_storage"]
          updated_at: string
          updated_by: string | null
          value_type: Database["public"]["Enums"]["company_fact_value_type"]
        }
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          display_order?: number
          evidence_policy: Database["public"]["Enums"]["evidence_policy"]
          key: string
          label_en: string
          label_es: string
          required_for_publication?: boolean
          storage?: Database["public"]["Enums"]["company_fact_storage"]
          updated_at?: string
          updated_by?: string | null
          value_type: Database["public"]["Enums"]["company_fact_value_type"]
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          display_order?: number
          evidence_policy?: Database["public"]["Enums"]["evidence_policy"]
          key?: string
          label_en?: string
          label_es?: string
          required_for_publication?: boolean
          storage?: Database["public"]["Enums"]["company_fact_storage"]
          updated_at?: string
          updated_by?: string | null
          value_type?: Database["public"]["Enums"]["company_fact_value_type"]
        }
        Relationships: [
          {
            foreignKeyName: "company_fact_fields_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_fact_fields_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      company_fact_sources: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          fact_value_id: string | null
          field_key: string
          id: string
          note: string | null
          source_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          fact_value_id?: string | null
          field_key: string
          id?: string
          note?: string | null
          source_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          fact_value_id?: string | null
          field_key?: string
          id?: string
          note?: string | null
          source_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_fact_sources_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_fact_sources_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_fact_sources_field_key_fkey"
            columns: ["field_key"]
            isOneToOne: false
            referencedRelation: "company_fact_fields"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "company_fact_sources_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_fact_sources_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_fact_sources_value_fk"
            columns: ["fact_value_id", "company_id", "field_key"]
            isOneToOne: false
            referencedRelation: "company_fact_values"
            referencedColumns: ["id", "company_id", "field_key"]
          },
        ]
      }
      company_fact_values: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          field_key: string
          id: string
          is_current: boolean
          updated_at: string
          updated_by: string | null
          valid_from: string | null
          valid_to: string | null
          value_jsonb: Json
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          field_key: string
          id?: string
          is_current?: boolean
          updated_at?: string
          updated_by?: string | null
          valid_from?: string | null
          valid_to?: string | null
          value_jsonb: Json
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          field_key?: string
          id?: string
          is_current?: boolean
          updated_at?: string
          updated_by?: string | null
          valid_from?: string | null
          valid_to?: string | null
          value_jsonb?: Json
        }
        Relationships: [
          {
            foreignKeyName: "company_fact_values_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_fact_values_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_fact_values_field_key_fkey"
            columns: ["field_key"]
            isOneToOne: false
            referencedRelation: "company_fact_fields"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "company_fact_values_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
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
      sources: {
        Row: {
          archive_url: string | null
          company_id: string | null
          created_at: string
          created_by: string | null
          id: string
          internal_notes: string | null
          normalized_hostname: string
          publication_name: string
          published_date: string | null
          retrieved_date: string
          source_language: string
          source_title: string | null
          source_type: Database["public"]["Enums"]["source_type"]
          tier: Database["public"]["Enums"]["source_tier"]
          updated_at: string
          updated_by: string | null
          url: string
          verification_status: Database["public"]["Enums"]["source_verification_status"]
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          archive_url?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          internal_notes?: string | null
          normalized_hostname: string
          publication_name: string
          published_date?: string | null
          retrieved_date?: string
          source_language: string
          source_title?: string | null
          source_type: Database["public"]["Enums"]["source_type"]
          tier: Database["public"]["Enums"]["source_tier"]
          updated_at?: string
          updated_by?: string | null
          url: string
          verification_status?: Database["public"]["Enums"]["source_verification_status"]
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          archive_url?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          internal_notes?: string | null
          normalized_hostname?: string
          publication_name?: string
          published_date?: string | null
          retrieved_date?: string
          source_language?: string
          source_title?: string | null
          source_type?: Database["public"]["Enums"]["source_type"]
          tier?: Database["public"]["Enums"]["source_tier"]
          updated_at?: string
          updated_by?: string | null
          url?: string
          verification_status?: Database["public"]["Enums"]["source_verification_status"]
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sources_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sources_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sources_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sources_verified_by_fkey"
            columns: ["verified_by"]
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
      company_fact_evidenced_value: {
        Args: { p_company_id: string; p_field_key: string }
        Returns: Json
      }
      company_fact_has_evidence: {
        Args: { p_company_id: string; p_field_key: string }
        Returns: boolean
      }
      company_fact_raw_value: {
        Args: { p_company_id: string; p_field_key: string }
        Returns: Json
      }
      company_lineage: {
        Args: { p_company_id: string }
        Returns: {
          company_id: string
          depth: number
        }[]
      }
      company_publication_blockers: {
        Args: { p_company_id: string }
        Returns: string[]
      }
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
      fact_value_matches_type: {
        Args: {
          p_type: Database["public"]["Enums"]["company_fact_value_type"]
          p_value: Json
        }
        Returns: boolean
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
      is_official_hostname: {
        Args: { p_company_id: string; p_hostname: string }
        Returns: boolean
      }
      is_privileged_context: { Args: never; Returns: boolean }
      is_safe_html: { Args: { p: string }; Returns: boolean }
      is_valid_bcp47: { Args: { p: string }; Returns: boolean }
      is_valid_hostname: { Args: { p: string }; Returns: boolean }
      normalize_hostname: { Args: { p: string }; Returns: string }
      normalize_url: { Args: { p: string }; Returns: string }
      review_confirm_official_source: {
        Args: {
          p_company_id: string
          p_field_keys: string[]
          p_note?: string
          p_publication_name: string
          p_root_supports_facts?: boolean
          p_source_language: string
          p_source_title?: string
          p_url: string
        }
        Returns: string
      }
      sanitize_html: { Args: { p: string }; Returns: string }
      source_satisfies_policy: {
        Args: {
          p_company_id: string
          p_policy: Database["public"]["Enums"]["evidence_policy"]
          p_source_id: string
        }
        Returns: boolean
      }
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
