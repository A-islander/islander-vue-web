// Local production build, real iframe. Never connect an order socket to the live server.
import {chromium} from '../../islander-bar-three/node_modules/playwright-core/index.mjs'
import assert from 'node:assert/strict'
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--enable-unsafe-swiftshader']})
try{
 const origin='http://127.0.0.1:'+(process.env.PORT||8146)
 const p=await browser.newPage({viewport:{width:1280,height:800},hasTouch:true})
 const errors=[],orders=[]
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,200))})
 await p.addInitScript(()=>{
  if(window===parent){
   localStorage.setItem('token','fixture'); localStorage.setItem('userId','72')
   window.trace=[]
   addEventListener('message',({data})=>{if(data?.type==='song:performance')trace.push(data)})
   return
  }
  const gl=WebGL2RenderingContext.prototype
  for(const k of ['drawElements','drawArrays','drawArraysInstanced','drawElementsInstanced'])gl[k]=()=>{}
 })
 await p.routeWebSocket('**/ws/bar/order*',ws=>ws.onMessage(m=>{
  const recipe_id=JSON.parse(m).payload.recipe_id
  orders.push(recipe_id)
  ws.send(JSON.stringify({type:'order.accepted',payload:{order_id:'ORD-928'}}))
  ws.send(JSON.stringify({type:'order.completed',payload:{order_id:'ORD-928',drink:{id:928,recipe_id}}}))
 }))
 const recipes=['海角黄昏','海浪之歌','薄荷海风','日出贝壳','灯塔守望者','椰林飘香'].map((name,i)=>({name,id:i+1,technique:'摇和',order_count:0,status:'available',missing:[],story:'测试酒单'}))
 await p.route('**/*',r=>{
  if(new URL(r.request().url()).origin===origin)return r.continue()
  return r.fulfill({json:{code:200,data:{recipes,drink:{id:928,recipe_id:6,ordered_by:72},inputs:[],time:{server_time:Date.parse('2026-12-25T21:00:00+08:00')/1000},max_extras_per_drink:2,ingredients:[],items:[],bar_business_hours:{open_time:'18:00',close_time:'02:00'}}}})
 })
 await p.goto(origin+'/#/bar',{waitUntil:'domcontentloaded'})
 await p.waitForSelector('.song-stage iframe',{timeout:60000})
 let f=await (await p.waitForSelector('.song-stage iframe')).contentFrame()
 await f.waitForSelector('.enter',{timeout:100000})
 const full=async()=>{const box=await p.locator('.song-stage iframe').boundingBox(); assert.deepEqual(box,{x:0,y:0,...p.viewportSize()})}
 await full()
 assert.equal(await p.locator('.recipe-card').count(),6)
 await f.click('.enter')
 await f.waitForSelector('.exploring',{timeout:60000})
 await p.keyboard.down('w')
 await f.waitForSelector('.action:enabled:not([hidden])')
 await p.keyboard.up('w')
 await f.click('.action')
 await f.waitForSelector('.stand')
 console.log('Desktop full viewport, seat',await f.locator('.action').innerText())
 await p.setViewportSize({width:390,height:844})
 await full()
 await f.tap('.use')
 await p.locator('.menu-panel.mobile-open .recipe-card').last().tap()
 await p.locator('.choose').tap()
 assert.deepEqual(orders,[])
 await p.locator('.primary-action').tap()
 await f.waitForSelector('.seat-speech:not([hidden])',{timeout:25000})
 console.log(await f.locator('.seat-speech').innerText())
 await f.tap('.rate')
 await f.waitForFunction(()=>document.querySelector('.use')?.textContent.includes('拿杯'),null,{timeout:95000})
 await f.tap('.use')
 await f.waitForFunction(()=>document.querySelector('.use')?.textContent.includes('喝一口'))
 await f.tap('.use')
 await f.waitForFunction(()=>document.querySelector('.use')?.textContent.includes('喝完'))
 await p.waitForFunction(()=>JSON.parse(sessionStorage.getItem('song:order:v1:72'))?.cursor?.player?.left<.9)
 const saved=await p.evaluate(()=>JSON.parse(sessionStorage.getItem('song:order:v1:72')).cursor.player)
 console.log('Reloading',saved)
 await p.reload({waitUntil:'domcontentloaded'})
 await p.waitForSelector('iframe')
 f=await (await p.waitForSelector('.song-stage iframe')).contentFrame()
 await f.waitForSelector('.stand',{timeout:90000})
 await f.waitForFunction(()=>document.querySelector('.use')?.textContent.includes('拿杯'))
 assert.match(await f.locator('.dining .line').innerText(),new RegExp(Math.round(saved.left*100)+'%'))
 await f.tap('.use')
 await f.waitForFunction(()=>document.querySelector('.use')?.textContent.includes('喝完'))
 await f.tap('.rate')
 await f.tap('.stand')
 await f.waitForSelector('.stand',{state:'hidden'})
 await p.waitForFunction(()=>trace.some(e=>e.status==='done'),null,{timeout:60000})
 await f.tap('.view-tools summary')
 await f.tap('.leave')
 await p.waitForSelector('.mobile-menu-trigger')
 assert.deepEqual(orders,[6])
 assert.deepEqual(errors,[])
 console.log('Mobile full viewport, one WS order, served, held, stood, collected')
}finally{await browser.close()}
