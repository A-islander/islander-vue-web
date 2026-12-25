export interface Recipe {
  id: number
  name: string
  story: string
  technique: string
  status: 'available' | 'missing' | 'sold_out'
  missing: string[]
  order_count: number
}

export interface BarEvent {
  type: string
  ts?: number
  payload: Record<string, any>
}

export interface Appearance {
  color?: string
  opacity?: number
  gloss?: number
  texture?: string
  layers?: number
  garnish?: string | null
}

export interface CollectStatus {
  daily_limit: number
  used_today: number
  remaining_today: number
  resets_at: number
}

export interface CollectLocation {
  id: number
  code: string
  name: string
  description: string
}

export interface CollectedItem {
  instance_id: number
  type_id: number
  code: string
  name: string
  quantity: number
  unit: string
  attrs: Record<string, number>
  expire_at: number
}

export interface CollectResult extends CollectStatus {
  location: CollectLocation
  item: CollectedItem
}

export interface IngredientCatalogItem {
  type_id: number
  code: string
  name: string
  category: string
  unit: string
  codex: string
  extra_enabled: boolean
  suggested_qty: number
  max_qty_per_drink: number
  available_qty: number
  available: boolean
}

export interface IngredientCatalog {
  ingredients: IngredientCatalogItem[]
  max_extras_per_drink: number
}

export interface BackpackItem {
  type_id: number
  code: string
  name: string
  category: string
  unit: string
  codex: string
  quantity: number
  batch_count: number
  earliest_expire_at: number
}

export interface ExtraIngredient {
  type_id: number
  quantity: number
  source: 'bar' | 'backpack'
}

export interface SubmitBackpackResult {
  type_id: number
  name: string
  quantity: number
  unit: string
  public_instance_id: number
  backpack_qty_remaining: number
}

export interface IslandWeather {
  slot_at: number
  condition_code: string
  condition_name: string
  cloudiness: number
  precipitation: number
  precipitation_probability: number
  precipitation_mm_per_hour: number
  temperature_c: number
  humidity: number
  visibility_km: number
  wind_speed_mps: number
  wind_direction_deg: number
  wind_direction_name: string
  wave_level: number
}

export interface BarBusinessHours {
  venue_code: string
  timezone_mode: 'viewer_local'
  open_time: string
  close_time: string
  crosses_midnight: boolean
  backend_enforced: boolean
  off_hours_mode: string
}

export interface IslandEnvironment {
  time: { server_time: number; timezone: string; island_date: string }
  calendar: { season: { code: string; name: string }; events: Array<Record<string, any>> }
  bar_business_hours?: BarBusinessHours
  bar_schedule?: {
    current_phase: 'open' | 'stocking' | 'closed'
    next_transition_at: number
    phases: Array<{ code: 'open' | 'stocking' | 'closed'; start_time: string; end_time: string }>
  }
  weather: {
    current: IslandWeather
    next: Partial<IslandWeather>
    transition_progress: number
    today: Partial<IslandWeather>
    tomorrow: Partial<IslandWeather>
    hourly: IslandWeather[]
    alerts: Array<Record<string, any>>
  }
}
