<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { drinkId, readTicket, storeTicket } from '../features/bar/resume'
import type { Checkpoint, Ticket } from '../features/bar/resume'
import SongBarStage from '../features/bar/SongBarStage.vue'
import BarSuppliesDrawer from '../features/bar/BarSuppliesDrawer.vue'
import {
  BarApiError, collectBarItem, createOrderSocket, fetchBackpack, fetchCollectStatus, fetchDrink,
  fetchIngredients, fetchIslandEnvironment, fetchMenu, fetchTrace, submitBackpackItem,
} from '../features/bar/api'
import type {
  Appearance, BackpackItem, BarEvent, CollectResult, CollectStatus, ExtraIngredient, IngredientCatalogItem,
  IslandEnvironment, Recipe,
} from '../features/bar/types'
import store from '../store'

// Local preview uses the real stage and controls but never sends an order.
const preview = process.env.NODE_ENV === 'development' && new URLSearchParams(location.search).get('preview') === '1'
const previewMenu: Recipe[] = [
  ['海角黄昏', '摇和', '盐边与柠檬，像黄昏时吹来的海风。'],
  ['海浪之歌', '摇和', '菠萝汁、蓝柑糖浆和椰浆，一层轻柔的白色浪花。'],
  ['薄荷海风', '直调', '新鲜薄荷和青柠，配一条清透的长冰。'],
  ['日出贝壳', '分层', '沿勺背慢慢注入，让日出的颜色留在杯里。'],
  ['灯塔守望者', '搅拌', '一块大方冰，一抹清香的橙皮。'],
  ['椰林飘香', '摇和', '菠萝的清甜、绵密的椰浆和甘蔗烧。'],
].map(([name, technique, story], i) => ({ id: i+1, name, technique, story, status: 'available', missing: [], order_count: 0 }))
const speed = ref(1)
const job = ref(0)
// The visual instance survives iframe recreation. Order and product IDs can arrive separately.
const binding = ref<{instance: string; orderId?: string; drinkId?: string} | null>(null)
function attachResult(event: BarEvent) {
  const current = binding.value
  if (!current) return
  const order = event.payload.order_id
  const drink = event.payload.drink?.id
  if (order != null && current.orderId && String(order) !== current.orderId) return
  if (order != null) current.orderId = String(order)
  if (drink != null && !current.drinkId) current.drinkId = String(drink)
}
const cancel = ref(0)
let busyUntil = 0
const served = ref(false)
type NextOrder = { recipe: Recipe; extras: ExtraIngredient[]; message: string; owner: string }
const pending = ref<NextOrder | null>(null)
let sequence = 0
let fallback = false
let animating = false
let completed: BarEvent | null = null
const recipes = ref<Recipe[]>([])
const selectedId = ref(2)
const loading = ref(true)
const error = ref('')
// localStorage may be updated from the local login page or DevTools after the
// Vuex store was created. Prefer the freshest persisted value for bar requests.
const token = computed(() => String(localStorage.getItem('token') || store.getters.getAuthToken || '').trim())
const cue = ref<BarEvent | null>(null)
const mobileMenuOpen = ref(false)
const exploring = ref(false)
const folded = ref(false)
function showMenu() {
  folded.value = false
  mobileMenuOpen.value = true
}
function hideMenu() {
  folded.value = true
  mobileMenuOpen.value = false
}
function exploreChanged(active: boolean) {
  if (active !== exploring.value) hideMenu()
  exploring.value = active
}
const stage = ref<'menu' | 'performing' | 'result' | 'failed'>('menu')
// There is exactly one live slot. Menu browsing never replaces its recipe.
const currentDrink = ref<Recipe | null>(null)
const busy = computed(() => stage.value === 'performing')
const speech = ref<{ speaker: string; text: string } | null>(null)
let speechTimer: ReturnType<typeof setTimeout> | undefined
function dismissSpeech() {
  clearTimeout(speechTimer)
  speech.value = null
}
function say(text: string, speaker = '岛民娘', duration = 3400) {
  clearTimeout(speechTimer)
  speech.value = { speaker, text }
  speechTimer = setTimeout(dismissSpeech, duration)
}
const appearance = ref<Appearance | null>(null)
const drinkDetail = ref<any>(null)
const drinkTrace = ref<any>(null)
const detailLoading = ref(false)
const collectPanelOpen = ref(false)
const collectLoading = ref(false)
const collectStatus = ref<CollectStatus | null>(null)
const collectResult = ref<CollectResult | null>(null)
const collectError = ref('')
const suppliesOpen = ref(false)
const suppliesLoading = ref(false)
const ingredients = ref<IngredientCatalogItem[]>([])
const backpack = ref<BackpackItem[]>([])
const maxExtras = ref(2)
const selectedExtras = ref<ExtraIngredient[]>([])
const extrasPickerOpen = ref(false)
const orderMessage = ref('听一听今晚的海。')
const suppliesError = ref('')
const suppliesNotice = ref('')
const submittingType = ref(0)
const environment = ref<IslandEnvironment | null>(null)
const viewerNow = ref(new Date())
let socket: WebSocket | null = null
let ticket: Ticket | undefined
let checking = false
const initializing = ref(true)
let disposed = false
const restored = shallowRef<Checkpoint>()
const ownerId = () => token.value && !preview ? Number(localStorage.getItem('userId')) : 0

function remember(cursor?: Checkpoint) {
  const b = binding.value
  if (!b?.orderId || !drinkId(b.orderId) || !currentDrink.value || !ownerId() || !busy.value) return
  if (!ticket) ticket = {instance:b.instance, orderId:b.orderId, recipe:currentDrink.value.id, user:ownerId(), created:Date.now()}
  if (ticket.user !== ownerId() || ticket.instance !== b.instance) return
  ticket.orderId = b.orderId
  if (cursor?.job === job.value) ticket.cursor = cursor
  storeTicket(ticket)
}
function forget() {
  if (ticket) storeTicket(ticket, true)
  ticket = undefined
  restored.value = undefined
}
async function reconcile(t:Ticket) {
  if (checking || disposed || ticket !== t || t.user !== ownerId()) return
  checking = true
  try {
    const id = drinkId(t.orderId)
    const { drink } = await fetchDrink(id)
    if (disposed || ticket !== t || t.user !== ownerId()) return
    if (!drink || drink.id !== id || drink.ordered_by !== t.user || drink.recipe_id !== t.recipe) {
      forget()
      receive({type:'order.failed',payload:{reason:'订单信息不匹配，已停止恢复。'}})
      return
    }
    if (t.cursor?.done || !currentDrink.value || fallback) animating = false
    else if (!job.value) {
      beginAnimation()
      if (binding.value) binding.value.instance = t.instance
      if (t.cursor) {
        restored.value = {...t.cursor,job:job.value}
        served.value = t.cursor.landed
      }
    }
    const result = {type:'order.completed',payload:{order_id:t.orderId, drink}}
    if (animating) receive(result)
    else finishOrder(result)
  } catch (error) {
    if (disposed || ticket !== t) return
    if (error instanceof BarApiError && [401,403,404].includes(error.code)) {
      receive({type:'order.failed',payload:{reason:'无法核对原订单，请查看成品记录。'}})
      return
    }
    showDialogue('已接单，正在核对原杯。网络恢复后会继续，无需重新点单。')
  } finally { checking = false }
}
function retryTicket() {
  if (!ticket || socket || completed || !busy.value) return
  if (Date.now() - ticket.created >= 86400000) {
    receive({type:'order.failed',payload:{reason:'恢复已超时，请查看成品记录。'}})
    return
  }
  if (ticket.orderId) void reconcile(ticket)
  else if (ticket.requestId && ticket.user === ownerId()) {
    showDialogue('我来核对一下，先不用重新点单。')
    connectOrder(ticket.requestId, ticket.recipe)
  }
}
function recoverOrder() {
  const saved = readTicket(ownerId())
  if (!saved || busy.value) return false
  ticket = saved
  currentDrink.value = recipes.value.find(r => r.id === saved.recipe) || previewMenu.find(r => r.id === saved.recipe) || null
  selectedId.value = saved.recipe
  stage.value = 'performing'
  showDialogue('我来看看上次那杯。')
  retryTicket()
  return true
}
const serverClockOffset = ref(0)
let clockTimer: ReturnType<typeof setInterval> | null = null
let environmentTimer: ReturnType<typeof setInterval> | null = null

