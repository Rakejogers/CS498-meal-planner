
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "food_preferences": {
                  Row: {
                    "adventurousness": string,"cannot_eat": (string)[],"created_at": string,"cuisines": (string)[],"dietary_restrictions": (string)[],"dislikes": (string)[],"likes": (string)[],"updated_at": string,"user_id": string,"weeknight_minutes": number
                  }
                  ComputedFields: never
                  Insert: {
                    "adventurousness"?: string,"cannot_eat"?: (string)[],"created_at"?: string,"cuisines"?: (string)[],"dietary_restrictions"?: (string)[],"dislikes"?: (string)[],"likes"?: (string)[],"updated_at"?: string,"user_id": string,"weeknight_minutes"?: number
                  }
                  Update: {
                    "adventurousness"?: string,"cannot_eat"?: (string)[],"created_at"?: string,"cuisines"?: (string)[],"dietary_restrictions"?: (string)[],"dislikes"?: (string)[],"likes"?: (string)[],"updated_at"?: string,"user_id"?: string,"weeknight_minutes"?: number
                  }
                  Relationships: [
                    
                  ]
                },"grocery_trips": {
                  Row: {
                    "created_at": string,"id": string,"items": NonNullable<Json>,"meal_plan_id": string | null,"settled_at": string | null,"source": string,"status": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"items": NonNullable<Json>,"meal_plan_id"?: string | null,"settled_at"?: string | null,"source": string,"status"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"items"?: NonNullable<Json>,"meal_plan_id"?: string | null,"settled_at"?: string | null,"source"?: string,"status"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "grocery_trips_meal_plan_id_fkey"
      columns: ["meal_plan_id"]
isOneToOne: false
      referencedRelation: "meal_plans"
      referencedColumns: ["id"]
    }
                  ]
                },"meal_plans": {
                  Row: {
                    "created_at": string,"id": string,"updated_at": string,"user_id": string,"week_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"updated_at"?: string,"user_id": string,"week_start": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"updated_at"?: string,"user_id"?: string,"week_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"meal_ratings": {
                  Row: {
                    "cuisine": string | null,"rated_at": string,"rating": string,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cuisine"?: string | null,"rated_at"?: string,"rating": string,"title": string,"user_id": string
                  }
                  Update: {
                    "cuisine"?: string | null,"rated_at"?: string,"rating"?: string,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"meal_swaps": {
                  Row: {
                    "id": string,"reason": string,"swapped_at": string,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"reason": string,"swapped_at"?: string,"title": string,"user_id": string
                  }
                  Update: {
                    "id"?: string,"reason"?: string,"swapped_at"?: string,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"pantry_items": {
                  Row: {
                    "aisle": string,"bought_on": string | null,"created_at": string,"expires_on": string | null,"id": string,"name": string,"opened_on": string | null,"quantity": number,"state": string,"unit": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aisle"?: string,"bought_on"?: string | null,"created_at"?: string,"expires_on"?: string | null,"id"?: string,"name": string,"opened_on"?: string | null,"quantity"?: number,"state"?: string,"unit"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "aisle"?: string,"bought_on"?: string | null,"created_at"?: string,"expires_on"?: string | null,"id"?: string,"name"?: string,"opened_on"?: string | null,"quantity"?: number,"state"?: string,"unit"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"planned_meals": {
                  Row: {
                    "cooked_at": string | null,"created_at": string,"cuisine": string | null,"id": string,"ingredients": NonNullable<Json>,"main_protein": string | null,"meal_plan_id": string,"nights": number,"position": number,"recipe_id": string | null,"servings": number,"steps": NonNullable<Json>,"summary": string,"title": string,"total_minutes": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cooked_at"?: string | null,"created_at"?: string,"cuisine"?: string | null,"id"?: string,"ingredients": NonNullable<Json>,"main_protein"?: string | null,"meal_plan_id": string,"nights"?: number,"position": number,"recipe_id"?: string | null,"servings": number,"steps": NonNullable<Json>,"summary"?: string,"title": string,"total_minutes": number,"updated_at"?: string
                  }
                  Update: {
                    "cooked_at"?: string | null,"created_at"?: string,"cuisine"?: string | null,"id"?: string,"ingredients"?: NonNullable<Json>,"main_protein"?: string | null,"meal_plan_id"?: string,"nights"?: number,"position"?: number,"recipe_id"?: string | null,"servings"?: number,"steps"?: NonNullable<Json>,"summary"?: string,"title"?: string,"total_minutes"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "planned_meals_meal_plan_id_fkey"
      columns: ["meal_plan_id"]
isOneToOne: false
      referencedRelation: "meal_plans"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "planned_meals_recipe_id_fkey"
      columns: ["recipe_id"]
isOneToOne: false
      referencedRelation: "recipes"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "cookbook_mix": string,"cooking_days": number,"created_at": string,"display_name": string | null,"household_size": number,"id": string,"kroger_location_id": string | null,"kroger_store_address": string | null,"kroger_store_name": string | null,"meals_per_week": number,"onboarded_at": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cookbook_mix"?: string,"cooking_days"?: number,"created_at"?: string,"display_name"?: string | null,"household_size"?: number,"id": string,"kroger_location_id"?: string | null,"kroger_store_address"?: string | null,"kroger_store_name"?: string | null,"meals_per_week"?: number,"onboarded_at"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "cookbook_mix"?: string,"cooking_days"?: number,"created_at"?: string,"display_name"?: string | null,"household_size"?: number,"id"?: string,"kroger_location_id"?: string | null,"kroger_store_address"?: string | null,"kroger_store_name"?: string | null,"meals_per_week"?: number,"onboarded_at"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"recipes": {
                  Row: {
                    "created_at": string,"cuisine": string | null,"id": string,"ingredients": NonNullable<Json>,"main_protein": string | null,"queued_for": string | null,"rotate": boolean,"servings": number,"source": string,"source_url": string | null,"steps": NonNullable<Json>,"summary": string,"title": string,"total_minutes": number,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"cuisine"?: string | null,"id"?: string,"ingredients": NonNullable<Json>,"main_protein"?: string | null,"queued_for"?: string | null,"rotate"?: boolean,"servings": number,"source"?: string,"source_url"?: string | null,"steps": NonNullable<Json>,"summary"?: string,"title": string,"total_minutes": number,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"cuisine"?: string | null,"id"?: string,"ingredients"?: NonNullable<Json>,"main_protein"?: string | null,"queued_for"?: string | null,"rotate"?: boolean,"servings"?: number,"source"?: string,"source_url"?: string | null,"steps"?: NonNullable<Json>,"summary"?: string,"title"?: string,"total_minutes"?: number,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "save_meal_plan":
{ Args: { "p_meals": Json,"p_week_start": string }; Returns: string
                           },
"stock_pantry":
{ Args: { "p_items": Json,"p_trip_id"?: string }; Returns: undefined
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
