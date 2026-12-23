// Run against the local Vue server. All order events and the stage are mocked.
import {chromium} from '../../islander-bar-three/node_modules/playwright-core/index.mjs'
import assert from 'node:assert/strict'
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--enable-unsafe-swiftshader']})
try {
const origin='http://127.0.0.1:'+(process.env.PORT || '8137')
const p=await browser.newPage({viewport:{width:1270,height:860}})
p.on('pageerror',e=>console.log('pageerror',e.message.slice(0,200)))
p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,120))})
await p.addInitScript(()=>localStorage.setItem('token','demo'))
const recipes=['海角黄昏','海浪之歌'].map((name,i)=>({id:i+1,name,story:'听一听今晚的海。',order_count:0,status:'available',technique:'摇和',missing:[]}))
await p.route('**/*',r=>{
 const url=new URL(r.request().url())
 if(url.pathname.endsWith('song-bar.html'))return r.fulfill({contentType:'text/html',body:`<canvas></canvas><script>
  onmessage=({data})=>{
   if(data.type==='song:state')document.querySelector('canvas').dataset.drink=data.recipe
   if(data.type==='song:speech'&&data.active)parent.postMessage({type:'song:anchor',x:.6,y:.42},location.origin)
  }
  parent.postMessage({type:'song:ready'},location.origin)</script>`})
 if(url.origin===origin)return r.continue()
 return r.fulfill({json:{code:200,data:{time:{server_time:1800000000},recipes,max_extras_per_drink:2,ingredients:[],items:[],bar_business_hours:{open_time:'00:00',close_time:'23:59'}}}})
})
let active,orders=[]
await p.routeWebSocket('**/ws/bar/order',ws=>{
 active=ws
 ws.onMessage(m=>{orders.push(JSON.parse(m).payload.recipe_id);ws.send(JSON.stringify({type:'order.accepted',payload:{}}))})
})
await p.goto(origin+'/#/bar',{waitUntil:'domcontentloaded'})
const click=()=>p.locator('.primary-action').evaluate(b=>b.click())
await p.waitForSelector('.primary-action:enabled',{timeout:80000})
await p.waitForSelector('.song-stage .loading',{state:'detached',timeout:100000})
console.log('ready',p.url(),await p.locator('iframe').count())
await click()
await p.locator('.recipe-card').first().evaluate(b=>b.click())
await click();await click()
await p.waitForSelector('.speech')
await p.waitForTimeout(600)
assert.match(await p.locator('.speech').innerText(), /正在制作中/)
assert.match(await p.locator('.speech').getAttribute('style'), /60%/)
assert.deepEqual(orders,[2])
const frame=p.frames().find(f=>f.url().includes('song-bar'))
assert.equal(await frame.locator('canvas').first().getAttribute('data-drink'),'2')
await p.setViewportSize({width:390,height:844})
await p.locator('.mobile-menu-trigger').click()
await click()
await p.waitForTimeout(650)
const bubble=await p.locator('.speech').boundingBox()
assert(bubble && bubble.x>=0 && bubble.x+bubble.width<=390)
await p.waitForSelector('.speech',{state:'detached',timeout:5000})
assert.deepEqual(orders,[2])
active.send(JSON.stringify({type:'order.completed',payload:{}}))
await p.waitForTimeout(150)
await click()
assert.deepEqual(orders,[2])
await frame.evaluate(()=>parent.postMessage({type:'song:performance',job:1,status:'done',phase:'擦台'},location.origin))
await p.waitForSelector('.primary-action:not(.busy)',{state:'attached'})
await click()
await p.waitForTimeout(300)
assert.deepEqual(orders,[2,1])
await active.close()
await p.waitForSelector('.primary-action:not(.busy)',{state:'attached'})
await click();await p.waitForTimeout(300)
active.send(JSON.stringify({type:'order.failed',payload:{reason:'unavailable'}}))
await p.waitForSelector('.primary-action:not(.busy)',{state:'attached'})
assert.deepEqual(orders,[2,1,1])
console.log('completed, disconnect, retry, failure passed')
}finally{await browser.close()}
