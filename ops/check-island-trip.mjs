// No orders. Run against Vue preview, the built site or standalone Three.
import {chromium} from '../../islander-bar-three/node_modules/playwright-core/index.mjs'
import assert from 'node:assert/strict'
const [url,...args]=process.argv.slice(2)
const mobile=args.includes('--touch'),solo=args.includes('--three')
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox',...(args.includes('--gpu')?['--enable-gpu','--use-angle=gl','--ozone-platform=x11','--ignore-gpu-blocklist']:['--enable-unsafe-swiftshader'])]})
const page=await browser.newPage({hasTouch:mobile,isMobile:mobile,viewport:mobile?{width:390,height:844}:{width:850,height:530}})
page.setDefaultTimeout(90000)
if(args.includes('--logic'))await page.addInitScript(()=>{
 const gl=WebGL2RenderingContext.prototype
 for(const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced'])gl[k]=()=>{}
})
const errors=[]
page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
page.on('console',m=>{
 if(m.type()==='error')console.warn(m.text().slice(0,140))
 if(/Shader Error|VALIDATE_STATUS false|GL_INVALID_FRAMEBUFFER_OPERATION/.test(m.text()))errors.push(m.text().slice(0,700))
})
page.on('response',r=>{if(r.status()>=400&&/visit\/|song-assets|\.glb/.test(r.url()))errors.push(r.url())})
const stage=()=>solo?page:page.frameLocator('.song-stage iframe')
const get=s=>stage().locator(s)
const click=s=>mobile?get(s).tap():get(s).click()
const shot=async name=>{if(process.env.TRIP_SHOTS)await page.screenshot({path:process.env.TRIP_SHOTS+'-'+name+'.jpg'})}
const wait=s=>get(s).waitFor({state:'attached'})
const space=key=>wait('#explore[data-space="'+key+'"]')
const end=indoor=>wait('#explore[data-focus="'+(indoor?'1.000':'0.000')+'"]')
async function hold(forward){
 if(!mobile){
  const key=forward?'w':'s'
  await page.keyboard.down(key)
  return ()=>page.keyboard.up(key)
 }
 const {x,y,width}=await get('.stick').boundingBox()
 const cdp=await page.context().newCDPSession(page)
 for(const [type,t] of [['touchStart',.5],['touchMove',forward?.11:.89]]){
  await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:[{x:x+width/2,y:y+width*t}]})
 }
 return ()=>cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
}
try{
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:120000})
 await page.evaluate(()=>localStorage.setItem('islander:trial:v12','protected'))
 if(!url.includes('arrival=island'))await click('.enter')
 await space('island')
 await end(false)
 const actor=await get('#explore').elementHandle()
 const canvas=await get('body > canvas').elementHandle()
 assert.equal(await get('#tools,#workbench,#landNow,#pieceKind,.pier-trip').count(),0)
 await shot('front')
 for(const variant of ['follow','first','mini']){
  const eye=variant==='first',mini=variant==='mini'
  if(mini){
   await click('.view-tools summary')
   await click('.mini')
   await wait('.mini[aria-pressed="true"]')
   await shot('mini-pier')
  }
  if(eye){await click('.view-tools summary');await click('.first')}
  let release=await hold(!eye)
  await space('bar')
  await release()
  await shot(variant+'-entry')
  await end(true)
  await wait((eye?'.first':'.mini')+'[aria-pressed="true"]')
  await shot(variant+'-inside')
  console.log('Inside',eye?'first person':'miniature',await get('#explore').getAttribute('data-position'))
  release=await hold(eye)
  await space('island')
  await end(false)
  await release()
  await shot(variant+'-exit')
  await wait('.'+variant+'[aria-pressed="true"]')
  assert(await actor.evaluate(o=>o.isConnected))
  assert(await canvas.evaluate(o=>o.isConnected))
  console.log('Back on pier',await get('#explore').getAttribute('data-position'))
 }
 assert.equal(await page.evaluate(()=>localStorage.getItem('islander:trial:v12')),'protected')
 assert.deepEqual(errors,[])
 console.log('Continuous round trips passed',mobile?'touch':'keyboard')
}finally{
 await shot('last').catch(()=>{})
 await browser.close()
}
