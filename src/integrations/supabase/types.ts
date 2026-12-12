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
      cg_account_flags: {
        Row: {
          designation_chosen_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          designation_chosen_at?: string
          user_id: string
        }
        Update: {
          designation_chosen_at?: string
          user_id?: string
        }
        Relationships: []
      }
      cg_child_changes: {
        Row: {
          actor_user_id: string | null
          changed_at: string
          child_id: string
          field: string
          id: string
          new_value: string | null
          note: string | null
          old_value: string | null
          seen_at: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          changed_at?: string
          child_id: string
          field: string
          id?: string
          new_value?: string | null
          note?: string | null
          old_value?: string | null
          seen_at?: string | null
          source: string
        }
        Update: {
          actor_user_id?: string | null
          changed_at?: string
          child_id?: string
          field?: string
          id?: string
          new_value?: string | null
          note?: string | null
          old_value?: string | null
          seen_at?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "cg_child_changes_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "cg_children"
            referencedColumns: ["id"]
          },
        ]
      }
      cg_child_guardians: {
        Row: {
          child_id: string
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          child_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          child_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cg_child_guardians_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "cg_children"
            referencedColumns: ["id"]
          },
        ]
      }
      cg_children: {
        Row: {
          activities: string[]
          code_school_slug: string | null
          created_at: string
          first_name: string
          first_norm: string | null
          grade: string | null
          guardian_attested_at: string | null
          guardian_email: string
          guardian_user_id: string
          id: string
          is_demo: boolean | null
          last_name: string
          last_norm: string | null
          program_slug: string | null
          recheck_requested_at: string | null
          school_confirmed_at: string | null
          school_slug: string | null
          search_consent: boolean
          search_consent_at: string | null
          share_activity_slug: string
          status: string
          summer_answered_year: number | null
          summer_auto: boolean
          summer_league_slug: string | null
          summer_team_slug: string | null
          summer_until: string | null
          support_code: string
          team_slug: string | null
          verified_at: string | null
          verified_via: string | null
        }
        ComputedFields: never
        Insert: {
          activities?: string[]
          code_school_slug?: string | null
          created_at?: string
          first_name: string
          first_norm?: never
          grade?: string | null
          guardian_attested_at?: string | null
          guardian_email?: string
          guardian_user_id: string
          id?: string
          is_demo?: never
          last_name: string
          last_norm?: never
          program_slug?: string | null
          recheck_requested_at?: string | null
          school_confirmed_at?: string | null
          school_slug?: string | null
          search_consent?: boolean
          search_consent_at?: string | null
          share_activity_slug?: string
          status?: string
          summer_answered_year?: number | null
          summer_auto?: boolean
          summer_league_slug?: string | null
          summer_team_slug?: string | null
          summer_until?: string | null
          support_code?: string
          team_slug?: string | null
          verified_at?: string | null
          verified_via?: string | null
        }
        Update: {
          activities?: string[]
          code_school_slug?: string | null
          created_at?: string
          first_name?: string
          first_norm?: never
          grade?: string | null
          guardian_attested_at?: string | null
          guardian_email?: string
          guardian_user_id?: string
          id?: string
          is_demo?: never
          last_name?: string
          last_norm?: never
          program_slug?: string | null
          recheck_requested_at?: string | null
          school_confirmed_at?: string | null
          school_slug?: string | null
          search_consent?: boolean
          search_consent_at?: string | null
          share_activity_slug?: string
          status?: string
          summer_answered_year?: number | null
          summer_auto?: boolean
          summer_league_slug?: string | null
          summer_team_slug?: string | null
          summer_until?: string | null
          support_code?: string
          team_slug?: string | null
          verified_at?: string | null
          verified_via?: string | null
        }
        Relationships: []
      }
      cg_claim_attempts: {
        Row: {
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      cg_claim_batches: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_demo: boolean
          label: string
          school_slug: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_demo?: boolean
          label: string
          school_slug: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_demo?: boolean
          label?: string
          school_slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "cg_claim_batches_school_slug_fkey"
            columns: ["school_slug"]
            isOneToOne: false
            referencedRelation: "cg_programs"
            referencedColumns: ["slug"]
          },
        ]
      }
      cg_claim_codes: {
        Row: {
          batch_id: string
          child_id: string | null
          claimed_at: string | null
          claimed_by_user: string | null
          code: string
          created_at: string
          is_demo: boolean
          replaced_by: string | null
          school_slug: string
          status: string
          unlinked_at: string | null
          voided_at: string | null
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          child_id?: string | null
          claimed_at?: string | null
          claimed_by_user?: string | null
          code: string
          created_at?: string
          is_demo?: boolean
          replaced_by?: string | null
          school_slug: string
          status?: string
          unlinked_at?: string | null
          voided_at?: string | null
        }
        Update: {
          batch_id?: string
          child_id?: string | null
          claimed_at?: string | null
          claimed_by_user?: string | null
          code?: string
          created_at?: string
          is_demo?: boolean
          replaced_by?: string | null
          school_slug?: string
          status?: string
          unlinked_at?: string | null
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cg_claim_codes_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "cg_claim_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cg_claim_codes_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "cg_children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cg_claim_codes_school_slug_fkey"
            columns: ["school_slug"]
            isOneToOne: false
            referencedRelation: "cg_programs"
            referencedColumns: ["slug"]
          },
        ]
      }
      cg_claim_disputes: {
        Row: {
          action: string
          actor_email: string
          actor_role: string
          actor_user_id: string
          child_id: string | null
          code: string
          created_at: string
          guardian_user_id: string | null
          id: string
          is_demo: boolean
          reason: string
          replacement_code: string | null
          school_slug: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_email: string
          actor_role: string
          actor_user_id: string
          child_id?: string | null
          code: string
          created_at?: string
          guardian_user_id?: string | null
          id?: string
          is_demo?: boolean
          reason?: string
          replacement_code?: string | null
          school_slug: string
        }
        Update: {
          action?: string
          actor_email?: string
          actor_role?: string
          actor_user_id?: string
          child_id?: string | null
          code?: string
          created_at?: string
          guardian_user_id?: string | null
          id?: string
          is_demo?: boolean
          reason?: string
          replacement_code?: string | null
          school_slug?: string
        }
        Relationships: []
      }
      cg_designation_changes: {
        Row: {
          actor_user_id: string | null
          changed_at: string
          id: string
          new_target: string | null
          new_type: string
          note: string | null
          old_target: string | null
          old_type: string
          seen_at: string | null
          source: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          changed_at?: string
          id?: string
          new_target?: string | null
          new_type: string
          note?: string | null
          old_target?: string | null
          old_type: string
          seen_at?: string | null
          source: string
          user_id: string
        }
        Update: {
          actor_user_id?: string | null
          changed_at?: string
          id?: string
          new_target?: string | null
          new_type?: string
          note?: string | null
          old_target?: string | null
          old_type?: string
          seen_at?: string | null
          source?: string
          user_id?: string
        }
        Relationships: []
      }
      cg_designations: {
        Row: {
          id: string
          target_id: string | null
          type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          target_id?: string | null
          type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          id?: string
          target_id?: string | null
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      cg_drive_lists: {
        Row: {
          cart: NonNullable<Json>
          household: NonNullable<Json>
          items: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cart?: NonNullable<Json>
          household?: NonNullable<Json>
          items?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          cart?: NonNullable<Json>
          household?: NonNullable<Json>
          items?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      cg_drive_notify: {
        Row: {
          created_at: string
          email: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
        }
        Relationships: []
      }
      cg_drive_order_items: {
        Row: {
          brand: string
          child_share_per_unit: number
          contribution_per_unit: number
          contribution_total: number
          created_at: string
          drive_section: string
          id: string
          image_url: string | null
          line_subtotal: number
          order_id: string
          product_id: string
          product_name: string
          qty: number
          team_share_per_unit: number
          unit_price: number
          unit_size: string
        }
        ComputedFields: never
        Insert: {
          brand: string
          child_share_per_unit: number
          contribution_per_unit: number
          contribution_total: number
          created_at?: string
          drive_section: string
          id?: string
          image_url?: string | null
          line_subtotal: number
          order_id: string
          product_id: string
          product_name: string
          qty: number
          team_share_per_unit: number
          unit_price: number
          unit_size?: string
        }
        Update: {
          brand?: string
          child_share_per_unit?: number
          contribution_per_unit?: number
          contribution_total?: number
          created_at?: string
          drive_section?: string
          id?: string
          image_url?: string | null
          line_subtotal?: number
          order_id?: string
          product_id?: string
          product_name?: string
          qty?: number
          team_share_per_unit?: number
          unit_price?: number
          unit_size?: string
        }
        Relationships: [
          {
            foreignKeyName: "cg_drive_order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "cg_drive_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      cg_drive_orders: {
        Row: {
          cgef_contribution: number
          cgef_source: string | null
          child_contribution: number
          child_first_name: string | null
          child_id: string | null
          child_program_slug: string | null
          child_team_name: string | null
          child_team_slug: string | null
          contribution_total: number
          created_at: string
          customer_email: string
          designee_contribution: number
          designee_id: string | null
          designee_name: string
          designee_type: string
          drive_quarter: string
          fee: number
          id: string
          is_demo: boolean | null
          order_number: string
          order_type: string
          paid_at: string | null
          school_activity_name: string | null
          school_activity_slug: string | null
          school_contribution: number
          school_name: string | null
          school_payee_name: string | null
          school_slug: string | null
          status: string
          stripe_checkout_session_id: string | null
          stripe_payment_intent_id: string | null
          subtotal: number
          tax: number
          team_contribution: number
          team_stripe_account_id: string | null
          total: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cgef_contribution?: number
          cgef_source?: string | null
          child_contribution?: number
          child_first_name?: string | null
          child_id?: string | null
          child_program_slug?: string | null
          child_team_name?: string | null
          child_team_slug?: string | null
          contribution_total: number
          created_at?: string
          customer_email: string
          designee_contribution?: number
          designee_id?: string | null
          designee_name: string
          designee_type: string
          drive_quarter?: string
          fee: number
          id?: string
          is_demo?: never
          order_number?: string
          order_type?: string
          paid_at?: string | null
          school_activity_name?: string | null
          school_activity_slug?: string | null
          school_contribution?: number
          school_name?: string | null
          school_payee_name?: string | null
          school_slug?: string | null
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          subtotal: number
          tax?: number
          team_contribution?: number
          team_stripe_account_id?: string | null
          total?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          cgef_contribution?: number
          cgef_source?: string | null
          child_contribution?: number
          child_first_name?: string | null
          child_id?: string | null
          child_program_slug?: string | null
          child_team_name?: string | null
          child_team_slug?: string | null
          contribution_total?: number
          created_at?: string
          customer_email?: string
          designee_contribution?: number
          designee_id?: string | null
          designee_name?: string
          designee_type?: string
          drive_quarter?: string
          fee?: number
          id?: string
          is_demo?: never
          order_number?: string
          order_type?: string
          paid_at?: string | null
          school_activity_name?: string | null
          school_activity_slug?: string | null
          school_contribution?: number
          school_name?: string | null
          school_payee_name?: string | null
          school_slug?: string | null
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          subtotal?: number
          tax?: number
          team_contribution?: number
          team_stripe_account_id?: string | null
          total?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      cg_drive_products: {
        Row: {
          active: boolean
          audience: string
          best_value_rank: number | null
          brand: string
          campaign_only: boolean
          case_option_enabled: boolean
          case_price: number | null
          child_share_per_unit: number
          contribution_per_unit: number
          drive_section: string
          drive_segment: string
          drive_subcategory: string
          fanpact_price: number
          gallery_urls: string[]
          image_url: string | null
          is_recommended_pick: boolean
          min_qty: number
          price_status: string
          product_id: string
          product_name: string
          product_url: string
          rec_qty: number | null
          rec_qty_basis: string
          retail_price: number | null
          savings_per_unit: number | null
          seasonal: boolean
          show_savings: boolean
          size_variant: boolean
          starter: boolean
          store_category: string
          store_subcategory: string
          supplier: string
          supplier_sku: string
          team_share_per_unit: number
          unit_size: string
          units_per_case: number | null
          upc: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          audience?: string
          best_value_rank?: number | null
          brand?: string
          campaign_only?: boolean
          case_option_enabled?: boolean
          case_price?: number | null
          child_share_per_unit?: number
          contribution_per_unit?: number
          drive_section?: string
          drive_segment?: string
          drive_subcategory?: string
          fanpact_price: number
          gallery_urls?: string[]
          image_url?: string | null
          is_recommended_pick?: boolean
          min_qty?: number
          price_status?: string
          product_id: string
          product_name: string
          product_url?: string
          rec_qty?: number | null
          rec_qty_basis?: string
          retail_price?: number | null
          savings_per_unit?: number | null
          seasonal?: boolean
          show_savings?: boolean
          size_variant?: boolean
          starter?: boolean
          store_category?: string
          store_subcategory?: string
          supplier?: string
          supplier_sku?: string
          team_share_per_unit?: number
          unit_size?: string
          units_per_case?: number | null
          upc?: string
        }
        Update: {
          active?: boolean
          audience?: string
          best_value_rank?: number | null
          brand?: string
          campaign_only?: boolean
          case_option_enabled?: boolean
          case_price?: number | null
          child_share_per_unit?: number
          contribution_per_unit?: number
          drive_section?: string
          drive_segment?: string
          drive_subcategory?: string
          fanpact_price?: number
          gallery_urls?: string[]
          image_url?: string | null
          is_recommended_pick?: boolean
          min_qty?: number
          price_status?: string
          product_id?: string
          product_name?: string
          product_url?: string
          rec_qty?: number | null
          rec_qty_basis?: string
          retail_price?: number | null
          savings_per_unit?: number | null
          seasonal?: boolean
          show_savings?: boolean
          size_variant?: boolean
          starter?: boolean
          store_category?: string
          store_subcategory?: string
          supplier?: string
          supplier_sku?: string
          team_share_per_unit?: number
          unit_size?: string
          units_per_case?: number | null
          upc?: string
        }
        Relationships: []
      }
      cg_drive_stripe_prices: {
        Row: {
          created_at: string
          price_key: string
          stripe_price_id: string
          stripe_product_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          price_key: string
          stripe_price_id: string
          stripe_product_id: string
        }
        Update: {
          created_at?: string
          price_key?: string
          stripe_price_id?: string
          stripe_product_id?: string
        }
        Relationships: []
      }
      cg_drives: {
        Row: {
          closes_at: string
          counter_include_demo: boolean
          counter_threshold: number
          created_at: string
          demo_phase: string
          id: string
          name: string
          next_opens: string | null
          opens_at: string
          pickup_estimate: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          closes_at: string
          counter_include_demo?: boolean
          counter_threshold?: number
          created_at?: string
          demo_phase?: string
          id: string
          name: string
          next_opens?: string | null
          opens_at: string
          pickup_estimate: string
          updated_at?: string
        }
        Update: {
          closes_at?: string
          counter_include_demo?: boolean
          counter_threshold?: number
          created_at?: string
          demo_phase?: string
          id?: string
          name?: string
          next_opens?: string | null
          opens_at?: string
          pickup_estimate?: string
          updated_at?: string
        }
        Relationships: []
      }
      cg_guardian_invites: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          child_id: string
          created_at: string
          email: string
          expires_at: string
          invited_by: string
          token: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          child_id: string
          created_at?: string
          email?: string
          expires_at: string
          invited_by: string
          token: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          child_id?: string
          created_at?: string
          email?: string
          expires_at?: string
          invited_by?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "cg_guardian_invites_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "cg_children"
            referencedColumns: ["id"]
          },
        ]
      }
      cg_lookup_roster: {
        Row: {
          child_first_name: string
          child_last_name: string
          created_at: string
          email_norm: string | null
          first_norm: string | null
          grade: string | null
          guardian_email: string
          id: string
          is_demo: boolean | null
          last_norm: string | null
          program_slug: string | null
          school_slug: string | null
        }
        ComputedFields: never
        Insert: {
          child_first_name: string
          child_last_name: string
          created_at?: string
          email_norm?: never
          first_norm?: never
          grade?: string | null
          guardian_email: string
          id?: string
          is_demo?: never
          last_norm?: never
          program_slug?: string | null
          school_slug?: string | null
        }
        Update: {
          child_first_name?: string
          child_last_name?: string
          created_at?: string
          email_norm?: never
          first_norm?: never
          grade?: string | null
          guardian_email?: string
          id?: string
          is_demo?: never
          last_norm?: never
          program_slug?: string | null
          school_slug?: string | null
        }
        Relationships: []
      }
      cg_programs: {
        Row: {
          active: boolean
          created_at: string
          designation_code: string
          id: string
          kind: string
          level: string | null
          name: string
          payee_name: string | null
          payout_method: string
          season_end: string | null
          season_start: string | null
          short_name: string
          slug: string
          stripe_account_id: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          designation_code: string
          id?: string
          kind?: string
          level?: string | null
          name: string
          payee_name?: string | null
          payout_method?: string
          season_end?: string | null
          season_start?: string | null
          short_name: string
          slug: string
          stripe_account_id?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          designation_code?: string
          id?: string
          kind?: string
          level?: string | null
          name?: string
          payee_name?: string | null
          payout_method?: string
          season_end?: string | null
          season_start?: string | null
          short_name?: string
          slug?: string
          stripe_account_id?: string | null
        }
        Relationships: []
      }
      cg_school_admins: {
        Row: {
          created_at: string
          created_by: string | null
          email: string
          email_norm: string | null
          id: string
          school_slug: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          email: string
          email_norm?: never
          id?: string
          school_slug: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email?: string
          email_norm?: never
          id?: string
          school_slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "cg_school_admins_school_slug_fkey"
            columns: ["school_slug"]
            isOneToOne: false
            referencedRelation: "cg_programs"
            referencedColumns: ["slug"]
          },
        ]
      }
      cg_section_benchmarks: {
        Row: {
          avg_quarterly_spend: number | null
          section: string
        }
        ComputedFields: never
        Insert: {
          avg_quarterly_spend?: number | null
          section: string
        }
        Update: {
          avg_quarterly_spend?: number | null
          section?: string
        }
        Relationships: []
      }
      cg_store_settings: {
        Row: {
          leagues_enabled: boolean
          store_id: string
          summer_reminder_date: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          leagues_enabled?: boolean
          store_id: string
          summer_reminder_date?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          leagues_enabled?: boolean
          store_id?: string
          summer_reminder_date?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      cg_student_lookups: {
        Row: {
          created_at: string
          id: string
          kind: string
          visitor: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          visitor: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          visitor?: string
        }
        Relationships: []
      }
      cg_supported_students: {
        Row: {
          added_via: string
          child_id: string
          created_at: string
          id: string
          show_name: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_via: string
          child_id: string
          created_at?: string
          id?: string
          show_name?: boolean
          user_id: string
        }
        Update: {
          added_via?: string
          child_id?: string
          created_at?: string
          id?: string
          show_name?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cg_supported_students_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "cg_children"
            referencedColumns: ["id"]
          },
        ]
      }
      cg_team_changes: {
        Row: {
          changed_at: string
          child_id: string
          id: string
          new_team_slug: string | null
          old_team_slug: string | null
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          child_id: string
          id?: string
          new_team_slug?: string | null
          old_team_slug?: string | null
        }
        Update: {
          changed_at?: string
          child_id?: string
          id?: string
          new_team_slug?: string | null
          old_team_slug?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cg_team_changes_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "cg_children"
            referencedColumns: ["id"]
          },
        ]
      }
      cg_teams: {
        Row: {
          active: boolean
          age_group: string
          category: string | null
          created_at: string
          designation_code: string
          id: string
          name: string
          program_slug: string
          slug: string
          stripe_account_id: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          age_group?: string
          category?: string | null
          created_at?: string
          designation_code: string
          id?: string
          name: string
          program_slug: string
          slug: string
          stripe_account_id?: string | null
        }
        Update: {
          active?: boolean
          age_group?: string
          category?: string | null
          created_at?: string
          designation_code?: string
          id?: string
          name?: string
          program_slug?: string
          slug?: string
          stripe_account_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cg_teams_program_slug_fkey"
            columns: ["program_slug"]
            isOneToOne: false
            referencedRelation: "cg_programs"
            referencedColumns: ["slug"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      cg_apply_child_change: {
        Args: { _child: string; _log: Json; _patch: Json }
        Returns: boolean
      }
      cg_claim_batch_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          batch_id: string
          n: number
          status: string
        }[]
      }
      cg_essentials_photo_metadata: {
        Args: Record<PropertyKey, never>
        Returns: {
          best_value_rank: number
          brand: string
          drive_section: string
          drive_segment: string
          drive_subcategory: string
          image_url: string
          is_recommended_pick: boolean
          product_id: string
          product_name: string
        }[]
      }
      cg_is_demo_email: { Args: { _email: string }; Returns: boolean }
      cg_leagues_off_move_designation: {
        Args: {
          _note: string
          _old_target: string
          _old_type: string
          _user: string
        }
        Returns: boolean
      }
      cg_my_admin_schools: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      cg_new_support_code: { Args: Record<PropertyKey, never>; Returns: string }
      cg_replace_drive_products: { Args: { _rows: Json }; Returns: number }
      cg_replace_unlinked_claim: {
        Args: {
          _actor: string
          _actor_email: string
          _actor_role: string
          _code: string
          _replacement: string
        }
        Returns: boolean
      }
      cg_unlink_claim: {
        Args: {
          _actor: string
          _actor_email: string
          _actor_role: string
          _code: string
          _reason: string
        }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "user"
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
      app_role: ["admin", "user"],
    },
  },
} as const
