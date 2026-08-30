import type { Recipe } from './types'

const API_ORIGIN = (process.env.VUE_APP_BAR_API_ORIGIN || 'https://forum-api.islander.top').replace(/\/$/, '')
const WS_ORIGIN = (process.env.VUE_APP_BAR_WS_ORIGIN || API_ORIGIN.replace(/^http/, 'ws')).replace(/\/$/, '')

async function getBarData(path: string): Promise<any> {
  const response = await fetch(`${API_ORIGIN}${path}`)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const body = await response.json()
  if (body.code !== 200) throw new Error(body.msg || '酒吧暂时没有回应')
  return body.data
}

export async function fetchMenu(): Promise<Recipe[]> {
  const data = await getBarData('/api/bar/menu')
  return data.recipes
}

export function fetchDrink(id: number): Promise<any> {
  return getBarData(`/api/bar/drink/${id}`)
}

export function fetchTrace(id: number): Promise<any> {
  return getBarData(`/api/bar/trace/${id}`)
}

export function createOrderSocket(
  token: string,
  recipeId: number,
  onEvent: (event: any) => void,
  onClosed: () => void,
): WebSocket {
  const socket = new WebSocket(`${WS_ORIGIN}/ws/bar/order`)
  socket.onopen = () => socket.send(JSON.stringify({
    type: 'order.create',
    token,
    payload: { recipe_id: recipeId, overrides: {}, message: '听一听今晚的海。' },
  }))
  socket.onmessage = (message) => onEvent(JSON.parse(message.data))
  socket.onerror = () => onEvent({ type: 'order.failed', payload: { reason: '海上的信号断了，请稍后再试' } })
  socket.onclose = onClosed
  return socket
}
