// Local Vue preview with a controlled iframe. Never submit an order.
import {chromium} from '../../islander-bar-three/node_modules/playwright-core/index.mjs'
import assert from 'node:assert/strict'
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox']})
try{
 const page=await browser.newPage()
 page.setDefaultTimeout(12000)
 const origin='http://127.0.0.1:'+(process.env.PORT||8137)
 let frames=0,orders=0
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.routeWebSocket('**/ws/bar/order*',()=>orders++)
 await page.addInitScript(()=>{
  if(parent!==window)return
  const timer=window.setTimeout
  window.setTimeout=(fn,t,...args)=>timer(fn,t===60000?250:t,...args)
 })
 await page.route('**/song-bar.html*',r=>r.fulfill({contentType:'text/html',body:`<script>
  window.number=${++frames}
  onmessage=({data})=>{if(data.type==='song:state')window.state=data}
 </script>`}))
 await page.goto(origin+'/?preview=1#/bar',{waitUntil:'domcontentloaded'})
 const iframe=page.locator('.song-stage iframe')
 const send=(type,data={})=>page.frames().find(frame=>frame.url().includes('song-bar.html')).evaluate(detail=>parent.postMessage(detail,location.origin),{type,...data})
 const loaded=n=>page.waitForFunction(n=>document.querySelector('.song-stage iframe')?.contentWindow?.number===n,n)
 const ready=async()=>{
  await send('song:ready')
  await page.locator('.song-stage .loading').waitFor({state:'detached'})
 }
 await loaded(1)
 await page.locator('.loading button').waitFor()
 assert.equal(await page.locator('.pixel-stage').count(),0)
 await ready()
 assert.equal(frames,1)
 await page.click('.mobile-menu-trigger');await page.click('.choose')
 await page.locator('.primary-action').click()
 await page.waitForFunction(()=>document.querySelector('.song-stage iframe').contentWindow.state?.job===1)
 await send('song:checkpoint',{job:1,elapsed:8,residents:{Captain:{time:19,entered:true}},phase:'备料',done:false,landed:false})
 await send('song:error')
 await loaded(2)
 await ready()
 await page.waitForFunction(()=>document.querySelector('.song-stage iframe').contentWindow.state?.resume?.elapsed===8)
 assert.equal(await page.evaluate(()=>document.querySelector('.song-stage iframe').contentWindow.state.resume.residents.Captain.time),19)
 await send('song:error')
 await iframe.waitFor({state:'detached'})
 assert.equal(await page.locator('.pixel-stage').count(),0)
 await page.locator('.loading button').click()
 await loaded(3)
 await ready()
 await page.waitForFunction(()=>document.querySelector('.song-stage iframe').contentWindow.state?.job===0)
 assert.equal(frames,3)
 assert.equal(orders,0)
 assert.deepEqual(errors,[])
 console.log('Slow ready, checkpoint retry, repeated failure, manual recovery passed. No pixel fallback or real order.')
}finally{await browser.close()}
