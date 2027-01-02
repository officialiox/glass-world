import {studio,routes,gallery as originals,categories,finishes} from './data.js'
import {addInquiry, defaults, getContent, getServices, watchStore, escapeHTML} from './services/dataStore.js'
import {mountAssistant} from './assistant.js'
import {getBusinessProfile} from './services/dataStore.js'

function mountSnowfall() {
  const density = 90, maxFlakes = 210 // flakes per megapixel and total cap
  const minSize = 6, maxSize = 9.5 // diameter in CSS pixels, excluding rim
  const minOpacity = .72, maxOpacity = .92
  const speed = 17 // CSS pixels per second
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const canvas = document.createElement('canvas')
  canvas.id = 'snowfall'
  canvas.setAttribute('aria-hidden', 'true')
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1'
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  document.body.append(canvas)

  // Reuse the silhouette of snowfall-flake.glb, including its softly clipped tips.
  const crystal = new Path2D()
  const profile = [[-30,.4],[-18,.53],[-9,.90],[-5,.987],[5,.987],[9,.90],[18,.53]]
  for (let arm = 0; arm < 6; arm++) {
    for (const [angle, radius] of profile) {
      const a = (60 * arm + angle - 90) * Math.PI / 180
      crystal.lineTo(radius * Math.cos(a), radius * Math.sin(a))
    }
  }
  crystal.closePath()

  let width, height, scale, frame, last, elapsed = 0
  const flakes = []
  function resize() {
    width = canvas.clientWidth
    height = canvas.clientHeight
    scale = Math.min(devicePixelRatio || 1, 1.5)
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    ctx.lineJoin = 'round'
    ctx.strokeStyle = 'rgba(92, 138, 178, 0.45)'
    const count = Math.min(maxFlakes, Math.round(width * height * density / 1e6))
    // Spread the starting positions evenly and retain them on mobile toolbar resizes.
    while (flakes.length < count) {
      const i = flakes.length
      const depth = Math.random()
      flakes.push({
        x: (.13 + i * .754877666) % 1, y: (.43 + i * .569840296) % 1,
        phase: Math.random() * Math.PI * 2, depth,
        color: ['#FFFFFF', '#7EB8E6', '#FFFFFF', '#9ECAEF'][i % 4]
      })
    }
    flakes.length = count
  }

  function draw(now) {
    frame = requestAnimationFrame(draw)
    if (now - last < 32) return
    elapsed += Math.min(now - last, 100) / 1000
    last = now
    ctx.resetTransform()
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    for (const f of flakes) {
      const x = f.x * width + 8 * Math.sin(elapsed * .36 + f.phase)
      const y = (f.y * (height + 12) + elapsed * speed) % (height + 12) - 6
      const radius = (minSize + (maxSize - minSize) * f.depth) * scale / 2
      ctx.setTransform(radius, 0, 0, radius, x * scale, y * scale)
      ctx.globalAlpha = minOpacity + (maxOpacity - minOpacity) * f.depth
      if (f.color === '#FFFFFF') {
        ctx.lineWidth = 2 * scale / radius
        ctx.stroke(crystal)
      }
      ctx.fillStyle = f.color
      ctx.fill(crystal)
    }
  }

  function sync() {
    cancelAnimationFrame(frame)
    window.removeEventListener('resize', resize)
    canvas.hidden = reduced.matches || document.hidden
    if (canvas.hidden) return
    resize()
    window.addEventListener('resize', resize)
    last = performance.now()
    frame = requestAnimationFrame(draw)
  }
  reduced.addEventListener('change', sync)
  document.addEventListener('visibilitychange', sync)
  sync()
}

