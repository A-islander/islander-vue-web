<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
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

const recipes = ref<Recipe[]>([])
const selectedId = ref(2)
const loading = ref(true)
const error = ref('')
// localStorage may be updated from the local login page or DevTools after the
// Vuex store was created. Prefer the freshest persisted value for bar requests.
const token = computed(() => String(localStorage.getItem('token') || store.getters.getAuthToken || '').trim())
const cue = ref<BarEvent | null>(null)
const dialogue = ref('这么大的雨还来喝酒？……坐吧，窗边漏水。')
const dialogueTyping = ref(false)
const mobileMenuOpen = ref(false)
const stage = ref<'menu' | 'performing' | 'result' | 'failed'>('menu')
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
let dialogueTimer: ReturnType<typeof setTimeout> | null = null
let dialogueTarget = dialogue.value
const serverClockOffset = ref(0)
let clockTimer: ReturnType<typeof setInterval> | null = null
let environmentTimer: ReturnType<typeof setInterval> | null = null

function parseClockMinutes(value: string | undefined, fallback: number) {
  const match = /^(\d{2}):(\d{2})$/.exec(value || '')
  if (!match) return fallback
  return Number(match[1]) * 60 + Number(match[2])
}

const viewerMinutes = computed(() => viewerNow.value.getHours() * 60 + viewerNow.value.getMinutes())
const openMinutes = computed(() => parseClockMinutes(environment.value?.bar_business_hours?.open_time, 18 * 60))
const closeMinutes = computed(() => parseClockMinutes(environment.value?.bar_business_hours?.close_time, 2 * 60))
const barMode = computed<'open' | 'stocking' | 'closed'>(() => {
  const now = viewerMinutes.value
  const open = openMinutes.value
  const close = closeMinutes.value
  const isOpen = open > close ? now >= open || now < close : now >= open && now < close
  if (isOpen) return 'open'
  const stockingStarts = (open - 120 + 1440) % 1440
  const isStocking = stockingStarts < open
    ? now >= stockingStarts && now < open
    : now >= stockingStarts || now < open
  return isStocking ? 'stocking' : 'closed'
})
const bartenderPresent = computed(() => stage.value === 'performing' || stage.value === 'result' || barMode.value !== 'closed')
const localHour = computed(() => viewerNow.value.getHours() + viewerNow.value.getMinutes() / 60 + viewerNow.value.getSeconds() / 3600)
const currentWeather = computed(() => environment.value?.weather?.current || null)
const speakerName = computed(() => bartenderPresent.value ? '岛民娘' : '门边的木牌')
const venueStateLabel = computed(() => barMode.value === 'open' ? '营业中' : barMode.value === 'stocking' ? '备货中' : '休息中')
const orderActionLabel = computed(() => {
  if (barMode.value === 'stocking') return `备货中，${environment.value?.bar_business_hours?.open_time || '18:00'} 营业`
  if (barMode.value === 'closed') return `休息中，${environment.value?.bar_business_hours?.open_time || '18:00'} 再来`
  return token.value ? '请岛民娘调一杯' : '登录后点一杯'
})

function stopDialogueTyping(reveal = false) {
  if (dialogueTimer) clearTimeout(dialogueTimer)
  dialogueTimer = null
  dialogueTyping.value = false
  if (reveal) dialogue.value = dialogueTarget
}