function parseClockMinutes(value: string | undefined, fallback: number) {
  const match = /^(\d{2}):(\d{2})$/.exec(value || '')
  if (!match) return fallback
  return Number(match[1]) * 60 + Number(match[2])
}

// Use the island clock for the schedule and scene, even when the viewer is abroad.
const islandClock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' })
const viewerMinutes = computed(() => parseClockMinutes(islandClock.format(viewerNow.value), 0))
const schedule = computed(() => environment.value?.bar_schedule)
const openPhase = computed(() => schedule.value?.phases?.find(p => p.code === 'open'))
const openingTime = computed(() => openPhase.value?.start_time || environment.value?.bar_business_hours?.open_time || '18:00')
const openMinutes = computed(() => parseClockMinutes(openingTime.value, 18 * 60))
const closeMinutes = computed(() => parseClockMinutes(openPhase.value?.end_time || environment.value?.bar_business_hours?.close_time, 2 * 60))
const barMode = computed<'open' | 'stocking' | 'closed'>(() => {
  if (preview) return 'open'
  const hours = schedule.value
  if (hours?.current_phase && viewerNow.value.getTime() < hours.next_transition_at * 1000) return hours.current_phase
  // Between environment refreshes, switch at the configured boundaries.
  const now = viewerMinutes.value
  const open = openMinutes.value
  const close = closeMinutes.value
  if (open > close ? now >= open || now < close : now >= open && now < close) return 'open'
  const stocking = parseClockMinutes(hours?.phases?.find(p => p.code === 'stocking')?.start_time, 12 * 60)
  return now >= stocking && now < open ? 'stocking' : 'closed'
})
const localHour = computed(() => viewerMinutes.value / 60 + viewerNow.value.getSeconds() / 3600)
const currentWeather = computed(() => environment.value?.weather?.current || null)
const venueStateLabel = computed(() => barMode.value === 'open' ? '营业中' : barMode.value === 'stocking' ? '备货中' : '休息中')
const orderActionLabel = computed(() => {
  if (busy.value && pending.value) return '已排下一杯 · ' + pending.value.recipe.name
  if (busy.value && served.value) return '清洗中 · 预约下一杯'
  if (busy.value) return '正在制作中 · 问问进度'
  if (preview) return '制作一杯'
  if (barMode.value === 'closed') return '查看营业时间'
  if (barMode.value === 'stocking') return '请岛民娘调一杯'
  return token.value ? '请岛民娘调一杯' : '登录后点一杯'
})

function showDialogue(text: unknown) {
  if (text) say(String(text), '岛民娘', 6000)
}

const selected = computed(() => recipes.value.find(item => item.id === selectedId.value) || null)
const catalogByType = computed(() => new Map(ingredients.value.map(item => [item.type_id, item])))
const backpackByType = computed(() => new Map(backpack.value.map(item => [item.type_id, item])))
const mixableIngredients = computed(() => ingredients.value.filter(item => item.extra_enabled))
const extrasValid = computed(() => selectedExtras.value.length <= maxExtras.value && selectedExtras.value.every(extra => {
  const catalog = catalogByType.value.get(extra.type_id)
  const available = extra.source === 'backpack' ? backpackByType.value.get(extra.type_id)?.quantity || 0 : catalog?.available_qty || 0
  return Boolean(catalog?.extra_enabled && extra.quantity > 0 && extra.quantity <= catalog.max_qty_per_drink && extra.quantity <= available)
}))
const canOrder = computed(() => !initializing.value && barMode.value === 'open' && selected.value?.status === 'available' && (!busy.value || (served.value && !pending.value)) && extrasValid.value)
const colorByRecipe: Record<number, string> = {
  1: '#e68a4d', 2: '#0a9ed0', 3: '#57a66a', 4: '#e3a234', 5: '#a85c32', 6: '#ffdf8e',
}

async function loadMenu() {
  if (preview) {
    recipes.value = previewMenu
    loading.value = false
    return
  }
  loading.value = true
  try {
    recipes.value = await fetchMenu()
    if (!recipes.value.some(item => item.id === selectedId.value)) selectedId.value = recipes.value[0]?.id || 1
  } catch (reason) {
    error.value = `今夜酒单暂时无法送达：${reason instanceof Error ? reason.message : reason}`
  } finally {
    loading.value = false
  }
}

async function loadEnvironment() {
  try {
    const result = await fetchIslandEnvironment()
    environment.value = result
    serverClockOffset.value = result.time?.server_time ? result.time.server_time * 1000 - Date.now() : 0
    localStorage.setItem('islander.environment', JSON.stringify(result))
  } catch (reason) {
    const cached = localStorage.getItem('islander.environment')
    if (cached && !environment.value) {
      try { environment.value = JSON.parse(cached) as IslandEnvironment } catch (_) { /* use calm fallback */ }
    }
    console.warn('island environment load failed', reason)
  } finally {
    viewerNow.value = new Date(Date.now() + serverClockOffset.value)
  }
}

function sceneGreeting(mode = barMode.value) {
  if (mode === 'open') {
    const weather = currentWeather.value?.condition_name
    return weather ? `今晚是${weather}。既然推门进来了，就坐下选一杯吧。` : '灯已经亮了。既然推门进来了，就坐下选一杯吧。'
  }
  if (mode === 'stocking') return '还没到营业时间。我在整理今晚的物料，你可以把行囊里的东西拿来看看。'
  return `酒吧休息中，今晚 ${openingTime.value} 开门。`
}

async function loadSupplies() {
  suppliesLoading.value = true
  suppliesError.value = ''
  try {
    const catalog = await fetchIngredients()
    ingredients.value = catalog.ingredients || []
    maxExtras.value = catalog.max_extras_per_drink
    if (token.value) backpack.value = await fetchBackpack(token.value)
    else backpack.value = []
  } catch (reason) {
    suppliesError.value = reason instanceof Error ? reason.message : '物品清单暂时送不过来'
  } finally {
    suppliesLoading.value = false
  }
}

function extraLimit(item: IngredientCatalogItem | BackpackItem, source: 'bar' | 'backpack') {
  const catalog = catalogByType.value.get(item.type_id)
  const available = source === 'bar' ? catalog?.available_qty || 0 : backpackByType.value.get(item.type_id)?.quantity || 0
  return Math.min(catalog?.max_qty_per_drink || 0, available)
}

function toggleExtra(item: IngredientCatalogItem | BackpackItem, source: 'bar' | 'backpack') {
  suppliesError.value = ''
  const index = selectedExtras.value.findIndex(extra => extra.type_id === item.type_id)
  if (index >= 0 && selectedExtras.value[index].source === source) {
    selectedExtras.value.splice(index, 1)
    return
  }
  const catalog = catalogByType.value.get(item.type_id)
  const quantity = Math.min(catalog?.suggested_qty || 1, extraLimit(item, source))
  if (!catalog?.extra_enabled || quantity <= 0) return
  const next = { type_id: item.type_id, quantity, source }
  if (index >= 0) selectedExtras.value.splice(index, 1, next)
  else if (selectedExtras.value.length < maxExtras.value) selectedExtras.value.push(next)
}

function selectedExtra(typeId: number) {
  return selectedExtras.value.find(item => item.type_id === typeId)
}

function selectedExtraSource(typeId: number): 'bar' | 'backpack' {
  return selectedExtra(typeId)?.source || 'bar'
}

function selectRecipe(recipe: Recipe) {
  if (selectedId.value !== recipe.id) {
    selectedExtras.value = []
    extrasPickerOpen.value = false
  }
  selectedId.value = recipe.id
  if (busy.value) return
  if (barMode.value !== 'open') showDialogue(sceneGreeting())
  else dismissSpeech()
}

function updateExtraQuantity(typeId: number, quantity: number) {
  const extra = selectedExtras.value.find(item => item.type_id === typeId)
  if (!extra) return
  const sourceItem = extra.source === 'bar' ? catalogByType.value.get(typeId) : backpackByType.value.get(typeId)
  if (!sourceItem) return
  extra.quantity = Math.max(0.01, Math.min(Math.round(quantity * 100) / 100, extraLimit(sourceItem, extra.source)))
}

