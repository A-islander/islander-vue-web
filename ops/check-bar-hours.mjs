// Exercise the Vue clock with a simulated island day, without sending orders.
import {chromium} from '../../islander-bar-three/node_modules/playwright-core/index.mjs'
import assert from 'node:assert/strict'
const origin='http://127.0.0.1:'+(process.env.PORT||8137)
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox']})
try {
 const page=await browser.newPage({timezoneId:'America/New_York'})
 const midnight=Date.parse('2026-12-25T00:00:00+08:00')
 const recipes=[{id:2,name:'海浪之歌',status:'available',missing:[],technique:'摇和'}]
 const phases=[['closed','02:00','12:00'],['stocking','12:00','18:00'],['open','18:00','02:00']]
   .map(([code,start_time,end_time])=>({code,start_time,end_time}))
 let orders=0
 await page.routeWebSocket('**/ws/bar/order*',()=>orders++)
 await page.addInitScript(start=>{
   localStorage.setItem('token','fixture')
   window.mockTime=start
   Date.now=()=>window.mockTime
 },midnight)
 await page.route('**/*',r=>{
   const url=new URL(r.request().url())
   if(url.pathname.endsWith('song-bar.html'))return r.fulfill({contentType:'text/html',body:`<script>
     onmessage=({data})=>{if(data.type==='song:state')parent.stage=data}
     parent.postMessage({type:'song:ready'},location.origin)</script>`})
   if(url.origin===origin)return r.continue()
   return r.fulfill({json:{code:200,data:{time:{server_time:midnight/1000},recipes,max_extras_per_drink:2,items:[],ingredients:[],
     bar_schedule:{current_phase:'open',next_transition_at:midnight/1000+7200,phases}}}})
 })
 await page.goto(origin+'/#/bar',{waitUntil:'domcontentloaded'})
 const button=page.locator('.primary-action')
 await button.waitFor({state:'attached'})
 await page.waitForFunction(()=>window.stage?.minute===0 && localStorage.getItem("islander.environment") && document.querySelector(".speech"))
 for(const [minute,mode] of [[119,'open'],[120,'closed'],[719,'closed'],[720,'stocking'],[959,'stocking'],[1079,'stocking'],[1080,'open'],[1440,'open']]){
   await page.evaluate(ms=>{window.mockTime=ms;document.dispatchEvent(new Event('visibilitychange'))},midnight+minute*60000)
   await page.waitForFunction(m=>window.stage?.minute===m,minute%1440,{timeout:5000})
   const state=await page.evaluate(()=>window.stage)
   assert.equal(state.mode,mode)
   assert.equal(state.staff,mode!=='closed')
   if(mode!=='open'){
     await page.click('.mobile-menu-trigger');await page.click('.choose')
     await button.click()
     await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('18:00'),mode==='closed'?'.notice':'.speech')
   }else assert.equal(await button.isEnabled(),true)
   console.log(minute,mode)
 }
 assert.equal(orders,0)
}finally{await browser.close()}
