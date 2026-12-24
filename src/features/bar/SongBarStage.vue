<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import DialogueBubble from './DialogueBubble.vue'
import PixelBarStage from './PixelBarStage.vue'
import type { Appearance, BarEvent, IslandWeather, Recipe } from './types'

const emit = defineEmits(['performance', 'fallback'])
const props = defineProps<{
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
    type: 'song:state', serial, job: props.job, cancel: props.cancel, speed: props.speed, serverTime: Date.now() + props.serverClockOffset, staff: props.bartenderPresent,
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
  if (event.data?.type === 'song:performance') emit('performance', event.data)
  if (event.data?.type === 'song:error') fallback.value = true
  if (event.data?.type === 'song:ready') {
    clearTimeout(timer)
    ready.value = true
    syncSpeaker()
    sync()
  }
}

watch(() => props.cue, () => { serial++; sync() })
watch(fallback, value => { if (value) emit('fallback') })
watch(() => [props.job, props.cancel, props.speed, props.recipe?.id, props.bartenderPresent, props.serverClockOffset, props.minute, props.openMinute, props.closeMinute, props.barMode], sync)
onMounted(() => {
  window.addEventListener('message', receive)
  timer = window.setTimeout(() => { if (!ready.value) fallback.value = true }, 60000)
})
onBeforeUnmount(() => {
  window.removeEventListener('message', receive)
  clearTimeout(timer)
})
</script>

<template>
  <div class="song-stage" :class="props.barMode">
    <PixelBarStage v-if="fallback" v-bind="props" />
    <iframe v-else ref="frame" title="海浪之歌 · 三维酒吧" src="./song-bar.html?stage=bar&amp;v=29#bar" allowfullscreen @error="fallback = true"></iframe>
    <div v-if="!ready && !fallback" class="loading" role="status">正在载入海浪之歌…</div>
    <DialogueBubble v-if="speech" :speaker="speech.speaker" :text="speech.text" :anchor="anchor" />
  </div>
</template>

<style scoped>
.song-stage { position: relative; width: 100%; aspect-ratio: 16 / 10; min-height: 275px; background: #102831; box-shadow: 0 0 0 2px #76502e, 0 18px 60px #000b; }
iframe, .loading { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
.loading { display: grid; place-items: center; background: #102831; color: #ffdb99; }
</style>
