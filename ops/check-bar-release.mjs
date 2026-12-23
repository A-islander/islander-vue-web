// Read-only check against a production build. Never submit a real order.
import {chromium} from '../../islander-bar-three/node_modules/playwright-core/index.mjs'
import assert from 'node:assert/strict'
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--enable-unsafe-swiftshader']})
try {
 const page=await browser.newPage({viewport:{width:1366,height:900}})
 page.on('pageerror',e=>console.error(e.message.slice(0,130)))
 await page.addInitScript(()=>{
  const gl=WebGL2RenderingContext.prototype
  for(const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced'])gl[k]=()=>{}
 })
 await page.goto(process.argv[2]+'/#/bar',{waitUntil:'domcontentloaded',timeout:90000})
 const button=page.locator('.menu-panel .primary-action')
 await button.waitFor({state:'visible',timeout:60000})
 assert.equal(await button.count(),1)
 assert.equal(await page.locator('.dialogue-box,.phase-line,.preview-tools').count(),0)
 await page.locator('.song-stage .loading').waitFor({state:'detached',timeout:90000})
 const frame=page.frames().find(f=>f.url().includes('song-bar.html?stage=bar'))
 assert(frame)
 await frame.waitForSelector('canvas',{timeout:30000})
 assert.equal(await frame.locator('#order-panel,#order-speech').count(),0)
 console.log('Vue order button only',await button.innerText(),frame.url(),'recipes',await page.locator('.recipe-card').count())
 await page.setViewportSize({width:390,height:844})
 await page.locator('.mobile-menu-trigger').click()
 await page.locator('.menu-panel.mobile-open .primary-action').waitFor({state:'visible'})
 console.log('Mobile menu passed')
}finally{await browser.close()}
