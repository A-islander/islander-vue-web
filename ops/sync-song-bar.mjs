// Run after building the sibling Three.js project. Vue CLI copies public/ unchanged.
import { readFileSync, writeFileSync } from 'node:fs'
const source = new URL('../../islander-bar-three/dist/海浪之歌.html', import.meta.url)
const html = readFileSync(source, 'utf8')
if (!html.includes('song:ready') || !html.includes('song:state')) throw Error('Missing scene bridge')
writeFileSync(new URL('../public/song-bar.html', import.meta.url), html)
