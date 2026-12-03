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
    PostgrestVersion: "12.2.12 (cd3cf9e)"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      calendar_events: {
        Row: {
          all_day: boolean
          class_id: string | null
          color: string | null
          created_at: string
          description: string | null
          end_at: string | null
          end_date: string | null
          end_time: string | null
          event_type: string
          external_account_id: string | null
          external_id: string | null
          external_updated_at: string | null
          external_url: string | null
          id: string
          last_synced_at: string | null
          location: string | null
          personal_notes: string | null
          source_provider: string
          start_at: string
          start_date: string
          start_time: string | null
          sync_status: string
          timezone: string
          title: string
          updated_at: string
          user_id: string
          version: number
        }
        Insert: {
          all_day?: boolean
          class_id?: string | null
          color?: string | null
          created_at?: string
          description?: string | null
          end_at?: string | null
          end_date?: string | null
          end_time?: string | null
          event_type?: string
          external_account_id?: string | null
          external_id?: string | null
          external_updated_at?: string | null
          external_url?: string | null
          id?: string
          last_synced_at?: string | null
          location?: string | null
          personal_notes?: string | null
          source_provider?: string
          start_at: string
          start_date: string
          start_time?: string | null
          sync_status?: string
          timezone?: string
          title: string
          updated_at?: string
          user_id: string
          version?: number
        }
        Update: {
          all_day?: boolean
          class_id?: string | null
          color?: string | null
          created_at?: string
          description?: string | null
          end_at?: string | null
          end_date?: string | null
          end_time?: string | null
          event_type?: string
          external_account_id?: string | null
          external_id?: string | null
          external_updated_at?: string | null
          external_url?: string | null
          id?: string
          last_synced_at?: string | null
          location?: string | null
          personal_notes?: string | null
          source_provider?: string
          start_at?: string
          start_date?: string
          start_time?: string | null
          sync_status?: string
          timezone?: string
          title?: string
          updated_at?: string
          user_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "calendar_events_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
        ]
      }
      classes: {
        Row: {
          color: string | null
          created_at: string
          external_account_id?: string | null
          external_id?: string | null
          external_updated_at?: string | null
          external_url?: string | null
          grade?: number | null
          grade_data?: Json | null
          icon: string | null
          id: string
          last_synced_at?: string | null
          name: string
          source_provider?: string
          sync_status?: string
          target_grade?: string | null
          updated_at: string | null
          user_id: string
          version?: number
        }
        Insert: {
          color?: string | null
          created_at?: string
          external_account_id?: string | null
          external_id?: string | null
          external_updated_at?: string | null
          external_url?: string | null
          grade?: number | null
          grade_data?: Json | null
          icon?: string | null
          id?: string
          last_synced_at?: string | null
          name: string
          source_provider?: string
          sync_status?: string
          target_grade?: string | null
          updated_at?: string | null
          user_id: string
          version?: number
        }
        Update: {
          color?: string | null
          created_at?: string
          external_account_id?: string | null
          external_id?: string | null
          external_updated_at?: string | null
          external_url?: string | null
          grade?: number | null
          grade_data?: Json | null
          icon?: string | null
          id?: string
          last_synced_at?: string | null
          name?: string
          source_provider?: string
          sync_status?: string
          target_grade?: string | null
          updated_at?: string | null
          user_id?: string
          version?: number
        }
        Relationships: []
      }
      classroom_collaborations: {
        Row: {
          class_id: string
          created_at: string
        }
        Insert: {
          class_id: string
          created_at?: string
        }
        Update: {
          class_id?: string
          created_at?: string
        }
        Relationships: []
      }
      classroom_members: {
        Row: {
          class_id: string
          joined_at: string
          user_id: string
        }
        Insert: {
          class_id: string
          joined_at?: string
          user_id: string
        }
        Update: {
          class_id?: string
          joined_at?: string
          user_id?: string
        }
        Relationships: []
      }
      classroom_courses: {
        Row: {
          course_state: string
          created_at: string | null
          description: string | null
          google_course_id: string
          id: string
          name: string
          owner_id: string
          room: string | null
          section: string | null
          synced_at: string | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          course_state?: string
          created_at?: string | null
          description?: string | null
          google_course_id: string
          id?: string
          name: string
          owner_id: string
          room?: string | null
          section?: string | null
          synced_at?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          course_state?: string
          created_at?: string | null
          description?: string | null
          google_course_id?: string
          id?: string
          name?: string
          owner_id?: string
          room?: string | null
          section?: string | null
          synced_at?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      classroom_coursework: {
        Row: {
          course_id: string
          created_at: string | null
          description: string | null
          due_date: string | null
          due_time: string | null
          google_course_id: string
          google_coursework_id: string
          id: string
          last_synced: string | null
          max_points: number | null
          state: string
          title: string
          updated_at: string | null
          user_id: string
          work_type: string
        }
        Insert: {
          course_id: string
          created_at?: string | null
          description?: string | null
          due_date?: string | null
          due_time?: string | null
          google_course_id: string
          google_coursework_id: string
          id?: string
          last_synced?: string | null
          max_points?: number | null
          state?: string
          title: string
          updated_at?: string | null
          user_id: string
          work_type: string
        }
        Update: {
          course_id?: string
          created_at?: string | null
          description?: string | null
          due_date?: string | null
          due_time?: string | null
          google_course_id?: string
          google_coursework_id?: string
          id?: string
          last_synced?: string | null
          max_points?: number | null
          state?: string
          title?: string
          updated_at?: string | null
          user_id?: string
          work_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "classroom_coursework_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "classroom_courses"
            referencedColumns: ["id"]
          },
        ]
      }
      classroom_submissions: {
        Row: {
          assigned_grade: number | null
          coursework_id: string
          created_at: string | null
          creation_time: string | null
          google_submission_id: string | null
          grade: number | null
          id: string
          last_synced: string | null
          state: string
          update_time: string | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          assigned_grade?: number | null
          coursework_id: string
          created_at?: string | null
          creation_time?: string | null
          google_submission_id?: string | null
          grade?: number | null
          id?: string
          last_synced?: string | null
          state?: string
          update_time?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          assigned_grade?: number | null
          coursework_id?: string
          created_at?: string | null
          creation_time?: string | null
          google_submission_id?: string | null
          grade?: number | null
          id?: string
          last_synced?: string | null
          state?: string
          update_time?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "classroom_submissions_coursework_id_fkey"
            columns: ["coursework_id"]
            isOneToOne: false
            referencedRelation: "classroom_coursework"
            referencedColumns: ["id"]
          },
        ]
      }
      classroom_sync_settings: {
        Row: {
          access_token_encrypted: string | null
          auto_sync_enabled: boolean | null
          created_at: string | null
          id: string
          last_sync_at: string | null
          last_sync_error: string | null
          refresh_token_encrypted: string | null
          selected_course_ids: string[] | null
          sync_frequency_minutes: number | null
          token_expires_at: string | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          access_token_encrypted?: string | null
          auto_sync_enabled?: boolean | null
          created_at?: string | null
          id?: string
          last_sync_at?: string | null
          last_sync_error?: string | null
          refresh_token_encrypted?: string | null
          selected_course_ids?: string[] | null
          sync_frequency_minutes?: number | null
          token_expires_at?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          access_token_encrypted?: string | null
          auto_sync_enabled?: boolean | null
          created_at?: string | null
          id?: string
          last_sync_at?: string | null
          last_sync_error?: string | null
          refresh_token_encrypted?: string | null
          selected_course_ids?: string[] | null
          sync_frequency_minutes?: number | null
          token_expires_at?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      discussion_board_members: {
        Row: {
          board_id: string
          id: string
          joined_at: string | null
          user_id: string
        }
        Insert: {
          board_id: string
          id?: string
          joined_at?: string | null
          user_id: string
        }
        Update: {
          board_id?: string
          id?: string
          joined_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "discussion_board_members_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "discussion_boards"
            referencedColumns: ["id"]
          },
        ]
      }
      discussion_boards: {
        Row: {
          class_id: string | null
          created_at: string | null
          created_by: string
          description: string | null
          id: string
          member_count: number | null
          name: string
          thread_count: number | null
          updated_at: string | null
        }
        Insert: {
          class_id?: string | null
          created_at?: string | null
          created_by: string
          description?: string | null
          id?: string
          member_count?: number | null
          name: string
          thread_count?: number | null
          updated_at?: string | null
        }
        Update: {
          class_id?: string | null
          created_at?: string | null
          created_by?: string
          description?: string | null
          id?: string
          member_count?: number | null
          name?: string
          thread_count?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "discussion_boards_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
        ]
      }
      discussion_post_upvotes: {
        Row: {
          created_at: string | null
          id: string
          post_id: string
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "discussion_post_upvotes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "discussion_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      discussion_posts: {
        Row: {
          content: string
          created_at: string | null
          id: string
          is_answer: boolean | null
          thread_id: string
          updated_at: string | null
          upvotes: number | null
          user_id: string
        }
        Insert: {
          content: string
          created_at?: string | null
          id?: string
          is_answer?: boolean | null
          thread_id: string
          updated_at?: string | null
          upvotes?: number | null
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string | null
          id?: string
          is_answer?: boolean | null
          thread_id?: string
          updated_at?: string | null
          upvotes?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "discussion_posts_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "discussion_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      discussion_resource_upvotes: {
        Row: {
          created_at: string | null
          id: string
          resource_id: string
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          resource_id: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          resource_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "discussion_resource_upvotes_resource_id_fkey"
            columns: ["resource_id"]
            isOneToOne: false
            referencedRelation: "discussion_resources"
            referencedColumns: ["id"]
          },
        ]
      }
      discussion_resources: {
        Row: {
          board_id: string
          created_at: string | null
          description: string | null
          file_path: string | null
          id: string
          resource_type: string | null
          tags: string[] | null
          title: string
          updated_at: string | null
          upvotes: number | null
          url: string | null
          user_id: string
        }
        Insert: {
          board_id: string
          created_at?: string | null
          description?: string | null
          file_path?: string | null
          id?: string
          resource_type?: string | null
          tags?: string[] | null
          title: string
          updated_at?: string | null
          upvotes?: number | null
          url?: string | null
          user_id: string
        }
        Update: {
          board_id?: string
          created_at?: string | null
          description?: string | null
          file_path?: string | null
          id?: string
          resource_type?: string | null
          tags?: string[] | null
          title?: string
          updated_at?: string | null
          upvotes?: number | null
          url?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "discussion_resources_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "discussion_boards"
            referencedColumns: ["id"]
          },
        ]
      }
      discussion_threads: {
        Row: {
          board_id: string
          content: string
          created_at: string | null
          id: string
          is_pinned: boolean | null
          is_resolved: boolean | null
          tags: string[] | null
          title: string
          updated_at: string | null
          user_id: string
          view_count: number | null
        }
        Insert: {
          board_id: string
          content: string
          created_at?: string | null
          id?: string
          is_pinned?: boolean | null
          is_resolved?: boolean | null
          tags?: string[] | null
          title: string
          updated_at?: string | null
          user_id: string
          view_count?: number | null
        }
        Update: {
          board_id?: string
          content?: string
          created_at?: string | null
          id?: string
          is_pinned?: boolean | null
          is_resolved?: boolean | null
          tags?: string[] | null
          title?: string
          updated_at?: string | null
          user_id?: string
          view_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "discussion_threads_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "discussion_boards"
            referencedColumns: ["id"]
          },
        ]
      }
      flashcard_decks: {
        Row: {
          created_at: string | null
          description: string | null
          id: string
          title: string
          updated_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          description?: string | null
          id?: string
          title: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          description?: string | null
          id?: string
          title?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      flashcards: {
        Row: {
          answer: string
          created_at: string | null
          deck_id: string
          id: string
          question: string
          updated_at: string | null
          user_id: string
        }
        Insert: {
          answer: string
          created_at?: string | null
          deck_id: string
          id?: string
          question: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          answer?: string
          created_at?: string | null
          deck_id?: string
          id?: string
          question?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "flashcards_deck_id_fkey"
            columns: ["deck_id"]
            isOneToOne: false
            referencedRelation: "flashcard_decks"
            referencedColumns: ["id"]
          },
        ]
      }
      google_oauth_connections: {
        Row: {
          created_at: string
          encrypted_tokens: string
          google_account_id: string | null
          google_email: string | null
          google_name: string | null
          google_picture: string | null
          scopes: string[] | null
          service: string
          token_expires_at: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          encrypted_tokens: string
          google_account_id?: string | null
          google_email?: string | null
          google_name?: string | null
          google_picture?: string | null
          scopes?: string[] | null
          service: string
          token_expires_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          encrypted_tokens?: string
          google_account_id?: string | null
          google_email?: string | null
          google_name?: string | null
          google_picture?: string | null
          scopes?: string[] | null
          service?: string
          token_expires_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      group_links: {
        Row: {
          created_at: string
          description: string | null
          full_name: string
          group_id: string
          id: string
          image_url: string | null
          title: string | null
          url: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          description?: string | null
          full_name: string
          group_id: string
          id?: string
          image_url?: string | null
          title?: string | null
          url: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          description?: string | null
          full_name?: string
          group_id?: string
          id?: string
          image_url?: string | null
          title?: string | null
          url?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "group_links_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "group_details"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_links_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "study_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      group_members: {
        Row: {
          group_id: string
          joined_at: string | null
          role: string
          user_id: string
        }
        Insert: {
          group_id: string
          joined_at?: string | null
          role?: string
          user_id: string
        }
        Update: {
          group_id?: string
          joined_at?: string | null
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      group_messages: {
        Row: {
          content: string
          created_at: string
          full_name: string
          group_id: string
          id: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          content: string
          created_at?: string
          full_name: string
          group_id: string
          id?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          content?: string
          created_at?: string
          full_name?: string
          group_id?: string
          id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "group_messages_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "group_details"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_messages_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "study_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      homework: {
        Row: {
          assignment_type?: string
          class_id: string
          completed: boolean | null
          completed_at?: string | null
          created_at: string
          description: string | null
          due_date: string
          due_date_local?: string | null
          due_date_only?: boolean
          due_time_local?: string | null
          due_timezone?: string | null
          estimated_minutes?: number | null
          external_account_id?: string | null
          external_course_id?: string | null
          external_id?: string | null
          external_submission_status?: string
          external_updated_at?: string | null
          external_url?: string | null
          id: string
          is_recurring_instance: boolean | null
          last_synced_at?: string | null
          links: Database["public"]["CompositeTypes"]["homework_link"][] | null
          parent_recurring_id: string | null
          personal_notes?: string | null
          pinned: boolean
          priority: string
          recurring_end_date: string | null
          recurring_frequency: string | null
          recurring_id: string | null
          recurring_max_occurrences: number | null
          source_provider?: string
          subtasks: Json
          sync_status?: string
          title: string
          updated_at: string | null
          user_id: string
          user_modified_at?: string | null
          version?: number
        }
        Insert: {
          assignment_type?: string
          class_id: string
          completed?: boolean | null
          completed_at?: string | null
          created_at?: string
          description?: string | null
          due_date: string
          due_date_local?: string | null
          due_date_only?: boolean
          due_time_local?: string | null
          due_timezone?: string | null
          estimated_minutes?: number | null
          external_account_id?: string | null
          external_course_id?: string | null
          external_id?: string | null
          external_submission_status?: string
          external_updated_at?: string | null
          external_url?: string | null
          id?: string
          is_recurring_instance?: boolean | null
          last_synced_at?: string | null
          links?: Database["public"]["CompositeTypes"]["homework_link"][] | null
          parent_recurring_id?: string | null
          personal_notes?: string | null
          pinned?: boolean
          priority?: string
          recurring_end_date?: string | null
          recurring_frequency?: string | null
          recurring_id?: string | null
          recurring_max_occurrences?: number | null
          source_provider?: string
          subtasks?: Json
          sync_status?: string
          title: string
          updated_at?: string | null
          user_id: string
          user_modified_at?: string | null
          version?: number
        }
        Update: {
          assignment_type?: string
          class_id?: string
          completed?: boolean | null
          completed_at?: string | null
          created_at?: string
          description?: string | null
          due_date?: string
          due_date_local?: string | null
          due_date_only?: boolean
          due_time_local?: string | null
          due_timezone?: string | null
          estimated_minutes?: number | null
          external_account_id?: string | null
          external_course_id?: string | null
          external_id?: string | null
          external_submission_status?: string
          external_updated_at?: string | null
          external_url?: string | null
          id?: string
          is_recurring_instance?: boolean | null
          last_synced_at?: string | null
          links?: Database["public"]["CompositeTypes"]["homework_link"][] | null
          parent_recurring_id?: string | null
          personal_notes?: string | null
          pinned?: boolean
          priority?: string
          recurring_end_date?: string | null
          recurring_frequency?: string | null
          recurring_id?: string | null
          recurring_max_occurrences?: number | null
          source_provider?: string
          subtasks?: Json
          sync_status?: string
          title?: string
          updated_at?: string | null
          user_id?: string
          user_modified_at?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "homework_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
        ]
      }
      integration_activity_log: {
        Row: {
          channel: string
          created_at: string
          credential_id: string | null
          id: string
          integration_name: string
          operation: string
          resource_id: string | null
          resource_title: string | null
          resource_type: string
          reversible: boolean
          summary: string
          undo_payload: Json | null
          undone_at: string | null
          user_id: string
        }
        Insert: {
          channel?: string
          created_at?: string
          credential_id?: string | null
          id?: string
          integration_name: string
          operation: string
          resource_id?: string | null
          resource_title?: string | null
          resource_type: string
          reversible?: boolean
          summary: string
          undo_payload?: Json | null
          undone_at?: string | null
          user_id: string
        }
        Update: {
          channel?: string
          created_at?: string
          credential_id?: string | null
          id?: string
          integration_name?: string
          operation?: string
          resource_id?: string | null
          resource_title?: string | null
          resource_type?: string
          reversible?: boolean
          summary?: string
          undo_payload?: Json | null
          undone_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      integration_change_log: {
        Row: {
          actor_type: string
          changed_fields: string[]
          credential_id: string | null
          occurred_at: string
          operation: string
          resource_id: string
          resource_type: string
          resource_version: number
          seq: number
          summary: Json
          user_id: string
        }
        Insert: {
          actor_type?: string
          changed_fields?: string[]
          credential_id?: string | null
          occurred_at?: string
          operation: string
          resource_id: string
          resource_type: string
          resource_version?: number
          seq?: number
          summary?: Json
          user_id: string
        }
        Update: {
          actor_type?: string
          changed_fields?: string[]
          credential_id?: string | null
          occurred_at?: string
          operation?: string
          resource_id?: string
          resource_type?: string
          resource_version?: number
          seq?: number
          summary?: Json
          user_id?: string
        }
        Relationships: []
      }
      integration_credentials: {
        Row: {
          created_at: string
          credential_type: string
          description: string | null
          expires_at: string | null
          id: string
          last_used_at: string | null
          last_used_ip_hash: string | null
          name: string
          oauth_client_id: string | null
          preset: string
          resource_audience: string | null
          revoked_at: string | null
          scopes: string[]
          token_hash: string
          token_prefix: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          credential_type: string
          description?: string | null
          expires_at?: string | null
          id?: string
          last_used_at?: string | null
          last_used_ip_hash?: string | null
          name: string
          oauth_client_id?: string | null
          preset?: string
          resource_audience?: string | null
          revoked_at?: string | null
          scopes: string[]
          token_hash: string
          token_prefix: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          credential_type?: string
          description?: string | null
          expires_at?: string | null
          id?: string
          last_used_at?: string | null
          last_used_ip_hash?: string | null
          name?: string
          oauth_client_id?: string | null
          preset?: string
          resource_audience?: string | null
          revoked_at?: string | null
          scopes?: string[]
          token_hash?: string
          token_prefix?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      integration_idempotency_keys: {
        Row: {
          created_at: string
          credential_id: string | null
          expires_at: string
          id: string
          idempotency_key: string
          method: string
          path: string
          request_hash: string
          response_body: Json
          status_code: number
          user_id: string
        }
        Insert: {
          created_at?: string
          credential_id?: string | null
          expires_at?: string
          id?: string
          idempotency_key: string
          method: string
          path: string
          request_hash: string
          response_body: Json
          status_code: number
          user_id: string
        }
        Update: {
          created_at?: string
          credential_id?: string | null
          expires_at?: string
          id?: string
          idempotency_key?: string
          method?: string
          path?: string
          request_hash: string
          response_body?: Json
          status_code?: number
          user_id?: string
        }
        Relationships: []
      }
      integration_rate_limits: {
        Row: {
          bucket: string
          request_count: number
          window_start: string
        }
        Insert: {
          bucket: string
          request_count?: number
          window_start: string
        }
        Update: {
          bucket?: string
          request_count?: number
          window_start?: string
        }
        Relationships: []
      }
      integration_webhook_deliveries: {
        Row: {
          attempt: number
          delivered_at: string
          duration_ms: number | null
          error_message: string | null
          event_id: string
          event_type: string
          id: string
          response_status: number | null
          status: string
          user_id: string
          webhook_id: string
        }
        Insert: {
          attempt?: number
          delivered_at?: string
          duration_ms?: number | null
          error_message?: string | null
          event_id: string
          event_type: string
          id?: string
          response_status?: number | null
          status: string
          user_id: string
          webhook_id: string
        }
        Update: {
          attempt?: number
          delivered_at?: string
          duration_ms?: number | null
          error_message?: string | null
          event_id?: string
          event_type?: string
          id?: string
          response_status?: number | null
          status?: string
          user_id?: string
          webhook_id?: string
        }
        Relationships: []
      }
      integration_webhooks: {
        Row: {
          created_at: string
          credential_id: string | null
          enabled: boolean
          encrypted_secret: string
          events: string[]
          failure_count: number
          id: string
          last_status_code: number | null
          last_triggered_at: string | null
          name: string
          secret_prefix: string
          updated_at: string
          url: string
          user_id: string
        }
        Insert: {
          created_at?: string
          credential_id?: string | null
          enabled?: boolean
          encrypted_secret: string
          events: string[]
          failure_count?: number
          id?: string
          last_status_code?: number | null
          last_triggered_at?: string | null
          name: string
          secret_prefix: string
          updated_at?: string
          url: string
          user_id: string
        }
        Update: {
          created_at?: string
          credential_id?: string | null
          enabled?: boolean
          encrypted_secret?: string
          events?: string[]
          failure_count?: number
          id?: string
          last_status_code?: number | null
          last_triggered_at?: string | null
          name?: string
          secret_prefix?: string
          updated_at?: string
          url?: string
          user_id?: string
        }
        Relationships: []
      }
      link_invites: {
        Row: {
          code: string
          created_at: string | null
          expires_at: string
          id: string
          student_id: string
          used_at: string | null
          used_by: string | null
        }
        Insert: {
          code: string
          created_at?: string | null
          expires_at: string
          id?: string
          student_id: string
          used_at?: string | null
          used_by?: string | null
        }
        Update: {
          code?: string
          created_at?: string | null
          expires_at?: string
          id?: string
          student_id?: string
          used_at?: string | null
          used_by?: string | null
        }
        Relationships: []
      }
      oauth_authorization_codes: {
        Row: {
          client_id: string
          code_challenge: string
          code_challenge_method: string
          code_hash: string
          consumed_at: string | null
          created_at: string
          expires_at: string
          redirect_uri: string
          resource: string | null
          scopes: string[]
          user_id: string
        }
        Insert: {
          client_id: string
          code_challenge: string
          code_challenge_method?: string
          code_hash: string
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          redirect_uri: string
          resource?: string | null
          scopes: string[]
          user_id: string
        }
        Update: {
          client_id?: string
          code_challenge?: string
          code_challenge_method?: string
          code_hash?: string
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          redirect_uri?: string
          resource?: string | null
          scopes?: string[]
          user_id?: string
        }
        Relationships: []
      }
      oauth_clients: {
        Row: {
          client_id: string
          client_name: string
          client_secret_hash: string | null
          client_uri: string | null
          created_at: string
          grant_types: string[]
          is_dynamic: boolean
          redirect_uris: string[]
          response_types: string[]
          scope: string | null
          token_endpoint_auth_method: string
        }
        Insert: {
          client_id: string
          client_name: string
          client_secret_hash?: string | null
          client_uri?: string | null
          created_at?: string
          grant_types?: string[]
          is_dynamic?: boolean
          redirect_uris: string[]
          response_types?: string[]
          scope?: string | null
          token_endpoint_auth_method?: string
        }
        Update: {
          client_id?: string
          client_name?: string
          client_secret_hash?: string | null
          client_uri?: string | null
          created_at?: string
          grant_types?: string[]
          is_dynamic?: boolean
          redirect_uris?: string[]
          response_types?: string[]
          scope?: string | null
          token_endpoint_auth_method?: string
        }
        Relationships: []
      }
      oauth_refresh_tokens: {
        Row: {
          client_id: string
          created_at: string
          credential_id: string
          expires_at: string
          id: string
          resource: string | null
          revoked_at: string | null
          rotated_at: string | null
          scopes: string[]
          token_hash: string
          user_id: string
        }
        Insert: {
          client_id: string
          created_at?: string
          credential_id: string
          expires_at: string
          id?: string
          resource?: string | null
          revoked_at?: string | null
          rotated_at?: string | null
          scopes: string[]
          token_hash: string
          user_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          credential_id?: string
          expires_at?: string
          id?: string
          resource?: string | null
          revoked_at?: string | null
          rotated_at?: string | null
          scopes?: string[]
          token_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      parent_links: {
        Row: {
          created_at: string | null
          id: string
          parent_id: string
          status: string
          student_id: string
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          parent_id: string
          status?: string
          student_id: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          parent_id?: string
          status?: string
          student_id?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      parental_consent_requests: {
        Row: {
          approval_ip: string | null
          approval_user_agent: string | null
          approved_at: string | null
          consent_version: string
          created_at: string
          expires_at: string
          guardian_email: string
          guardian_name: string | null
          id: string
          revoked_at: string | null
          student_email: string
          student_id: string
          token_hash: string
        }
        Insert: {
          approval_ip?: string | null
          approval_user_agent?: string | null
          approved_at?: string | null
          consent_version: string
          created_at?: string
          expires_at: string
          guardian_email: string
          guardian_name?: string | null
          id?: string
          revoked_at?: string | null
          student_email: string
          student_id: string
          token_hash: string
        }
        Update: {
          approval_ip?: string | null
          approval_user_agent?: string | null
          approved_at?: string | null
          consent_version?: string
          created_at?: string
          expires_at?: string
          guardian_email?: string
          guardian_name?: string | null
          id?: string
          revoked_at?: string | null
          student_email?: string
          student_id?: string
          token_hash?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          account_type: string
          age_group: string | null
          avatar_url: string | null
          country_code: string | null
          created_at: string
          date_of_birth: string | null
          email: string
          from_google: boolean | null
          full_name: string | null
          guardian_email: string | null
          id: string
          parental_consent_status: string
          updated_at: string | null
        }
        Insert: {
          account_type?: string
          age_group?: string | null
          avatar_url?: string | null
          country_code?: string | null
          created_at?: string
          date_of_birth?: string | null
          email: string
          from_google?: boolean | null
          full_name?: string | null
          guardian_email?: string | null
          id: string
          parental_consent_status?: string
          updated_at?: string | null
        }
        Update: {
          account_type?: string
          age_group?: string | null
          avatar_url?: string | null
          country_code?: string | null
          created_at?: string
          date_of_birth?: string | null
          email?: string
          from_google?: boolean | null
          full_name?: string | null
          guardian_email?: string | null
          id?: string
          parental_consent_status?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      rate_limits: {
        Row: {
          created_at: string | null
          id: string
          last_request: string | null
          model_type: string
          request_count: number | null
          request_date: string
          updated_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          last_request?: string | null
          model_type?: string
          request_count?: number | null
          request_date?: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          last_request?: string | null
          model_type?: string
          request_count?: number | null
          request_date?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      reminder_rules: {
        Row: {
          created_at: string
          delivery_mode: string
          enabled: boolean
          evening_before_time: string | null
          id: string
          lead_minutes: number[] | null
          notes: string | null
          resource_id: string
          resource_type: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          delivery_mode?: string
          enabled?: boolean
          evening_before_time?: string | null
          id?: string
          lead_minutes?: number[] | null
          notes?: string | null
          resource_id: string
          resource_type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          delivery_mode?: string
          enabled?: boolean
          evening_before_time?: string | null
          id?: string
          lead_minutes?: number[] | null
          notes?: string | null
          resource_id?: string
          resource_type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      study_group_members: {
        Row: {
          group_id: string
          id: string
          is_admin: boolean
          joined_at: string
          user_id: string
        }
        Insert: {
          group_id: string
          id?: string
          is_admin?: boolean
          joined_at?: string
          user_id: string
        }
        Update: {
          group_id?: string
          id?: string
          is_admin?: boolean
          joined_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "study_group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "group_details"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "study_group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "study_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      study_groups: {
        Row: {
          class_id: string | null
          created_at: string
          created_by: string
          description: string | null
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          class_id?: string | null
          created_at?: string
          created_by: string
          description?: string | null
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          class_id?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "study_groups_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
        ]
      }
      tests: {
        Row: {
          all_day?: boolean
          class_id: string
          completed_at: string | null
          created_at: string | null
          date_confidence?: string
          description: string | null
          duration: number | null
          external_account_id?: string | null
          external_course_id?: string | null
          external_id?: string | null
          external_updated_at?: string | null
          external_url?: string | null
          grade: string | null
          id: string
          importance?: string
          last_synced_at?: string | null
          location: string | null
          max_score: number | null
          notes: string | null
          personal_notes?: string | null
          preparation_status?: string
          priority: string | null
          review_guide_links?: Json
          scheduled_timezone?: string | null
          score: number | null
          source_provider?: string
          status: string | null
          study_materials: string[] | null
          sync_status?: string
          test_date: string
          test_time: string | null
          test_type: string | null
          title: string
          topics?: string[]
          updated_at: string | null
          user_id: string
          user_modified_at?: string | null
          version?: number
          weight: number | null
        }
        Insert: {
          all_day?: boolean
          class_id: string
          completed_at?: string | null
          created_at?: string | null
          date_confidence?: string
          description?: string | null
          duration?: number | null
          external_account_id?: string | null
          external_course_id?: string | null
          external_id?: string | null
          external_updated_at?: string | null
          external_url?: string | null
          grade?: string | null
          id?: string
          importance?: string
          last_synced_at?: string | null
          location?: string | null
          max_score?: number | null
          notes?: string | null
          personal_notes?: string | null
          preparation_status?: string
          priority?: string | null
          review_guide_links?: Json
          scheduled_timezone?: string | null
          score?: number | null
          source_provider?: string
          status?: string | null
          study_materials?: string[] | null
          sync_status?: string
          test_date: string
          test_time?: string | null
          test_type?: string | null
          title: string
          topics?: string[]
          updated_at?: string | null
          user_id: string
          user_modified_at?: string | null
          version?: number
          weight?: number | null
        }
        Update: {
          all_day?: boolean
          class_id?: string
          completed_at?: string | null
          created_at?: string | null
          date_confidence?: string
          description?: string | null
          duration?: number | null
          external_account_id?: string | null
          external_course_id?: string | null
          external_id?: string | null
          external_updated_at?: string | null
          external_url?: string | null
          grade?: string | null
          id?: string
          importance?: string
          last_synced_at?: string | null
          location?: string | null
          max_score?: number | null
          notes?: string | null
          personal_notes?: string | null
          preparation_status?: string
          priority?: string | null
          review_guide_links?: Json
          scheduled_timezone?: string | null
          score?: number | null
          source_provider?: string
          status?: string | null
          study_materials?: string[] | null
          sync_status?: string
          test_date?: string
          test_time?: string | null
          test_type?: string | null
          title?: string
          topics?: string[]
          updated_at?: string | null
          user_id?: string
          user_modified_at?: string | null
          version?: number
          weight?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "tests_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
        ]
      }
      user_preferences: {
        Row: {
          created_at: string
          date_format: string
          reminder_preferences: Json
          time_format: string
          timezone: string
          updated_at: string
          user_id: string
          week_starts_on: number
        }
        Insert: {
          created_at?: string
          date_format?: string
          reminder_preferences?: Json
          time_format?: string
          timezone?: string
          updated_at?: string
          user_id: string
          week_starts_on?: number
        }
        Update: {
          created_at?: string
          date_format?: string
          reminder_preferences?: Json
          time_format?: string
          timezone?: string
          updated_at?: string
          user_id?: string
          week_starts_on?: number
        }
        Relationships: []
      }
      web_save_folders: {
        Row: {
          created_at: string | null
          id: string
          name: string
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          name: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      web_saves: {
        Row: {
          created_at: string | null
          folder_id: string | null
          id: string
          title: string | null
          updated_at: string | null
          url: string
          user_id: string
        }
        Insert: {
          created_at?: string | null
          folder_id?: string | null
          id?: string
          title?: string | null
          updated_at?: string | null
          url: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          folder_id?: string | null
          id?: string
          title?: string | null
          updated_at?: string | null
          url?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "web_saves_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "web_save_folders"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      group_details: {
        Row: {
          created_at: string | null
          created_by: string | null
          description: string | null
          id: string | null
          member_count: number | null
          name: string | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string | null
          member_count?: never
          name?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string | null
          member_count?: never
          name?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      classroom_create_invite: { Args: { p_class_id: string }; Returns: Json }
      classroom_preview_invite: { Args: { p_token: string }; Returns: Json }
      classroom_join: { Args: { p_token: string }; Returns: string }
      classroom_classes: { Args: {  }; Returns: Json }
      classroom_tests: { Args: {  }; Returns: Json }
      classroom_members_list: { Args: { p_class_id: string }; Returns: Json }
      classroom_remove_member: { Args: { p_class_id: string; p_user_id: string }; Returns: undefined }
      classroom_revoke_invites: { Args: { p_class_id: string }; Returns: undefined }
      classroom_delete_or_leave: { Args: { p_class_id: string }; Returns: undefined }
      classroom_write_test: { Args: { p_id: string | null; p_data: Json; p_delete?: boolean }; Returns: Json }
      classroom_update_homework: { Args: { p_id: string; p_changes: Json; p_before: Json }; Returns: Json }

      approve_parental_consent: {
        Args: {
          p_approval_ip: string
          p_approval_user_agent: string
          p_guardian_name: string
          p_token_hash: string
        }
        Returns: {
          consent_version: string
          student_id: string
        }[]
      }
      check_rate_limit: {
        Args: { p_limit?: number; p_user_id: string }
        Returns: boolean
      }
      consume_integration_rate_limit: {
        Args: { p_bucket: string; p_limit: number; p_window_seconds: number }
        Returns: Json
      }
      create_flashcard_deck_with_cards: {
        Args: {
          p_description: string
          p_flashcards: Json
          p_title: string
          p_user_id: string
        }
        Returns: Json
      }
      get_group_member_count: {
        Args: { group_id_param: string }
        Returns: number
      }
      get_rate_limit_by_model: {
        Args: { p_model_type: string; p_user_id: string }
        Returns: number
      }
      get_recent_group_links: {
        Args: { group_id_param: string; limit_count?: number }
        Returns: {
          avatar_url: string
          created_at: string
          description: string
          id: string
          image_url: string
          title: string
          url: string
          user_id: string
          username: string
        }[]
      }
      get_recent_group_messages: {
        Args: { group_id_param: string; limit_count?: number }
        Returns: {
          avatar_url: string
          content: string
          created_at: string
          id: string
          user_id: string
          username: string
        }[]
      }
      get_user_groups: {
        Args: never
        Returns: {
          created_at: string
          created_by: string
          description: string
          id: number
          is_creator: boolean
          name: string
        }[]
      }
      increment_rate_limit: { Args: { p_user_id: string }; Returns: number }
      is_group_admin: {
        Args: { group_id_param: string; user_id_param: string }
        Returns: boolean
      }
      is_group_member: {
        Args: { group_id_param: string; user_id_param: string }
        Returns: boolean
      }
      reset_daily_rate_limits: {
        Args: { p_user_id: string }
        Returns: undefined
      }
      update_rate_limit_by_model: {
        Args: { p_count: number; p_model_type: string; p_user_id: string }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      homework_link: {
        id: string | null
        url: string | null
        title: string | null
      }
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
