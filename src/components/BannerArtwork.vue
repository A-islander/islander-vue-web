<template>
  <figure class="banner-artwork">
    <div class="banner-artwork__frame">
      <img
        :src="banner.imageUrl"
        :alt="`${banner.artistName} 绘制的岛民娘`"
        loading="lazy"
        decoding="async"
        @error="handleImageError"
      />
    </div>
    <figcaption>绘制：{{ banner.artistName }}</figcaption>
  </figure>
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import { BannerItem, FALLBACK_BANNER } from "../services/banner";

export default defineComponent({
  name: "BannerArtwork",
  props: {
    banner: {
      type: Object as PropType<BannerItem>,
      required: true,
    },
  },
  setup() {
    const handleImageError = (event: Event) => {
      const image = event.currentTarget as HTMLImageElement;
      if (image.src !== FALLBACK_BANNER.imageUrl) {
        image.src = FALLBACK_BANNER.imageUrl;
      }
    };
    return { handleImageError };
  },
});
</script>

<style scoped>
.banner-artwork {
  margin: 0 0 8px;
  padding: 8px;
  color: var(--theme-secondary);
}

.banner-artwork__frame {
  display: grid;
  place-items: center;
  overflow: hidden;
  min-height: 112px;
  max-height: 260px;
  background: color-mix(in srgb, var(--theme-primary) 9%, transparent);
  border: 1px solid color-mix(in srgb, var(--theme-primary) 28%, transparent);
}

.banner-artwork img {
  display: block;
  width: 100%;
  max-height: 260px;
  object-fit: contain;
}

.banner-artwork figcaption {
  padding: 7px 2px 0;
  font-size: 11px;
  line-height: 1.4;
  letter-spacing: 0.02em;
  text-align: right;
  opacity: 0.8;
}
</style>
