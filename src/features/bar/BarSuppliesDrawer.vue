<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import type { BackpackItem, IngredientCatalogItem } from './types'

const props = defineProps<{
  open: boolean
  loading: boolean
  ingredients: IngredientCatalogItem[]
  backpack: BackpackItem[]
  error: string
  notice: string
  submittingType: number
}>()

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'refresh'): void
  (event: 'submit', item: BackpackItem, quantity: number): void
}>()

const tab = ref<'bar' | 'backpack'>('bar')
const submitAmounts = reactive<Record<number, number>>({})
const currentItems = computed(() => tab.value === 'bar' ? props.ingredients : props.backpack)
const catalogByType = computed(() => new Map(props.ingredients.map(item => [item.type_id, item])))

function catalog(item: IngredientCatalogItem | BackpackItem) {
  return catalogByType.value.get(item.type_id)
}

function availableQty(item: IngredientCatalogItem | BackpackItem, source: 'bar' | 'backpack') {
  return source === 'bar' ? (item as IngredientCatalogItem).available_qty : (item as BackpackItem).quantity
}

function asBackpackItem(item: IngredientCatalogItem | BackpackItem) {
  return item as BackpackItem
}

function defaultSubmit(item: IngredientCatalogItem | BackpackItem) {
  const backpackItem = asBackpackItem(item)
  if (!submitAmounts[item.type_id]) submitAmounts[item.type_id] = Math.min(1, backpackItem.quantity)
  return submitAmounts[item.type_id]
}

function submit(item: IngredientCatalogItem | BackpackItem) {
  emit('submit', asBackpackItem(item), submitAmounts[item.type_id] || defaultSubmit(item))
}

</script>

<template>
  <div class="supplies-layer" :class="{ open }" :aria-hidden="!open">
    <button class="supplies-backdrop" type="button" aria-label="关闭物品抽屉" @click="emit('close')"></button>
    <aside class="supplies-drawer" aria-label="酒吧物品与玩家背包">
      <header>
        <div>
          <p>BAR SUPPLIES</p>
          <h2>物品与行囊</h2>
        </div>
        <div class="head-actions">
          <button type="button" :disabled="loading" @click="emit('refresh')">↻</button>
          <button type="button" @click="emit('close')">×</button>
        </div>
      </header>

      <div class="supply-tabs">
        <button type="button" :class="{ active: tab === 'bar' }" @click="tab = 'bar'">
          酒吧库存 <b>{{ ingredients.length }}</b>
        </button>
        <button type="button" :class="{ active: tab === 'backpack' }" @click="tab = 'backpack'">
          我的背包 <b>{{ backpack.length }}</b>
        </button>
      </div>

      <p v-if="error" class="drawer-message error">{{ error }}</p>
      <p v-if="notice" class="drawer-message notice">{{ notice }}</p>
      <div v-if="loading" class="drawer-loading"><i></i><i></i><i></i></div>

      <div v-else-if="currentItems.length" class="supply-list">
        <article
          v-for="item in currentItems"
          :key="`${tab}-${item.type_id}`"
          class="supply-card"
        >
          <div class="item-code">{{ item.code }}</div>
          <div class="item-copy">
            <div class="item-title">
              <strong>{{ item.name }}</strong>
              <span>{{ availableQty(item, tab) }} {{ item.unit }}</span>
            </div>
            <p>{{ item.codex || '岛上的普通物品。' }}</p>
            <small v-if="tab === 'backpack'">{{ asBackpackItem(item).batch_count }} 个批次 · 最早 {{ new Date(asBackpackItem(item).earliest_expire_at * 1000).toLocaleDateString() }} 到期</small>
            <small v-else>{{ catalog(item)?.extra_enabled ? catalog(item)?.available ? '可加入鸡尾酒' : '当前库存不足' : '仅展示库存' }}</small>
          </div>

          <div v-if="tab === 'backpack'" class="submit-row">
            <span>上交给酒吧</span>
            <input v-model.number="submitAmounts[item.type_id]" type="number" min="0.01" :max="availableQty(item, 'backpack')" step="0.01" :placeholder="String(defaultSubmit(item))" />
            <button type="button" :disabled="submittingType === item.type_id" @click="submit(item)">
              {{ submittingType === item.type_id ? '上交中' : `上交 ${item.unit}` }}
            </button>
          </div>
        </article>
      </div>
      <div v-else class="empty-supplies">
        <strong>{{ tab === 'backpack' ? '行囊还是空的' : '今晚没有库存记录' }}</strong>
        <p>{{ tab === 'backpack' ? '可以先出门搜集一些东西。' : '稍后再来看看。' }}</p>
      </div>
    </aside>
  </div>
</template>