function showDialogue(text: unknown, immediate = false) {
  const next = String(text || '')
  if (next === dialogueTarget && (dialogueTyping.value || dialogue.value === next)) return
  stopDialogueTyping()
  dialogueTarget = next
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (immediate || reduceMotion || !next) {
    dialogue.value = next
    return
  }

  const characters = Array.from(next)
  let index = 0
  dialogue.value = ''
  dialogueTyping.value = true
  const typeNext = () => {
    const character = characters[index++]
    dialogue.value += character
    if (index >= characters.length) {
      dialogueTyping.value = false
      dialogueTimer = null
      return
    }
    const delay = /[。！？!?…]/.test(character) ? 180 : /[，、；：,]/.test(character) ? 95 : 42
    dialogueTimer = setTimeout(typeNext, delay)
  }
  typeNext()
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
const canOrder = computed(() => barMode.value === 'open' && selected.value?.status === 'available' && stage.value !== 'performing' && extrasValid.value)
const colorByRecipe: Record<number, string> = {
  1: '#e68a4d', 2: '#0a9ed0', 3: '#57a66a', 4: '#e3a234', 5: '#a85c32',
}

async function loadMenu() {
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
  return `海浪之歌将在 ${environment.value?.bar_business_hours?.open_time || '18:00'} 亮灯。门锁着，岛民娘现在不在店里。`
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
  showDialogue(barMode.value === 'open' ? recipe.story : sceneGreeting())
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

async function loadDrinkArchive(id: number, present = false) {
  detailLoading.value = true
  try {
    const [detail, trace] = await Promise.all([fetchDrink(id), fetchTrace(id)])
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
    detailLoading.value = false
  }
}

function receive(event: BarEvent) {
  const compatibilityLine = event.type === 'bartender.say' && ['ingredient', 'technique'].includes(event.payload.stage)
  if (!compatibilityLine) cue.value = { ...event, ts: event.ts || Date.now() }

  if (event.type === 'order.accepted') {
    stage.value = 'performing'
    showDialogue(`「${selected.value?.name}」？算你会挑。等着，别催。`)
  } else if (event.type === 'bartender.say') {
    showDialogue(event.payload.text)
  } else if (event.type === 'action.start' || event.type === 'action.technique') {
    showDialogue(event.payload.text)
  } else if (event.type === 'order.completed') {
    stage.value = 'result'
    appearance.value = event.payload.drink?.appearance_snapshot || event.payload.appearance_snapshot || appearance.value
    showDialogue(event.payload.drink?.description || event.payload.description || `好了，你的${selected.value?.name}。别洒了。`)
    const drinkId = Number(event.payload.drink?.id || 0)
    if (drinkId) void loadDrinkArchive(drinkId)
    void loadSupplies()
  } else if (event.type === 'order.failed') {
    stage.value = 'failed'
    showDialogue(event.payload.reason === 'unauthorized'
      ? '本地保存的登录信息已经失效，请重新同步岛民岛的饼干。'
      : `这杯暂时调不了：${event.payload.reason || '原料不够'}`)
  }
}

function startLiveOrder() {
  if (!selected.value || !token.value.trim() || !canOrder.value) return
  clearPerformance()
  stage.value = 'performing'
  showDialogue('正在把点单递给岛民娘……')
  mobileMenuOpen.value = false
  socket = createOrderSocket(
    token.value.trim(), selected.value.id, selectedExtras.value.map(extra => ({ ...extra })), orderMessage.value.trim(),
    receive, () => { socket = null },
  )
}

function clearPerformance() {
  socket?.close()
  socket = null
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
  showDialogue(selected.value?.story || '选一杯吧。')
}

onMounted(async () => {
  document.documentElement.classList.add('bar-route-active')
  await Promise.all([loadMenu(), loadCollectStatus(), loadSupplies(), loadEnvironment()])
  const archivedId = Number(new URLSearchParams(location.search).get('drink') || 0)
  if (archivedId > 0) void loadDrinkArchive(archivedId, true)
  else showDialogue(sceneGreeting())
  clockTimer = setInterval(() => { viewerNow.value = new Date(Date.now() + serverClockOffset.value) }, 30000)
  environmentTimer = setInterval(loadEnvironment, 5 * 60 * 1000)
  document.addEventListener('visibilitychange', refreshViewerClock)
})
function refreshViewerClock() {
  if (!document.hidden) viewerNow.value = new Date(Date.now() + serverClockOffset.value)
}
watch(barMode, (mode, previous) => {
  if (mode !== previous && stage.value === 'menu') showDialogue(sceneGreeting(mode))
})
onBeforeUnmount(() => {
  clearPerformance()
  stopDialogueTyping()
  if (clockTimer) clearInterval(clockTimer)
  if (environmentTimer) clearInterval(environmentTimer)
  document.removeEventListener('visibilitychange', refreshViewerClock)
  document.documentElement.classList.remove('bar-route-active')
})
</script>

<template>
  <main class="page-shell">
    <header class="masthead">
      <div class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></div>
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

    <button class="mobile-menu-trigger" @click="mobileMenuOpen = true">
      <span><small>TONIGHT'S MENU</small>今夜酒单</span>
      <b>{{ selected?.name || '选一杯' }}</b>
      <i>↑</i>
    </button>

    <div class="drawer-backdrop" :class="{ open: mobileMenuOpen }" @click="mobileMenuOpen = false"></div>

    <section class="prototype-grid">
      <div class="stage-column">
        <SongBarStage
          :cue="cue"
          :recipe="selected"
          :appearance="appearance"
          :local-hour="localHour"
          :server-clock-offset="serverClockOffset"
          :minute="viewerMinutes"
          :open-minute="openMinutes"
          :close-minute="closeMinutes"
          :weather="currentWeather"
          :bar-mode="barMode"
          :bartender-present="bartenderPresent"
        />
        <div class="dialogue-box" :class="[{ result: stage === 'result' }, `venue-${barMode}`]">
          <div class="speaker">
            <span class="portrait-dot"></span>
            {{ speakerName }}
            <small class="venue-state">{{ venueStateLabel }}</small>
          </div>
          <p>{{ dialogue }}<i v-if="dialogueTyping" class="typing-cursor" aria-hidden="true"></i></p>
          <button v-if="stage === 'result' || stage === 'failed'" class="text-button" @click="backToMenu">回到酒单 ↗</button>
        </div>
        <nav class="mobile-player-actions" aria-label="玩家操作">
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
            <h2>今夜酒单</h2>
          </div>
          <div class="panel-actions">
            <button class="refresh" :disabled="loading" @click="loadMenu" title="刷新酒单">↻</button>
            <button class="drawer-close" @click="mobileMenuOpen = false" aria-label="收起酒单">↓</button>
          </div>
        </div>

        <div v-if="error" class="api-error">{{ error }}</div>
        <div v-if="loading" class="loading-lines"><i></i><i></i><i></i></div>
        <div v-else class="recipe-list">
          <button
            v-for="recipe in recipes"
            :key="recipe.id"
            class="recipe-card"
            :class="{ active: recipe.id === selectedId, unavailable: recipe.status !== 'available' }"
            @click="selectRecipe(recipe)"
          >
            <span class="drink-swatch" :style="{ '--drink': colorByRecipe[recipe.id] }"></span>
            <span class="recipe-copy">
              <strong>{{ recipe.name }}</strong>
              <small>{{ recipe.technique }} · 今夜第 {{ recipe.order_count + 1 }} 杯</small>
            </span>
            <span class="card-arrow">›</span>
          </button>
        </div>

        <article v-if="selected" class="selected-note">
          <div class="note-topline"><span>NO. 0{{ selected.id }}</span><span>{{ barMode === 'open' ? selected.status === 'available' ? '可调制' : '今日无货' : venueStateLabel }}</span></div>
          <h3>{{ selected.name }}</h3>
          <p>{{ selected.story }}</p>
          <div class="technique"><span>手法</span><b>{{ selected.technique }}</b></div>
        </article>

        <section class="custom-order">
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
          <button class="primary-action" :disabled="!canOrder || !token.trim()" @click="startLiveOrder">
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
.brand-mark { width: 50px; height: 50px; position: relative; background: var(--sea); border: 2px solid var(--brass); box-shadow: inset 0 0 0 3px var(--ink); }
.brand-mark i { position: absolute; left: 9px; width: 29px; height: 3px; background: var(--foam); }
.brand-mark i:nth-child(1) { top: 15px; width: 18px; }
.brand-mark i:nth-child(2) { top: 23px; left: 17px; }
.brand-mark i:nth-child(3) { top: 31px; width: 23px; }
.eyebrow { margin: 0 0 3px; font: 700 10px/1.2 ui-monospace, monospace; letter-spacing: .17em; color: var(--brass); }
h1 { margin: 0; font-size: clamp(25px, 3vw, 40px); line-height: 1; letter-spacing: .12em; color: var(--paper); }
.prototype-grid { display: grid; grid-template-columns: minmax(0, 2.15fr) minmax(330px, .85fr); gap: 34px; align-items: start; }
.stage-column { min-width: 0; }
.dialogue-box { position: relative; min-height: 122px; margin: 18px 12px 0; padding: 19px 22px 17px; background: #102631; border: 1px solid #52707a; box-shadow: inset 4px 0 var(--coral), 8px 8px 0 #030a0e; }
.dialogue-box::before { content: ''; position: absolute; top: -8px; left: 46px; width: 14px; height: 14px; background: #102631; border-left: 1px solid #52707a; border-top: 1px solid #52707a; transform: rotate(45deg); }
.dialogue-box.result { box-shadow: inset 4px 0 var(--lamp), 8px 8px 0 #030a0e; }
.speaker { display: flex; align-items: center; gap: 7px; color: var(--lamp); font-weight: 900; font-size: 15px; }
.venue-state { margin-left: auto; padding: 3px 6px; border: 1px solid #49626a; color: var(--foam); font: 8px ui-monospace, monospace; letter-spacing: .1em; }
.venue-closed .portrait-dot { background: #718c93; box-shadow: 4px -4px 0 #314d56; }
.venue-closed .venue-state { color: #7f999f; }
.venue-stocking .venue-state { border-color: #76502e; color: var(--brass); }
.portrait-dot { width: 10px; height: 10px; background: var(--coral); box-shadow: 4px -4px 0 #f0aa7b; }
.dialogue-box p { margin: 10px 0 0; color: var(--paper); font-size: clamp(15px, 1.3vw, 18px); line-height: 1.8; letter-spacing: .04em; }
.typing-cursor { display: inline-block; width: .55em; height: 1em; margin-left: .18em; vertical-align: -.12em; background: var(--lamp); animation: cursor-blink .7s steps(1) infinite; }
@keyframes cursor-blink { 50% { opacity: 0; } }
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

.menu-panel { padding: 22px; background: #0b1d25; border: 1px solid #435c65; box-shadow: 12px 12px 0 #030a0e; }
.panel-heading { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 16px; border-bottom: 1px dashed #49626a; }
.panel-actions { display: flex; gap: 7px; }
h2 { margin: 0; font-size: 27px; letter-spacing: .14em; }
.refresh { width: 36px; height: 36px; border: 1px solid #49626a; background: var(--sea-deep); color: var(--foam); cursor: pointer; font: 21px monospace; }
.drawer-close, .mobile-menu-trigger, .drawer-backdrop { display: none; }
.recipe-list { display: grid; gap: 7px; margin: 16px 0; }
.recipe-card { display: grid; grid-template-columns: 30px 1fr 16px; gap: 11px; align-items: center; width: 100%; padding: 10px; text-align: left; background: transparent; border: 1px solid transparent; cursor: pointer; transition: transform .12s steps(2), background .12s; }
.recipe-card:hover { background: #102c37; transform: translateX(3px); }
.recipe-card.active { background: #173743; border-color: #64818a; box-shadow: inset 3px 0 var(--coral); }
.recipe-card.unavailable { opacity: .42; }
.drink-swatch { width: 19px; height: 27px; align-self: center; background: linear-gradient(to bottom, transparent 0 5px, var(--drink) 5px 22px, transparent 22px); border: 2px solid #839ca0; clip-path: polygon(10% 0, 90% 0, 78% 100%, 22% 100%); image-rendering: pixelated; }
.recipe-copy { display: grid; gap: 3px; }
.recipe-copy strong { color: var(--paper); font-size: 14px; letter-spacing: .08em; }
.recipe-copy small { color: #7f999f; font: 10px ui-monospace, monospace; }
.card-arrow { color: var(--brass); font: 22px monospace; }
.selected-note { position: relative; margin-top: 20px; padding: 17px; background: #dfd3b9; color: #182a2f; box-shadow: 5px 5px 0 #76502e; transform: rotate(-.35deg); }
.selected-note::after { content: ''; position: absolute; right: 7px; bottom: 7px; width: 23px; height: 23px; border-right: 2px solid #a6673f; border-bottom: 2px solid #a6673f; }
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
.action-area { display: grid; gap: 9px; margin-top: 22px; }
.primary-action { border: 0; cursor: pointer; }
.primary-action { display: flex; align-items: center; justify-content: space-between; padding: 13px 15px; background: var(--coral); box-shadow: 4px 4px 0 #702d2a; color: #fff4df; }
.primary-action span { font-weight: 900; letter-spacing: .1em; }
button:disabled { cursor: not-allowed; opacity: .38; }
.api-error { margin: 14px 0; padding: 10px; color: #efb09c; background: #411f25; font-size: 11px; line-height: 1.5; }
.loading-lines { display: grid; gap: 8px; margin: 22px 0; }
.loading-lines i { height: 10px; background: #173743; animation: loading 1s steps(3) infinite; }
.loading-lines i:nth-child(2) { width: 77%; animation-delay: .15s; }
.loading-lines i:nth-child(3) { width: 56%; animation-delay: .3s; }
@keyframes loading { 50% { background: #2f6170; } }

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
  .dialogue-box { margin: 12px 5px 0; padding: 15px 16px; min-height: 130px; }
  .drink-archive { margin: 18px 5px 0; padding: 15px; }
  .archive-grid { grid-template-columns: 1fr; gap: 16px; }
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: .01ms !important; transition-duration: .01ms !important; }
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