function updateExtraFromEvent(typeId: number, event: Event) {
  updateExtraQuantity(typeId, Number((event.target as HTMLInputElement).value))
}

function removeExtra(typeId: number) {
  const index = selectedExtras.value.findIndex(item => item.type_id === typeId)
  if (index >= 0) selectedExtras.value.splice(index, 1)
}

async function submitItem(item: BackpackItem, quantity: number) {
  if (!token.value || submittingType.value || quantity <= 0 || quantity > item.quantity) return
  submittingType.value = item.type_id
  suppliesError.value = ''
  suppliesNotice.value = ''
  try {
    const result = await submitBackpackItem(token.value, item.type_id, Math.round(quantity * 100) / 100)
    suppliesNotice.value = `已把 ${result.quantity} ${result.unit} ${result.name}交给酒吧。`
    await loadSupplies()
  } catch (reason) {
    suppliesError.value = reason instanceof Error ? reason.message : '这件物品暂时无法上交'
  } finally {
    submittingType.value = 0
  }
}

async function loadCollectStatus() {
  if (!token.value) {
    collectStatus.value = null
    return
  }
  try {
    collectStatus.value = await fetchCollectStatus(token.value)
  } catch (reason) {
    collectError.value = reason instanceof Error ? reason.message : '暂时无法查看今日搜集次数'
  }
}

async function collectOnce() {
  if (!token.value || collectLoading.value || collectStatus.value?.remaining_today === 0) return
  collectLoading.value = true
  collectError.value = ''
  try {
    const result = await collectBarItem(token.value)
    collectResult.value = result
    collectStatus.value = result
    await loadSupplies()
  } catch (reason) {
    collectError.value = reason instanceof Error ? reason.message : '这次什么也没找到'
    if (reason instanceof BarApiError && reason.error === 'daily_collect_limit_reached') {
      collectStatus.value = {
        daily_limit: Number(reason.payload.daily_limit || 0),
        used_today: Number(reason.payload.used_today || 0),
        remaining_today: Number(reason.payload.remaining_today || 0),
        resets_at: Number(reason.payload.resets_at || 0),
      }
    }
  } finally {
    collectLoading.value = false
  }
}

function formatExpiry(seconds: number) {
  if (!seconds) return '长期保存'
  return new Date(seconds * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function traceNotes(node: any): string[] {
  const current = node?.restock?.note ? [node.restock.note] : []
  return current.concat((node?.inputs || []).flatMap(traceNotes))
}

const flavorTags = computed(() => {
  const leaves = drinkDetail.value?.drink?.flavor_snapshot?.leaves || []
  return [...leaves].sort((a: any, b: any) => b.value - a.value).slice(0, 5)
})

const drinkExtras = computed(() => (drinkDetail.value?.drink?.inputs_snapshot || []).filter((item: any) => item.role === 'extra'))

function extraName(typeId: number) {
  return catalogByType.value.get(typeId)?.name || `物品 #${typeId}`
}

const sourceNotes = computed<string[]>(() => {
  const notes: string[] = (drinkTrace.value?.inputs || []).flatMap(traceNotes)
  return [...new Set<string>(notes.filter(Boolean))].slice(0, 4)
})

let archiveRevision = 0
async function loadDrinkArchive(id: number, present = false) {
  const revision = ++archiveRevision
  detailLoading.value = true
  try {
    const [detail, trace] = await Promise.all([fetchDrink(id), fetchTrace(id)])
    if (revision !== archiveRevision) return
    drinkDetail.value = detail
    drinkTrace.value = trace
    if (present && detail?.drink) {
      selectedId.value = detail.drink.recipe_id
      appearance.value = detail.drink.appearance_snapshot
      showDialogue(detail.drink.description)
      stage.value = 'result'
      cue.value = { type: 'order.completed', payload: { drink: detail.drink, trace: trace.inputs || [] } }
    }
  } catch (reason) {
    console.warn('drink archive load failed', reason)
  } finally {
    if (revision === archiveRevision) detailLoading.value = false
  }
}

function beginAnimation() {
  if (job.value || fallback || !currentDrink.value || !previewMenu.some(item => item.id === currentDrink.value?.id)) return
  animating = true
  job.value = ++sequence
  binding.value = {instance: ticket?.instance || (preview ? 'preview-' : 'live-') + Date.now() + '-' + sequence}
  dismissSpeech()
}

function onPerformance(data: { job: number; status: string; phase: string; line?: string; manual?: boolean }) {
  if (!animating || data.job !== job.value || !busy.value) return
  if (!data.manual && data.status === 'playing' && data.line && performance.now() >= busyUntil) say(data.line, '岛民娘', 3900)
  if (data.status === 'served') {
    served.value = true
    if (!data.manual) say(data.line || '调好了，请慢用～', '岛民娘', 6800)
  }
  if (['done', 'error', 'unsupported'].includes(data.status)) {
    animating = false
    if (data.status !== 'done') pending.value = null
    if (data.status !== 'done' && preview) {
      completed = null
      receive({type:'order.failed', payload:{reason:'三维动画没有加载完成，请刷新后重试。'}})
      return
    }
    if (completed) finishOrder(completed)
    if (data.status !== 'done') say('动画暂时没有播完。')
  }
}
function onRecovered() { fallback = false }
function onFallback() {
  fallback = true
  if (animating) onPerformance({job: job.value, status: 'error', phase: ''})
}
function finishOrder(event: BarEvent) {
  forget()
  completed = null
  stage.value = 'result'
  appearance.value = event.payload.drink?.appearance_snapshot || event.payload.appearance_snapshot || appearance.value
  if (!served.value) showDialogue(event.payload.drink?.description || event.payload.description || '好了，你的' + currentDrink.value?.name + '。别洒了。')
  const drinkId = Number(event.payload.drink?.id || 0)
  if (drinkId && !preview) void loadDrinkArchive(drinkId)
  if (!preview) void loadSupplies()
  const next = pending.value
  pending.value = null
  if (next) {
    // Submit only after both the server and the actor have finished the prior order.
    queueMicrotask(() => {
      if (stage.value !== 'result' || !served.value) return
      if (barMode.value !== 'open' || next.owner !== token.value || !recipes.value.some(r => r.id === next.recipe.id && r.status === 'available')) {
        say('下一杯没有提交，请重新点单。')
        return
      }
      submitOrder(next)
    })
  }
}

function receive(event: BarEvent) {
  const compatibilityLine = event.type === 'bartender.say' && ['ingredient', 'technique'].includes(event.payload.stage)
  if (!compatibilityLine) cue.value = { ...event, ts: event.ts || Date.now() }

  if (event.type === 'order.accepted') {
    beginAnimation()
    attachResult(event)
    remember()
    stage.value = 'performing'
    if (!animating) showDialogue(`「${currentDrink.value?.name}」？算你会挑。等着，别催。`)
  } else if (event.type === 'bartender.say') {
    if (!animating && !served.value) showDialogue(event.payload.text)
  } else if (event.type === 'action.start' || event.type === 'action.technique') {
    if (!animating && !served.value) showDialogue(event.payload.text)
  } else if (event.type === 'order.completed') {
    beginAnimation()
    attachResult(event)
    remember()
    if (animating) completed = event
    else finishOrder(event)
  } else if (event.type === 'order.failed') {
    forget()
    pending.value = null
    cancel.value = job.value
    job.value = 0
    binding.value = null
    animating = false
    dismissSpeech()
    currentDrink.value = null
    stage.value = 'failed'
    showDialogue(event.payload.reason === 'unauthorized'
      ? '本地保存的登录信息已经失效，请重新同步岛民岛的饼干。'
      : `这杯暂时调不了：${event.payload.reason || '原料不够'}`)
  }
}

function startLiveOrder() {
  if (busy.value && served.value) {
    mobileMenuOpen.value = false
    if (!pending.value && canOrder.value && selected.value && (preview || token.value)) pending.value = snapshot(selected.value)
    say(pending.value ? '洗好器具就做' + pending.value.recipe.name + '～' : '这杯暂时不能预约，请检查营业时间和配料。')
    return
  }
  if (busy.value) {
    mobileMenuOpen.value = false
    busyUntil = performance.now() + 2700
    say('正在制作中，稍等一下哦～', '岛民娘', 2700)
    return
  }
  if (barMode.value !== 'open') {
    mobileMenuOpen.value = false
    if (barMode.value === 'closed') showDialogue(sceneGreeting())
    else say(`这么早就来喝酒呀？${openingTime.value} 开门，再来找我吧～`, '岛民娘', 5600)
    return
  }
  if (!selected.value || (!preview && !token.value.trim()) || !canOrder.value) return
  submitOrder(snapshot(selected.value))
}

function snapshot(recipe: Recipe): NextOrder {
  return { recipe, extras: selectedExtras.value.map(extra => ({ ...extra })), message: orderMessage.value.trim(), owner: token.value }
}

function submitOrder(order: NextOrder) {
  clearPerformance()
  drinkDetail.value = null
  drinkTrace.value = null
  appearance.value = null
  currentDrink.value = order.recipe
  stage.value = 'performing'
  showDialogue('正在把点单递给岛民娘……')
  if (exploring.value) hideMenu()
  else mobileMenuOpen.value = false
  if (preview) {
    if (fallback) {
      receive({type:'order.failed', payload:{reason:'请启用 WebGL 后重新试调。'}})
      return
    }
    receive({ type: 'order.accepted', payload: {} })
    receive({ type: 'order.completed', payload: {} })
    return
  }
  const requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2,'0')).join('')
  ticket = {user:ownerId(), requestId, instance:'live-'+requestId, recipe:order.recipe.id, orderId:'', created:Date.now()}
  if (ticket.user) storeTicket(ticket)
  connectOrder(requestId, order.recipe.id, order)
}

