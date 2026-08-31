<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import PixelBarStage from '../features/bar/PixelBarStage.vue'
import { createOrderSocket, fetchDrink, fetchMenu, fetchTrace } from '../features/bar/api'
import type { Appearance, BarEvent, Recipe } from '../features/bar/types'
import store from '../store'

const recipes = ref<Recipe[]>([])
const selectedId = ref(2)
const loading = ref(true)
const error = ref('')
const token = computed(() => String(store.getters.getAuthToken || localStorage.getItem('token') || '').trim())
const cue = ref<BarEvent | null>(null)
const dialogue = ref('这么大的雨还来喝酒？……坐吧，窗边漏水。')
const mobileMenuOpen = ref(false)
const stage = ref<'menu' | 'performing' | 'result' | 'failed'>('menu')
const appearance = ref<Appearance | null>(null)
const drinkDetail = ref<any>(null)
const drinkTrace = ref<any>(null)
const detailLoading = ref(false)
let socket: WebSocket | null = null

const selected = computed(() => recipes.value.find(item => item.id === selectedId.value) || null)
const canOrder = computed(() => selected.value?.status === 'available' && stage.value !== 'performing')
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

function traceNotes(node: any): string[] {
  const current = node?.restock?.note ? [node.restock.note] : []
  return current.concat((node?.inputs || []).flatMap(traceNotes))
}

const flavorTags = computed(() => {
  const leaves = drinkDetail.value?.drink?.flavor_snapshot?.leaves || []
  return [...leaves].sort((a: any, b: any) => b.value - a.value).slice(0, 5)
})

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
      dialogue.value = detail.drink.description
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
  cue.value = { ...event, ts: event.ts || Date.now() }

  if (event.type === 'order.accepted') {
    stage.value = 'performing'
    dialogue.value = `「${selected.value?.name}」？算你会挑。等着，别催。`
  } else if (event.type === 'bartender.say') {
    dialogue.value = event.payload.text
  } else if (event.type === 'order.completed') {
    stage.value = 'result'
    appearance.value = event.payload.drink?.appearance_snapshot || event.payload.appearance_snapshot || appearance.value
    dialogue.value = event.payload.drink?.description || event.payload.description || `好了，你的${selected.value?.name}。别洒了。`
    const drinkId = Number(event.payload.drink?.id || 0)
    if (drinkId) void loadDrinkArchive(drinkId)
  } else if (event.type === 'order.failed') {
    stage.value = 'failed'
    dialogue.value = `这杯暂时调不了：${event.payload.reason || '原料不够'}`
  }
}

function startLiveOrder() {
  if (!selected.value || !token.value.trim()) return
  clearPerformance()
  stage.value = 'performing'
  dialogue.value = '正在把点单递给岛民娘……'
  mobileMenuOpen.value = false
  socket = createOrderSocket(token.value.trim(), selected.value.id, receive, () => { socket = null })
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
  dialogue.value = selected.value?.story || '选一杯吧。'
}

onMounted(async () => {
  document.documentElement.classList.add('bar-route-active')
  await loadMenu()
  const archivedId = Number(new URLSearchParams(location.search).get('drink') || 0)
  if (archivedId > 0) void loadDrinkArchive(archivedId, true)
})
onBeforeUnmount(() => {
  clearPerformance()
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
      <router-link class="back-home" to="/plate/0/page/1">← 返回岛民岛</router-link>
    </header>

    <button class="mobile-menu-trigger" @click="mobileMenuOpen = true">
      <span><small>TONIGHT'S MENU</small>今夜酒单</span>
      <b>{{ selected?.name || '选一杯' }}</b>
      <i>↑</i>
    </button>

    <div class="drawer-backdrop" :class="{ open: mobileMenuOpen }" @click="mobileMenuOpen = false"></div>

    <section class="prototype-grid">
      <div class="stage-column">
        <PixelBarStage :cue="cue" :recipe="selected" :appearance="appearance" />
        <div class="dialogue-box" :class="{ result: stage === 'result' }">
          <div class="speaker">
            <span class="portrait-dot"></span>
            岛民娘
          </div>
          <p>{{ dialogue }}</p>
          <button v-if="stage === 'result' || stage === 'failed'" class="text-button" @click="backToMenu">回到酒单 ↗</button>
        </div>
        <section v-if="stage === 'result' && (drinkDetail || detailLoading)" class="drink-archive">
          <div class="archive-heading">
            <div>
              <p class="eyebrow">TONIGHT'S DRINK</p>
              <h2>这一杯的档案</h2>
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
            @click="selectedId = recipe.id; dialogue = recipe.story"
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
          <div class="note-topline"><span>NO. 0{{ selected.id }}</span><span>{{ selected.status === 'available' ? '可调制' : '今日无货' }}</span></div>
          <h3>{{ selected.name }}</h3>
          <p>{{ selected.story }}</p>
          <div class="technique"><span>手法</span><b>{{ selected.technique }}</b></div>
        </article>

        <div class="action-area">
          <button class="primary-action" :disabled="!canOrder || !token.trim()" @click="startLiveOrder">
            <span>{{ token.trim() ? '请岛民娘调一杯' : '登录后点一杯' }}</span>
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
.back-home { margin-left: auto; padding: 9px 12px; border: 1px solid #64818a; background: #102631; box-shadow: 3px 3px 0 #030a0e; color: var(--foam); font: 11px ui-monospace, monospace; letter-spacing: .08em; text-decoration: none; }
.back-home:hover { border-color: var(--brass); color: var(--lamp); transform: translate(-1px, -1px); box-shadow: 4px 4px 0 #030a0e; }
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
.portrait-dot { width: 10px; height: 10px; background: var(--coral); box-shadow: 4px -4px 0 #f0aa7b; }
.dialogue-box p { margin: 10px 0 0; color: var(--paper); font-size: clamp(15px, 1.3vw, 18px); line-height: 1.8; letter-spacing: .04em; }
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
  .brand-mark { width: 42px; height: 42px; transform: scale(.84); transform-origin: left center; margin-right: -6px; }
  .prototype-grid { gap: 20px; }
  .menu-panel { padding: 15px; }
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
