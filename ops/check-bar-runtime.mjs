// Real Vue + Three, fake HTTP and order WS. Never submit an actual order.
import {chromium} from '../../islander-bar-three/node_modules/playwright-core/index.mjs'
import assert from 'node:assert/strict'
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--enable-unsafe-swiftshader']})
try{
 const origin='http://127.0.0.1:'+(process.env.PORT||8137)
 const p=await browser.newPage({viewport:{width:1280,height:840}})
 const errors=[],orders=[]
 let active
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,180))})
 await p.addInitScript(()=>{
  if(window===parent){
   localStorage.setItem('token','local-fixture')
   window.trace=[]
   addEventListener('message',({data})=>{
    if(data?.type==='song:performance'||data?.type==='song:checkpoint')trace.push(data)
   })
   return
  }
  const gl=WebGL2RenderingContext.prototype
  for(const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced'])gl[k]=()=>{}
  let t=0
  window.requestAnimationFrame=cb=>setTimeout(()=>cb(t+=245),10)
 })
 await p.routeWebSocket('**/ws/bar/order',ws=>{
  active=ws
  ws.onMessage(m=>{
   orders.push(JSON.parse(m).payload.recipe_id)
   ws.send(JSON.stringify({type:'order.accepted',payload:{order_id:741}}))
  })
 })
 const recipes=[{id:2,name:'海浪之歌',story:'测试',order_count:0,status:'available',technique:'摇和',missing:[]}]
 await p.route('**/*',r=>{
  const url=new URL(r.request().url())
  if(url.origin===origin&&!['xhr','fetch'].includes(r.request().resourceType()))return r.continue()
  return r.fulfill({json:{code:200,data:{drink:{id:928,recipe_id:2},inputs:[],time:{server_time:1800000000},recipes,max_extras_per_drink:2,ingredients:[],items:[],bar_business_hours:{open_time:'00:00',close_time:'23:59'}}}})
 })
 await p.goto(origin+'/?runtime=1#/bar',{waitUntil:'domcontentloaded'})
 const rebuild=p.locator('.runtime-tools button')
 const stage=()=>p.frames().find(f=>f.url().includes('song-bar.html'))
 const ready=async()=>{
  await p.waitForSelector('.runtime-tools button:enabled',{timeout:90000})
  assert.equal(await p.locator('.song-stage iframe').count(),1)
 }
 const inspect=async()=>{
  const f=stage()
  await f.waitForFunction(()=>window.inspectIsland()?.entities['environment:sky'].environment)
  const state=await f.evaluate(()=>window.inspectIsland())
  assert.deepEqual(state.issues,[])
  // Daylight keeps advancing and speech can expire while loading a new renderer.
  for(const entity of Object.values(state.entities)){
   if(entity.light)assert(Number.isFinite(entity.light.intensity))
   delete entity.light
   delete entity.environment
   delete entity.dialogue
  }
  return state
 }
 const keys=s=>Object.keys(s.entities).filter(x=>x.startsWith('serving:'))
 await ready()
 assert.equal((await inspect()).stats.loops,1)
 await p.click('.mobile-menu-trigger');await p.click('.choose')
 await p.locator('.primary-action:enabled').click()
 await p.waitForFunction(()=>trace.some(e=>e.elapsed>3))
 const before=await inspect()
 const [id]=keys(before)
 assert.equal(before.entities[id].orderId,'741')
 assert.equal(before.entities[id].drinkId,null)
 assert.equal(before.entities['npc:islander'].task,id)
 assert(Object.keys(before.entities).some(k=>k.startsWith('station:')))
 await rebuild.click()
 const marker=await p.evaluate(()=>trace.length)
 const end=JSON.stringify({type:'order.completed',payload:{order_id:741,drink:{id:928,recipe_id:2}}})
 active.send(end)
 await ready()
 await p.waitForFunction(n=>trace.slice(n).some(e=>e.elapsed>0),marker)
 const after=await inspect()
 assert.deepEqual(keys(after),[id])
 assert.equal(after.entities[id].drinkId,'928')
 const times=await p.evaluate(()=>trace.filter(e=>e.elapsed).map(e=>e.elapsed))
 assert(times.every((t,i)=>i===0||t>=times[i-1]))
 console.log('恢复中途进度，订单 741 与成品 928 关联',id)
 await p.waitForFunction(()=>trace.some(e=>e.done),null,{timeout:90000})
 const done=await inspect()
 assert.equal(done.entities['seat:B3'].product,null)
 assert.equal(done.entities['seat:B3'].occupant,null)
 assert.equal(done.entities[id].state,'已归位')
 assert.equal(done.entities[id].attachedTo,'station:glass:Wave')
 assert.equal(done.entities['npc:islander'].task,null)
 for(let i=0;i<2;i++){
  await rebuild.click()
  await ready()
  await stage().waitForFunction(()=>Object.values(window.inspectIsland().entities).some(e=>e.state==='已归位'&&e.kind==='serving'))
  const state=await inspect()
  assert.deepEqual(state,done)
 }
 assert.deepEqual(orders,[2])
 const status=await p.evaluate(()=>trace.map(e=>e.status))
 for(const value of ['served','done'])assert.equal(status.filter(x=>x===value).length,1)
 assert.deepEqual(errors,[])
 console.log('三次重建，一个循环，一次下单、送达与完成',done.stats)
}finally{await browser.close()}