// A timeout or reload can only ask about this key. Never resubmit ingredients.
let receiptTimer = 0
function connectOrder(requestId:string, recipe:number, order?:NextOrder) {
  try {
    const active = createOrderSocket(
      order?.owner || token.value, requestId, !order, recipe, order?.extras || [], order?.message || '',
      event => {
        if (socket !== active || !busy.value) return
        if (event.type === 'order.accepted') {
          if (event.payload.request_id && event.payload.request_id !== requestId) return
          clearTimeout(receiptTimer)
          if (!drinkId(event.payload.order_id)) forget()
        }
        if (event.type === 'order.failed' && event.payload.retryable) {
          active.close()
          return
        }
        receive(event)
        if (event.type === 'order.completed' || event.type === 'order.failed') {
          clearTimeout(receiptTimer)
          socket = null
          active.close()
        }
      },
      () => {
        if (socket !== active) return
        clearTimeout(receiptTimer)
        socket = null
        if (busy.value && (order || ticket?.orderId)) disconnected()
      },
    )
    socket = active
    receiptTimer = window.setTimeout(() => {
      if (socket !== active) return
      socket = null
      active.close()
      if (order) disconnected()
    }, 20000)
  } catch {
    if (order) disconnected()
  }
}

function disconnected() {
  if (ticket) { retryTicket(); return }
  receive({ type: 'order.failed', payload: { reason: '点单连接断开了，请先确认这杯是否已做好。' } })
}

function clearPerformance() {
  clearTimeout(receiptTimer)
  pending.value = null
  completed = null
  job.value = 0
  binding.value = null
  busyUntil = 0
  served.value = false
  animating = false
  dismissSpeech()
  archiveRevision++
  detailLoading.value = false
  currentDrink.value = null
  const active = socket
  socket = null
  active?.close()
}

function backToMenu() {
  clearPerformance()
  stage.value = 'menu'
  cue.value = null
  appearance.value = null
  drinkDetail.value = null
  drinkTrace.value = null
  selectedExtras.value = []
  orderMessage.value = '听一听今晚的海。'
  say(barMode.value === 'closed' ? sceneGreeting() : '还想试试哪一杯？')
}

let retryTimer = 0
onMounted(async () => {
  document.documentElement.classList.add('bar-route-active')
  if (preview) await loadMenu()
  else await Promise.all([loadMenu(), loadCollectStatus(), loadSupplies(), loadEnvironment()])
  if (disposed) return
  initializing.value = false
  const archivedId = Number(new URLSearchParams(location.search).get('drink') || 0)
  if (!recoverOrder()) {
    if (!preview && archivedId > 0) void loadDrinkArchive(archivedId, true)
    else showDialogue(sceneGreeting())
  }
  window.addEventListener('online', retryTicket)
  retryTimer = window.setInterval(retryTicket, 12000)
  clockTimer = setInterval(() => { viewerNow.value = new Date(Date.now() + serverClockOffset.value) }, 30000)
  if (!preview) environmentTimer = setInterval(loadEnvironment, 5 * 60 * 1000)
  document.addEventListener('visibilitychange', refreshViewerClock)
})
function refreshViewerClock() {
  if (!document.hidden) viewerNow.value = new Date(Date.now() + serverClockOffset.value)
}
watch(busy, performing => {
  if (!performing && barMode.value === 'closed') dismissSpeech()
})
watch(barMode, (mode, previous) => {
  if (mode !== previous && stage.value === 'menu') showDialogue(sceneGreeting(mode))
})
onBeforeUnmount(() => {
  disposed = true
  window.removeEventListener('online', retryTicket)
  clearInterval(retryTimer)
  clearPerformance()
  if (clockTimer) clearInterval(clockTimer)
  if (environmentTimer) clearInterval(environmentTimer)
  document.removeEventListener('visibilitychange', refreshViewerClock)
  document.documentElement.classList.remove('bar-route-active')
})
</script>