const $=q=>document.querySelector(q)
let path=location.pathname.replace(/\/$/,'')||'/'
let gallery,services,s,data,lastSnapshot
document.body.textContent='Loading Glass World…'
function loadContent(content){
 data=content
 lastSnapshot=JSON.stringify(data.snapshot)
 // Encode user-authored strings before inserting them into public HTML templates.
 const encoded=JSON.parse(JSON.stringify(data,(_,v)=>typeof v==='string'?escapeHTML(v):v))
  gallery=encoded.gallery
  services=encoded.services.filter(item=>item.active)
 s={...studio,about:encoded.about.headline,story:encoded.about.paragraphs,metrics:encoded.about.metrics,
    offers:encoded.offers.filter(o=>o.active).map(o=>[o.title,o.details]),
    privacy:encoded.privacy.sections,effectiveDate:encoded.privacy.date}
}
let startupError=''
try { loadContent(await getContent()) }
catch(err) {
 startupError=err.message+' Showing sample content.'
 loadContent({...defaults(),offers:[]})
}
const logo=`<a class="brand" href="/"><svg width="39" height="42" viewBox="0 0 40 42" fill="none" stroke="currentColor" stroke-width="1.45"><path d="M2 9L22 2V32L2 39Z M10 9L30 2V32L10 39Z M18 9L38 2V32L18 39Z"/></svg>${s.name}</a>`
const arrow='<svg width="21" height="18" viewBox="0 0 24 20" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2 10h19m-7-7 7 7-7 7"/></svg>'
const cta=(url,label)=>`<a class="btn" href="${url}">${label}${arrow}</a>`
const inquiry=item=>cta('/contact?service='+encodeURIComponent(item.id),'Inquire')
const byId=id=>data.services.find(x=>x.active && x.id===id) || data.gallery.find(x=>x.id===id)
const image=x=>`<img src="${x.image}" alt="${x.title}">`
const project=x=>`<button data-open="${x.id}" class="project"><span>${image(x)}</span><strong>${x.title} ↗</strong>${x.category}</button>`
const spec=x=>`<dl><dt>Glass type</dt><dd>${x.type}</dd><dt>Thickness</dt><dd>${x.thickness}</dd><dt>Application</dt><dd>${x.application}</dd></dl>`
const choices=(list,selected)=>list.map(x=>`<button aria-pressed="${selected===x}">${x}</button>`).join('')
const catalog=()=>`<h1>${path==='/services'?'Services & Products':'Project gallery'}</h1><div class="filters">${choices(categories,'All')}</div><div class="grid">${(path==='/services'?services:gallery).map(x=>{
  const item=x
  return `<article data-category="${item.category}">${path==='/gallery'?project(x):`${image(x)}<h2>${item.title}</h2><dl><dt>Spec</dt><dd>${item.spec}</dd><dt>Summary</dt><dd>${item.summary}</dd></dl><p>Finishes · ${item.finish}</p>${inquiry(item)}`}</article>`
}).join('')}</div>`
function emailLink({email}){
  const href=encodeURIComponent(email).replace('%40','@')
  return `<a href="mailto:${href}">${escapeHTML(email)}</a>`
}
function businessDetails({email,phone,address,hours}){
  const tel=phone.replace(/[^0-9+]/g,'')
  const location=address ? `<p style="white-space:pre-line;overflow-wrap:anywhere">${escapeHTML(address)}</p>` : ''
  return `<p style="overflow-wrap:anywhere">${emailLink({email})}<br><a href="tel:${tel}">${escapeHTML(phone)}</a></p>${location}<h2>Studio hours</h2><p>${escapeHTML(hours)}</p>`
}
const pages={
 '/':()=>`<section class="welcome"><small>${s.label}</small><h1>${s.name}</h1><p>${s.intro}</p><div class="actions">${cta('/home','Enter Glass World')}<a class="line" href="/gallery">View Gallery ↗</a></div></section>
 <aside><small>Current offers</small><div aria-live="polite" id="offer"></div><div class="controls"><output></output><button aria-label="Previous offer">${arrow}</button><button aria-label="Next offer">${arrow}</button></div></aside>`,
 '/home':()=>`<section class="hero"><small>${s.label}</small><h1>${s.home}</h1>${cta('/services','Explore services')}</section><section class="grid linen">${s.pillars.map(([title,body])=>`<div><h2>${title}</h2><p>${body}</p></div>`).join('')}</section><h2>Featured projects</h2><div class="grid">${gallery.slice(0,3).map(project).join('')}</div><a class="line" href="/gallery">View Gallery ↗</a>`,
 '/about':()=>`<div class="split"><section><small>About ${s.name}</small><h1>${s.about}</h1>${s.story.map(t=>`<p>${t}</p>`).join('')}</section>${image(originals[3])}</div><section class="grid linen">${s.metrics.map(([n,l])=>`<div><h2>${n}</h2>${l}</div>`).join('')}</section>`,
 '/services':catalog,'/gallery':catalog,
  '/privacy':()=>`<section class="legal"><h1>Privacy Policy</h1><p>Effective date · ${s.effectiveDate}</p>${s.privacy.map(([title,body])=>`<h2>${title}</h2><p>${body}</p>`).join('')}${emailLink(data.contact || studio.contact)}</section>`,
  '/contact':()=>`<div class="split"><section><small>Contact</small><h1>Get in touch</h1><div id="business-details">${businessDetails(data.contact || studio.contact)}</div></section>
 <form><label>Name<input autocomplete="name" required maxlength="100"></label><label>Phone<input type="tel" autocomplete="tel" required maxlength="24"></label><label>Email<input type="email" autocomplete="email" required></label><label>Project Details<textarea rows="5" required maxlength="3000"></textarea></label><button class="btn">Submit inquiry ${arrow}</button><p role="status">Your details will be sent to the studio.</p></form></div>`
}
function renderShell(){
document.title=(routes[path]?routes[path]+' — ':'')+s.name
document.body.classList.toggle('landing',path==='/')
document.body.innerHTML=`<header>${logo}<button id="menu" aria-expanded="false" aria-controls="nav">Menu ☰</button><nav id="nav">${Object.entries(routes).slice(0,5).map(([url,title])=>`<a href="${url}" ${path===url?'aria-current="page"':''}>${title}</a>`).join('')}</nav></header>
<main>${pages[path]()}</main>${path==='/'?'':`<footer>${logo}<div><a href="/privacy">Privacy Policy</a>　<a href="/admin">Admin</a></div></footer>`}<dialog aria-labelledby="title"></dialog>`
}
renderShell()
function menu(open){
 $('#menu').setAttribute('aria-expanded',open)
 $('#menu').textContent=open?'Close ×':'Menu ☰'
}
function bindMenu(){
  $('#menu').onclick=()=>menu($('#menu').getAttribute('aria-expanded')==='false')
  $('main').addEventListener('click',()=>menu(false))
}
bindMenu()
document.addEventListener('keydown',e=>{if(e.key==='Escape')menu(false)})
// Keep the user activation and audio element alive when entering the studio.
if (path === '/') {
  document.addEventListener('click', event => {
    const enter = event.target.closest?.('.welcome a[href="/home"]')
    if (!enter || event.defaultPrevented || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    history.pushState(null, '', '/home')
    path = '/home'
    const assistant = document.querySelector('[data-concierge-host]')
    const snow = document.getElementById('snowfall')
    renderShell()
    bindMenu()
    wireContent()
    if (startupError) notice(startupError)
    window.scrollTo(0, 0)
    if (assistant) document.body.append(assistant)
    else mountAssistant()
    if (snow) document.body.append(snow)
    else mountSnowfall()
    window.dispatchEvent(new Event('concierge-entry'))
    window.addEventListener('popstate', () => {
      if (location.pathname !== '/home') location.reload()
    })
  })
}
function wireContent(){
if(!s.offers.length && $('#offer')) $('aside').remove()
if($('#offer')){
 let position=0
 function change(step){
  const n=s.offers.length
  position=(position+step+n)%n
  const [name,details]=s.offers[position]
  $('#offer').innerHTML=`<strong>${name}</strong>${details}`
  $('output').textContent=[position+1,n].map(x=>String(x).padStart(2,'0')).join(' / ')
  $('.controls').hidden=n<2
 }
 $('.controls button').onclick=()=>change(-1)
 $('.controls button:last-child').onclick=()=>change(1)
 change(0)
}
 wireProjects()
}
function bindChoices(parent,onChange){
 parent.querySelectorAll('button').forEach(btn=>btn.onclick=()=>{
  parent.querySelector('[aria-pressed=true]').setAttribute('aria-pressed',false)
  btn.setAttribute('aria-pressed',true)
  onChange(btn.textContent)
 })
}
function wireProjects(){
if($('.filters')) bindChoices($('.filters'),category=>{
 document.querySelectorAll('article').forEach(el=>el.hidden=category!=='All'&&el.dataset.category!==category)
})
document.querySelectorAll('[data-open]').forEach(el=>el.onclick=()=>inspect(el.dataset.open))
}
wireContent()
function notice(message) {
 let line=$('#syncNotice')
 if(!line) {
   line=document.createElement('div')
   line.id='syncNotice'
   line.role='status'
   line.style.cssText='background:#f2f0ec;color:#5a5246;padding:8px 6vw;font-size:14px'
   $('header').after(line)
 }
 line.hidden=!message
 line.textContent=message
}
if(startupError)notice(startupError)
let revision=0
async function refreshContent(){
 const n=++revision
 try {
    if(path==='/contact'){
      const profile=await getBusinessProfile()
      if(n!==revision)return
      notice('')
      if(JSON.stringify(profile)!==JSON.stringify(data.contact)){
        data.contact=profile
        $('#business-details').innerHTML=businessDetails(profile)
      }
      return
    }
    // Read the catalog directly on service changes, without waiting on unrelated sections.
    if(path==='/services') {
      const items=await getServices()
      if(n!==revision)return
      notice('')
      if(!data.serviceError && JSON.stringify(items)===JSON.stringify(data.services))return
      loadContent({...data,services:items,serviceError:null})
    } else {
      const next=await getContent()
      if(n!==revision)return
      notice('')
      if(JSON.stringify(next.snapshot)===lastSnapshot)return
      loadContent(next)
    }
    const activeFilter=$('.filters [aria-pressed=true]')?.textContent
    if($('dialog')?.open) $('dialog').close()
 $('main').innerHTML=pages[path]()
    wireContent()
    if(activeFilter) Array.from(document.querySelectorAll('.filters button')).find(b=>b.textContent===activeFilter)?.click()
 } catch(err){ if(n===revision)notice(err.message) }
}
watchStore(key=>{
 if(key==='offline')notice('Live updates unavailable. The site will retry on refresh.')
 if(key==='content'||key==='refresh')refreshContent()
},{publicSite:!startupError})
window.addEventListener('pageshow',e=>{if(e.persisted)refreshContent()})
if(path==='/services'||path==='/contact') document.addEventListener('visibilitychange',()=>{
  if(!document.hidden)refreshContent()
})
if($('form')){
 const form=$('form')
 const selected=byId(new URLSearchParams(location.search).get('service'))
  if(selected)$('textarea').value='I would like to inquire about '+selected.title+'. '
 const status=$('[role=status]')
 form.oninput=e=>{e.target.setCustomValidity('');status.textContent='Your details will be sent to the studio.'}
 form.onsubmit=async e=>{
  e.preventDefault()
  for(const field of form.querySelectorAll('input,textarea')){
   const v=field.value.trim()
   const bad=field.type==='tel'&&(!/^\+?[\d ().-]+$/.test(v)||!/^\d{7,15}$/.test(v.replace(/\D/g,'')))
   field.setCustomValidity(!v?'Please enter a value.':bad?'Enter a phone number with 7 to 15 digits.':'')
  }
  if(!form.reportValidity())return
  const [name,phone,email,projectDetails]=Array.from(form.querySelectorAll('input,textarea'),field=>field.value.trim())
  const submit=form.querySelector('button')
  if(submit.disabled)return
  submit.disabled=true
  status.textContent='Sending inquiry…'
  try{
   await addInquiry({name,phone,email,projectDetails})
   form.reset()
   status.textContent='Thank you. Your inquiry has been received.'
  }catch(err){ status.textContent=err.message }
  finally{ submit.disabled=false }
 }
}
mountAssistant()
mountSnowfall()
function inspect(id){
 const dialog=$('dialog'),item=gallery.find(p=>p.id===id)
 // A panel is positioned in model coordinates. Dimensions are in em.
 const panel=(w,h,x,y,z,ry=0,rx=0,c='')=>`<i class="${c}" style="width:${w}em;height:${h}em;transform:translate3d(${x}em,${y}em,${z}em) rotateY(${ry}deg) rotateX(${rx}deg) translate(-50%,-50%)"></i>`
 const models={
  rail:[-1,0,1].map(k=>panel(5,8,k*5,k*-2,0,0,0,'slope')).join(''),
  arch:panel(9,14,0,0,0,0,0,'arched'),
  screen:[-1,0,1].map(k=>panel(4.6,13,k*4.5,0,k*.4,0,0,'reed')).join(''),
  wall:[-1,0,1].map(k=>panel(4.5,12,k*4.5,0,-3)).join('')+panel(6,12,6.75,0,0,90),
  shower:panel(9,13,0,0,-3.5)+panel(7,13,4.5,0,0,90)+panel(.25,3,4.65,0,2,90,0,'handle'),
  table:panel(14,8,0,-3,0,0,90)+[-6,6].map(k=>panel(8,6,k,0,0,90)).join('')
 }
 dialog.innerHTML=`<button class="close" aria-label="Close viewer">×</button>
 <section><div class="stage"><div class="model">${models[id] || panel(11,13,0,0,0)}</div></div>
 <div class="rotation"><label for="angle">Angle</label><input id="angle" type="range" min="-180" max="180"><output id="degrees"></output><button id="reset">Reset</button></div></section>
 <section class="info"><small>Drag to rotate</small><h2 id="title">${item.title}</h2>${item.description?`<p>${item.description}</p>`:""}${spec(item)}<p>Finish preview</p><div class="choices">${choices(finishes,'Clear')}</div>${inquiry(item)}</section>`
 if(!item.rotatable){
  dialog.querySelector('section').innerHTML=image(item)
  dialog.querySelectorAll('.info small,.info .choices,.info dl + p').forEach(el=>el.remove())
 }else{
 const stage=$('.stage'),slider=$('#angle')
 function rotate(value){
  slider.value=Math.round(value)
  $('#degrees').textContent=slider.value+'°'
  $('.model').style.transform='rotateX(-14deg) rotateY('+slider.value+'deg)'
 }
 const finish=value=>stage.dataset.finish=value
 bindChoices($('.choices'),finish)
 slider.oninput=()=>rotate(slider.value)
 $('#reset').onclick=()=>{rotate(-25);$('.choices button').click()}
 $('#reset').click()
 let start,angle
 stage.onpointerdown=e=>{
  stage.setPointerCapture(e.pointerId)
  start=e.clientX
  angle=Number(slider.value)
 }
 stage.onpointermove=e=>{
  if(stage.hasPointerCapture(e.pointerId))rotate(((angle+(e.clientX-start)*.7+3780)%360)-180)
 }
 }
 $('.close').onclick=()=>dialog.close()
 dialog.onclick=e=>{
  if(e.target!==dialog)return
  const r=dialog.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()
 }
 dialog.showModal()
 dialog.scrollTop=0
}
