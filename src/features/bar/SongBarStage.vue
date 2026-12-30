<script setup lang="ts">
import { barRevision } from './revision'
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { Checkpoint } from './resume'
import DialogueBubble from './DialogueBubble.vue'
import type { Appearance, BarEvent, IslandWeather, Recipe } from './types'

const emit = defineEmits(['checkpoint', 'performance', 'fallback', 'recovered', 'explore', 'menu'])
const props = defineProps<{
  binding: {instance: string; orderId?: string; drinkId?: string} | null
  restored?: Checkpoint
  busy: boolean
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
const slow = ref(false)
const failed = ref(false)
let retried = false
let finishedJob = 0
let timer = 0
let serial = 0
const diagnostics = process.env.NODE_ENV === 'development' && new URLSearchParams(location.search).get('runtime') === '1'
const landing = new URLSearchParams(location.search).get('arrival') === 'island'
const stageUrl = './song-bar.html?stage=bar&v=43&rev=' + barRevision + (diagnostics ? '&runtime=1' : '') + (landing ? '&arrival=island' : '') + '#bar'
const generation = ref(0)
const resume = shallowRef<Checkpoint | null>(null)

function armTimeout() {
  clearTimeout(timer)
  slow.value = false
  timer = window.setTimeout(() => {
    if (ready.value) return
    // Keep a slow download alive. A late ready can still complete the handshake.
    slow.value = true
    timer = window.setTimeout(failStage, 120000)
  }, 60000)
}

function failStage() {
  if (failed.value) return
  clearTimeout(timer)
  ready.value = false
  failed.value = true
  // The parent now settles this order from its existing socket. Never replay it on retry.
  finishedJob = props.job
  emit('fallback')
}

function rebuild() {
  ready.value = false
  failed.value = false
  generation.value++
  armTimeout()
}

function stageError() {
  if (failed.value) return
  if (retried) return failStage()
  retried = true
  rebuild()
}

function retry() {
  retried = false
  rebuild()
}

const anchor = ref({ x: .5, y: .28 })
function syncSpeaker() {
  if (ready.value) frame.value?.contentWindow?.postMessage({
    type: 'song:speech', active: props.bartenderPresent && !!props.speech,
  }, location.origin)
}
watch(() => [props.speech, props.bartenderPresent], syncSpeaker)

function sync() {
  if (!ready.value) return
  const job = props.job === finishedJob ? 0 : props.job
  frame.value?.contentWindow?.postMessage({
    binding: props.binding ? { ...props.binding } : undefined,
    resume: resume.value?.job === job ? { ...resume.value } : undefined,
    type: 'song:state', busy: props.busy, serial, pending: props.pending, job, cancel: props.cancel, speed: props.speed, serverTime: Date.now() + props.serverClockOffset, staff: props.bartenderPresent,
    minute: props.minute, openMinute: props.openMinute, closeMinute: props.closeMinute, mode: props.barMode,
    recipe: props.recipe?.id, action: props.cue?.type, phase: props.cue?.payload?.stage,
  }, location.origin)
}

function receive(event: MessageEvent) {
  if (failed.value || !frame.value || event.origin !== location.origin || event.source !== frame.value?.contentWindow) return
  if (event.data?.type === 'song:menu') emit('menu')
  if (event.data?.type === 'song:explore') emit('explore', !!event.data.active)
  if (event.data?.type === 'song:anchor' && props.speech) {
    const { x, y } = event.data
    if (Number.isFinite(x) && Number.isFinite(y)) anchor.value = { x, y }
  }
  if (event.data?.type === 'song:checkpoint' && event.data.job === props.job) {
    const { job, elapsed, phase, landed, done, residents, player } = event.data
    if (Number.isFinite(elapsed) && (!resume.value || resume.value.job !== job || elapsed >= resume.value.elapsed)) {
      resume.value = { job, elapsed, phase, landed, done, residents, player }
      emit('checkpoint',resume.value)
    }
    return
  }
  if (event.data?.type === 'song:performance') emit('performance', event.data)
  if (event.data?.type === 'song:error') stageError()
  if (event.data?.type === 'song:ready') {
    clearTimeout(timer)
    ready.value = true
    slow.value = false
    emit('explore', landing)
    if (landing) frame.value.focus()
    emit('recovered')
    syncSpeaker()
    sync()
  }
}

watch(() => props.job, job => { resume.value = props.restored?.job === job ? props.restored : null }, { immediate: true })
watch(() => [props.binding?.orderId, props.binding?.drinkId], sync)
watch(() => props.cue, () => { serial++; sync() })
watch(() => [props.busy, props.job, props.pending, props.cancel, props.speed, props.recipe?.id, props.bartenderPresent, props.serverClockOffset, props.minute, props.openMinute, props.closeMinute, props.barMode], sync)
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
    <iframe v-if="!failed" ref="frame" title="海浪之歌 · 岛民岛" :key="generation" :src="stageUrl" allowfullscreen @error="stageError"></iframe>
    <div v-if="!ready" class="loading" role="status">
      <span v-if="failed">三维场景暂时无法显示，请检查网络和 WebGL。</span>
      <span v-else-if="slow">载入时间较长，仍在等待三维场景…</span>
      <span v-else>{{ retried ? '正在恢复三维场景…' : '正在载入海浪之歌…' }}</span>
      <button v-if="(failed || slow)" type="button" @click="retry">重新载入 3D</button>
    </div>
    <div v-if="diagnostics && !failed" class="runtime-tools">
      <button :disabled="!ready" @click="rebuild">重建舞台</button>
      <span>{{ binding?.instance || '待机' }} · {{ resume?.elapsed.toFixed(1) || 0 }}s · {{ resume?.done ? '完成' : resume?.landed ? '已送达' : resume?.phase }}</span>
    </div>
    <div v-if="speech && (!ready || !bartenderPresent)" class="notice" role="status">{{ speech.text }}</div>
    <DialogueBubble v-else-if="speech" :speaker="speech.speaker" :text="speech.text" :anchor="anchor" />
  </div>
</template>

<style scoped>
.notice { position:absolute; top:12%; left:50%; transform:translateX(-50%); padding:10px 18px; border:1px solid #eab875; border-radius:12px; background:#183638ed; color:#fff1ce; width:max-content; max-width:85%; text-align:center; pointer-events:none; }
.runtime-tools { position:absolute; top:130px; left:10px; z-index:4; color:#fff; background:#183638db; font-size:12px; padding:5px; border-radius:8px; }
.runtime-tools button { color:#24332d; background:#ffe3af; border:none; border-radius:5px; margin-right:6px; cursor:pointer; }
.song-stage { position: relative; width: 100%; height:100%; background: #102831; box-shadow: 0 0 0 2px #76502e, 0 18px 60px #000b; }
iframe, .loading { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
.loading { display: grid; place-items: center; align-content: center; gap: 14px; text-align: center; background: #102831; color: #ffdb99; }
.loading button { background: #ffda91; color: #392914; border: 0; border-radius: 20px; padding: 10px 18px; cursor: pointer; }
</style>
