<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import DialogueBubble from './DialogueBubble.vue'
import PixelBarStage from './PixelBarStage.vue'
import type { Appearance, BarEvent, IslandWeather, Recipe } from './types'

const emit = defineEmits(['performance', 'fallback'])
const props = defineProps<{
  binding: {instance: string; orderId?: string; drinkId?: string} | null
  pending?: number
  job: number
  cancel: number
  speed: number
  speech: { speaker: string; text: string } | null
  cue: BarEvent | null
  recipe: Recipe | null
  appearance: Appearance | null
  localHour: number
  serverClockOffset: number
  minute: number
  openMinute: number
  closeMinute: number
  weather: IslandWeather | null
  barMode: 'open' | 'stocking' | 'closed'
  bartenderPresent: boolean
}>()

const frame = ref<HTMLIFrameElement | null>(null)
const ready = ref(false)
const fallback = ref(false)
let timer = 0
let serial = 0
const diagnostics = process.env.NODE_ENV === 'development' && new URLSearchParams(location.search).get('runtime') === '1'
const stageUrl = './song-bar.html?stage=bar&v=33' + (diagnostics ? '&runtime=1' : '') + '#bar'
const generation = ref(0)
type Checkpoint = {job: number; elapsed: number; phase: string; landed: boolean; done: boolean}
const resume = ref<Checkpoint | null>(null)

function armTimeout() {
  clearTimeout(timer)
  timer = window.setTimeout(() => { if (!ready.value) fallback.value = true }, 60000)
}
function rebuild() {
  if (!ready.value) return
  ready.value = false
  generation.value++
  armTimeout()
}

const anchor = ref({ x: .5, y: .28 })
function syncSpeaker() {
  if (ready.value) frame.value?.contentWindow?.postMessage({
    type: 'song:speech', active: !!props.speech,
  }, location.origin)
}
watch(() => props.speech, syncSpeaker)

function sync() {
  if (!ready.value) return
  frame.value?.contentWindow?.postMessage({
    binding: props.binding ? { ...props.binding } : undefined,
    resume: resume.value?.job === props.job ? { ...resume.value } : undefined,
    type: 'song:state', serial, pending: props.pending, job: props.job, cancel: props.cancel, speed: props.speed, serverTime: Date.now() + props.serverClockOffset, staff: props.bartenderPresent,
    minute: props.minute, openMinute: props.openMinute, closeMinute: props.closeMinute, mode: props.barMode,
    recipe: props.recipe?.id, action: props.cue?.type, phase: props.cue?.payload?.stage,
  }, location.origin)
}

function receive(event: MessageEvent) {
  if (event.origin !== location.origin || event.source !== frame.value?.contentWindow) return
  if (event.data?.type === 'song:anchor' && props.speech) {
    const { x, y } = event.data
    if (Number.isFinite(x) && Number.isFinite(y)) anchor.value = { x, y }
  }
  if (event.data?.type === 'song:checkpoint' && event.data.job === props.job) {
    const { job, elapsed, phase, landed, done } = event.data
    if (Number.isFinite(elapsed) && (!resume.value || resume.value.job !== job || elapsed >= resume.value.elapsed)) {
      resume.value = { job, elapsed, phase, landed, done }
    }
    return
  }
  if (event.data?.type === 'song:performance') emit('performance', event.data)
  if (event.data?.type === 'song:error') fallback.value = true
  if (event.data?.type === 'song:ready') {
    clearTimeout(timer)
    ready.value = true
    syncSpeaker()
    sync()
  }
}

watch(() => props.job, () => { resume.value = null })
watch(() => [props.binding?.orderId, props.binding?.drinkId], sync)
watch(() => props.cue, () => { serial++; sync() })
watch(fallback, value => { if (value) emit('fallback') })
watch(() => [props.job, props.pending, props.cancel, props.speed, props.recipe?.id, props.bartenderPresent, props.serverClockOffset, props.minute, props.openMinute, props.closeMinute, props.barMode], sync)
onMounted(() => {
  window.addEventListener('message', receive)
  armTimeout()
})
onBeforeUnmount(() => {
  window.removeEventListener('message', receive)
  clearTimeout(timer)
})
</script>

<template>
  <div class="song-stage" :class="props.barMode">
    <PixelBarStage v-if="fallback" v-bind="props" />
    <iframe v-else ref="frame" title="海浪之歌 · 三维酒吧" :key="generation" :src="stageUrl" allowfullscreen @error="fallback = true"></iframe>
    <div v-if="!ready && !fallback" class="loading" role="status">正在载入海浪之歌…</div>
    <div v-if="diagnostics && !fallback" class="runtime-tools">
      <button :disabled="!ready" @click="rebuild">重建舞台</button>
      <span>{{ binding?.instance || '待机' }} · {{ resume?.elapsed.toFixed(1) || 0 }}s · {{ resume?.done ? '完成' : resume?.landed ? '已送达' : resume?.phase }}</span>
    </div>
    <DialogueBubble v-if="speech" :speaker="speech.speaker" :text="speech.text" :anchor="anchor" />
  </div>
</template>

<style scoped>
.runtime-tools { position:absolute; top:5px; left:5px; z-index:4; color:#fff; background:#183638db; font-size:12px; padding:5px; border-radius:8px; }
.runtime-tools button { color:#24332d; background:#ffe3af; border:none; border-radius:5px; margin-right:6px; cursor:pointer; }
.song-stage { position: relative; width: 100%; aspect-ratio: 16 / 10; min-height: 275px; background: #102831; box-shadow: 0 0 0 2px #76502e, 0 18px 60px #000b; }
iframe, .loading { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
.loading { display: grid; place-items: center; background: #102831; color: #ffdb99; }
</style>
