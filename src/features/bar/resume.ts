// The forum commits a drink before order.accepted (ORD-<drink ID>).
// This session stores only the identity and visual cursor, never credentials or another submit.
export interface Checkpoint {
  job: number
  elapsed: number
  phase: string
  landed: boolean
  done: boolean
  residents?: Record<string,{time:number;entered:boolean}>
  player?: {slot:string; from:number[]; angle:number; left:number; phase:string}
}
export interface Ticket {
  user: number
  instance: string
  recipe: number
  requestId?: string
  orderId: string
  created: number
  cursor?: Checkpoint
}
export function drinkId(order?: string) {
  const id = Number(/^ORD-([1-9]\d*)$/.exec(order || '')?.[1])
  return Number.isSafeInteger(id) ? id : 0
}
const key = (user:number) => 'song:order:v1:' + user
export function readTicket(user:number):Ticket | undefined {
  try {
    const t = JSON.parse(sessionStorage.getItem(key(user)) || 'null')
    if (user > 0 && t?.user === user && (drinkId(t.orderId) || (t.orderId === '' && /^[0-9a-f]{32}$/.test(t.requestId))) && typeof t.instance === 'string'
      && t.instance.startsWith('live-') && Number.isSafeInteger(t.recipe)
      && Date.now() >= t.created && Date.now() - t.created < 86400000
      && (!t.cursor || (Number.isFinite(t.cursor.elapsed) && t.cursor.elapsed >= 0))) return t
  } catch { /* storage unavailable */ }
}
export function storeTicket(t:Ticket, remove = false) {
  try {
    if (!remove) sessionStorage.setItem(key(t.user), JSON.stringify(t))
    else if (readTicket(t.user)?.instance === t.instance) sessionStorage.removeItem(key(t.user))
  } catch { /* live playback still works in private browsing */ }
}
