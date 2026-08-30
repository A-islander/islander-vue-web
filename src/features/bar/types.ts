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
