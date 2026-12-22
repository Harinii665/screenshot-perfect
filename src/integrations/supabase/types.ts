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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      appointments: {
        Row: {
          appointment_type: string
          created_at: string
          created_by: string | null
          department_id: string
          ends_at: string | null
          id: string
          location: string
          organization_id: string
          patient_id: string
          practitioner_id: string
          queue_date: string | null
          queue_token: string | null
          starts_at: string | null
          status: Database["public"]["Enums"]["appointment_status"]
          time_range: unknown
          updated_at: string
          wait_minutes: number | null
        }
        ComputedFields: never
        Insert: {
          appointment_type: string
          created_at?: string
          created_by?: string | null
          department_id: string
          ends_at?: never
          id?: string
          location?: string
          organization_id: string
          patient_id: string
          practitioner_id: string
          queue_date?: string | null
          queue_token?: string | null
          starts_at?: never
          status?: Database["public"]["Enums"]["appointment_status"]
          time_range: unknown
          updated_at?: string
          wait_minutes?: number | null
        }
        Update: {
          appointment_type?: string
          created_at?: string
          created_by?: string | null
          department_id?: string
          ends_at?: never
          id?: string
          location?: string
          organization_id?: string
          patient_id?: string
          practitioner_id?: string
          queue_date?: string | null
          queue_token?: string | null
          starts_at?: never
          status?: Database["public"]["Enums"]["appointment_status"]
          time_range?: unknown
          updated_at?: string
          wait_minutes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "appointments_organization_id_department_id_fkey"
            columns: ["organization_id", "department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "appointments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_organization_id_patient_id_fkey"
            columns: ["organization_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "appointments_organization_id_practitioner_id_fkey"
            columns: ["organization_id", "practitioner_id"]
            isOneToOne: false
            referencedRelation: "practitioners"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_profile_id: string | null
          actor_role: Database["public"]["Enums"]["app_role"] | null
          created_at: string
          id: string
          metadata: NonNullable<Json>
          organization_id: string
          resource_id: string | null
          resource_type: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_profile_id?: string | null
          actor_role?: Database["public"]["Enums"]["app_role"] | null
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          organization_id: string
          resource_id?: string | null
          resource_type: string
        }
        Update: {
          action?: string
          actor_profile_id?: string | null
          actor_role?: Database["public"]["Enums"]["app_role"] | null
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          organization_id?: string
          resource_id?: string | null
          resource_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      call_history: {
        Row: {
          caller_phone_masked: string | null
          duration_seconds: number
          ended_at: string | null
          enquiry_category: Database["public"]["Enums"]["enquiry_category"]
          handover_notes: string | null
          handover_reason: string | null
          handover_requested: boolean
          id: string
          language: string
          organization_id: string
          outcome: Database["public"]["Enums"]["call_outcome"] | null
          routing_mode: Database["public"]["Enums"]["routing_mode"]
          scenario: string
          started_at: string
          status: Database["public"]["Enums"]["call_status"]
        }
        ComputedFields: never
        Insert: {
          caller_phone_masked?: string | null
          duration_seconds?: number
          ended_at?: string | null
          enquiry_category?: Database["public"]["Enums"]["enquiry_category"]
          handover_notes?: string | null
          handover_reason?: string | null
          handover_requested?: boolean
          id?: string
          language?: string
          organization_id: string
          outcome?: Database["public"]["Enums"]["call_outcome"] | null
          routing_mode?: Database["public"]["Enums"]["routing_mode"]
          scenario?: string
          started_at?: string
          status?: Database["public"]["Enums"]["call_status"]
        }
        Update: {
          caller_phone_masked?: string | null
          duration_seconds?: number
          ended_at?: string | null
          enquiry_category?: Database["public"]["Enums"]["enquiry_category"]
          handover_notes?: string | null
          handover_reason?: string | null
          handover_requested?: boolean
          id?: string
          language?: string
          organization_id?: string
          outcome?: Database["public"]["Enums"]["call_outcome"] | null
          routing_mode?: Database["public"]["Enums"]["routing_mode"]
          scenario?: string
          started_at?: string
          status?: Database["public"]["Enums"]["call_status"]
        }
        Relationships: [
          {
            foreignKeyName: "call_history_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      callback_requests: {
        Row: {
          assigned_to: string | null
          call_id: string | null
          caller_name: string
          caller_phone: string
          created_at: string
          id: string
          language: string
          organization_id: string
          preferred_time_window: string | null
          reason: string | null
          resolution_notes: string | null
          resolved_at: string | null
          status: Database["public"]["Enums"]["callback_status"]
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          call_id?: string | null
          caller_name: string
          caller_phone: string
          created_at?: string
          id?: string
          language?: string
          organization_id: string
          preferred_time_window?: string | null
          reason?: string | null
          resolution_notes?: string | null
          resolved_at?: string | null
          status?: Database["public"]["Enums"]["callback_status"]
        }
        Update: {
          assigned_to?: string | null
          call_id?: string | null
          caller_name?: string
          caller_phone?: string
          created_at?: string
          id?: string
          language?: string
          organization_id?: string
          preferred_time_window?: string | null
          reason?: string | null
          resolution_notes?: string | null
          resolved_at?: string | null
          status?: Database["public"]["Enums"]["callback_status"]
        }
        Relationships: [
          {
            foreignKeyName: "callback_requests_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "callback_requests_organization_id_call_id_fkey"
            columns: ["organization_id", "call_id"]
            isOneToOne: false
            referencedRelation: "call_history"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "callback_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      clinic_settings: {
        Row: {
          after_hours_enabled: boolean
          callback_enabled: boolean
          clinic_name: string
          closes_at: string
          default_language: string
          greetings: NonNullable<Json>
          id: string
          language_switch_enabled: boolean
          opens_at: string
          organization_id: string
          overflow_enabled: boolean
          overflow_timeout_seconds: number
          routing_mode: Database["public"]["Enums"]["routing_mode"]
          staff_handover_enabled: boolean
          supported_languages: string[]
          timezone: string
          updated_at: string
          working_days: number[]
        }
        ComputedFields: never
        Insert: {
          after_hours_enabled?: boolean
          callback_enabled?: boolean
          clinic_name: string
          closes_at?: string
          default_language?: string
          greetings?: NonNullable<Json>
          id?: string
          language_switch_enabled?: boolean
          opens_at?: string
          organization_id: string
          overflow_enabled?: boolean
          overflow_timeout_seconds?: number
          routing_mode?: Database["public"]["Enums"]["routing_mode"]
          staff_handover_enabled?: boolean
          supported_languages?: string[]
          timezone?: string
          updated_at?: string
          working_days?: number[]
        }
        Update: {
          after_hours_enabled?: boolean
          callback_enabled?: boolean
          clinic_name?: string
          closes_at?: string
          default_language?: string
          greetings?: NonNullable<Json>
          id?: string
          language_switch_enabled?: boolean
          opens_at?: string
          organization_id?: string
          overflow_enabled?: boolean
          overflow_timeout_seconds?: number
          routing_mode?: Database["public"]["Enums"]["routing_mode"]
          staff_handover_enabled?: boolean
          supported_languages?: string[]
          timezone?: string
          updated_at?: string
          working_days?: number[]
        }
        Relationships: [
          {
            foreignKeyName: "clinic_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      clinical_notes: {
        Row: {
          appointment_id: string
          clinician_note: string
          created_at: string
          follow_up: string
          id: string
          organization_id: string
          patient_id: string
          patient_summary: string
          practitioner_id: string
          published_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          clinician_note: string
          created_at?: string
          follow_up?: string
          id?: string
          organization_id: string
          patient_id: string
          patient_summary?: string
          practitioner_id: string
          published_at?: string | null
          updated_at?: string
        }
        Update: {
          appointment_id?: string
          clinician_note?: string
          created_at?: string
          follow_up?: string
          id?: string
          organization_id?: string
          patient_id?: string
          patient_summary?: string
          practitioner_id?: string
          published_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "clinical_notes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinical_notes_patient_fkey"
            columns: ["organization_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "clinical_notes_practitioner_fkey"
            columns: ["organization_id", "practitioner_id"]
            isOneToOne: false
            referencedRelation: "practitioners"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "clinical_notes_visit_fkey"
            columns: [
              "organization_id",
              "appointment_id",
              "patient_id",
              "practitioner_id",
            ]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: [
              "organization_id",
              "id",
              "patient_id",
              "practitioner_id",
            ]
          },
        ]
      }
      departments: {
        Row: {
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          organization_id: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "departments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_invitations: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          organization_id: string
          patient_id: string | null
          practitioner_id: string | null
          revoked_at: string | null
          role: Database["public"]["Enums"]["app_role"]
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          email: string
          expires_at: string
          id?: string
          invited_by?: string | null
          organization_id: string
          patient_id?: string | null
          practitioner_id?: string | null
          revoked_at?: string | null
          role: Database["public"]["Enums"]["app_role"]
          token_hash: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          organization_id?: string
          patient_id?: string | null
          practitioner_id?: string | null
          revoked_at?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_invitations_organization_id_patient_id_fkey"
            columns: ["organization_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "organization_invitations_organization_id_practitioner_id_fkey"
            columns: ["organization_id", "practitioner_id"]
            isOneToOne: false
            referencedRelation: "practitioners"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      organization_memberships: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          organization_id: string
          profile_id: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          organization_id: string
          profile_id: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          organization_id?: string
          profile_id?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_memberships_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_memberships_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          id: string
          is_fictional: boolean
          name: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_fictional?: boolean
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_fictional?: boolean
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      patients: {
        Row: {
          allergies: string[]
          blood_group: string | null
          created_at: string
          dob: string
          email: string | null
          full_name: string
          gender: string | null
          id: string
          medical_record_number: string
          organization_id: string
          phone: string | null
          primary_practitioner_id: string | null
          profile_id: string | null
          registration_status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allergies?: string[]
          blood_group?: string | null
          created_at?: string
          dob: string
          email?: string | null
          full_name: string
          gender?: string | null
          id?: string
          medical_record_number: string
          organization_id: string
          phone?: string | null
          primary_practitioner_id?: string | null
          profile_id?: string | null
          registration_status?: string
          updated_at?: string
        }
        Update: {
          allergies?: string[]
          blood_group?: string | null
          created_at?: string
          dob?: string
          email?: string | null
          full_name?: string
          gender?: string | null
          id?: string
          medical_record_number?: string
          organization_id?: string
          phone?: string | null
          primary_practitioner_id?: string | null
          profile_id?: string | null
          registration_status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "patients_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patients_organization_id_primary_practitioner_id_fkey"
            columns: ["organization_id", "primary_practitioner_id"]
            isOneToOne: false
            referencedRelation: "practitioners"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "patients_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      practitioners: {
        Row: {
          consultation_duration_minutes: number
          created_at: string
          department_id: string
          display_name: string
          id: string
          is_active: boolean
          is_bookable: boolean
          organization_id: string
          profile_id: string | null
          specialty: string
        }
        ComputedFields: never
        Insert: {
          consultation_duration_minutes?: number
          created_at?: string
          department_id: string
          display_name: string
          id?: string
          is_active?: boolean
          is_bookable?: boolean
          organization_id: string
          profile_id?: string | null
          specialty: string
        }
        Update: {
          consultation_duration_minutes?: number
          created_at?: string
          department_id?: string
          display_name?: string
          id?: string
          is_active?: boolean
          is_bookable?: boolean
          organization_id?: string
          profile_id?: string | null
          specialty?: string
        }
        Relationships: [
          {
            foreignKeyName: "practitioners_organization_id_department_id_fkey"
            columns: ["organization_id", "department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "practitioners_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practitioners_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string
          full_name: string
          id: string
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          full_name: string
          id: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      published_visit_summaries: {
        Row: {
          appointment_id: string
          follow_up: string
          organization_id: string
          patient_id: string
          published_at: string
          summary: string
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          follow_up?: string
          organization_id: string
          patient_id: string
          published_at: string
          summary: string
        }
        Update: {
          appointment_id?: string
          follow_up?: string
          organization_id?: string
          patient_id?: string
          published_at?: string
          summary?: string
        }
        Relationships: [
          {
            foreignKeyName: "published_visit_summaries_note_fkey"
            columns: ["organization_id", "appointment_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "clinical_notes"
            referencedColumns: [
              "organization_id",
              "appointment_id",
              "patient_id",
            ]
          },
          {
            foreignKeyName: "published_visit_summaries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "published_visit_summaries_patient_fkey"
            columns: ["organization_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_invitation: { Args: { p_token: string }; Returns: string }
      book_appointment: {
        Args: {
          p_appointment_type: string
          p_organization_id: string
          p_patient_id: string
          p_practitioner_id: string
          p_start_time: string
        }
        Returns: string
      }
      check_in_appointment: {
        Args: { p_appointment_id: string; p_organization_id: string }
        Returns: {
          appointment_id: string
          queue_token: string
          status: Database["public"]["Enums"]["appointment_status"]
        }[]
      }
      create_invitation: {
        Args: {
          p_email: string
          p_organization_id: string
          p_patient_id?: string
          p_practitioner_id?: string
          p_role: Database["public"]["Enums"]["app_role"]
        }
        Returns: {
          invitation_id: string
          token: string
        }[]
      }
      get_clinical_note: {
        Args: { p_appointment_id: string; p_organization_id: string }
        Returns: {
          appointment_id: string
          clinician_note: string
          follow_up: string
          patient_summary: string
          published_at: string
          updated_at: string
        }[]
      }
      get_management_analytics: {
        Args: { p_organization_id: string }
        Returns: Json
      }
      list_patient_directory: {
        Args: { p_organization_id: string }
        Returns: {
          dob: string
          email: string
          full_name: string
          has_account: boolean
          id: string
          medical_record_number: string
          phone: string
          registration_status: string
        }[]
      }
      list_published_visit_summaries: {
        Args: { p_organization_id: string }
        Returns: {
          appointment_id: string
          follow_up: string
          patient_id: string
          published_at: string
          summary: string
        }[]
      }
      my_org_role: {
        Args: { p_organization_id: string }
        Returns: Database["public"]["Enums"]["app_role"]
      }
      publish_clinical_note: {
        Args: {
          p_appointment_id: string
          p_expected_updated_at: string
          p_organization_id: string
        }
        Returns: {
          appointment_id: string
          clinician_note: string
          follow_up: string
          patient_summary: string
          published_at: string
          updated_at: string
        }[]
      }
      register_patient: {
        Args: {
          p_dob: string
          p_email?: string
          p_full_name: string
          p_gender?: string
          p_medical_record_number: string
          p_organization_id: string
          p_phone?: string
        }
        Returns: string
      }
      revoke_invitation: {
        Args: { p_invitation_id: string }
        Returns: undefined
      }
      save_clinical_note_draft: {
        Args: {
          p_appointment_id: string
          p_clinician_note: string
          p_expected_updated_at: string
          p_follow_up: string
          p_organization_id: string
          p_patient_summary: string
        }
        Returns: {
          appointment_id: string
          clinician_note: string
          follow_up: string
          patient_summary: string
          published_at: string
          updated_at: string
        }[]
      }
      set_membership: {
        Args: {
          p_is_active: boolean
          p_membership_id: string
          p_role: Database["public"]["Enums"]["app_role"]
        }
        Returns: undefined
      }
      transition_appointment: {
        Args: {
          p_appointment_id: string
          p_status: Database["public"]["Enums"]["appointment_status"]
        }
        Returns: Database["public"]["Enums"]["appointment_status"]
      }
      update_patient_phone: {
        Args: {
          p_organization_id: string
          p_patient_id: string
          p_phone: string
        }
        Returns: string
      }
      verify_patient_registration: {
        Args: { p_organization_id: string; p_patient_id: string }
        Returns: string
      }
    }
    Enums: {
      app_role:
        | "patient"
        | "doctor"
        | "operations_staff"
        | "management"
        | "administrator"
      appointment_status:
        | "scheduled"
        | "confirmed"
        | "checked_in"
        | "waiting"
        | "in_consultation"
        | "completed"
        | "cancelled"
        | "no_show"
      call_outcome:
        | "resolved_by_ai"
        | "resolved_by_staff"
        | "transferred"
        | "callback_scheduled"
        | "missed"
      call_status:
        | "ringing"
        | "ai"
        | "human"
        | "transfer"
        | "callback"
        | "completed"
        | "missed"
      callback_status: "pending" | "assigned" | "resolved" | "cancelled"
      enquiry_category:
        | "hours"
        | "booking"
        | "staff_handover"
        | "callback"
        | "general"
      routing_mode: "hybrid" | "ai" | "human"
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
      app_role: [
        "patient",
        "doctor",
        "operations_staff",
        "management",
        "administrator",
      ],
      appointment_status: [
        "scheduled",
        "confirmed",
        "checked_in",
        "waiting",
        "in_consultation",
        "completed",
        "cancelled",
        "no_show",
      ],
      call_outcome: [
        "resolved_by_ai",
        "resolved_by_staff",
        "transferred",
        "callback_scheduled",
        "missed",
      ],
      call_status: [
        "ringing",
        "ai",
        "human",
        "transfer",
        "callback",
        "completed",
        "missed",
      ],
      callback_status: ["pending", "assigned", "resolved", "cancelled"],
      enquiry_category: [
        "hours",
        "booking",
        "staff_handover",
        "callback",
        "general",
      ],
      routing_mode: ["hybrid", "ai", "human"],
    },
  },
} as const
