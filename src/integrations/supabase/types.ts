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
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      article_companies: {
        Row: {
          article_id: string
          company_id: string
          created_at: string
          created_by: string | null
          response_required: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          article_id: string
          company_id: string
          created_at?: string
          created_by?: string | null
          response_required?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          article_id?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          response_required?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "article_companies_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_companies_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_companies_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_companies_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_companies_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      article_corrections: {
        Row: {
          article_id: string
          corrected_at: string
          correction_text: string
          created_at: string
          created_by: string | null
          id: string
          previous_snapshot: Json
        }
        Insert: {
          article_id: string
          corrected_at?: string
          correction_text: string
          created_at?: string
          created_by?: string | null
          id?: string
          previous_snapshot: Json
        }
        Update: {
          article_id?: string
          corrected_at?: string
          correction_text?: string
          created_at?: string
          created_by?: string | null
          id?: string
          previous_snapshot?: Json
        }
        Relationships: [
          {
            foreignKeyName: "article_corrections_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_corrections_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      article_countries: {
        Row: {
          article_id: string
          country_id: string
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          article_id: string
          country_id: string
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          article_id?: string
          country_id?: string
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "article_countries_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_countries_country_id_fkey"
            columns: ["country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_countries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_countries_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      article_people: {
        Row: {
          article_id: string
          created_at: string
          created_by: string | null
          person_id: string
          response_required: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          article_id: string
          created_at?: string
          created_by?: string | null
          person_id: string
          response_required?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          article_id?: string
          created_at?: string
          created_by?: string | null
          person_id?: string
          response_required?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "article_people_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_people_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_people_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_people_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      article_responses: {
        Row: {
          article_id: string
          company_id: string | null
          contact_address: string | null
          contact_method: Database["public"]["Enums"]["contact_method"] | null
          contact_name: string | null
          created_at: string
          created_by: string | null
          id: string
          internal_notes: string | null
          origin: string
          person_id: string | null
          received_at: string | null
          requested_at: string | null
          response_status: Database["public"]["Enums"]["response_status"]
          response_text: string | null
          searched_locations: string[] | null
          source_id: string | null
          updated_at: string
          updated_by: string | null
          wait_override_at: string | null
          wait_override_by: string | null
          wait_override_reason: string | null
        }
        Insert: {
          article_id: string
          company_id?: string | null
          contact_address?: string | null
          contact_method?: Database["public"]["Enums"]["contact_method"] | null
          contact_name?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          internal_notes?: string | null
          origin?: string
          person_id?: string | null
          received_at?: string | null
          requested_at?: string | null
          response_status: Database["public"]["Enums"]["response_status"]
          response_text?: string | null
          searched_locations?: string[] | null
          source_id?: string | null
          updated_at?: string
          updated_by?: string | null
          wait_override_at?: string | null
          wait_override_by?: string | null
          wait_override_reason?: string | null
        }
        Update: {
          article_id?: string
          company_id?: string | null
          contact_address?: string | null
          contact_method?: Database["public"]["Enums"]["contact_method"] | null
          contact_name?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          internal_notes?: string | null
          origin?: string
          person_id?: string | null
          received_at?: string | null
          requested_at?: string | null
          response_status?: Database["public"]["Enums"]["response_status"]
          response_text?: string | null
          searched_locations?: string[] | null
          source_id?: string | null
          updated_at?: string
          updated_by?: string | null
          wait_override_at?: string | null
          wait_override_by?: string | null
          wait_override_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "article_responses_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_responses_company_attached"
            columns: ["article_id", "company_id"]
            isOneToOne: false
            referencedRelation: "article_companies"
            referencedColumns: ["article_id", "company_id"]
          },
          {
            foreignKeyName: "article_responses_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_responses_person_attached"
            columns: ["article_id", "person_id"]
            isOneToOne: false
            referencedRelation: "article_people"
            referencedColumns: ["article_id", "person_id"]
          },
          {
            foreignKeyName: "article_responses_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_responses_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_responses_wait_override_by_fkey"
            columns: ["wait_override_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      article_revisions: {
        Row: {
          article_id: string
          body_html: string
          created_at: string
          created_by: string | null
          dek: string | null
          id: string
          reason: string
          seo_description: string | null
          seo_title: string | null
          slug: string
          title: string
        }
        Insert: {
          article_id: string
          body_html: string
          created_at?: string
          created_by?: string | null
          dek?: string | null
          id?: string
          reason: string
          seo_description?: string | null
          seo_title?: string | null
          slug: string
          title: string
        }
        Update: {
          article_id?: string
          body_html?: string
          created_at?: string
          created_by?: string | null
          dek?: string | null
          id?: string
          reason?: string
          seo_description?: string | null
          seo_title?: string | null
          slug?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "article_revisions_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
        ]
      }
      article_slug_history: {
        Row: {
          article_id: string
          article_language: Database["public"]["Enums"]["article_language"]
          id: string
          retired_at: string
          retired_by: string | null
          slug: string
        }
        Insert: {
          article_id: string
          article_language: Database["public"]["Enums"]["article_language"]
          id?: string
          retired_at?: string
          retired_by?: string | null
          slug: string
        }
        Update: {
          article_id?: string
          article_language?: Database["public"]["Enums"]["article_language"]
          id?: string
          retired_at?: string
          retired_by?: string | null
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "article_slug_history_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_slug_history_retired_by_fkey"
            columns: ["retired_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      article_sources: {
        Row: {
          article_id: string
          created_at: string
          created_by: string | null
          id: string
          role: Database["public"]["Enums"]["source_role"]
          source_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          article_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          role: Database["public"]["Enums"]["source_role"]
          source_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          article_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          role?: Database["public"]["Enums"]["source_role"]
          source_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "article_sources_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_sources_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_sources_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_sources_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      article_state_history: {
        Row: {
          article_id: string
          changed_at: string
          changed_by: string | null
          from_state: Database["public"]["Enums"]["article_state"] | null
          id: string
          previous_snapshot: Json | null
          to_state: Database["public"]["Enums"]["article_state"]
        }
        Insert: {
          article_id: string
          changed_at?: string
          changed_by?: string | null
          from_state?: Database["public"]["Enums"]["article_state"] | null
          id?: string
          previous_snapshot?: Json | null
          to_state: Database["public"]["Enums"]["article_state"]
        }
        Update: {
          article_id?: string
          changed_at?: string
          changed_by?: string | null
          from_state?: Database["public"]["Enums"]["article_state"] | null
          id?: string
          previous_snapshot?: Json | null
          to_state?: Database["public"]["Enums"]["article_state"]
        }
        Relationships: [
          {
            foreignKeyName: "article_state_history_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_state_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      article_topics: {
        Row: {
          article_id: string
          created_at: string
          created_by: string | null
          topic_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          article_id: string
          created_at?: string
          created_by?: string | null
          topic_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          article_id?: string
          created_at?: string
          created_by?: string | null
          topic_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "article_topics_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_topics_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_topics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_topics_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      article_verifications: {
        Row: {
          article_id: string
          content_fingerprint: string
          id: string
          notes: string
          origin: string
          outcome: Database["public"]["Enums"]["verification_outcome"]
          verified_at: string
          verified_by: string | null
        }
        Insert: {
          article_id: string
          content_fingerprint: string
          id?: string
          notes: string
          origin?: string
          outcome: Database["public"]["Enums"]["verification_outcome"]
          verified_at?: string
          verified_by?: string | null
        }
        Update: {
          article_id?: string
          content_fingerprint?: string
          id?: string
          notes?: string
          origin?: string
          outcome?: Database["public"]["Enums"]["verification_outcome"]
          verified_at?: string
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "article_verifications_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_verifications_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      articles: {
        Row: {
          article_language: Database["public"]["Enums"]["article_language"]
          author_id: string
          body_html: string
          created_at: string
          created_by: string | null
          dek: string | null
          editorial_risk: Database["public"]["Enums"]["editorial_risk"]
          featured_image_id: string | null
          format: Database["public"]["Enums"]["article_format"]
          id: string
          nature: Database["public"]["Enums"]["article_nature"]
          partner_type: Database["public"]["Enums"]["partner_type"] | null
          primary_source_id: string | null
          published_at: string | null
          risk_lowered_at: string | null
          risk_lowered_by: string | null
          risk_reason: string | null
          rss_policy: string | null
          scheduled_for: string | null
          seo_description: string | null
          seo_title: string | null
          slug: string
          state: Database["public"]["Enums"]["article_state"]
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          article_language: Database["public"]["Enums"]["article_language"]
          author_id: string
          body_html?: string
          created_at?: string
          created_by?: string | null
          dek?: string | null
          editorial_risk?: Database["public"]["Enums"]["editorial_risk"]
          featured_image_id?: string | null
          format: Database["public"]["Enums"]["article_format"]
          id?: string
          nature: Database["public"]["Enums"]["article_nature"]
          partner_type?: Database["public"]["Enums"]["partner_type"] | null
          primary_source_id?: string | null
          published_at?: string | null
          risk_lowered_at?: string | null
          risk_lowered_by?: string | null
          risk_reason?: string | null
          rss_policy?: string | null
          scheduled_for?: string | null
          seo_description?: string | null
          seo_title?: string | null
          slug: string
          state?: Database["public"]["Enums"]["article_state"]
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          article_language?: Database["public"]["Enums"]["article_language"]
          author_id?: string
          body_html?: string
          created_at?: string
          created_by?: string | null
          dek?: string | null
          editorial_risk?: Database["public"]["Enums"]["editorial_risk"]
          featured_image_id?: string | null
          format?: Database["public"]["Enums"]["article_format"]
          id?: string
          nature?: Database["public"]["Enums"]["article_nature"]
          partner_type?: Database["public"]["Enums"]["partner_type"] | null
          primary_source_id?: string | null
          published_at?: string | null
          risk_lowered_at?: string | null
          risk_lowered_by?: string | null
          risk_reason?: string | null
          rss_policy?: string | null
          scheduled_for?: string | null
          seo_description?: string | null
          seo_title?: string | null
          slug?: string
          state?: Database["public"]["Enums"]["article_state"]
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "articles_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "authors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "articles_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "articles_featured_image_id_fkey"
            columns: ["featured_image_id"]
            isOneToOne: false
            referencedRelation: "media_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "articles_primary_source_id_fkey"
            columns: ["primary_source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "articles_risk_lowered_by_fkey"
            columns: ["risk_lowered_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "articles_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      authors: {
        Row: {
          active: boolean
          bio_en: string | null
          bio_es: string | null
          created_at: string
          created_by: string | null
          credentials: string | null
          display_name: string
          id: string
          is_public: boolean
          profile_id: string | null
          public_links: Json
          slug: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          bio_en?: string | null
          bio_es?: string | null
          created_at?: string
          created_by?: string | null
          credentials?: string | null
          display_name: string
          id?: string
          is_public?: boolean
          profile_id?: string | null
          public_links?: Json
          slug: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          bio_en?: string | null
          bio_es?: string | null
          created_at?: string
          created_by?: string | null
          credentials?: string | null
          display_name?: string
          id?: string
          is_public?: boolean
          profile_id?: string | null
          public_links?: Json
          slug?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "authors_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "authors_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "authors_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          category: string | null
          created_at: string
          created_by: string | null
          external_id: number | null
          founded_year: number | null
          id: string
          import_batch_id: string | null
          internal_notes: string | null
          is_public: boolean
          last_reviewed_at: string | null
          last_reviewed_by: string | null
          legal_name: string | null
          origin_country_id: string | null
          parent_company_id: string | null
          sec_cik: string | null
          slug: string
          status: Database["public"]["Enums"]["company_status"] | null
          trade_name: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          category?: string | null
          created_at?: string
          created_by?: string | null
          external_id?: number | null
          founded_year?: number | null
          id?: string
          import_batch_id?: string | null
          internal_notes?: string | null
          is_public?: boolean
          last_reviewed_at?: string | null
          last_reviewed_by?: string | null
          legal_name?: string | null
          origin_country_id?: string | null
          parent_company_id?: string | null
          sec_cik?: string | null
          slug: string
          status?: Database["public"]["Enums"]["company_status"] | null
          trade_name?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          category?: string | null
          created_at?: string
          created_by?: string | null
          external_id?: number | null
          founded_year?: number | null
          id?: string
          import_batch_id?: string | null
          internal_notes?: string | null
          is_public?: boolean
          last_reviewed_at?: string | null
          last_reviewed_by?: string | null
          legal_name?: string | null
          origin_country_id?: string | null
          parent_company_id?: string | null
          sec_cik?: string | null
          slug?: string
          status?: Database["public"]["Enums"]["company_status"] | null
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
            foreignKeyName: "companies_parent_company_id_fkey"
            columns: ["parent_company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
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
      company_aliases: {
        Row: {
          alias_key: string
          alias_name: string
          alias_type: string | null
          batch_id: string | null
          company_id: string
          created_at: string
          former_record_id: number | null
          id: string
          resolution_note: string | null
        }
        Insert: {
          alias_key: string
          alias_name: string
          alias_type?: string | null
          batch_id?: string | null
          company_id: string
          created_at?: string
          former_record_id?: number | null
          id?: string
          resolution_note?: string | null
        }
        Update: {
          alias_key?: string
          alias_name?: string
          alias_type?: string | null
          batch_id?: string | null
          company_id?: string
          created_at?: string
          former_record_id?: number | null
          id?: string
          resolution_note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_aliases_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "company_import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_aliases_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_aliases_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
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
          internal_notes: string | null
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
          internal_notes?: string | null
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
          internal_notes?: string | null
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
            foreignKeyName: "company_domains_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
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
            foreignKeyName: "company_fact_sources_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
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
            foreignKeyName: "company_fact_sources_field_key_fkey"
            columns: ["field_key"]
            isOneToOne: false
            referencedRelation: "public_company_facts"
            referencedColumns: ["field_key"]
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
            foreignKeyName: "company_fact_values_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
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
            foreignKeyName: "company_fact_values_field_key_fkey"
            columns: ["field_key"]
            isOneToOne: false
            referencedRelation: "public_company_facts"
            referencedColumns: ["field_key"]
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
      company_financials: {
        Row: {
          accession_number: string | null
          company_id: string
          created_at: string
          created_by: string | null
          currency_reported: string | null
          filing_date: string | null
          fiscal_year: number
          fiscal_year_end: string
          fiscal_year_start: string | null
          form_type: string | null
          fx_method: string | null
          fx_rate: number | null
          fx_source: string | null
          id: string
          is_current: boolean
          notes: string | null
          origin: string
          reporting_basis: string
          retrieved_at: string
          revenue_reported: number | null
          revenue_usd: number | null
          review_reason: string | null
          review_status: string
          source_id: string | null
          source_quality: string
          source_url: string | null
          taxonomy: string | null
          updated_at: string
          xbrl_concept: string | null
        }
        Insert: {
          accession_number?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_reported?: string | null
          filing_date?: string | null
          fiscal_year: number
          fiscal_year_end: string
          fiscal_year_start?: string | null
          form_type?: string | null
          fx_method?: string | null
          fx_rate?: number | null
          fx_source?: string | null
          id?: string
          is_current?: boolean
          notes?: string | null
          origin?: string
          reporting_basis?: string
          retrieved_at?: string
          revenue_reported?: number | null
          revenue_usd?: number | null
          review_reason?: string | null
          review_status?: string
          source_id?: string | null
          source_quality: string
          source_url?: string | null
          taxonomy?: string | null
          updated_at?: string
          xbrl_concept?: string | null
        }
        Update: {
          accession_number?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_reported?: string | null
          filing_date?: string | null
          fiscal_year?: number
          fiscal_year_end?: string
          fiscal_year_start?: string | null
          form_type?: string | null
          fx_method?: string | null
          fx_rate?: number | null
          fx_source?: string | null
          id?: string
          is_current?: boolean
          notes?: string | null
          origin?: string
          reporting_basis?: string
          retrieved_at?: string
          revenue_reported?: number | null
          revenue_usd?: number | null
          review_reason?: string | null
          review_status?: string
          source_id?: string | null
          source_quality?: string
          source_url?: string | null
          taxonomy?: string | null
          updated_at?: string
          xbrl_concept?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_financials_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_financials_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_financials_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      company_import_batches: {
        Row: {
          counts: Json
          created_at: string
          file_name: string
          id: string
        }
        Insert: {
          counts?: Json
          created_at?: string
          file_name: string
          id?: string
        }
        Update: {
          counts?: Json
          created_at?: string
          file_name?: string
          id?: string
        }
        Relationships: []
      }
      company_import_records: {
        Row: {
          batch_id: string
          canonical_id: number
          company_id: string
          conflicts: Json
          created_at: string
          match_type: string
          needs_review: boolean
          publication_eligibility: string | null
          raw: Json
        }
        Insert: {
          batch_id: string
          canonical_id: number
          company_id: string
          conflicts?: Json
          created_at?: string
          match_type: string
          needs_review?: boolean
          publication_eligibility?: string | null
          raw: Json
        }
        Update: {
          batch_id?: string
          canonical_id?: number
          company_id?: string
          conflicts?: Json
          created_at?: string
          match_type?: string
          needs_review?: boolean
          publication_eligibility?: string | null
          raw?: Json
        }
        Relationships: [
          {
            foreignKeyName: "company_import_records_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "company_import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_import_records_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_import_records_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "internal_companies_needing_regularization"
            referencedColumns: ["id"]
          },
        ]
      }
      company_import_staging: {
        Row: {
          created_at: string
          id: number
          j: Json
          kind: string
        }
        Insert: {
          created_at?: string
          id?: number
          j: Json
          kind: string
        }
        Update: {
          created_at?: string
          id?: number
          j?: Json
          kind?: string
        }
        Relationships: []
      }
      company_markets: {
        Row: {
          company_id: string
          country_id: string
          created_at: string
          created_by: string | null
          entry_date: string | null
          exit_date: string | null
          id: string
          operation_type: string | null
          source_id: string
          status: Database["public"]["Enums"]["market_status"]
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          company_id: string
          country_id: string
          created_at?: string
          created_by?: string | null
          entry_date?: string | null
          exit_date?: string | null
          id?: string
          operation_type?: string | null
          source_id: string
          status: Database["public"]["Enums"]["market_status"]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          company_id?: string
          country_id?: string
          created_at?: string
          created_by?: string | null
          entry_date?: string | null
          exit_date?: string | null
          id?: string
          operation_type?: string | null
          source_id?: string
          status?: Database["public"]["Enums"]["market_status"]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_markets_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_markets_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_markets_country_id_fkey"
            columns: ["country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_markets_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_markets_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_markets_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      company_official_accounts: {
        Row: {
          company_id: string
          created_at: string
          handle_or_url: string
          id: string
          platform: string
          verification_status: string
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          company_id: string
          created_at?: string
          handle_or_url: string
          id?: string
          platform: string
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          handle_or_url?: string
          id?: string
          platform?: string
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_official_accounts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_official_accounts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
            referencedColumns: ["id"]
          },
        ]
      }
      company_people: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          end_date: string | null
          id: string
          person_id: string
          rank_title: string | null
          role_title: string
          source_id: string
          start_date: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          id?: string
          person_id: string
          rank_title?: string | null
          role_title: string
          source_id: string
          start_date?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          id?: string
          person_id?: string
          rank_title?: string | null
          role_title?: string
          source_id?: string
          start_date?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_people_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_people_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_people_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_people_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_people_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_people_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      company_sources: {
        Row: {
          batch_id: string | null
          company_id: string
          created_at: string
          domain: string | null
          id: string
          position: number | null
          source_key: string
          source_quality: string | null
          source_role: string | null
          url: string
        }
        Insert: {
          batch_id?: string | null
          company_id: string
          created_at?: string
          domain?: string | null
          id?: string
          position?: number | null
          source_key: string
          source_quality?: string | null
          source_role?: string | null
          url: string
        }
        Update: {
          batch_id?: string | null
          company_id?: string
          created_at?: string
          domain?: string | null
          id?: string
          position?: number | null
          source_key?: string
          source_quality?: string | null
          source_role?: string | null
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_sources_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "company_import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_sources_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_sources_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
            referencedColumns: ["id"]
          },
        ]
      }
      company_verification_attempts: {
        Row: {
          actor_type: string
          authorized_by: string | null
          checked_at: string
          company_id: string
          details: Json
          final_url: string | null
          id: string
          master_id: number | null
          matched_signal: string | null
          outcome: string
          page_title: string | null
          proof_source_id: string | null
          publication_blockers: string[] | null
          publication_eligible: boolean
          reason_code: string
          requested_url: string | null
          retry_after: string | null
          run_id: string
        }
        Insert: {
          actor_type: string
          authorized_by?: string | null
          checked_at?: string
          company_id: string
          details?: Json
          final_url?: string | null
          id?: string
          master_id?: number | null
          matched_signal?: string | null
          outcome: string
          page_title?: string | null
          proof_source_id?: string | null
          publication_blockers?: string[] | null
          publication_eligible?: boolean
          reason_code: string
          requested_url?: string | null
          retry_after?: string | null
          run_id: string
        }
        Update: {
          actor_type?: string
          authorized_by?: string | null
          checked_at?: string
          company_id?: string
          details?: Json
          final_url?: string | null
          id?: string
          master_id?: number | null
          matched_signal?: string | null
          outcome?: string
          page_title?: string | null
          proof_source_id?: string | null
          publication_blockers?: string[] | null
          publication_eligible?: boolean
          reason_code?: string
          requested_url?: string | null
          retry_after?: string | null
          run_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_verification_attempts_authorized_by_fkey"
            columns: ["authorized_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_verification_attempts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_verification_attempts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_verification_attempts_proof_source_id_fkey"
            columns: ["proof_source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      company_verification_runs: {
        Row: {
          counts: Json
          ended_at: string | null
          error: string | null
          run_id: string
          started_at: string
          trigger: string
        }
        Insert: {
          counts?: Json
          ended_at?: string | null
          error?: string | null
          run_id: string
          started_at?: string
          trigger: string
        }
        Update: {
          counts?: Json
          ended_at?: string | null
          error?: string | null
          run_id?: string
          started_at?: string
          trigger?: string
        }
        Relationships: []
      }
      company_verification_scheduler: {
        Row: {
          id: number
          lease_holder: string | null
          lease_until: string | null
          paused: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: number
          lease_holder?: string | null
          lease_until?: string | null
          paused?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: number
          lease_holder?: string | null
          lease_until?: string | null
          paused?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_verification_scheduler_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      correction_requests: {
        Row: {
          company_id: string | null
          decision_note: string | null
          evidence_url: string | null
          field: string
          id: string
          old_value: string | null
          proposed_value: string
          request_date: string
          requester_email: string
          requester_name: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
        }
        Insert: {
          company_id?: string | null
          decision_note?: string | null
          evidence_url?: string | null
          field: string
          id?: string
          old_value?: string | null
          proposed_value: string
          request_date?: string
          requester_email: string
          requester_name: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          company_id?: string | null
          decision_note?: string | null
          evidence_url?: string | null
          field?: string
          id?: string
          old_value?: string | null
          proposed_value?: string
          request_date?: string
          requester_email?: string
          requester_name?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "correction_requests_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "correction_requests_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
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
      digital_metrics_snapshots: {
        Row: {
          captured_at: string
          collection_method: string
          company_id: string
          created_by: string | null
          id: string
          period_end: string
          period_start: string
          source: string
          visits: number | null
        }
        Insert: {
          captured_at?: string
          collection_method?: string
          company_id: string
          created_by?: string | null
          id?: string
          period_end: string
          period_start: string
          source: string
          visits?: number | null
        }
        Update: {
          captured_at?: string
          collection_method?: string
          company_id?: string
          created_by?: string | null
          id?: string
          period_end?: string
          period_start?: string
          source?: string
          visits?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "digital_metrics_snapshots_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "digital_metrics_snapshots_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
            referencedColumns: ["id"]
          },
        ]
      }
      editorial_activity_log: {
        Row: {
          action: string
          actor_id: string | null
          id: number
          new_snapshot: Json | null
          occurred_at: string
          previous_snapshot: Json | null
          table_name: string
        }
        Insert: {
          action: string
          actor_id?: string | null
          id?: never
          new_snapshot?: Json | null
          occurred_at?: string
          previous_snapshot?: Json | null
          table_name: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          id?: never
          new_snapshot?: Json | null
          occurred_at?: string
          previous_snapshot?: Json | null
          table_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "editorial_activity_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      editorial_events: {
        Row: {
          actor_id: string | null
          article_id: string | null
          details: Json
          event_type: string
          id: number
          occurred_at: string
          signal_id: string | null
        }
        Insert: {
          actor_id?: string | null
          article_id?: string | null
          details?: Json
          event_type: string
          id?: never
          occurred_at?: string
          signal_id?: string | null
        }
        Update: {
          actor_id?: string | null
          article_id?: string | null
          details?: Json
          event_type?: string
          id?: never
          occurred_at?: string
          signal_id?: string | null
        }
        Relationships: []
      }
      editorial_import_batches: {
        Row: {
          authorized_by: string
          batch_id: string
          created_at: string
          log: Json
          name: string
          payload_hash: string
          rolled_back_at: string | null
          status: string
        }
        Insert: {
          authorized_by: string
          batch_id: string
          created_at?: string
          log?: Json
          name: string
          payload_hash: string
          rolled_back_at?: string | null
          status?: string
        }
        Update: {
          authorized_by?: string
          batch_id?: string
          created_at?: string
          log?: Json
          name?: string
          payload_hash?: string
          rolled_back_at?: string | null
          status?: string
        }
        Relationships: []
      }
      editorial_settings: {
        Row: {
          created_at: string
          created_by: string | null
          default_article_image_id: string
          fallback_alt_en: string
          fallback_alt_es: string
          fallback_alt_pt: string | null
          id: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          default_article_image_id: string
          fallback_alt_en: string
          fallback_alt_es: string
          fallback_alt_pt?: string | null
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          default_article_image_id?: string
          fallback_alt_en?: string
          fallback_alt_es?: string
          fallback_alt_pt?: string | null
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "editorial_settings_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "editorial_settings_default_article_image_id_fkey"
            columns: ["default_article_image_id"]
            isOneToOne: false
            referencedRelation: "media_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "editorial_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      flask_import_links: {
        Row: {
          article_id: string
          language: string
          original_id: number
          original_slug: string
        }
        Insert: {
          article_id: string
          language: string
          original_id: number
          original_slug: string
        }
        Update: {
          article_id?: string
          language?: string
          original_id?: number
          original_slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "flask_import_links_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
        ]
      }
      flask_import_records: {
        Row: {
          details: Json
          disposition: string
          imported_at: string
          kind: string
          original_id: number
          payload: Json
          target_id: string | null
          target_slug: string | null
        }
        Insert: {
          details?: Json
          disposition?: string
          imported_at?: string
          kind: string
          original_id: number
          payload: Json
          target_id?: string | null
          target_slug?: string | null
        }
        Update: {
          details?: Json
          disposition?: string
          imported_at?: string
          kind?: string
          original_id?: number
          payload?: Json
          target_id?: string | null
          target_slug?: string | null
        }
        Relationships: []
      }
      glossary_terms: {
        Row: {
          counterpart_term_id: string | null
          created_at: string
          created_by: string | null
          definition_html: string
          id: string
          is_public: boolean
          reviewed_at: string | null
          reviewed_by: string | null
          slug: string
          source_id: string | null
          term: string
          term_language: Database["public"]["Enums"]["article_language"]
          translated_by: string | null
          translation_needed: boolean
          updated_at: string
          updated_by: string | null
          workflow_state: Database["public"]["Enums"]["article_state"]
        }
        Insert: {
          counterpart_term_id?: string | null
          created_at?: string
          created_by?: string | null
          definition_html?: string
          id?: string
          is_public?: boolean
          reviewed_at?: string | null
          reviewed_by?: string | null
          slug: string
          source_id?: string | null
          term: string
          term_language: Database["public"]["Enums"]["article_language"]
          translated_by?: string | null
          translation_needed?: boolean
          updated_at?: string
          updated_by?: string | null
          workflow_state?: Database["public"]["Enums"]["article_state"]
        }
        Update: {
          counterpart_term_id?: string | null
          created_at?: string
          created_by?: string | null
          definition_html?: string
          id?: string
          is_public?: boolean
          reviewed_at?: string | null
          reviewed_by?: string | null
          slug?: string
          source_id?: string | null
          term?: string
          term_language?: Database["public"]["Enums"]["article_language"]
          translated_by?: string | null
          translation_needed?: boolean
          updated_at?: string
          updated_by?: string | null
          workflow_state?: Database["public"]["Enums"]["article_state"]
        }
        Relationships: [
          {
            foreignKeyName: "glossary_terms_counterpart_term_id_fkey"
            columns: ["counterpart_term_id"]
            isOneToOne: false
            referencedRelation: "glossary_terms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "glossary_terms_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "glossary_terms_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "glossary_terms_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "glossary_terms_translated_by_fkey"
            columns: ["translated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "glossary_terms_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      institutional_pages: {
        Row: {
          body_html: string
          created_at: string
          id: string
          page_key: Database["public"]["Enums"]["institutional_page_key"]
          page_language: Database["public"]["Enums"]["article_language"]
          published_at: string | null
          state: Database["public"]["Enums"]["content_state"]
          summary: string | null
          title: string
          updated_at: string
          updated_by: string | null
          version: string
        }
        Insert: {
          body_html: string
          created_at?: string
          id?: string
          page_key: Database["public"]["Enums"]["institutional_page_key"]
          page_language: Database["public"]["Enums"]["article_language"]
          published_at?: string | null
          state?: Database["public"]["Enums"]["content_state"]
          summary?: string | null
          title: string
          updated_at?: string
          updated_by?: string | null
          version: string
        }
        Update: {
          body_html?: string
          created_at?: string
          id?: string
          page_key?: Database["public"]["Enums"]["institutional_page_key"]
          page_language?: Database["public"]["Enums"]["article_language"]
          published_at?: string | null
          state?: Database["public"]["Enums"]["content_state"]
          summary?: string | null
          title?: string
          updated_at?: string
          updated_by?: string | null
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "institutional_pages_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      media_assets: {
        Row: {
          alt_en: string | null
          alt_es: string | null
          alt_pt: string | null
          caption_en: string | null
          caption_es: string | null
          caption_pt: string | null
          content_sha256: string | null
          created_at: string
          created_by: string | null
          credit: string | null
          height: number | null
          id: string
          image_source: string | null
          mime_type: string
          original_path: string | null
          processing_status: string
          rights_basis: string
          rights_confirmation_note: string | null
          rights_confirmed_at: string | null
          rights_confirmed_by: string | null
          rights_internal_notes: string | null
          rights_status: Database["public"]["Enums"]["image_rights_status"]
          storage_path: string
          updated_at: string
          updated_by: string | null
          variants: Json
          width: number | null
        }
        Insert: {
          alt_en?: string | null
          alt_es?: string | null
          alt_pt?: string | null
          caption_en?: string | null
          caption_es?: string | null
          caption_pt?: string | null
          content_sha256?: string | null
          created_at?: string
          created_by?: string | null
          credit?: string | null
          height?: number | null
          id?: string
          image_source?: string | null
          mime_type: string
          original_path?: string | null
          processing_status?: string
          rights_basis: string
          rights_confirmation_note?: string | null
          rights_confirmed_at?: string | null
          rights_confirmed_by?: string | null
          rights_internal_notes?: string | null
          rights_status?: Database["public"]["Enums"]["image_rights_status"]
          storage_path: string
          updated_at?: string
          updated_by?: string | null
          variants?: Json
          width?: number | null
        }
        Update: {
          alt_en?: string | null
          alt_es?: string | null
          alt_pt?: string | null
          caption_en?: string | null
          caption_es?: string | null
          caption_pt?: string | null
          content_sha256?: string | null
          created_at?: string
          created_by?: string | null
          credit?: string | null
          height?: number | null
          id?: string
          image_source?: string | null
          mime_type?: string
          original_path?: string | null
          processing_status?: string
          rights_basis?: string
          rights_confirmation_note?: string | null
          rights_confirmed_at?: string | null
          rights_confirmed_by?: string | null
          rights_internal_notes?: string | null
          rights_status?: Database["public"]["Enums"]["image_rights_status"]
          storage_path?: string
          updated_at?: string
          updated_by?: string | null
          variants?: Json
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "media_assets_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "media_assets_rights_confirmed_by_fkey"
            columns: ["rights_confirmed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "media_assets_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      methodology_versions: {
        Row: {
          created_at: string
          description_en: string
          description_es: string
          effective_date: string
          id: string
          ranking_type: string
          version: string
        }
        Insert: {
          created_at?: string
          description_en: string
          description_es: string
          effective_date: string
          id?: string
          ranking_type: string
          version: string
        }
        Update: {
          created_at?: string
          description_en?: string
          description_es?: string
          effective_date?: string
          id?: string
          ranking_type?: string
          version?: string
        }
        Relationships: []
      }
      metric_definitions: {
        Row: {
          active: boolean
          allowed_source_tiers: Database["public"]["Enums"]["source_tier"][]
          created_at: string
          created_by: string | null
          description_en: string
          description_es: string
          favorable_direction: string
          label_en: string
          label_es: string
          methodology_notes: string | null
          metric_key: string
          normalization_method: string
          periodicity: string
          unit: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          allowed_source_tiers: Database["public"]["Enums"]["source_tier"][]
          created_at?: string
          created_by?: string | null
          description_en: string
          description_es: string
          favorable_direction: string
          label_en: string
          label_es: string
          methodology_notes?: string | null
          metric_key: string
          normalization_method: string
          periodicity: string
          unit: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          allowed_source_tiers?: Database["public"]["Enums"]["source_tier"][]
          created_at?: string
          created_by?: string | null
          description_en?: string
          description_es?: string
          favorable_direction?: string
          label_en?: string
          label_es?: string
          methodology_notes?: string | null
          metric_key?: string
          normalization_method?: string
          periodicity?: string
          unit?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "metric_definitions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metric_definitions_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      metric_snapshots: {
        Row: {
          captured_at: string
          company_id: string | null
          country_id: string | null
          created_at: string
          created_by: string | null
          figure_basis: Database["public"]["Enums"]["figure_basis"]
          id: string
          methodology_version: string
          metric_key: string
          person_id: string | null
          source_id: string
          updated_at: string
          updated_by: string | null
          value: number
        }
        Insert: {
          captured_at: string
          company_id?: string | null
          country_id?: string | null
          created_at?: string
          created_by?: string | null
          figure_basis: Database["public"]["Enums"]["figure_basis"]
          id?: string
          methodology_version: string
          metric_key: string
          person_id?: string | null
          source_id: string
          updated_at?: string
          updated_by?: string | null
          value: number
        }
        Update: {
          captured_at?: string
          company_id?: string | null
          country_id?: string | null
          created_at?: string
          created_by?: string | null
          figure_basis?: Database["public"]["Enums"]["figure_basis"]
          id?: string
          methodology_version?: string
          metric_key?: string
          person_id?: string | null
          source_id?: string
          updated_at?: string
          updated_by?: string | null
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "metric_snapshots_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metric_snapshots_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metric_snapshots_country_id_fkey"
            columns: ["country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metric_snapshots_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metric_snapshots_metric_key_fkey"
            columns: ["metric_key"]
            isOneToOne: false
            referencedRelation: "metric_definitions"
            referencedColumns: ["metric_key"]
          },
          {
            foreignKeyName: "metric_snapshots_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metric_snapshots_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metric_snapshots_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      monitoring_runs: {
        Row: {
          attempt: number
          completed_at: string | null
          created_at: string
          duplicates: number
          error_message: string | null
          errors: number
          id: string
          irrelevant_items: number
          items_found: number
          new_items: number
          started_at: string
          status: string
          watchlist_item_id: string
        }
        Insert: {
          attempt?: number
          completed_at?: string | null
          created_at?: string
          duplicates?: number
          error_message?: string | null
          errors?: number
          id?: string
          irrelevant_items?: number
          items_found?: number
          new_items?: number
          started_at?: string
          status?: string
          watchlist_item_id: string
        }
        Update: {
          attempt?: number
          completed_at?: string | null
          created_at?: string
          duplicates?: number
          error_message?: string | null
          errors?: number
          id?: string
          irrelevant_items?: number
          items_found?: number
          new_items?: number
          started_at?: string
          status?: string
          watchlist_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "monitoring_runs_watchlist_item_id_fkey"
            columns: ["watchlist_item_id"]
            isOneToOne: false
            referencedRelation: "watchlist_items"
            referencedColumns: ["id"]
          },
        ]
      }
      newsletter_subscriptions: {
        Row: {
          consent_at: string
          consent_text_version: string
          created_at: string
          edition_language: Database["public"]["Enums"]["article_language"]
          email_normalized: string
          id: string
          source_path: string | null
          status: Database["public"]["Enums"]["newsletter_status"]
          unsubscribed_at: string | null
          updated_at: string
        }
        Insert: {
          consent_at: string
          consent_text_version: string
          created_at?: string
          edition_language: Database["public"]["Enums"]["article_language"]
          email_normalized: string
          id?: string
          source_path?: string | null
          status?: Database["public"]["Enums"]["newsletter_status"]
          unsubscribed_at?: string | null
          updated_at?: string
        }
        Update: {
          consent_at?: string
          consent_text_version?: string
          created_at?: string
          edition_language?: Database["public"]["Enums"]["article_language"]
          email_normalized?: string
          id?: string
          source_path?: string | null
          status?: Database["public"]["Enums"]["newsletter_status"]
          unsubscribed_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      partner_inquiries: {
        Row: {
          consent_at: string
          country_id: string | null
          created_at: string
          full_name: string
          id: string
          inquiry_language: Database["public"]["Enums"]["article_language"]
          interest: Database["public"]["Enums"]["partner_type"]
          message: string
          organization: string
          privacy_version: string
          source_path: string | null
          status: Database["public"]["Enums"]["inquiry_status"]
          updated_at: string
          updated_by: string | null
          website: string | null
          work_email: string
        }
        Insert: {
          consent_at: string
          country_id?: string | null
          created_at?: string
          full_name: string
          id?: string
          inquiry_language: Database["public"]["Enums"]["article_language"]
          interest: Database["public"]["Enums"]["partner_type"]
          message: string
          organization: string
          privacy_version: string
          source_path?: string | null
          status?: Database["public"]["Enums"]["inquiry_status"]
          updated_at?: string
          updated_by?: string | null
          website?: string | null
          work_email: string
        }
        Update: {
          consent_at?: string
          country_id?: string | null
          created_at?: string
          full_name?: string
          id?: string
          inquiry_language?: Database["public"]["Enums"]["article_language"]
          interest?: Database["public"]["Enums"]["partner_type"]
          message?: string
          organization?: string
          privacy_version?: string
          source_path?: string | null
          status?: Database["public"]["Enums"]["inquiry_status"]
          updated_at?: string
          updated_by?: string | null
          website?: string | null
          work_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_inquiries_country_id_fkey"
            columns: ["country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_inquiries_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      people: {
        Row: {
          biography_en: string | null
          biography_es: string | null
          country_id: string | null
          created_at: string
          created_by: string | null
          full_name: string
          id: string
          is_public: boolean
          person_type: Database["public"]["Enums"]["person_type"]
          public_links: Json
          slug: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          biography_en?: string | null
          biography_es?: string | null
          country_id?: string | null
          created_at?: string
          created_by?: string | null
          full_name: string
          id?: string
          is_public?: boolean
          person_type: Database["public"]["Enums"]["person_type"]
          public_links?: Json
          slug: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          biography_en?: string | null
          biography_es?: string | null
          country_id?: string | null
          created_at?: string
          created_by?: string | null
          full_name?: string
          id?: string
          is_public?: boolean
          person_type?: Database["public"]["Enums"]["person_type"]
          public_links?: Json
          slug?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "people_country_id_fkey"
            columns: ["country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "people_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "people_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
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
      ranking_corrections: {
        Row: {
          created_at: string
          created_by: string | null
          edition_id: string
          entry_id: string | null
          id: string
          internal_reason: string
          previous_snapshot: Json
          public_note: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          edition_id: string
          entry_id?: string | null
          id?: string
          internal_reason: string
          previous_snapshot: Json
          public_note?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          edition_id?: string
          entry_id?: string | null
          id?: string
          internal_reason?: string
          previous_snapshot?: Json
          public_note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ranking_corrections_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_corrections_edition_id_fkey"
            columns: ["edition_id"]
            isOneToOne: false
            referencedRelation: "ranking_editions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_corrections_entry_fk"
            columns: ["entry_id", "edition_id"]
            isOneToOne: false
            referencedRelation: "ranking_entries"
            referencedColumns: ["id", "edition_id"]
          },
        ]
      }
      ranking_editions: {
        Row: {
          created_at: string
          created_by: string | null
          cutoff_date: string | null
          id: string
          methodology_id: string
          participant_kind: string
          published_at: string | null
          slug: string
          state: Database["public"]["Enums"]["ranking_state"]
          title_en: string
          title_es: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          cutoff_date?: string | null
          id?: string
          methodology_id: string
          participant_kind: string
          published_at?: string | null
          slug: string
          state?: Database["public"]["Enums"]["ranking_state"]
          title_en: string
          title_es: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          cutoff_date?: string | null
          id?: string
          methodology_id?: string
          participant_kind?: string
          published_at?: string | null
          slug?: string
          state?: Database["public"]["Enums"]["ranking_state"]
          title_en?: string
          title_es?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ranking_editions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_editions_methodology_id_fkey"
            columns: ["methodology_id"]
            isOneToOne: false
            referencedRelation: "ranking_methodologies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_editions_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ranking_entries: {
        Row: {
          company_id: string | null
          country_id: string | null
          created_at: string
          created_by: string | null
          edition_id: string
          id: string
          person_id: string | null
          position: number
          score: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          company_id?: string | null
          country_id?: string | null
          created_at?: string
          created_by?: string | null
          edition_id: string
          id?: string
          person_id?: string | null
          position: number
          score?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          company_id?: string | null
          country_id?: string | null
          created_at?: string
          created_by?: string | null
          edition_id?: string
          id?: string
          person_id?: string | null
          position?: number
          score?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ranking_entries_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_entries_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_entries_country_id_fkey"
            columns: ["country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_entries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_entries_edition_id_fkey"
            columns: ["edition_id"]
            isOneToOne: false
            referencedRelation: "ranking_editions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_entries_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_entries_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ranking_entry_metrics: {
        Row: {
          calculation_note: string | null
          contribution: number
          created_at: string
          created_by: string | null
          entry_id: string
          id: string
          metric_snapshot_id: string
          normalized_value: number
          raw_value: number
          updated_at: string
          updated_by: string | null
          weight: number
        }
        Insert: {
          calculation_note?: string | null
          contribution: number
          created_at?: string
          created_by?: string | null
          entry_id: string
          id?: string
          metric_snapshot_id: string
          normalized_value: number
          raw_value: number
          updated_at?: string
          updated_by?: string | null
          weight: number
        }
        Update: {
          calculation_note?: string | null
          contribution?: number
          created_at?: string
          created_by?: string | null
          entry_id?: string
          id?: string
          metric_snapshot_id?: string
          normalized_value?: number
          raw_value?: number
          updated_at?: string
          updated_by?: string | null
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "ranking_entry_metrics_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_entry_metrics_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "ranking_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_entry_metrics_metric_snapshot_id_fkey"
            columns: ["metric_snapshot_id"]
            isOneToOne: false
            referencedRelation: "metric_snapshots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_entry_metrics_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ranking_entry_sources: {
        Row: {
          created_at: string
          created_by: string | null
          entry_id: string
          note: string | null
          source_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          entry_id: string
          note?: string | null
          source_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          entry_id?: string
          note?: string | null
          source_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ranking_entry_sources_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_entry_sources_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "ranking_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_entry_sources_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_entry_sources_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ranking_methodologies: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          description_en: string
          description_es: string
          id: string
          name_en: string
          name_es: string
          score_method: string
          slug: string
          updated_at: string
          updated_by: string | null
          version: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          description_en: string
          description_es: string
          id?: string
          name_en: string
          name_es: string
          score_method?: string
          slug: string
          updated_at?: string
          updated_by?: string | null
          version: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          description_en?: string
          description_es?: string
          id?: string
          name_en?: string
          name_es?: string
          score_method?: string
          slug?: string
          updated_at?: string
          updated_by?: string | null
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "ranking_methodologies_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_methodologies_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ranking_snapshots: {
        Row: {
          calculated_at: string
          company_id: string
          details: Json
          id: string
          is_new: boolean
          methodology_version_id: string
          period_label: string
          previous_rank: number | null
          publication_id: string
          published_at: string
          published_by: string | null
          rank: number
          rank_change: number | null
          ranking_type: string
          score_or_value: number
        }
        Insert: {
          calculated_at?: string
          company_id: string
          details?: Json
          id?: string
          is_new?: boolean
          methodology_version_id: string
          period_label: string
          previous_rank?: number | null
          publication_id: string
          published_at?: string
          published_by?: string | null
          rank: number
          rank_change?: number | null
          ranking_type: string
          score_or_value: number
        }
        Update: {
          calculated_at?: string
          company_id?: string
          details?: Json
          id?: string
          is_new?: boolean
          methodology_version_id?: string
          period_label?: string
          previous_rank?: number | null
          publication_id?: string
          published_at?: string
          published_by?: string | null
          rank?: number
          rank_change?: number | null
          ranking_type?: string
          score_or_value?: number
        }
        Relationships: [
          {
            foreignKeyName: "ranking_snapshots_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_snapshots_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_snapshots_methodology_version_id_fkey"
            columns: ["methodology_version_id"]
            isOneToOne: false
            referencedRelation: "methodology_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      search_interest_snapshots: {
        Row: {
          captured_at: string
          collection_method: string
          company_id: string
          created_by: string | null
          id: string
          period: string
          query: string
          raw_index: number | null
          region: string
          source: string
        }
        Insert: {
          captured_at?: string
          collection_method?: string
          company_id: string
          created_by?: string | null
          id?: string
          period: string
          query: string
          raw_index?: number | null
          region?: string
          source: string
        }
        Update: {
          captured_at?: string
          collection_method?: string
          company_id?: string
          created_by?: string | null
          id?: string
          period?: string
          query?: string
          raw_index?: number | null
          region?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "search_interest_snapshots_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "search_interest_snapshots_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
            referencedColumns: ["id"]
          },
        ]
      }
      sec_sync_runs: {
        Row: {
          cik: string | null
          company_id: string | null
          finished_at: string | null
          id: string
          message: string | null
          rows_needs_review: number
          rows_new: number
          started_at: string
          status: string
        }
        Insert: {
          cik?: string | null
          company_id?: string | null
          finished_at?: string | null
          id?: string
          message?: string | null
          rows_needs_review?: number
          rows_new?: number
          started_at?: string
          status: string
        }
        Update: {
          cik?: string | null
          company_id?: string | null
          finished_at?: string | null
          id?: string
          message?: string | null
          rows_needs_review?: number
          rows_new?: number
          started_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "sec_sync_runs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sec_sync_runs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
            referencedColumns: ["id"]
          },
        ]
      }
      signal_evidence: {
        Row: {
          created_at: string
          headline: string | null
          id: string
          observed_at: string
          signal_id: string
          url: string
          watchlist_item_id: string | null
        }
        Insert: {
          created_at?: string
          headline?: string | null
          id?: string
          observed_at?: string
          signal_id: string
          url: string
          watchlist_item_id?: string | null
        }
        Update: {
          created_at?: string
          headline?: string | null
          id?: string
          observed_at?: string
          signal_id?: string
          url?: string
          watchlist_item_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "signal_evidence_signal_id_fkey"
            columns: ["signal_id"]
            isOneToOne: false
            referencedRelation: "watch_signals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "signal_evidence_watchlist_item_id_fkey"
            columns: ["watchlist_item_id"]
            isOneToOne: false
            referencedRelation: "watchlist_items"
            referencedColumns: ["id"]
          },
        ]
      }
      site_settings: {
        Row: {
          contact_corrections: string
          contact_corrections_configured: boolean
          contact_editorial: string
          contact_editorial_configured: boolean
          contact_partnerships: string
          contact_partnerships_configured: boolean
          created_at: string
          descriptor_en: string
          descriptor_es: string
          favicon_url: string | null
          id: boolean
          logo_url: string | null
          privacy_consent_published: boolean
          privacy_consent_version: string | null
          production_origin: string | null
          social_image_url: string | null
          social_links: Json
          updated_at: string
          updated_by: string | null
          wordmark_text: string
        }
        Insert: {
          contact_corrections?: string
          contact_corrections_configured?: boolean
          contact_editorial?: string
          contact_editorial_configured?: boolean
          contact_partnerships?: string
          contact_partnerships_configured?: boolean
          created_at?: string
          descriptor_en?: string
          descriptor_es?: string
          favicon_url?: string | null
          id?: boolean
          logo_url?: string | null
          privacy_consent_published?: boolean
          privacy_consent_version?: string | null
          production_origin?: string | null
          social_image_url?: string | null
          social_links?: Json
          updated_at?: string
          updated_by?: string | null
          wordmark_text?: string
        }
        Update: {
          contact_corrections?: string
          contact_corrections_configured?: boolean
          contact_editorial?: string
          contact_editorial_configured?: boolean
          contact_partnerships?: string
          contact_partnerships_configured?: boolean
          created_at?: string
          descriptor_en?: string
          descriptor_es?: string
          favicon_url?: string | null
          id?: boolean
          logo_url?: string | null
          privacy_consent_published?: boolean
          privacy_consent_version?: string | null
          production_origin?: string | null
          social_image_url?: string | null
          social_links?: Json
          updated_at?: string
          updated_by?: string | null
          wordmark_text?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      social_metrics_snapshots: {
        Row: {
          account_id: string
          captured_at: string
          collection_method: string
          created_by: string | null
          followers: number | null
          id: string
          source: string
          subscribers: number | null
          total_views: number | null
        }
        Insert: {
          account_id: string
          captured_at?: string
          collection_method?: string
          created_by?: string | null
          followers?: number | null
          id?: string
          source: string
          subscribers?: number | null
          total_views?: number | null
        }
        Update: {
          account_id?: string
          captured_at?: string
          collection_method?: string
          created_by?: string | null
          followers?: number | null
          id?: string
          source?: string
          subscribers?: number | null
          total_views?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "social_metrics_snapshots_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "company_official_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      social_packages: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          article_id: string
          attempts: number
          caption: string
          created_at: string
          feed_container_id: string | null
          feed_path: string | null
          hashtags: string[]
          id: string
          ig_feed_id: string | null
          ig_permalink: string | null
          ig_story_id: string | null
          last_error: string | null
          next_attempt_at: string | null
          posted_at: string | null
          posting_started_at: string | null
          public_url: string
          source_media_id: string | null
          status: string
          story_path: string | null
          updated_at: string
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          article_id: string
          attempts?: number
          caption: string
          created_at?: string
          feed_container_id?: string | null
          feed_path?: string | null
          hashtags?: string[]
          id?: string
          ig_feed_id?: string | null
          ig_permalink?: string | null
          ig_story_id?: string | null
          last_error?: string | null
          next_attempt_at?: string | null
          posted_at?: string | null
          posting_started_at?: string | null
          public_url: string
          source_media_id?: string | null
          status?: string
          story_path?: string | null
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          article_id?: string
          attempts?: number
          caption?: string
          created_at?: string
          feed_container_id?: string | null
          feed_path?: string | null
          hashtags?: string[]
          id?: string
          ig_feed_id?: string | null
          ig_permalink?: string | null
          ig_story_id?: string | null
          last_error?: string | null
          next_attempt_at?: string | null
          posted_at?: string | null
          posting_started_at?: string | null
          public_url?: string
          source_media_id?: string | null
          status?: string
          story_path?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_packages_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_packages_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: true
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_packages_source_media_id_fkey"
            columns: ["source_media_id"]
            isOneToOne: false
            referencedRelation: "media_assets"
            referencedColumns: ["id"]
          },
        ]
      }
      social_post_log: {
        Row: {
          action: string
          created_at: string
          detail: Json
          id: string
          package_id: string | null
        }
        Insert: {
          action: string
          created_at?: string
          detail?: Json
          id?: string
          package_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          detail?: Json
          id?: string
          package_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "social_post_log_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "social_packages"
            referencedColumns: ["id"]
          },
        ]
      }
      social_settings: {
        Row: {
          auto_post: boolean
          consecutive_failures: number
          id: number
          paused: boolean
          updated_at: string
        }
        Insert: {
          auto_post?: boolean
          consecutive_failures?: number
          id?: number
          paused?: boolean
          updated_at?: string
        }
        Update: {
          auto_post?: boolean
          consecutive_failures?: number
          id?: number
          paused?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      source_evidence: {
        Row: {
          authority: Database["public"]["Enums"]["evidence_authority"]
          body_text: string | null
          canonical_url: string
          char_count: number | null
          content_format: string
          content_hash: string | null
          created_at: string
          evidence_kind: Database["public"]["Enums"]["evidence_kind"]
          extraction_error: string | null
          extraction_status: Database["public"]["Enums"]["extraction_status"]
          headings: Json
          id: string
          links: Json
          parent_evidence_id: string | null
          published_at: string | null
          publisher: string | null
          quotes: Json
          retrieved_at: string
          signal_id: string
          source_type: Database["public"]["Enums"]["source_type"] | null
          source_updated_at: string | null
          tier: Database["public"]["Enums"]["source_tier"] | null
          title: string | null
          url: string
          watchlist_item_id: string | null
        }
        Insert: {
          authority: Database["public"]["Enums"]["evidence_authority"]
          body_text?: string | null
          canonical_url: string
          char_count?: number | null
          content_format?: string
          content_hash?: string | null
          created_at?: string
          evidence_kind: Database["public"]["Enums"]["evidence_kind"]
          extraction_error?: string | null
          extraction_status: Database["public"]["Enums"]["extraction_status"]
          headings?: Json
          id?: string
          links?: Json
          parent_evidence_id?: string | null
          published_at?: string | null
          publisher?: string | null
          quotes?: Json
          retrieved_at?: string
          signal_id: string
          source_type?: Database["public"]["Enums"]["source_type"] | null
          source_updated_at?: string | null
          tier?: Database["public"]["Enums"]["source_tier"] | null
          title?: string | null
          url: string
          watchlist_item_id?: string | null
        }
        Update: {
          authority?: Database["public"]["Enums"]["evidence_authority"]
          body_text?: string | null
          canonical_url?: string
          char_count?: number | null
          content_format?: string
          content_hash?: string | null
          created_at?: string
          evidence_kind?: Database["public"]["Enums"]["evidence_kind"]
          extraction_error?: string | null
          extraction_status?: Database["public"]["Enums"]["extraction_status"]
          headings?: Json
          id?: string
          links?: Json
          parent_evidence_id?: string | null
          published_at?: string | null
          publisher?: string | null
          quotes?: Json
          retrieved_at?: string
          signal_id?: string
          source_type?: Database["public"]["Enums"]["source_type"] | null
          source_updated_at?: string | null
          tier?: Database["public"]["Enums"]["source_tier"] | null
          title?: string | null
          url?: string
          watchlist_item_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "source_evidence_parent_evidence_id_fkey"
            columns: ["parent_evidence_id"]
            isOneToOne: false
            referencedRelation: "source_evidence"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "source_evidence_signal_id_fkey"
            columns: ["signal_id"]
            isOneToOne: false
            referencedRelation: "watch_signals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "source_evidence_watchlist_item_id_fkey"
            columns: ["watchlist_item_id"]
            isOneToOne: false
            referencedRelation: "watchlist_items"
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
            foreignKeyName: "sources_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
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
      sponsorship_placements: {
        Row: {
          active: boolean
          article_id: string
          created_at: string
          created_by: string | null
          ends_at: string | null
          id: string
          placement: Database["public"]["Enums"]["placement_key"]
          sponsor_name: string
          starts_at: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          article_id: string
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          placement: Database["public"]["Enums"]["placement_key"]
          sponsor_name: string
          starts_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          article_id?: string
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          placement?: Database["public"]["Enums"]["placement_key"]
          sponsor_name?: string
          starts_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sponsorship_placements_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sponsorship_placements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sponsorship_placements_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      topics: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          fallback_image_id: string | null
          id: string
          is_public: boolean
          name_en: string
          name_es: string
          slug_en: string
          slug_es: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          fallback_image_id?: string | null
          id?: string
          is_public?: boolean
          name_en: string
          name_es: string
          slug_en: string
          slug_es: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          fallback_image_id?: string | null
          id?: string
          is_public?: boolean
          name_en?: string
          name_es?: string
          slug_en?: string
          slug_es?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "topics_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topics_fallback_image_id_fkey"
            columns: ["fallback_image_id"]
            isOneToOne: false
            referencedRelation: "media_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topics_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      translations: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          source_article_id: string
          target_article_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          source_article_id: string
          target_article_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          source_article_id?: string
          target_article_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "translations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "translations_source_article_id_fkey"
            columns: ["source_article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "translations_target_article_id_fkey"
            columns: ["target_article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "translations_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      watch_checks: {
        Row: {
          checked_at: string
          checked_by: string | null
          created_at: string
          error_message: string | null
          id: string
          notes: string | null
          result: Database["public"]["Enums"]["watch_check_result"]
          watchlist_item_id: string
        }
        Insert: {
          checked_at?: string
          checked_by?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          notes?: string | null
          result: Database["public"]["Enums"]["watch_check_result"]
          watchlist_item_id: string
        }
        Update: {
          checked_at?: string
          checked_by?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          notes?: string | null
          result?: Database["public"]["Enums"]["watch_check_result"]
          watchlist_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "watch_checks_checked_by_fkey"
            columns: ["checked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watch_checks_watchlist_item_id_fkey"
            columns: ["watchlist_item_id"]
            isOneToOne: false
            referencedRelation: "watchlist_items"
            referencedColumns: ["id"]
          },
        ]
      }
      watch_signals: {
        Row: {
          article_id: string | null
          assigned_desk: Database["public"]["Enums"]["editorial_desk"] | null
          company_id: string | null
          country_id: string | null
          created_at: string
          created_by: string | null
          discard_reason: string | null
          draft_generated_at: string | null
          entity_suggestions: Json
          fingerprint: string | null
          follow_up_at: string | null
          headline: string
          id: string
          immediate_reason: string | null
          ingest_channel: string
          observed_at: string
          priority: Database["public"]["Enums"]["signal_priority"]
          relevance_explanation: string | null
          relevance_label: string | null
          relevance_score: number | null
          requires_legal_review: boolean
          source_excerpt: string | null
          source_id: string | null
          status: Database["public"]["Enums"]["signal_status"]
          summary: string | null
          triaged_at: string | null
          triaged_by: string | null
          updated_at: string
          updated_by: string | null
          url: string | null
          watch_check_id: string
          watchlist_item_id: string
        }
        Insert: {
          article_id?: string | null
          assigned_desk?: Database["public"]["Enums"]["editorial_desk"] | null
          company_id?: string | null
          country_id?: string | null
          created_at?: string
          created_by?: string | null
          discard_reason?: string | null
          draft_generated_at?: string | null
          entity_suggestions?: Json
          fingerprint?: string | null
          follow_up_at?: string | null
          headline: string
          id?: string
          immediate_reason?: string | null
          ingest_channel?: string
          observed_at?: string
          priority?: Database["public"]["Enums"]["signal_priority"]
          relevance_explanation?: string | null
          relevance_label?: string | null
          relevance_score?: number | null
          requires_legal_review?: boolean
          source_excerpt?: string | null
          source_id?: string | null
          status?: Database["public"]["Enums"]["signal_status"]
          summary?: string | null
          triaged_at?: string | null
          triaged_by?: string | null
          updated_at?: string
          updated_by?: string | null
          url?: string | null
          watch_check_id: string
          watchlist_item_id: string
        }
        Update: {
          article_id?: string | null
          assigned_desk?: Database["public"]["Enums"]["editorial_desk"] | null
          company_id?: string | null
          country_id?: string | null
          created_at?: string
          created_by?: string | null
          discard_reason?: string | null
          draft_generated_at?: string | null
          entity_suggestions?: Json
          fingerprint?: string | null
          follow_up_at?: string | null
          headline?: string
          id?: string
          immediate_reason?: string | null
          ingest_channel?: string
          observed_at?: string
          priority?: Database["public"]["Enums"]["signal_priority"]
          relevance_explanation?: string | null
          relevance_label?: string | null
          relevance_score?: number | null
          requires_legal_review?: boolean
          source_excerpt?: string | null
          source_id?: string | null
          status?: Database["public"]["Enums"]["signal_status"]
          summary?: string | null
          triaged_at?: string | null
          triaged_by?: string | null
          updated_at?: string
          updated_by?: string | null
          url?: string | null
          watch_check_id?: string
          watchlist_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "watch_signals_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watch_signals_check_same_item"
            columns: ["watch_check_id", "watchlist_item_id"]
            isOneToOne: false
            referencedRelation: "watch_checks"
            referencedColumns: ["id", "watchlist_item_id"]
          },
          {
            foreignKeyName: "watch_signals_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watch_signals_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watch_signals_country_id_fkey"
            columns: ["country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watch_signals_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watch_signals_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watch_signals_triaged_by_fkey"
            columns: ["triaged_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watch_signals_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watch_signals_watchlist_item_id_fkey"
            columns: ["watchlist_item_id"]
            isOneToOne: false
            referencedRelation: "watchlist_items"
            referencedColumns: ["id"]
          },
        ]
      }
      watchlist_items: {
        Row: {
          blocks_automation: boolean
          cadence: Database["public"]["Enums"]["watch_cadence"]
          company_id: string | null
          consecutive_failures: number
          content_hash: string | null
          country_id: string | null
          created_at: string
          created_by: string | null
          desk: Database["public"]["Enums"]["editorial_desk"]
          feed_url: string | null
          id: string
          is_competitor: boolean
          items_detected: number
          kind: Database["public"]["Enums"]["watch_kind"]
          label: string
          last_checked_at: string | null
          last_error: string | null
          last_success_at: string | null
          next_due_at: string | null
          normalized_hostname: string
          normalized_url: string
          notes: string | null
          owner_profile_id: string | null
          poll_interval_minutes: number | null
          query_template: string | null
          requires_credentials: boolean
          requires_subscription: boolean
          source_key: string
          source_language: string
          source_type_on_conversion: Database["public"]["Enums"]["source_type"]
          status: Database["public"]["Enums"]["watch_status"]
          tier: Database["public"]["Enums"]["source_tier"]
          updated_at: string
          updated_by: string | null
          url: string
          verification_status: Database["public"]["Enums"]["source_verification_status"]
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          blocks_automation?: boolean
          cadence: Database["public"]["Enums"]["watch_cadence"]
          company_id?: string | null
          consecutive_failures?: number
          content_hash?: string | null
          country_id?: string | null
          created_at?: string
          created_by?: string | null
          desk: Database["public"]["Enums"]["editorial_desk"]
          feed_url?: string | null
          id?: string
          is_competitor?: boolean
          items_detected?: number
          kind: Database["public"]["Enums"]["watch_kind"]
          label: string
          last_checked_at?: string | null
          last_error?: string | null
          last_success_at?: string | null
          next_due_at?: string | null
          normalized_hostname: string
          normalized_url: string
          notes?: string | null
          owner_profile_id?: string | null
          poll_interval_minutes?: number | null
          query_template?: string | null
          requires_credentials?: boolean
          requires_subscription?: boolean
          source_key: string
          source_language: string
          source_type_on_conversion: Database["public"]["Enums"]["source_type"]
          status?: Database["public"]["Enums"]["watch_status"]
          tier: Database["public"]["Enums"]["source_tier"]
          updated_at?: string
          updated_by?: string | null
          url: string
          verification_status?: Database["public"]["Enums"]["source_verification_status"]
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          blocks_automation?: boolean
          cadence?: Database["public"]["Enums"]["watch_cadence"]
          company_id?: string | null
          consecutive_failures?: number
          content_hash?: string | null
          country_id?: string | null
          created_at?: string
          created_by?: string | null
          desk?: Database["public"]["Enums"]["editorial_desk"]
          feed_url?: string | null
          id?: string
          is_competitor?: boolean
          items_detected?: number
          kind?: Database["public"]["Enums"]["watch_kind"]
          label?: string
          last_checked_at?: string | null
          last_error?: string | null
          last_success_at?: string | null
          next_due_at?: string | null
          normalized_hostname?: string
          normalized_url?: string
          notes?: string | null
          owner_profile_id?: string | null
          poll_interval_minutes?: number | null
          query_template?: string | null
          requires_credentials?: boolean
          requires_subscription?: boolean
          source_key?: string
          source_language?: string
          source_type_on_conversion?: Database["public"]["Enums"]["source_type"]
          status?: Database["public"]["Enums"]["watch_status"]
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
            foreignKeyName: "watchlist_items_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watchlist_items_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watchlist_items_country_id_fkey"
            columns: ["country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watchlist_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watchlist_items_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watchlist_items_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watchlist_items_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      global_revenue_preview: {
        Row: {
          accession_number: string | null
          company_id: string | null
          company_slug: string | null
          created_at: string | null
          created_by: string | null
          currency_reported: string | null
          data_status: string | null
          eligible: boolean | null
          filing_date: string | null
          fiscal_year: number | null
          fiscal_year_end: string | null
          fiscal_year_start: string | null
          form_type: string | null
          fx_method: string | null
          fx_rate: number | null
          fx_source: string | null
          growth_pct: number | null
          growth_status: string | null
          id: string | null
          ineligible_reasons: string[] | null
          is_current: boolean | null
          is_public: boolean | null
          legal_name: string | null
          notes: string | null
          origin: string | null
          prev_fiscal_year: number | null
          prev_revenue_reported: number | null
          preview_rank: number | null
          reporting_basis: string | null
          retrieved_at: string | null
          revenue_reported: number | null
          revenue_usd: number | null
          review_reason: string | null
          review_status: string | null
          sec_cik: string | null
          source_id: string | null
          source_quality: string | null
          source_url: string | null
          taxonomy: string | null
          trade_name: string | null
          updated_at: string | null
          xbrl_concept: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_financials_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_financials_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "internal_companies_needing_regularization"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_financials_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_companies_needing_regularization: {
        Row: {
          id: string | null
          legal_name: string | null
          missing_required_facts: string[] | null
          slug: string | null
        }
        Insert: {
          id?: string | null
          legal_name?: string | null
          missing_required_facts?: never
          slug?: string | null
        }
        Update: {
          id?: string | null
          legal_name?: string | null
          missing_required_facts?: never
          slug?: string | null
        }
        Relationships: []
      }
      public_article_companies: {
        Row: {
          article_language:
            | Database["public"]["Enums"]["article_language"]
            | null
          article_slug: string | null
          company_slug: string | null
        }
        Relationships: []
      }
      public_article_corrections: {
        Row: {
          article_language:
            | Database["public"]["Enums"]["article_language"]
            | null
          article_slug: string | null
          corrected_at: string | null
          correction_text: string | null
        }
        Relationships: []
      }
      public_article_countries: {
        Row: {
          article_language:
            | Database["public"]["Enums"]["article_language"]
            | null
          article_slug: string | null
          iso_code: string | null
          name_en: string | null
          name_es: string | null
          slug_en: string | null
          slug_es: string | null
        }
        Relationships: []
      }
      public_article_people: {
        Row: {
          article_language:
            | Database["public"]["Enums"]["article_language"]
            | null
          article_slug: string | null
          full_name: string | null
          person_slug: string | null
        }
        Relationships: []
      }
      public_article_redirects: {
        Row: {
          article_language:
            | Database["public"]["Enums"]["article_language"]
            | null
          current_slug: string | null
          nature: Database["public"]["Enums"]["article_nature"] | null
          old_slug: string | null
        }
        Relationships: []
      }
      public_article_sources: {
        Row: {
          archive_url: string | null
          article_language:
            | Database["public"]["Enums"]["article_language"]
            | null
          article_slug: string | null
          is_primary: boolean | null
          publication_name: string | null
          published_date: string | null
          role: Database["public"]["Enums"]["source_role"] | null
          source_language: string | null
          source_title: string | null
          url: string | null
        }
        Relationships: []
      }
      public_article_topics: {
        Row: {
          article_language:
            | Database["public"]["Enums"]["article_language"]
            | null
          article_slug: string | null
          name_en: string | null
          name_es: string | null
          slug_en: string | null
          slug_es: string | null
        }
        Relationships: []
      }
      public_article_translations: {
        Row: {
          source_language:
            | Database["public"]["Enums"]["article_language"]
            | null
          source_slug: string | null
          target_language:
            | Database["public"]["Enums"]["article_language"]
            | null
          target_slug: string | null
        }
        Relationships: []
      }
      public_authors: {
        Row: {
          bio_en: string | null
          bio_es: string | null
          credentials: string | null
          display_name: string | null
          public_links: Json | null
          slug: string | null
        }
        Insert: {
          bio_en?: string | null
          bio_es?: string | null
          credentials?: string | null
          display_name?: string | null
          public_links?: Json | null
          slug?: string | null
        }
        Update: {
          bio_en?: string | null
          bio_es?: string | null
          credentials?: string | null
          display_name?: string | null
          public_links?: Json | null
          slug?: string | null
        }
        Relationships: []
      }
      public_companies: {
        Row: {
          category: string | null
          founded_year: number | null
          legal_name: string | null
          origin_country_iso: string | null
          parent_company_slug: string | null
          slug: string | null
          status: string | null
          trade_name: string | null
        }
        Insert: {
          category?: never
          founded_year?: never
          legal_name?: never
          origin_country_iso?: never
          parent_company_slug?: never
          slug?: string | null
          status?: never
          trade_name?: never
        }
        Update: {
          category?: never
          founded_year?: never
          legal_name?: never
          origin_country_iso?: never
          parent_company_slug?: never
          slug?: string | null
          status?: never
          trade_name?: never
        }
        Relationships: []
      }
      public_company_domains: {
        Row: {
          company_slug: string | null
          domain_type: Database["public"]["Enums"]["domain_type"] | null
          normalized_domain: string | null
        }
        Relationships: []
      }
      public_company_fact_evidence: {
        Row: {
          archive_url: string | null
          company_slug: string | null
          field_key: string | null
          publication_name: string | null
          published_date: string | null
          source_title: string | null
          source_type: Database["public"]["Enums"]["source_type"] | null
          url: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_fact_sources_field_key_fkey"
            columns: ["field_key"]
            isOneToOne: false
            referencedRelation: "company_fact_fields"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "company_fact_sources_field_key_fkey"
            columns: ["field_key"]
            isOneToOne: false
            referencedRelation: "public_company_facts"
            referencedColumns: ["field_key"]
          },
        ]
      }
      public_company_facts: {
        Row: {
          company_slug: string | null
          display_order: number | null
          field_key: string | null
          label_en: string | null
          label_es: string | null
          valid_from: string | null
          valid_to: string | null
          value: Json | null
          value_type:
            | Database["public"]["Enums"]["company_fact_value_type"]
            | null
        }
        Relationships: []
      }
      public_company_markets: {
        Row: {
          company_slug: string | null
          entry_date: string | null
          exit_date: string | null
          iso_code: string | null
          name_en: string | null
          name_es: string | null
          operation_type: string | null
          source_date: string | null
          source_publication: string | null
          source_title: string | null
          source_url: string | null
          status: Database["public"]["Enums"]["market_status"] | null
        }
        Relationships: []
      }
      public_company_people: {
        Row: {
          company_slug: string | null
          end_date: string | null
          full_name: string | null
          person_slug: string | null
          rank_title: string | null
          role_title: string | null
          source_date: string | null
          source_publication: string | null
          source_title: string | null
          source_url: string | null
          start_date: string | null
        }
        Relationships: []
      }
      public_countries: {
        Row: {
          iso_code: string | null
          name_en: string | null
          name_es: string | null
          region: string | null
          slug_en: string | null
          slug_es: string | null
        }
        Insert: {
          iso_code?: string | null
          name_en?: string | null
          name_es?: string | null
          region?: string | null
          slug_en?: string | null
          slug_es?: string | null
        }
        Update: {
          iso_code?: string | null
          name_en?: string | null
          name_es?: string | null
          region?: string | null
          slug_en?: string | null
          slug_es?: string | null
        }
        Relationships: []
      }
      public_editorial_articles: {
        Row: {
          article_language:
            | Database["public"]["Enums"]["article_language"]
            | null
          author_name: string | null
          author_slug: string | null
          body_html: string | null
          dek: string | null
          format: Database["public"]["Enums"]["article_format"] | null
          has_corrections: boolean | null
          image_alt: string | null
          image_caption: string | null
          image_credit: string | null
          image_height: number | null
          image_path: string | null
          image_width: number | null
          primary_source_date: string | null
          primary_source_publication: string | null
          primary_source_title: string | null
          primary_source_url: string | null
          published_at: string | null
          slug: string | null
          title: string | null
          updated_at: string | null
        }
        Relationships: []
      }
      public_global_revenue: {
        Row: {
          company_slug: string | null
          details: Json | null
          fiscal_year: number | null
          is_new: boolean | null
          legal_name: string | null
          methodology_version: string | null
          period_label: string | null
          previous_rank: number | null
          published_at: string | null
          rank: number | null
          rank_change: number | null
          revenue_usd: number | null
          trade_name: string | null
        }
        Relationships: []
      }
      public_glossary_terms: {
        Row: {
          counterpart_language:
            | Database["public"]["Enums"]["article_language"]
            | null
          counterpart_slug: string | null
          definition_html: string | null
          slug: string | null
          term: string | null
          term_language: Database["public"]["Enums"]["article_language"] | null
        }
        Relationships: []
      }
      public_institutional_pages: {
        Row: {
          body_html: string | null
          page_key: Database["public"]["Enums"]["institutional_page_key"] | null
          page_language: Database["public"]["Enums"]["article_language"] | null
          published_at: string | null
          summary: string | null
          title: string | null
          updated_at: string | null
          version: string | null
        }
        Relationships: []
      }
      public_partner_articles: {
        Row: {
          article_language:
            | Database["public"]["Enums"]["article_language"]
            | null
          author_name: string | null
          author_slug: string | null
          body_html: string | null
          dek: string | null
          format: Database["public"]["Enums"]["article_format"] | null
          has_corrections: boolean | null
          image_alt: string | null
          image_credit: string | null
          image_height: number | null
          image_path: string | null
          image_width: number | null
          is_partner_content: boolean | null
          partner_disclosure: string | null
          partner_type: Database["public"]["Enums"]["partner_type"] | null
          primary_source_date: string | null
          primary_source_publication: string | null
          primary_source_title: string | null
          primary_source_url: string | null
          published_at: string | null
          slug: string | null
          title: string | null
          updated_at: string | null
        }
        Relationships: []
      }
      public_people: {
        Row: {
          biography_en: string | null
          biography_es: string | null
          country_iso: string | null
          full_name: string | null
          person_type: Database["public"]["Enums"]["person_type"] | null
          public_links: Json | null
          slug: string | null
        }
        Relationships: []
      }
      public_ranking_corrections: {
        Row: {
          created_at: string | null
          edition_slug: string | null
          public_note: string | null
        }
        Relationships: []
      }
      public_ranking_entries: {
        Row: {
          company_slug: string | null
          country_iso: string | null
          edition_slug: string | null
          person_slug: string | null
          position: number | null
          score: number | null
        }
        Relationships: []
      }
      public_ranking_entry_metrics: {
        Row: {
          calculation_note: string | null
          captured_at: string | null
          contribution: number | null
          edition_slug: string | null
          favorable_direction: string | null
          figure_basis: Database["public"]["Enums"]["figure_basis"] | null
          label_en: string | null
          label_es: string | null
          methodology_version: string | null
          metric_key: string | null
          normalized_value: number | null
          position: number | null
          raw_value: number | null
          source_publication: string | null
          source_title: string | null
          source_url: string | null
          unit: string | null
          weight: number | null
        }
        Relationships: [
          {
            foreignKeyName: "metric_snapshots_metric_key_fkey"
            columns: ["metric_key"]
            isOneToOne: false
            referencedRelation: "metric_definitions"
            referencedColumns: ["metric_key"]
          },
        ]
      }
      public_rankings: {
        Row: {
          cutoff_date: string | null
          methodology_description_en: string | null
          methodology_description_es: string | null
          methodology_name_en: string | null
          methodology_name_es: string | null
          methodology_slug: string | null
          methodology_version: string | null
          participant_kind: string | null
          published_at: string | null
          score_method: string | null
          slug: string | null
          title_en: string | null
          title_es: string | null
        }
        Relationships: []
      }
      public_site_settings: {
        Row: {
          contact_corrections: string | null
          contact_editorial: string | null
          contact_partnerships: string | null
          descriptor_en: string | null
          descriptor_es: string | null
          favicon_url: string | null
          forms_enabled: boolean | null
          logo_url: string | null
          privacy_consent_version: string | null
          production_origin: string | null
          social_image_url: string | null
          social_links: Json | null
          wordmark_text: string | null
        }
        Relationships: []
      }
      public_sponsorship_placements: {
        Row: {
          article_language:
            | Database["public"]["Enums"]["article_language"]
            | null
          article_slug: string | null
          dek: string | null
          placement: Database["public"]["Enums"]["placement_key"] | null
          sponsor_name: string | null
          title: string | null
        }
        Relationships: []
      }
      public_topics: {
        Row: {
          name_en: string | null
          name_es: string | null
          slug_en: string | null
          slug_es: string | null
        }
        Insert: {
          name_en?: string | null
          name_es?: string | null
          slug_en?: string | null
          slug_es?: string | null
        }
        Update: {
          name_en?: string | null
          name_es?: string | null
          slug_en?: string | null
          slug_es?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      admin_verification_queue: {
        Args: {
          p_blocker?: string
          p_page?: number
          p_priority?: string
          p_q?: string
          p_retry?: string
          p_run?: string
          p_state?: string
          p_sub?: string
          p_visibility?: string
        }
        Returns: Json
      }
      article_advisories: { Args: { p_article_id: string }; Returns: string[] }
      article_fallback_image_resolves: {
        Args: { p_article_id: string }
        Returns: boolean
      }
      article_forcing_conditions: {
        Args: { p_article_id: string }
        Returns: string[]
      }
      article_publication_blockers: {
        Args: { p_article_id: string }
        Returns: string[]
      }
      article_transition_allowed: {
        Args: {
          p_from: Database["public"]["Enums"]["article_state"]
          p_to: Database["public"]["Enums"]["article_state"]
        }
        Returns: boolean
      }
      article_verification_state: {
        Args: { p_article: string }
        Returns: string
      }
      check_article_primary_source: {
        Args: { p_article_id: string }
        Returns: undefined
      }
      check_watch_check_signals: {
        Args: { p_check_id: string }
        Returns: undefined
      }
      company_directory: {
        Args: { p_letter?: string; p_page?: number; p_q?: string }
        Returns: {
          category: string
          legal_name: string
          origin_country_iso: string
          slug: string
          status: string
          total: number
          trade_name: string
        }[]
      }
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
      company_names: {
        Args: { p_slugs: string[] }
        Returns: {
          category: string
          legal_name: string
          origin_country_iso: string
          slug: string
          trade_name: string
        }[]
      }
      company_profile: {
        Args: { p_slug: string }
        Returns: {
          category: string | null
          founded_year: number | null
          legal_name: string | null
          origin_country_iso: string | null
          parent_company_slug: string | null
          slug: string | null
          status: string | null
          trade_name: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "public_companies"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      company_publication_blockers: {
        Args: { p_company_id: string }
        Returns: string[]
      }
      company_related: { Args: { p_slug: string }; Returns: Json }
      company_search: {
        Args: { p_q: string }
        Returns: {
          legal_name: string
          slug: string
          trade_name: string
        }[]
      }
      complete_article_verification: {
        Args: { p_article: string; p_notes: string }
        Returns: string
      }
      confirm_pending_media: {
        Args: {
          p_height: number
          p_media: string
          p_note: string
          p_variants: Json
          p_width: number
        }
        Returns: undefined
      }
      content_fingerprint: {
        Args: {
          p_body: string
          p_dek: string
          p_primary: string
          p_title: string
        }
        Returns: string
      }
      convert_signal_to_article: {
        Args: {
          p_article_id: string
          p_role?: Database["public"]["Enums"]["source_role"]
          p_signal_id: string
        }
        Returns: string
      }
      editorial_import_article_fp: { Args: { p_id: string }; Returns: string }
      engine_acquire_lease: {
        Args: { p_holder: string; p_seconds?: number }
        Returns: boolean
      }
      engine_acquire_media_lease: {
        Args: { p_holder: string }
        Returns: boolean
      }
      engine_auto_create_draft: {
        Args: {
          p_author: string
          p_body: string
          p_dek: string
          p_seo_description: string
          p_seo_title: string
          p_signal: string
          p_slug: string
          p_title: string
        }
        Returns: string
      }
      engine_auto_verify: {
        Args: { p_article: string; p_notes: string }
        Returns: string
      }
      engine_create_draft: {
        Args: {
          p_author: string
          p_body: string
          p_dek: string
          p_language: Database["public"]["Enums"]["article_language"]
          p_seo_description: string
          p_seo_title: string
          p_signal: string
          p_slug: string
          p_title: string
        }
        Returns: string
      }
      engine_due_items: {
        Args: { p_limit?: number; p_only?: string }
        Returns: {
          consecutive_failures: number
          content_hash: string
          feed_url: string
          id: string
          url: string
        }[]
      }
      engine_record_failure: {
        Args: { p_item: string; p_message: string; p_run: string }
        Returns: number
      }
      engine_record_run: {
        Args: {
          p_content_hash?: string
          p_item: string
          p_items: Json
          p_run: string
        }
        Returns: Json
      }
      engine_release_lease: { Args: { p_holder: string }; Returns: undefined }
      engine_release_media_lease: {
        Args: { p_holder: string }
        Returns: undefined
      }
      engine_verify_token: { Args: { p_token: string }; Returns: boolean }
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
      evidence_url_key: { Args: { p: string }; Returns: string }
      fact_value_matches_type: {
        Args: {
          p_type: Database["public"]["Enums"]["company_fact_value_type"]
          p_value: Json
        }
        Returns: boolean
      }
      fail_article_verification: {
        Args: { p_article: string; p_reason: string }
        Returns: string
      }
      import_company_evidence: {
        Args: {
          p_authorizer: string
          p_batch: string
          p_facts: Json
          p_file: string
          p_sources: Json
        }
        Returns: Json
      }
      import_editorial_batch: { Args: { p: Json }; Returns: Json }
      is_commercial_metric_text: { Args: { p: string }; Returns: boolean }
      is_http_url: { Args: { p: string }; Returns: boolean }
      is_link_array: { Args: { p: Json }; Returns: boolean }
      is_official_hostname: {
        Args: { p_company_id: string; p_hostname: string }
        Returns: boolean
      }
      is_portal_rss_article: { Args: { p_article: string }; Returns: boolean }
      is_privileged_context: { Args: never; Returns: boolean }
      is_public_citation_role: {
        Args: { p: Database["public"]["Enums"]["source_role"] }
        Returns: boolean
      }
      is_safe_html: { Args: { p: string }; Returns: boolean }
      is_valid_bcp47: { Args: { p: string }; Returns: boolean }
      is_valid_hostname: { Args: { p: string }; Returns: boolean }
      market_companies: {
        Args: { p_iso: string }
        Returns: {
          company_slug: string | null
          entry_date: string | null
          exit_date: string | null
          iso_code: string | null
          name_en: string | null
          name_es: string | null
          operation_type: string | null
          source_date: string | null
          source_publication: string | null
          source_title: string | null
          source_url: string | null
          status: Database["public"]["Enums"]["market_status"] | null
        }[]
        SetofOptions: {
          from: "*"
          to: "public_company_markets"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      market_countries: {
        Args: never
        Returns: {
          iso_code: string
          name_en: string
          name_es: string
        }[]
      }
      media_publication_problems: {
        Args: {
          p_alt_override?: string
          p_lang: Database["public"]["Enums"]["article_language"]
          p_media: string
        }
        Returns: string[]
      }
      normalize_headline: { Args: { p: string }; Returns: string }
      normalize_hostname: { Args: { p: string }; Returns: string }
      normalize_url: { Args: { p: string }; Returns: string }
      participant_kind: {
        Args: { p_company: string; p_country: string; p_person: string }
        Returns: string
      }
      person_companies: {
        Args: { p_person_slug: string }
        Returns: {
          company_slug: string | null
          end_date: string | null
          full_name: string | null
          person_slug: string | null
          rank_title: string | null
          role_title: string | null
          source_date: string | null
          source_publication: string | null
          source_title: string | null
          source_url: string | null
          start_date: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "public_company_people"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      person_public_eligible: {
        Args: { p_person_id: string }
        Returns: boolean
      }
      portal_rss_create_draft: {
        Args: {
          p_body: string
          p_language: string
          p_signal: string
          p_source_body: string
          p_source_date?: string
          p_title: string
        }
        Returns: string
      }
      portal_rss_localize: {
        Args: {
          p_article: string
          p_body: string
          p_language: string
          p_title: string
        }
        Returns: string
      }
      portal_rss_publish: { Args: { p_article: string }; Returns: boolean }
      public_revenue_ranking: {
        Args: { p_slug?: string; p_year?: number }
        Returns: {
          company_slug: string
          details: Json
          fiscal_year: number
          is_new: boolean
          methodology_version: string
          rank: number
          rank_change: number
          revenue_usd: number
          trade_name: string
        }[]
      }
      publish_due_articles: {
        Args: { p_limit?: number }
        Returns: {
          article_id: string
          error: string
          published: boolean
        }[]
      }
      publish_global_revenue: {
        Args: { p_fiscal_year: number }
        Returns: string
      }
      ranking_edition_blockers: {
        Args: { p_edition_id: string }
        Returns: string[]
      }
      ranking_edition_editable: {
        Args: { p_edition_id: string }
        Returns: boolean
      }
      ranking_edition_snapshot: {
        Args: { p_edition_id: string }
        Returns: Json
      }
      record_article_regeneration: {
        Args: {
          p_article: string
          p_details: Json
          p_previous_revision: string
        }
        Returns: undefined
      }
      record_company_verification: { Args: { p: Json }; Returns: Json }
      record_watch_check: {
        Args: {
          p_error_message: string
          p_item_id: string
          p_notes: string
          p_result: Database["public"]["Enums"]["watch_check_result"]
          p_signals: Json
        }
        Returns: string
      }
      refresh_watch_next_due: { Args: never; Returns: number }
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
      rollback_company_evidence: { Args: { p_batch: string }; Returns: Json }
      rollback_editorial_batch: { Args: { p_batch_id: string }; Returns: Json }
      sanitize_html: { Args: { p: string }; Returns: string }
      set_article_primary_source: {
        Args: { p_article_id: string; p_source_id: string }
        Returns: string
      }
      social_recover_stale_posts: { Args: never; Returns: number }
      source_satisfies_policy: {
        Args: {
          p_company_id: string
          p_policy: Database["public"]["Enums"]["evidence_policy"]
          p_source_id: string
        }
        Returns: boolean
      }
      sources_independent: {
        Args: { p_a: string; p_b: string }
        Returns: boolean
      }
      verification_acquire_lease: {
        Args: { p_holder: string; p_seconds: number }
        Returns: boolean
      }
      verification_c_subreason: { Args: { p_reason: string }; Returns: string }
      verification_candidates: {
        Args: { p_limit: number }
        Returns: {
          company_id: string
        }[]
      }
      verification_release_lease: {
        Args: { p_holder: string }
        Returns: undefined
      }
      watch_cadence_interval: {
        Args: { p: Database["public"]["Enums"]["watch_cadence"] }
        Returns: string
      }
      watch_next_due: {
        Args: {
          p_cadence: Database["public"]["Enums"]["watch_cadence"]
          p_current: string
          p_last_checked: string
          p_status: Database["public"]["Enums"]["watch_status"]
          p_verification: Database["public"]["Enums"]["source_verification_status"]
        }
        Returns: string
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
      article_language: "en" | "es" | "pt" | "de" | "fr"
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
      contact_method:
        | "email"
        | "contact_form"
        | "phone"
        | "press_portal"
        | "other"
      content_state: "draft" | "published"
      domain_status: "unverified" | "verified" | "rejected"
      domain_type: "corporate" | "market" | "legacy" | "other"
      editorial_desk:
        | "direction"
        | "global_monitoring"
        | "latam"
        | "asia_pacific"
        | "legal_compliance"
      editorial_risk: "routine" | "enhanced"
      evidence_authority: "primary" | "secondary" | "discovery_only"
      evidence_kind: "discovery_excerpt" | "full_source" | "related_document"
      evidence_policy:
        | "official_company"
        | "authoritative_external"
        | "official_or_authoritative"
      extraction_status:
        | "ok"
        | "partial"
        | "robots_blocked"
        | "login_required"
        | "paywalled"
        | "anti_bot"
        | "network_error"
        | "unsupported_format"
        | "parse_failed"
        | "too_large"
        | "not_attempted"
      figure_basis: "audited" | "company_reported" | "editorially_estimated"
      image_rights_status:
        | "owned"
        | "licensed"
        | "official_press_confirmed"
        | "rights_not_confirmed"
        | "editorial_source"
      inquiry_status: "new" | "in_progress" | "closed" | "spam"
      institutional_page_key:
        | "about"
        | "editorial_policy"
        | "sources_verification"
        | "corrections_policy"
        | "partner_policy"
        | "contact"
        | "privacy"
        | "terms"
      market_status: "operating" | "announced" | "pre_launch" | "withdrawn"
      newsletter_status:
        | "pending_provider_confirmation"
        | "subscribed"
        | "unsubscribed"
        | "suppressed"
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
      placement_key: "home_partner" | "article_footer" | "partner_index"
      ranking_state: "draft" | "in_review" | "published" | "archived"
      response_status:
        | "requested"
        | "received"
        | "declined"
        | "no_response"
        | "not_required"
        | "satisfied_by_existing_company_statement"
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
      verification_outcome: "completed" | "failed"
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
      article_language: ["en", "es", "pt", "de", "fr"],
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
      contact_method: [
        "email",
        "contact_form",
        "phone",
        "press_portal",
        "other",
      ],
      content_state: ["draft", "published"],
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
      evidence_authority: ["primary", "secondary", "discovery_only"],
      evidence_kind: ["discovery_excerpt", "full_source", "related_document"],
      evidence_policy: [
        "official_company",
        "authoritative_external",
        "official_or_authoritative",
      ],
      extraction_status: [
        "ok",
        "partial",
        "robots_blocked",
        "login_required",
        "paywalled",
        "anti_bot",
        "network_error",
        "unsupported_format",
        "parse_failed",
        "too_large",
        "not_attempted",
      ],
      figure_basis: ["audited", "company_reported", "editorially_estimated"],
      image_rights_status: [
        "owned",
        "licensed",
        "official_press_confirmed",
        "rights_not_confirmed",
        "editorial_source",
      ],
      inquiry_status: ["new", "in_progress", "closed", "spam"],
      institutional_page_key: [
        "about",
        "editorial_policy",
        "sources_verification",
        "corrections_policy",
        "partner_policy",
        "contact",
        "privacy",
        "terms",
      ],
      market_status: ["operating", "announced", "pre_launch", "withdrawn"],
      newsletter_status: [
        "pending_provider_confirmation",
        "subscribed",
        "unsubscribed",
        "suppressed",
      ],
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
      placement_key: ["home_partner", "article_footer", "partner_index"],
      ranking_state: ["draft", "in_review", "published", "archived"],
      response_status: [
        "requested",
        "received",
        "declined",
        "no_response",
        "not_required",
        "satisfied_by_existing_company_statement",
      ],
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
      verification_outcome: ["completed", "failed"],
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
