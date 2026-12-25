// Lightweight schema-safe fallback until the live Supabase type generator is reachable.
// Regenerate with: npx supabase gen types typescript --project-id xedfstgwotzxnztpembv
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type TableShape = {
  Row: Record<string, Json>;
  Insert: Record<string, Json>;
  Update: Record<string, Json>;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: Record<string, TableShape>;
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
