// Read-only check against a production build. Never submit a real order.
import {chromium} from '../../islander-bar-three/node_modules/playwright-core/index.mjs'
import assert from 'node:assert/strict'
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--enable-unsafe-swiftshader']})
try {
 const closed=process.argv.includes('--closed')
 const page=await browser.newPage({timezoneId:'Asia/Hong_Kong',viewport:{width:1366,height:900}})
 let orders=0
 if(closed){
  await page.routeWebSocket('**/ws/bar/order*',()=>{orders++})
  await page.route('**/api/island/environment',r=>r.fulfill({json:{code:200,data:{
   time:{server_time:Date.parse('2026-12-23T11:00:00+08:00')/1000},
   bar_business_hours:{open_time:'18:30',close_time:'02:00'}
  }}}))
 }
 page.on('pageerror',e=>console.error(e.message.slice(0,130)))
 await page.addInitScript(()=>{
  const gl=WebGL2RenderingContext.prototype
  for(const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced'])gl[k]=()=>{}
 })
 await page.goto(process.argv[2]+'/#/bar',{waitUntil:'domcontentloaded',timeout:90000})
 const button=page.locator('.menu-panel .primary-action')
 await button.waitFor({state:'attached',timeout:60000})
 assert.equal(await button.count(),1)
 assert.equal(await page.locator('.dialogue-box,.phase-line').count(),0)
 await page.locator('.song-stage .loading').waitFor({state:'detached',timeout:90000})
 const frame=page.frames().find(f=>f.url().includes('song-bar.html?stage=bar'))
 assert(frame)
 assert.equal(new URL(frame.url()).searchParams.get('v'),process.env.BAR_VERSION||'38')
 const viewport=async()=>assert.deepEqual(await page.locator('.song-stage iframe').boundingBox(),{x:0,y:0,...page.viewportSize()})
 await viewport()
 await frame.waitForSelector('.enter')
 assert.equal(await frame.locator('.debug').isVisible(),false)
 await frame.waitForSelector('canvas',{timeout:30000})
 assert.equal(await frame.locator('#order-panel,#order-speech').count(),0)
 console.log('Vue order button only',await button.innerText(),frame.url(),'recipes',await page.locator('.recipe-card').count())
 await page.setViewportSize({width:390,height:844})
 await viewport()
 await page.locator('.mobile-menu-trigger').click()
 await page.locator('.choose').click()
 await page.locator('.menu-panel.mobile-open .primary-action').waitFor({state:'visible'})
 console.log('Mobile menu passed')
 if(closed){
  await page.waitForSelector('.song-stage.closed')
  await frame.waitForSelector('canvas[data-cast=""]')
  await button.click()
  await page.waitForSelector('.notice')
  assert.equal(await page.locator('.speech').count(),0)
  assert.equal(await frame.locator('#host').isVisible(),false)
  assert.match(await page.locator('.notice').innerText(),/休息中.*18:30/)
  assert.equal(orders,0)
  assert.equal(await frame.locator('canvas[data-performance]').count(),0)
  console.log('Closed: empty room, opening notice, no order')
 }
}finally{await browser.close()}
