<script setup lang="ts">
defineProps<{
  speaker: string
  text: string
  anchor: { x: number; y: number }
}>()
</script>

<template>
  <div class="speech" role="status" aria-live="polite" aria-atomic="true"
    :style="{ '--x': anchor.x * 100 + '%', '--y': anchor.y * 100 + '%' }">
    <div class="paper">
      <strong>{{ speaker }}</strong>
      {{ text }}
    </div>
  </div>
</template>

<style scoped>
.speech {
  position: absolute;
  z-index: 2;
  pointer-events: none;
  width: min(250px, 92%);
  left: clamp(min(125px, 46%), var(--x), 100% - min(125px, 46%));
  top: clamp(112px, var(--y) - 23px, 94%);
  transform: translate(-50%, -100%);
}
.paper {
  position: relative;
  margin: 0 auto 12px;
  padding: 17px 20px 14px;
  width: fit-content;
  max-width: 100%;
  box-sizing: border-box;
  background: #fff8dc;
  color: #573923;
  font: 700 15px/1.55 system-ui, sans-serif;
  letter-spacing: .025em;
  border-radius: 27px 32px 26px 30px;
  filter: drop-shadow(0 4px 3px #36201845);
  transform-origin: center bottom;
  animation: speak .22s ease-out;
}
.paper::after {
  content: '';
  position: absolute;
  left: 46%;
  bottom: -10px;
  width: 22px;
  height: 13px;
  background: inherit;
  clip-path: polygon(0 0,100% 0,62% 100%);
}
strong {
  position: absolute;
  left: 15px;
  top: -13px;
  padding: 2px 13px;
  border-radius: 16px;
  background: #086861;
  color: #fff5cf;
  font-size: 13px;
  transform: rotate(-4deg);
}
@keyframes speak {
  from { opacity: 0; transform: scale(.86); }
  70% { transform: scale(1.04); }
}
@media (prefers-reduced-motion: reduce) { .paper { animation: none; } }
</style>
