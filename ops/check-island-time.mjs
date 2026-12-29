// Read-only local preview. Exercise the same iframe and clock used by the website.
import assert from 'node:assert/strict'
import { chromium } from '../../islander-bar-three/node_modules/playwright-core/index.mjs'
const url=new URL(process.argv[2] || 'http://localhost:8185/?preview=1&arrival=island#/bar')
assert.equal(url.searchParams.get('preview'),'1')
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--enable-gpu','--use-angle=gl','--ozone-platform=x11','--ignore-gpu-blocklist']})
try{
 const page=await browser.newPage({timezoneId:'America/Los_Angeles',viewport:{width:840,height:520}})
 page.setDefaultTimeout(90000)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.addInitScript(()=>{
  const now=Date.now.bind(Date)
  Date.now=()=>now()+3*3600000
 })
 let calls=0
 await page.route('**/api/island/environment',r=>{
  calls++
  return r.fulfill({json:{code:200,data:{time:{timezone:'Asia/Shanghai',server_time:Date.parse('2026-12-29T23:05:00+08:00')/1000,island_date:'2026-12-29'}}}})
 })
 await page.goto(url.href)
 const stage=page.frameLocator('.song-stage iframe')
 await stage.locator('#explore[data-space=island]').waitFor({state:'attached'})
 await stage.locator('#hm').filter({hasText:'23:05'}).waitFor()
 assert.equal(calls,1)
 assert.deepEqual(errors,[])
 if(process.env.SHOT)await page.screenshot({path:process.env.SHOT})
 console.log('UTC+8 clock verified on simulated Los Angeles device with +3h drift')
}finally{await browser.close()}
