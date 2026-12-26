// Run after building the sibling Three.js project. Vue CLI copies public/ unchanged.
import { readFileSync, writeFileSync } from 'node:fs'
const source = new URL('../../islander-bar-three/dist/海浪之歌.html', import.meta.url)
const html = readFileSync(source, 'utf8')
if (!html.includes('song:ready') || !html.includes('song:state') || !html.includes('song:anchor')) throw Error('Missing scene bridge')
if (html.includes('order-panel')) throw Error('Production bar must use the Vue order button')
writeFileSync(new URL('../public/song-bar.html', import.meta.url), html)
// Keep the illustration atlas and menu layout identical to 5173.
for (const file of ['cocktails.webp','menu.css']) {
  writeFileSync(new URL('../src/features/bar/'+file,import.meta.url),
    readFileSync(new URL('../../islander-bar-three/runtime/player/'+file,import.meta.url)))
}