<style scoped>
.supplies-layer { position: fixed; inset: 0; z-index: 70; visibility: hidden; pointer-events: none; }
.supplies-layer.open { visibility: visible; pointer-events: auto; }
.supplies-backdrop { position: absolute; inset: 0; width: 100%; border: 0; background: #02090dcc; opacity: 0; transition: opacity .18s steps(3); }
.open .supplies-backdrop { opacity: 1; }
.supplies-drawer { position: absolute; top: 0; right: 0; width: min(510px, 94vw); height: 100%; padding: 24px; overflow: auto; background: #0b1d25; border-left: 1px solid #76502e; box-shadow: -12px 0 0 #030a0e88; color: #e9dfc8; transform: translateX(calc(100% + 14px)); transition: transform .24s steps(5); font-family: "Fusion Pixel 12px Proportional zh_hans", "Sarasa Mono SC", "Microsoft YaHei", monospace; }
.open .supplies-drawer { transform: translateX(0); }
header { display: flex; align-items: flex-start; justify-content: space-between; padding-bottom: 16px; border-bottom: 1px dashed #49626a; }
header p { margin: 0 0 4px; color: #c08a48; font: 700 9px ui-monospace, monospace; letter-spacing: .17em; }
h2 { margin: 0; font-size: 25px; letter-spacing: .12em; }
.head-actions { display: flex; gap: 7px; }
.head-actions button { width: 35px; height: 35px; border: 1px solid #49626a; background: #102631; color: #8cc8c2; cursor: pointer; font: 19px monospace; }
.supply-tabs { display: grid; grid-template-columns: 1fr 1fr; margin: 17px 0 12px; border: 1px solid #435c65; }
.supply-tabs button { padding: 11px; border: 0; background: #102631; color: #7f999f; cursor: pointer; }
.supply-tabs button + button { border-left: 1px solid #435c65; }
.supply-tabs button.active { background: #173743; color: #e9dfc8; box-shadow: inset 0 -3px #d85e4a; }
.supply-tabs b { color: #f0bd67; }
.drawer-message { margin: 12px 0 0; padding: 9px; font-size: 11px; }
.drawer-message.error { color: #efb09c; background: #411f25; }
.drawer-message.notice { color: #b9e2c2; background: #173b32; }
.drawer-loading { display: grid; gap: 7px; margin-top: 18px; }
.drawer-loading i { height: 9px; background: #173743; animation: pulse 1s steps(3) infinite; }
.drawer-loading i:nth-child(2) { width: 73%; }.drawer-loading i:nth-child(3) { width: 49%; }
@keyframes pulse { 50% { background: #2f6170; } }
.supply-list { display: grid; gap: 9px; margin-top: 15px; }
.supply-card { display: grid; grid-template-columns: 42px minmax(0,1fr); gap: 10px; padding: 12px; border: 1px solid #314d56; background: #102631; }
.item-code { display: grid; place-items: center; align-self: start; width: 40px; height: 40px; border: 1px solid #76502e; background: #25191a; color: #f0bd67; font: 9px ui-monospace, monospace; }
.item-copy { min-width: 0; }
.item-title { display: flex; justify-content: space-between; gap: 8px; }
.item-title strong { font-size: 13px; }.item-title span { color: #8cc8c2; font-size: 10px; white-space: nowrap; }
.item-copy p { margin: 5px 0; color: #a6b7b5; font-size: 10px; line-height: 1.45; }
.item-copy small { color: #718c93; font: 9px ui-monospace, monospace; }
.submit-row { grid-column: 2 / -1; display: grid; grid-template-columns: 1fr 72px 86px; align-items: center; gap: 6px; padding-top: 8px; border-top: 1px dashed #314d56; color: #b9ad95; font-size: 10px; }
.submit-row input { min-width: 0; padding: 6px; border: 1px solid #49626a; background: #07141c; color: #e9dfc8; }
.submit-row button { padding: 7px; border: 1px solid #76502e; background: #4d2927; color: #f0bd67; cursor: pointer; font-size: 9px; }
button:disabled { cursor: not-allowed; opacity: .38; }
.empty-supplies { margin-top: 17px; padding: 26px; border: 1px dashed #435c65; text-align: center; }
.empty-supplies strong { color: #e9dfc8; }.empty-supplies p { margin: 7px 0 0; color: #718c93; font-size: 11px; }
@media (max-width: 560px) {
  .supplies-drawer { top: auto; bottom: 0; width: 100%; height: min(82dvh, 720px); padding: 16px 12px 22px; border-top: 1px solid #76502e; border-left: 0; transform: translateY(calc(100% + 14px)); }
  .open .supplies-drawer { transform: translateY(0); }
  .supply-card { grid-template-columns: 38px minmax(0,1fr); }
  .submit-row { grid-column: 1 / -1; }
}
</style>