<template>
  <main class="page-shell" :class="{ exploring, folded }" @keydown.esc="hideMenu">
    <header v-show="!exploring" class="masthead">
      <div class="brand-mark" aria-hidden="true"><img src="@/assets/song-of-waves.svg" alt="" /></div>
      <div>
        <h1>海浪之歌</h1>
      </div>
      <div class="masthead-actions">
        <router-link class="header-action back-home" to="/plate/0/page/1"><i aria-hidden="true">←</i><span>返回岛民岛</span></router-link>
      </div>
    </header>

    <BarSuppliesDrawer
      :open="suppliesOpen"
      :loading="suppliesLoading"
      :ingredients="ingredients"
      :backpack="backpack"
      :error="suppliesError"
      :notice="suppliesNotice"
      :submitting-type="submittingType"
      @close="suppliesOpen = false"
      @refresh="loadSupplies"
      @submit="submitItem"
    />

    <button v-if="collectPanelOpen" class="collect-backdrop" type="button" aria-label="关闭搜集面板" @click="collectPanelOpen = false"></button>
    <section v-if="collectPanelOpen" class="collect-panel" aria-live="polite">
      <button class="collect-close" type="button" aria-label="关闭搜集面板" @click="collectPanelOpen = false">×</button>
      <div class="collect-copy">
        <p class="eyebrow">ISLAND FORAGING</p>
        <h2>去岛上转转</h2>
        <p v-if="!token">登录岛民岛后，今天可以出门搜集两次。</p>
        <p v-else-if="collectStatus">今天还可以搜集 <strong>{{ collectStatus.remaining_today }}</strong> 次，找到的东西会放进你的背包。</p>
        <p v-else>正在查看今天还能走多远……</p>
      </div>
      <div v-if="collectResult" class="collect-result">
        <span>{{ collectResult.location.name }}</span>
        <strong>你找到了 {{ collectResult.item.name }}</strong>
        <small>{{ collectResult.item.quantity }} {{ collectResult.item.unit }} · 保存至 {{ formatExpiry(collectResult.item.expire_at) }}</small>
      </div>
      <p v-if="collectError" class="collect-error">{{ collectError }}</p>
      <button
        class="collect-action"
        type="button"
        :disabled="!token || collectLoading || !collectStatus || collectStatus.remaining_today === 0"
        @click="collectOnce"
      >
        {{ collectLoading ? '正在岛上寻找……' : collectStatus?.remaining_today === 0 ? '今天先休息吧' : '出门走一趟 →' }}
      </button>
    </section>

    <button v-show="!exploring" class="mobile-menu-trigger" :aria-expanded="mobileMenuOpen" @click="showMenu">
      <span class="menu-mobile-title"><small>TONIGHT'S MENU</small>今夜酒单</span>
      <b>{{ selected?.name || '选一杯' }}</b>
      <i>↑</i>
    </button>

    <div class="drawer-backdrop" :class="{ open: mobileMenuOpen }" @click="hideMenu"></div>

    <section class="prototype-grid">
      <div class="stage-column">
        <SongBarStage
          :restored="restored" @checkpoint="remember"
          :job="job" :pending="pending?.recipe.id" :binding="binding" :cancel="cancel" :speed="speed"
          @menu="showMenu" @explore="exploreChanged"
          @performance="onPerformance" @fallback="onFallback" @recovered="onRecovered"
          :cue="cue"
          :speech="speech"
          :recipe="currentDrink || selected"
          :appearance="appearance"
          :local-hour="localHour"
          :server-clock-offset="serverClockOffset"
          :minute="viewerMinutes"
          :open-minute="openMinutes"
          :close-minute="closeMinutes"
          :weather="currentWeather"
          :bar-mode="barMode"
          :bartender-present="barMode !== 'closed' || busy"
        />
        <button v-if="stage === 'result' || stage === 'failed'" class="text-button" @click="backToMenu(); showMenu()">回到酒单 ↗</button>
        <nav v-if="!preview && !exploring" class="mobile-player-actions" aria-label="玩家操作">
          <button
            class="player-action collect-player-action"
            :class="{ active: collectPanelOpen }"
            type="button"
            @click="suppliesOpen = false; collectPanelOpen = !collectPanelOpen"
          >
            <span>出门搜集</span>
            <b v-if="collectStatus">{{ collectStatus.remaining_today }}/{{ collectStatus.daily_limit }}</b>
          </button>
          <button
            class="player-action supplies-player-action"
            :class="{ active: suppliesOpen }"
            type="button"
            @click="collectPanelOpen = false; suppliesOpen = true"
          >
            <span>物品与行囊</span>
            <b>{{ backpack.length }}</b>
          </button>
        </nav>
        <section v-if="stage === 'result' && (drinkDetail || detailLoading)" class="drink-archive">
          <div class="archive-heading">
            <div>
              <p class="eyebrow">TONIGHT'S DRINK</p>
              <h2>{{ drinkDetail?.drink?.drink_name || '这一杯的档案' }}</h2>
            </div>
            <span v-if="drinkDetail">#{{ drinkDetail.drink.id }}</span>
          </div>
          <div v-if="detailLoading" class="loading-lines"><i></i><i></i><i></i></div>
          <template v-else-if="drinkDetail">
            <div class="archive-grid">
              <div>
                <small>风味</small>
                <div class="flavor-tags">
                  <span v-for="flavor in flavorTags" :key="flavor.id">{{ flavor.name }} <b>{{ flavor.value.toFixed(1) }}</b></span>
                  <span v-if="!flavorTags.length">等待风味数据</span>
                </div>
              </div>
              <div>
                <small>口感 / 质地</small>
                <p>{{ (drinkDetail.drink.mouthfeel_snapshot?.dominant || []).join(' · ') || drinkDetail.drink.mouthfeel_snapshot?.texture || '—' }}</p>
              </div>
            </div>
            <div class="source-strip">
              <small>原料从哪里来</small>
              <span v-for="note in sourceNotes" :key="note">{{ note }}</span>
              <span v-if="!sourceNotes.length">这杯酒用了 {{ drinkTrace?.inputs?.length || 0 }} 项原料</span>
            </div>
            <div v-if="drinkExtras.length" class="drink-extras">
              <small>本杯加料</small>
              <span v-for="item in drinkExtras" :key="item.type_id">
                {{ item.name || extraName(item.type_id) }} · {{ item.qty }}
                <b>{{ item.portions?.some((portion: any) => portion.inventory === 'backpack') ? '来自行囊' : '酒吧库存' }}</b>
              </span>
            </div>
          </template>
        </section>
      </div>

      <aside class="menu-panel" :class="{ 'mobile-open': mobileMenuOpen }" aria-label="今夜酒单抽屉">
        <div class="panel-heading">
          <div>
            <p class="eyebrow">TONIGHT'S MENU</p>
            <h2><img class="menu-wave" src="@/assets/song-of-waves.svg" alt="" />今夜酒单</h2>
          </div>
          <div class="panel-actions">
            <button class="refresh" :disabled="loading" @click="loadMenu" title="刷新酒单">↻</button>
            <button class="drawer-close" @click="hideMenu" aria-label="收起酒单">×</button>
          </div>
        </div>

        <div v-if="error" class="api-error">{{ error }}</div>
        <div v-if="loading" class="loading-lines"><i></i><i></i><i></i></div>
        <div v-else class="recipe-list">
          <button
            v-for="recipe in recipes"
            :key="recipe.id"
            class="recipe-card"
            :aria-pressed="recipe.id === selectedId"
            :class="{ active: recipe.id === selectedId, unavailable: recipe.status !== 'available' }"
            @click="selectRecipe(recipe)"
          >
            <span class="drink-swatch" :style="{ '--drink': colorByRecipe[recipe.id] }"></span>
            <span class="recipe-copy">
              <strong>{{ recipe.name }}</strong>
              <small>{{ recipe.technique }}<template v-if="!preview"> · 今夜第 {{ recipe.order_count + 1 }} 杯</template></small>
            </span>
            <span class="card-arrow">›</span>
          </button>
        </div>

        <div v-if="!exploring" class="preview-tools">
          <span>{{ preview ? '本地试调 · 不扣库存' : '动画速度' }}</span>
          <div role="group" aria-label="动画速度">
            <button v-for="rate in [1,4,16]" :key="rate" :aria-pressed="speed === rate" @click="speed = rate">{{rate}}×</button>
          </div>
        </div>
        <article v-if="selected" class="selected-note">
          <div class="note-topline"><span>NO. 0{{ selected.id }}</span><span>{{ barMode === 'open' ? selected.status === 'available' ? '可调制' : '今日无货' : venueStateLabel }}</span></div>
          <h3>{{ selected.name }}</h3>
          <p>{{ selected.story }}</p>
          <div class="technique"><span>手法</span><b>{{ selected.technique }}</b></div>
        </article>

        <section v-if="!preview" class="custom-order">
          <div class="custom-heading">
            <div><small>CUSTOM MIX</small><strong>给这杯加点东西</strong></div>
            <button type="button" :class="{ active: extrasPickerOpen }" @click="extrasPickerOpen = !extrasPickerOpen">
              {{ extrasPickerOpen ? '收起' : '选择' }} {{ selectedExtras.length }}/{{ maxExtras }} {{ extrasPickerOpen ? '↑' : '↓' }}
            </button>
          </div>
          <div v-if="extrasPickerOpen" class="extra-picker">
            <article v-for="item in mixableIngredients" :key="item.type_id" :class="{ chosen: selectedExtra(item.type_id) }">
              <div class="extra-name">
                <strong>{{ item.name }}</strong><small>建议 {{ item.suggested_qty }} {{ item.unit }} · 上限 {{ item.max_qty_per_drink }}</small>
              </div>
              <div class="source-choice">
                <button
                  type="button"
                  :class="{ active: selectedExtra(item.type_id)?.source === 'bar' }"
                  :disabled="!item.available || (!selectedExtra(item.type_id) && selectedExtras.length >= maxExtras)"
                  @click="toggleExtra(item, 'bar')"
                >酒吧 {{ item.available_qty }}</button>
                <button
                  type="button"
                  :class="{ active: selectedExtra(item.type_id)?.source === 'backpack' }"
                  :disabled="!backpackByType.get(item.type_id)?.quantity || (!selectedExtra(item.type_id) && selectedExtras.length >= maxExtras)"
                  @click="toggleExtra(item, 'backpack')"
                >行囊 {{ backpackByType.get(item.type_id)?.quantity || 0 }}</button>
              </div>
              <label v-if="selectedExtra(item.type_id)" class="extra-quantity">
                <span>加入量</span>
                <input
                  :value="selectedExtra(item.type_id)?.quantity"
                  type="number"
                  min="0.01"
                  :max="extraLimit(item, selectedExtraSource(item.type_id))"
                  step="0.01"
                  @input="updateExtraFromEvent(item.type_id, $event)"
                />
                <b>{{ item.unit }}</b>
                <button type="button" @click="removeExtra(item.type_id)">×</button>
              </label>
            </article>
          </div>
          <div v-if="selectedExtras.length" class="extra-chips">
            <button v-for="extra in selectedExtras" :key="extra.type_id" type="button" @click="removeExtra(extra.type_id)">
              {{ extraName(extra.type_id) }} {{ extra.quantity }}{{ catalogByType.get(extra.type_id)?.unit }}
              <small>{{ extra.source === 'backpack' ? '行囊' : '酒吧' }}</small> ×
            </button>
          </div>
          <p v-else>不加也可以，原配方会保持原来的名字。</p>
          <textarea v-model.trim="orderMessage" maxlength="80" placeholder="给岛民娘留一句话……"></textarea>
        </section>

        <div class="action-area">
          <button class="primary-action" :class="{ busy }" :disabled="!busy && barMode === 'open' && (!canOrder || (!preview && !token.trim()))" @click="startLiveOrder">
            <span>{{ orderActionLabel }}</span>
          </button>
        </div>
      </aside>
    </section>
  </main>
