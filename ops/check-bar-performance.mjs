// Exercise the Vue menu, actual embedded asset bundle and pose sampling.
// Suppress rasterization in CI. Inspect lighting and appearance separately.
import {chromium} from '../../islander-bar-three/node_modules/playwright-core/index.mjs'
import assert from 'node:assert/strict'
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--enable-unsafe-swiftshader']})
try {
 const p=await browser.newPage({viewport:{width:1240,height:810}})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.on('websocket',ws=>assert(!ws.url().includes('/ws/bar/order')))
 await p.addInitScript(()=>{
  if(window===parent){
   window.phases=[]
   addEventListener('message',({data})=>{
    if(data?.type!=='song:performance')return
    window.phases.push(data)
    // Keep the cleanup window open for the four Playwright clicks under CPU load.
    if(data.job===7&&data.status==='served')document.querySelector('.preview-tools button').click()
   })
   return
  }
  const gl=WebGL2RenderingContext.prototype
  for(const name of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced'])gl[name]=()=>{}
  let now=0
  window.requestAnimationFrame=cb=>setTimeout(()=>cb(now+=125),12)
 })
 await p.goto('http://127.0.0.1:'+(process.env.PORT||8137)+'/?preview=1&runtime=1#/bar',{waitUntil:'domcontentloaded'})
 await p.waitForSelector('.song-stage .loading',{state:'detached',timeout:90000})
 const frame=p.frames().find(f=>f.url().includes('song-bar.html'))
 const names=['Cape','Wave','Breeze','Dawn','Beacon','Coconut']
 const instances=new Set()
 let job=0
 for(const i of [1,2,3,4,5,0]){
  job++
  await p.click('.mobile-menu-trigger')
  await p.locator('.recipe-card').nth(i).click()
  await p.click('.choose')
  if(job===1)await p.locator('.preview-tools button').last().click()
  await p.locator('.primary-action').click()
  await p.waitForSelector('.primary-action.busy',{state:'attached'})
  assert.equal(await p.locator('.phase-line,.dialogue-box').count(),0)
  if(job===1){
  await p.click('.mobile-menu-trigger')
  await p.click('.choose')
   await p.locator('.primary-action').click()
   await p.waitForSelector('.speech')
   await frame.locator('#host').click()
   await frame.locator('#bar').click()
  }
  await p.waitForFunction(j=>phases.some(x=>x.job===j&&['done','error'].includes(x.status)),job,{timeout:90000})
  const events=await p.evaluate(j=>phases.filter(x=>x.job===j),job)
  assert.equal(events.at(-1).status,'done')
  assert(events.some(e=>e.phase.startsWith('取自')&&e.line?.includes('拿')))
  assert(events.find(e=>e.status==='served').line.startsWith(['海角黄昏','海浪之歌','薄荷海风','日出贝壳','灯塔守望者','椰林飘香'][i]))
  assert.equal(events.filter(e=>e.status==='served'&&e.seat==='B3').length,1)
  assert.equal(await frame.locator('canvas').first().getAttribute('data-drink'),names[i])
  assert(events.some(e=>e.phase.includes('取自')))
  assert(events.some(e=>e.phase.includes('冲洗')))
  await p.waitForSelector('.primary-action:not(.busy)',{state:'attached'})
  const {stats,entities,issues}=await frame.evaluate(()=>window.inspectIsland())
  assert.deepEqual(issues,[])
  assert.equal(Object.values(entities).filter(x=>x.kind==='seat').length,9)
  assert.equal(entities['seat:B3'].product,null)
  assert.equal(entities['seat:B3'].occupant,null)
  const instance=Object.keys(entities).find(k=>k.startsWith('serving:'))
  assert(instance.startsWith('serving:preview-'))
  assert(!instances.has(instance))
  instances.add(instance)
  assert.equal(stats.loops,1)
  assert.equal(entities[instance].recipe,names[i])
  assert.equal(entities[instance].state,'已归位')
  assert.equal(entities[instance].attachedTo,'station:glass:'+names[i])
  assert.deepEqual(entities[instance].heldBy,[])
  assert.equal(entities['npc:visitor'].visible,false)
  assert.equal(entities['npc:islander'].task,null)
  assert.equal(Object.keys(entities).filter(k=>k.startsWith('serving:')).length,1)
  console.log(job,names[i],events.at(-1).phase)
 }
 const action=p.locator('.primary-action')
  await p.click('.mobile-menu-trigger')
  await p.click('.choose')
 await action.click()
 await p.waitForFunction(()=>phases.some(x=>x.job===7&&x.status==='served'),null,{timeout:90000})
  await p.click('.mobile-menu-trigger')
 await p.locator('.recipe-card').nth(0).click()
  await p.click('.choose')
 await action.click()
  await p.click('.mobile-menu-trigger')
 await p.locator('.recipe-card').nth(3).click()
  await p.click('.choose')
 await action.click()
 assert(!await p.evaluate(()=>phases.some(x=>x.job===7&&x.status==='done')),'预约操作必须发生在收台结束前')
 assert.match(await action.innerText(),/已排下一杯.*海角黄昏/)
  await p.click('.mobile-menu-trigger')
  await p.click('.choose')
 await p.locator('.preview-tools button').last().click()
 await p.click('.drawer-close')
 await p.waitForFunction(()=>phases.some(x=>x.job===8&&x.status==='done'),null,{timeout:90000})
 const trace=await p.evaluate(()=>phases.filter(x=>x.job>=7))
 assert(trace.findIndex(x=>x.job===7&&x.status==='done')<trace.findIndex(x=>x.job===8))
 assert.deepEqual(trace.filter(x=>x.status==='served').map(x=>x.job),[7,8])
 assert.equal(await frame.locator('canvas').first().getAttribute('data-drink'),'Cape')
 console.log('Queued Cape after cleanup')
 assert.deepEqual(errors,[])
}finally{await browser.close()}
