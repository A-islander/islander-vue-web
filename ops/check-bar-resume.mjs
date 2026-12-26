// Run against the local Vue server. All order events and the stage are mocked.
import {chromium} from '../../islander-bar-three/node_modules/playwright-core/index.mjs'
import assert from 'node:assert/strict'
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--enable-unsafe-swiftshader']})
try {
const origin='http://127.0.0.1:'+(process.env.PORT || '8137')
const p=await browser.newPage({viewport:{width:1270,height:860}})
p.on('pageerror',e=>console.log('pageerror',e.message.slice(0,200)))
p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,120))})
await p.addInitScript(()=>{localStorage.setItem('userId','72');localStorage.setItem('token','demo')})
let lookups=0
const recipes=['海角黄昏','海浪之歌'].map((name,i)=>({id:i+1,name,story:'听一听今晚的海。',order_count:0,status:'available',technique:'摇和',missing:[]}))
await p.route('**/*',r=>{
 const url=new URL(r.request().url())
 if(url.pathname.endsWith('song-bar.html'))return r.fulfill({contentType:'text/html',body:`<canvas></canvas><script>
  onmessage=({data})=>{
   if(data.type==='song:state'){window.state=data;document.querySelector('canvas').dataset.drink=data.recipe}
   if(data.type==='song:speech'&&data.active)parent.postMessage({type:'song:anchor',x:.6,y:.42},location.origin)
  }
  parent.postMessage({type:'song:ready'},location.origin)</script>`})
 if(url.pathname.endsWith('/drink/148'))lookups++
 if(url.pathname.endsWith('/drink/148'))return r.fulfill({json:{code:200,data:{drink:{id:148,recipe_id:2,ordered_by:72}}}})
 if(url.origin===origin)return r.continue()
 return r.fulfill({json:{code:200,data:{time:{server_time:1800000000},recipes,max_extras_per_drink:2,ingredients:[],items:[],bar_business_hours:{open_time:'00:00',close_time:'23:59'}}}})
})
let active,orders=[],lost=false,keys=[],recovered=[]
await p.routeWebSocket('**/ws/bar/order',ws=>{
 active=ws
 ws.onMessage(m=>{
  const {type,payload}=JSON.parse(m)
  assert.match(payload.request_id,/^[a-f0-9]{32}$/)
  if(type==='order.create'){
   orders.push(payload.recipe_id)
   keys.push(payload.request_id)
   if(lost){
    if(lost==='close')ws.close()
    return
   }
  }else{
   assert.equal(type,'order.recover')
   assert.equal(payload.request_id,keys.at(-1))
   recovered.push(payload.request_id)
  }
  ws.send(JSON.stringify({type:'order.accepted',payload:{order_id:'ORD-148',request_id:payload.request_id}}))
  if(lost)ws.send(JSON.stringify({type:'order.completed',payload:{order_id:'ORD-148',drink:{id:148,recipe_id:2,ordered_by:72}}}))
 })
})
await p.goto(origin+'/#/bar',{waitUntil:'domcontentloaded'})
const click=async()=>{await p.click('.mobile-menu-trigger');await p.click('.choose');await p.click('.primary-action')}
await p.waitForSelector('.primary-action:enabled',{state:'attached',timeout:80000})
await p.waitForSelector('.song-stage .loading',{state:'detached',timeout:100000})
console.log('ready',p.url(),await p.locator('iframe').count())
await click()

const frame=()=>p.frames().find(f=>f.parentFrame()===p.mainFrame())
await frame().waitForFunction(()=>window.state?.binding?.orderId==='ORD-148')
await frame().evaluate(()=>parent.postMessage({type:'song:checkpoint',job:state.job,elapsed:41,phase:'调酒',landed:false,done:false},location.origin))
await p.waitForFunction(()=>JSON.parse(sessionStorage.getItem('song:order:v1:72'))?.cursor?.elapsed===41)
assert(!(await p.evaluate(()=>sessionStorage.getItem('song:order:v1:72'))).includes('demo'))
const response=p.waitForResponse(r=>r.url().endsWith('/drink/148'))
await active.close()
await response
await frame().waitForFunction(()=>window.state.binding.drinkId==='148')
const id=await frame().evaluate(()=>state.binding.instance)
await p.reload({waitUntil:'domcontentloaded'})
await p.waitForSelector('iframe')
await frame().waitForFunction(()=>window.state?.resume?.elapsed===41)
assert.equal(await frame().evaluate(()=>state.binding.instance),id)
await frame().evaluate(()=>parent.postMessage({type:'song:performance',job:state.job,status:'done',phase:'清理'},location.origin))
await p.waitForFunction(()=>!sessionStorage.getItem('song:order:v1:72'))
for(const mode of ['close','reload']){
 lost=mode
 await p.waitForSelector('.primary-action:enabled',{state:'attached'})
 await click()
 await p.waitForFunction(()=>!!sessionStorage.getItem('song:order:v1:72'))
 if(mode==='reload'){
  await p.waitForFunction(()=>JSON.parse(sessionStorage.getItem('song:order:v1:72')).orderId==='')
  for(let i=0;i<100&&orders.length!==3;i++)await p.waitForTimeout(20)
  await p.reload({waitUntil:'domcontentloaded'})
  await p.waitForSelector('.song-stage iframe')
 }
 await frame().waitForFunction(()=>window.state?.binding?.drinkId==='148')
 await frame().evaluate(()=>parent.postMessage({type:'song:performance',job:state.job,status:'done',phase:'清理'},location.origin))
 await p.waitForFunction(()=>!sessionStorage.getItem('song:order:v1:72'))
}
assert.equal(new Set(keys).size,3)
assert.deepEqual(recovered,keys.slice(1))
console.log('Pre-ack close and reload recovered original keys without a second create')
await p.waitForTimeout(300)
const prior=lookups
await p.evaluate(()=>sessionStorage.setItem('song:order:v1:73',JSON.stringify({user:73,recipe:2,orderId:'ORD-148',instance:'live-test',created:Date.now()})))
await p.reload({waitUntil:'domcontentloaded'})
await p.waitForSelector('.primary-action:enabled',{state:'attached'})
assert.equal(lookups,prior)
await p.evaluate(()=>sessionStorage.setItem('song:order:v1:72',JSON.stringify({user:72,recipe:1,orderId:'ORD-148',instance:'live-test',created:Date.now()})))
await p.reload({waitUntil:'domcontentloaded'})
await p.waitForFunction(()=>!sessionStorage.getItem('song:order:v1:72'))
assert.equal(lookups,prior+1)
assert.deepEqual(orders,[2,2,2])
console.log('Other user ignored, mismatched recipe discarded')
console.log('S13 accepted → checkpoint → WS disconnect → lookup → page reload → same serving → cleanup, one submit')
}finally{await browser.close()}