</template>

<style scoped>
.page-shell {
  color: #e9dfc8;
  background: #07141c;
  font-family: "Fusion Pixel 12px Proportional zh_hans", "Sarasa Mono SC", "Microsoft YaHei", monospace;
  font-synthesis: none;
  --ink: #07141c;
  --sea-deep: #102631;
  --sea: #174456;
  --foam: #8cc8c2;
  --paper: #e9dfc8;
  --paper-dim: #b9ad95;
  --wood: #4d2927;
  --brass: #c08a48;
  --lamp: #f0bd67;
  --coral: #d85e4a;
}

.page-shell, .page-shell * { box-sizing: border-box; }
.page-shell button { color: inherit; font: inherit; }

.page-shell {
  width: 100%;
  min-height: 100vh;
  margin: 0;
  padding: 30px clamp(24px, 3vw, 48px) 40px;
  background:
    linear-gradient(#07141cee, #07141cf8),
    repeating-linear-gradient(90deg, transparent 0 47px, #17445622 47px 48px);
}
.masthead { display: flex; align-items: center; gap: 14px; min-height: 70px; border-bottom: 1px solid #49626a; margin-bottom: 28px; padding-bottom: 18px; }
.masthead-actions { margin-left: auto; }
.header-action { display: flex; align-items: center; justify-content: center; gap: 5px; min-height: 32px; padding: 5px 8px; border: 1px solid #64818a; background: #102631; box-shadow: 3px 3px 0 #030a0e; color: var(--foam); cursor: pointer; font: 9px ui-monospace, monospace; letter-spacing: .04em; text-align: center; text-decoration: none; }
.back-home i { color: var(--brass); font: normal 12px/1 ui-monospace, monospace; }
.header-action:hover, .header-action.active { border-color: var(--lamp); color: var(--lamp); transform: translate(-1px, -1px); box-shadow: 4px 4px 0 #030a0e; }
.mobile-player-actions { display: grid; grid-template-columns: .88fr 1.12fr; gap: 10px; width: min(calc(100% - 24px), 420px); margin: 14px 12px 0; }
.player-action { display: flex; align-items: center; justify-content: space-between; min-width: 0; height: 36px; padding: 5px 9px 5px 11px; border: 1px solid; box-shadow: 3px 3px 0 #030a0e; cursor: pointer; font: 10px ui-monospace, monospace; letter-spacing: .04em; }
.player-action b { display: grid; place-items: center; min-width: 25px; height: 20px; margin-left: 6px; padding: 0 4px; font-size: 8px; font-weight: 700; }
.collect-player-action { border-color: #a96d3d; background: #4b2924; color: #f3c377; }
.collect-player-action b { border-left: 1px solid #a96d3d; color: #fff0d1; }
.supplies-player-action { border-color: #4f7d83; background: #12323d; color: #9bd8d0; }
.supplies-player-action b { border-left: 1px solid #4f7d83; color: #e9dfc8; }
.player-action.active, .player-action:hover { border-color: #f0bd67; color: #fff0d1; transform: translate(-1px, -1px); box-shadow: 4px 4px 0 #030a0e; }
.collect-backdrop { display: block; position: fixed; inset: 0; z-index: 60; width: 100%; border: 0; background: #02090dcc; }
.collect-panel { position: fixed; z-index: 65; left: 50%; bottom: 24px; display: grid; grid-template-columns: minmax(190px, 1fr) minmax(220px, 1.25fr) auto; align-items: center; gap: 18px; width: min(760px, calc(100vw - 48px)); max-height: calc(100dvh - 48px); margin: 0; padding: 19px; overflow: auto; transform: translateX(-50%); border: 1px solid #76502e; background: linear-gradient(100deg, #25191a, #102631); box-shadow: 7px 7px 0 #030a0e; }
.collect-close { display: grid; place-items: center; position: absolute; top: 10px; right: 10px; width: 32px; height: 32px; padding: 0; border: 1px solid #76502e; background: #4d2927; color: var(--lamp); cursor: pointer; font: 18px ui-monospace, monospace; }
.collect-copy { padding-right: 34px; }
.collect-copy h2 { margin: 1px 0 6px; font-size: 18px; }
.collect-copy > p:last-child { color: #a6b7b5; font-size: 11px; line-height: 1.6; }
.collect-copy strong { color: var(--lamp); }
.collect-result { display: grid; gap: 3px; padding: 8px 12px; border-left: 3px solid var(--coral); background: #173743; }
.collect-result span { color: var(--brass); font: 9px ui-monospace, monospace; letter-spacing: .12em; }
.collect-result strong { color: var(--paper); font-size: 13px; }
.collect-result small { color: #8cc8c2; font: 10px ui-monospace, monospace; }
.collect-error { color: #efb09c; font-size: 11px; line-height: 1.5; }
.collect-action { min-width: 150px; padding: 11px 13px; border: 1px solid #c08a48; background: #a6673f; box-shadow: 3px 3px 0 #4d2927; color: #fff4df; cursor: pointer; font-weight: 900; white-space: nowrap; }
.brand-mark { display:grid; place-items:center; width:50px; height:50px; background:#054749; border:2px solid var(--brass); border-radius:50%; }
.brand-mark img { width:76%; }
.menu-wave { width:1.22em; vertical-align:middle; margin-right:.32em; }
.menu-mobile-title { padding-left:36px; background:url('~@/assets/song-of-waves.svg') left center / 28px auto no-repeat; }
.eyebrow { margin: 0 0 3px; font: 700 10px/1.2 ui-monospace, monospace; letter-spacing: .17em; color: var(--brass); }
h1 { margin: 0; font-size: clamp(25px, 3vw, 40px); line-height: 1; letter-spacing: .12em; color: var(--paper); }
.prototype-grid { display: grid; grid-template-columns: minmax(0, 2.15fr) minmax(330px, .85fr); gap: 34px; align-items: start; }
.stage-column { min-width: 0; }
.text-button { float: right; margin-top: 5px; padding: 0; border: 0; background: transparent; color: var(--foam); cursor: pointer; }
.drink-archive { margin: 24px 12px 0; padding: 20px; border: 1px solid #49626a; background: #0b1d25; box-shadow: 8px 8px 0 #030a0e; }
.archive-heading { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 13px; border-bottom: 1px dashed #49626a; }
.archive-heading h2 { font-size: 20px; }
.archive-heading > span { color: var(--brass); font: 12px ui-monospace, monospace; }
.archive-grid { display: grid; grid-template-columns: 1.35fr .65fr; gap: 24px; margin-top: 16px; }
.archive-grid small, .source-strip small { display: block; margin-bottom: 8px; color: #718c93; font: 9px ui-monospace, monospace; letter-spacing: .1em; }
.archive-grid p { margin: 0; color: var(--paper); font-size: 13px; }
.flavor-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.flavor-tags span { padding: 5px 8px; color: var(--foam); background: #173743; border-left: 2px solid var(--coral); font-size: 11px; }
.flavor-tags b { color: var(--lamp); }
.source-strip { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 17px; padding-top: 13px; border-top: 1px solid #263d45; }
.source-strip small { width: 100%; }
.source-strip span { color: #a6b7b5; font-size: 10px; }
.drink-extras { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 13px; padding-top: 13px; border-top: 1px dashed #263d45; }
.drink-extras small { width: 100%; color: #718c93; font: 9px ui-monospace, monospace; letter-spacing: .1em; }
.drink-extras span { padding: 5px 8px; background: #173743; color: var(--foam); font-size: 10px; }
.drink-extras b { margin-left: 5px; color: var(--lamp); font-weight: 500; }

.panel-actions { display: flex; gap: 7px; }
h2 { margin: 0; font-size: 27px; letter-spacing: .14em; }
.refresh { width: 36px; height: 36px; border: 1px solid #49626a; background: var(--sea-deep); color: var(--foam); cursor: pointer; font: 21px monospace; }
.drawer-close, .mobile-menu-trigger, .drawer-backdrop { display: none; }
.recipe-card.unavailable { opacity: .42; }
.card-arrow { color: var(--brass); font: 22px monospace; }
.note-topline { display: flex; justify-content: space-between; color: #8b5637; font: 9px ui-monospace, monospace; letter-spacing: .12em; }
.selected-note h3 { margin: 12px 0 8px; font-size: 22px; letter-spacing: .1em; }
.selected-note p { min-height: 45px; margin: 0; font-size: 12px; line-height: 1.7; }
.technique { display: flex; align-items: center; justify-content: space-between; margin-top: 13px; padding-top: 9px; border-top: 1px dashed #8b755e; font-size: 11px; }
.technique b { color: #9a3f32; font-size: 14px; }
.custom-order { display: grid; gap: 9px; margin-top: 17px; padding-top: 15px; border-top: 1px dashed #49626a; }
.custom-heading { display: flex; align-items: flex-end; justify-content: space-between; gap: 10px; }
.custom-heading > div { display: grid; gap: 3px; }
.custom-heading small { color: var(--brass); font: 8px ui-monospace, monospace; letter-spacing: .14em; }
.custom-heading strong { color: var(--paper); font-size: 13px; }
.custom-heading button { padding: 7px 8px; border: 1px solid #64818a; background: #173743; color: var(--foam); cursor: pointer; font-size: 10px; }
.custom-heading button.active { border-color: var(--lamp); color: var(--lamp); }
.custom-order > p { color: #718c93; font-size: 10px; line-height: 1.5; }
.extra-picker { display: grid; gap: 6px; max-height: 232px; overflow: auto; padding: 7px; border: 1px solid #314d56; background: #07141c; }
.extra-picker article { display: grid; grid-template-columns: minmax(100px,1fr) auto; gap: 7px 9px; padding: 9px; border: 1px solid #263d45; background: #102631; }
.extra-picker article.chosen { border-color: #64818a; box-shadow: inset 3px 0 var(--coral); }
.extra-name { display: grid; gap: 3px; }
.extra-name strong { color: var(--paper); font-size: 11px; }
.extra-name small { color: #718c93; font: 8px ui-monospace, monospace; }
.source-choice { display: flex; gap: 4px; }
.source-choice button { min-width: 64px; padding: 6px; border: 1px solid #314d56; background: #0b1d25; color: #7f999f; cursor: pointer; font-size: 8px; }
.source-choice button.active { border-color: var(--foam); background: #173743; color: var(--foam); }
.extra-quantity { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr 62px auto 24px; align-items: center; gap: 5px; padding-top: 6px; border-top: 1px dashed #263d45; color: #b9ad95; font-size: 9px; }
.extra-quantity input { width: 100%; padding: 5px; border: 1px solid #49626a; outline: 0; background: #07141c; color: var(--paper); font: 9px ui-monospace, monospace; }
.extra-quantity b { color: var(--foam); font-weight: 500; }
.extra-quantity button { width: 24px; height: 24px; border: 1px solid #76502e; background: #4d2927; color: var(--lamp); cursor: pointer; }
.extra-chips { display: flex; flex-wrap: wrap; gap: 5px; }
.extra-chips button { padding: 5px 7px; border: 1px solid #64818a; background: #173743; color: var(--foam); cursor: pointer; font-size: 9px; }
.extra-chips small { margin-left: 4px; color: var(--lamp); }
.custom-order textarea { width: 100%; min-height: 49px; resize: vertical; padding: 8px; border: 1px solid #314d56; outline: 0; background: #07141c; color: var(--paper); font: 10px/1.5 ui-monospace, monospace; }
.custom-order textarea:focus { border-color: var(--foam); }
.primary-action span { font-weight: 900; letter-spacing: .1em; }
button:disabled { cursor: not-allowed; opacity: .38; }
.api-error { margin: 14px 0; padding: 10px; color: #efb09c; background: #411f25; font-size: 11px; line-height: 1.5; }
.loading-lines { display: grid; gap: 8px; margin: 22px 0; }
.loading-lines i { height: 10px; background: #173743; animation: loading 1s steps(3) infinite; }
.loading-lines i:nth-child(2) { width: 77%; animation-delay: .15s; }
.loading-lines i:nth-child(3) { width: 56%; animation-delay: .3s; }
@keyframes loading { 50% { background: #2f6170; } }

/* Share the inset navy rail and warm selected pill with the camera controls. */
.menu-panel { padding: 16px; border-radius: 28px; border: 1px solid #ffffff30; background: #102831e0; box-shadow: 0 12px 30px #0003; }
.panel-heading { display: flex; justify-content: space-between; padding: 3px 6px 12px; border: none; align-items: center; }
.panel-heading h2 { font: 600 19px system-ui; letter-spacing: .07em; }
.panel-heading .eyebrow { display: none; }
.panel-heading button, .custom-heading button { border-radius: 22px; background: transparent; border-color: #ffffff30; color: #fff1ce; }
.recipe-list { display: grid; gap: 2px; margin: 0; padding: 4px; background: #111e35cf; border: 1px solid #ffffff30; border-radius: 28px; }
.recipe-card { display: grid; gap: 11px; align-items: center; width: 100%; text-align: left; background: transparent; cursor: pointer; transition: background .12s; padding: 9px 13px; border: none; border-radius: 24px; color: #fff1ce; grid-template-columns: 18px 1fr 14px; }
.recipe-card:hover, .recipe-card.active, .panel-heading button:hover { transform: none; background: #ffdb99; color: #342433; box-shadow: none; }
.recipe-copy { display: flex; align-items: center; justify-content: space-between; gap: 4px; }
.recipe-copy strong, .recipe-copy small, .card-arrow { color: inherit; letter-spacing: 0; font-family: system-ui; }
.recipe-copy strong { font-size: 13px; font-weight: 500; }
.recipe-copy small { font-size: 10px; opacity: .75; }
.drink-swatch { align-self: center; border: 2px solid; clip-path: polygon(10% 0, 90% 0, 78% 100%, 22% 100%); width: 14px; height: 19px; border-color: currentColor; background: linear-gradient(transparent 28%,var(--drink) 28%); }
.action-area { display: grid; margin-top: 12px; }
button.primary-action { display: flex; align-items: center; border: 0; cursor: pointer; justify-content: space-between; padding: 13px 15px; background: var(--coral); box-shadow: 4px 4px 0 #702d2a; color: #fff4df; }
.primary-action.busy { background: #146c65; color: #fff1ce; }
.primary-action:not(:disabled):hover { filter: brightness(1.08); }
.selected-note { position: relative; margin-top: 20px; padding: 17px; color: #182a2f; border-radius: 19px; background: #fff1ce; box-shadow: none; transform: none; }
.preview-tools { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; color: #ffdb99; margin: 12px 4px; }
.preview-tools div { border: 1px solid #ffffff30; border-radius: 22px; padding: 3px; }
.preview-tools button { background: transparent; border: none; border-radius: 20px; padding: 6px 9px; cursor: pointer; color: #fff1ce; }
.preview-tools button[aria-pressed=true] { color: #342433; background: #ffdb99; }

@media (max-width: 920px) {
  .page-shell { width: 100%; padding: 16px 12px 84px; }
  .prototype-grid { grid-template-columns: 1fr; }
  .collect-panel { grid-template-columns: 1fr auto; margin-top: -5px; }
  .collect-result, .collect-error { grid-column: 1 / -1; grid-row: 2; }
  .mobile-menu-trigger { display: grid; grid-template-columns: 1fr auto 20px; align-items: center; gap: 12px; width: 100%; margin: 0 0 16px; padding: 10px 12px; border: 1px solid #49626a; background: #102631; box-shadow: 4px 4px 0 #030a0e; text-align: left; cursor: pointer; }
  .mobile-menu-trigger span { display: grid; gap: 2px; color: var(--paper); font-weight: 900; }
  .mobile-menu-trigger small { color: var(--brass); font: 8px ui-monospace, monospace; letter-spacing: .13em; }
  .mobile-menu-trigger b { color: var(--foam); font-size: 12px; font-weight: 500; }
  .mobile-menu-trigger i { color: var(--coral); font: normal 18px ui-monospace, monospace; }
  .drawer-backdrop { display: block; position: fixed; inset: 0; z-index: 40; background: #02090dcc; opacity: 0; visibility: hidden; transition: opacity .18s steps(3), visibility .18s; }
  .drawer-backdrop.open { opacity: 1; visibility: visible; }
  .menu-panel { position: fixed; z-index: 50; left: 10px; right: 10px; bottom: 10px; width: auto; max-height: calc(100dvh - 42px); overflow: auto; overscroll-behavior: contain; transform: translateY(calc(100% + 24px)); transition: transform .24s steps(5); box-shadow: 8px 8px 0 #030a0e; }
  .menu-panel.mobile-open { transform: translateY(0); }
  .drawer-close { display: block; width: 36px; height: 36px; border: 1px solid #76502e; background: #4d2927; color: var(--lamp); cursor: pointer; font: 18px ui-monospace, monospace; }
  .recipe-list { grid-template-columns: repeat(2, 1fr); }
  .selected-note { transform: none; }
}
@media (max-width: 560px) {
  .masthead { margin-bottom: 17px; }
  .mobile-player-actions { width: calc(100% - 10px); margin: 12px 5px 0; }
  .player-action:hover { transform: none; box-shadow: 3px 3px 0 #030a0e; }
  .player-action:active { border-color: #f0bd67; color: #fff0d1; transform: translate(1px, 1px); box-shadow: 2px 2px 0 #030a0e; }
  .collect-panel { left: 0; right: 0; bottom: 0; grid-template-columns: 1fr; gap: 12px; width: 100%; max-height: min(76dvh, 620px); padding: 20px 16px calc(18px + env(safe-area-inset-bottom)); transform: none; border-width: 1px 0 0; box-shadow: 0 -8px 0 #030a0e88; }
  .collect-copy { padding-right: 38px; }
  .collect-result, .collect-error { grid-column: auto; grid-row: auto; }
  .collect-action { width: 100%; }
  .brand-mark { width: 42px; height: 42px; transform: scale(.84); transform-origin: left center; margin-right: -6px; }
  .prototype-grid { gap: 20px; }
  .menu-panel { padding: 15px; }
  .extra-picker article { grid-template-columns: 1fr; }
  .source-choice { grid-column: 1; }
  .recipe-list { grid-template-columns: 1fr; max-height: 174px; overflow: auto; }
  .drink-archive { margin: 18px 5px 0; padding: 15px; }
  .archive-grid { grid-template-columns: 1fr; gap: 16px; }
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: .01ms !important; transition-duration: .01ms !important; }
}

/* The stage owns the viewport. Only visible controls intercept gestures. */
.page-shell { position:fixed; inset:0; min-height:0; height:100dvh; overflow:hidden; padding:0; font-family:system-ui,sans-serif; }
.prototype-grid,.stage-column { display:block; width:100%; height:100%; }
.masthead,.mobile-player-actions,.mobile-menu-trigger,.text-button,.drink-archive,.menu-panel { position:fixed; z-index:10; margin:0; }
.masthead,.mobile-player-actions,.mobile-menu-trigger { display:flex; align-items:center; width:auto; min-height:0; gap:5px; padding:4px; background:#102831ed; border:1px solid #ffffff30; border-radius:28px; box-shadow:0 5px 20px #07141c24; }
.masthead { top:max(14px,env(safe-area-inset-top)); left:14px; padding-left:12px; }
.masthead h1 { font:600 16px system-ui; letter-spacing:.08em; margin:0 6px; }
.masthead .brand-mark { width:28px;height:28px;transform:none;margin:0; }
.header-action,.player-action { border:none; background:transparent; border-radius:22px; color:#fff1ce; box-shadow:none; font:13px system-ui; padding:8px 11px; }
.header-action:hover,.player-action:hover,.player-action.active { background:#28545a; box-shadow:none; transform:none; }
.mobile-player-actions { top:75px;left:14px; }
.player-action b { border:0;font-size:11px;color:#ffdb99; }
.menu-panel { top:max(14px,env(safe-area-inset-top));right:14px;left:auto;bottom:auto;width:min(302px,calc(100vw - 28px)); max-height:calc(100dvh - 92px); overflow:auto; overscroll-behavior:contain; padding:10px; scrollbar-width:thin; background:#102831f2; }
.drawer-close { display:block;font-size:20px; }
.mobile-menu-trigger { display:none;right:14px;top:max(14px,env(safe-area-inset-top));padding:11px 16px;color:#fff1ce;cursor:pointer; }
.mobile-menu-trigger small,.mobile-menu-trigger b { display:none; }
.mobile-menu-trigger i { font:16px system-ui;color:var(--lamp); }
.folded .menu-panel:not(.mobile-open),.exploring .menu-panel:not(.mobile-open) { display:none; }
.folded .mobile-menu-trigger {display:flex}
.panel-heading {padding:0 6px 7px}
.panel-heading h2 {font-size:16px}
.recipe-card {padding:9px 10px;gap:6px}
.recipe-copy small {font-size:11px}
.selected-note {margin-top:8px;padding:10px 13px;border-radius:16px}
.selected-note h3 {margin:5px 0;font:600 16px system-ui}
.selected-note p {min-height:0;font:13px/1.5 system-ui;margin:0}
.technique,.custom-heading small,.custom-order > p {display:none}
.custom-order {margin:8px 0 0;padding:8px;border-radius:16px}
.custom-order textarea {min-height:35px;height:36px;border-radius:10px;font:13px system-ui}
.action-area {position:sticky;bottom:0;background:#102831;z-index:2;padding:4px;border-radius:24px;margin-top:6px}
button.primary-action {background:#ffda91;color:#392914;box-shadow:none;border-radius:22px;justify-content:center;font:600 14px system-ui}
.text-button {bottom:76px;left:16px;padding:10px 14px;color:#ffdb99;border-radius:22px;background:#102831ef;cursor:pointer}
.drink-archive {left:14px;bottom:125px;width:min(400px,calc(100vw - 28px));max-height:45dvh;overflow:auto;border-radius:20px;background:#102831ed;box-shadow:none}
.exploring :is(.drink-archive,.text-button){display:none}
@media(max-width:920px){
 .masthead,.mobile-menu-trigger{top:max(10px,env(safe-area-inset-top))}
 .masthead{left:9px;padding-left:8px}
 .masthead h1{font-size:14px}
 .masthead .brand-mark{width:22px;height:22px}
 .header-action{font-size:12px;padding:7px}
 .mobile-menu-trigger{display:flex;right:9px;font-size:13px}
 .mobile-player-actions{left:9px;top:max(62px,calc(env(safe-area-inset-top) + 52px))}
 .player-action{height:30px;padding:6px 9px;font-size:12px}
 .menu-panel {z-index:50;top:auto;bottom:max(8px,env(safe-area-inset-bottom));left:8px;right:8px;width:auto;max-height:calc(100dvh - 32px);box-shadow:none;transition:transform .2s ease}
 .menu-panel:not(.mobile-open){visibility:hidden}
 .recipe-list {max-height:none;grid-template-columns:1fr 1fr;overflow:visible;border-radius:20px}
 .recipe-card{grid-template-columns:14px 1fr;min-height:50px;padding:7px;border-radius:15px}
 .recipe-copy{align-items:start;flex-direction:column;gap:2px}
 .recipe-copy small{font-size:10px}
 .card-arrow{display:none}
 .custom-order textarea{font-size:16px}
 .drink-archive{bottom:158px;max-height:38dvh}
 .text-button{left:10px;bottom:83px}
}
</style>

<style>
html.bar-route-active,
html.bar-route-active body,
html.bar-route-active #app {
  background-color: #07141c !important;
  color-scheme: dark;
  color-scheme: only dark;
}
</style>
