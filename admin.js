import {categories} from './data.js'
import {getBusinessProfile,saveBusinessProfile} from './services/dataStore.js'
import {saveService,deleteService,reorderServices} from './services/dataStore.js'
import {getContent, saveSection, getLeads, deleteLead, getInquiries, watchStore, escapeHTML as h, deleteInquiry} from './services/dataStore.js'
import {signedIn, signIn, signOut, onAuthStateChange} from './services/adminSession.js'
const $ = selector => document.querySelector(selector)
const brand = `<a class="brand" href="/"><svg width="32" height="36" viewBox="0 0 40 42" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 9L22 2V32L2 39Z M10 9L30 2V32L10 39Z M18 9L38 2V32L18 39Z"/></svg>Glass World</a>`
const tabs = {leads:'Assistant leads',inquiries:'Contact inquiries',gallery:'Gallery',services:'Services',offers:'Landing page offers',about:'About',contact:'Business Profile',privacy:'Privacy policy'}
const icons = {
  contact:'M3 21h18M5 21V4h14v17M9 21v-6h6v6M9 8h1m4 0h1M9 11h1m4 0h1',
  services:'M3 6l9-4 9 4-9 4z M3 6v12l9 4 9-4V6 M12 10v12',
 leads:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a8 5 0 0 1 16 0v2',
 inquiries:'M2 5h20v14H2z M2 6l10 8L22 6',
 gallery:'M3 3h18v18H3z M3 17l6-7 5 6 3-3 4 5 M16 8h1',
 offers:'M3 3h9l10 10-9 9L3 12z M8 8h1',
 about:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6M12 7v.5',
 privacy:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5z M8 12l3 3 5-6'
}
let tab = 'leads', timer, draft, baseline
let pageVersion=0, saving=false, authBusy=false
async function pending(message,action) {
 if(saving)return
 saving=true
 $('#app').inert=true
 notify(message)
 clearTimeout(timer)
 try {
   const success=await action()
   if(success)notify(success)
   else $('#toast').hidden=true
 } catch(err) { notify(err.message) }
 finally { saving=false;$('#app').inert=false }
}
function notify(text) {
 clearTimeout(timer)
 $('#toast').textContent = text
 $('#toast').hidden = false
 timer = setTimeout(()=>$('#toast').hidden=true,3500)
}
function ask(title, explanation, action, label='Delete') {
 const modal=$('dialog')
 $('#question').textContent=title
 $('#explain').textContent=explanation
 $('#accept').textContent=label
 $('#cancel').onclick=()=>modal.close()
 $('#accept').onclick=()=>{modal.close(); action()}
 modal.showModal()
}
function login(error='') {
 pageVersion++
 draft=baseline=null
 $('dialog').close()
 $('#accept').onclick=null
 $('#app').innerHTML=`<main class="gate"><section>${brand}<small>Studio administration</small>
 <h1>Sign in</h1><form novalidate>
 <label>Email address<input name="email" type="email" required autocomplete="username"></label>
 <label>Password<input type="password" required autocomplete="current-password" name="password"></label>
 <div role="alert"></div><button class="primary">Sign in →</button></form>
 <a class="quiet" href="/home">← Back to website</a></section></main>`
 $('[role=alert]').textContent=error
 $('form').onsubmit=async e=>{
  e.preventDefault()
  const form=e.target
  if(!form.checkValidity()) return $('[role=alert]').textContent='Enter your email address and password.'
  if(authBusy)return
  authBusy=true
  const btn=form.querySelector('button')
  btn.disabled=true
  btn.textContent='Signing in…'
  try {
    if(await signIn(form.email.value,form.password.value)) dashboard()
    else login('This account does not have studio admin access.')
  } catch(err){login(err.message)}
  finally {authBusy=false}
 }
}
function dashboard() {
 $('#app').innerHTML=`<div class="shell"><aside>${brand}<nav>${Object.entries(tabs).map(([key,name],i)=>`
 ${i===0?'<small>Inbox</small>':i===2?'<small>Site content</small>':''}
 <button data-tab="${key}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="${icons[key]}"/></svg>${name}</button>`).join('')}</nav>
 <button id="reset">Reset Content to Defaults</button></aside>
 <div class="workspace"><header><a href="/home" target="_blank" rel="noopener">View website ↗</a><button id="out">Sign Out</button></header>
 <main id="content"></main></div></div>`
 document.querySelectorAll('[data-tab]').forEach(button=>button.onclick=()=>openTab(button.dataset.tab))
 $('#out').onclick=()=>pending('Signing out…',async()=>{await signOut();login()})
  $('#reset').onclick=()=>ask('Reset content to defaults?', 'This replaces gallery, services, offers, about and privacy edits. Leads and inquiries will be kept.',()=>{
  pending('Restoring defaults…',async()=>{
   const warning=await saveSection('reset')
   if($('#content'))await openTab(tab)
   return warning || 'Default content restored.'
  })
 },'Reset content')
 openTab('leads')
}
async function openTab(key) {
 const version=++pageVersion
 tab=key
 document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-current',b.dataset.tab===tab?'page':'false'))
 const inbox=['leads','inquiries'].includes(tab)
 $('#content').innerHTML=`<small>${inbox?'Inbox':'Site content'}</small><div class="heading"><h1>${tabs[tab]}</h1><div id="tools"></div></div><div id="body"></div>`
 $('#body').textContent='Loading…'
 try {
  if(!await signedIn()){if(version===pageVersion)login('Sign in with an admin account.');return}
  if(version!==pageVersion)return
    if(key==='contact') {
      const profile=await getBusinessProfile()
      if(version===pageVersion) editBusinessProfile(profile)
    } else if(inbox) {
   const rows=await (key==='leads'?getLeads():getInquiries())
   if(version===pageVersion)showInbox(rows.reverse())
  }
  else {
  const current=await getContent({admin:true})
  if(version!==pageVersion)return
  draft=structuredClone(current[key])
  baseline=current.snapshot
      if(key==='services' && current.serviceError) throw Error('Services unavailable. Check the connection and run supabase/add_services.sql once.')
      if(['gallery','offers','services'].includes(tab)) showList()
  else editPage()
 }
 if(version===pageVersion)window.scrollTo(0,0)
 } catch(err){if(version===pageVersion)$('#body').textContent=err.message}
}
const date = value => new Date(value).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})
function showInbox(records){
 const leads=tab==='leads'
 $('#tools').innerHTML='<button id="csv" class="primary">↓　Export CSV</button>'
 $('#body').innerHTML=`<div class="toolbar"><input type="search" aria-label="Search" placeholder="${leads?'Search phone, email or page':'Search inquiries'}"><span id="count"></span></div><div id="rows"></div>`
 const search=$('input[type=search]')
 function results(){
  const q=search.value.toLowerCase().trim()
  return records.filter(r=>[r.phone,r.email,r.sourcePage,r.name,r.projectDetails,date(r.createdAt)].join(' ').toLowerCase().includes(q))
 }
 function render(){
  const rows=results()
  $('#count').textContent=rows.length+(leads?(rows.length===1?' lead':' leads'):(rows.length===1?' inquiry':' inquiries'))
  $('#csv').disabled=!rows.length
  if(!rows.length){
   $('#rows').innerHTML=`<section class="empty"><h2>${search.value?'No matches':leads?'No leads yet':'No inquiries yet'}</h2><p>${search.value?'Try a different search.':leads?'Phone numbers and emails submitted through the studio assistant will appear here.':'Contact form submissions will appear here.'}</p></section>`
   return
  }
  $('#rows').innerHTML=leads?`<table><thead><tr><th>Phone number</th><th>Email</th><th>Source page</th><th>Submitted</th><th></th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td>${h(r.phone)}</td><td>${h(r.email)}</td><td>${h(r.sourcePage)}</td><td>${h(date(r.createdAt))}</td><td><button class="danger" data-delete="${i}">Delete</button></td></tr>`).join('')}</tbody></table>`:
   rows.map((r,i)=>`<article><h2>${h(r.name)}</h2><p>${h(r.phone)} · ${h(r.email)}</p><p class="copy">${h(r.projectDetails)}</p><span class="quiet">${h(r.sourcePage)} · ${h(date(r.createdAt))}</span> <button class="danger" data-delete="${i}">Delete</button></article>`).join('')
  document.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>{
   const lead=rows[b.dataset.delete]
   ask(leads?'Delete this lead?':'Delete this inquiry?',lead.email+' will be removed from the database.',()=>{
    pending('Deleting…',async()=>{
      await (leads?deleteLead:deleteInquiry)(lead.id)
      records=records.filter(r=>r.id!==lead.id)
      if(search.isConnected)render()
      return 'Deleted.'
    })
   })
  })
 }
 search.oninput=render
 $('#csv').onclick=()=>{
  const rows=leads?[['Phone number','Email','Source page','Submitted (ISO)'],...results().map(r=>[r.phone,r.email,r.sourcePage,r.createdAt])]:
    [['Name','Phone number','Email','Project details','Submitted (ISO)'],...results().map(r=>[r.name,r.phone,r.email,r.projectDetails,r.createdAt])]
  function cell(x){
   const value=String(x??'')
   return '"'+(/^\s*[=+\-@]/.test(value)?"'":'')+value.replaceAll('"','""')+'"'
  }
  const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
  const a=document.createElement('a')
  a.href=url;a.download='glass-world-'+tab+'.csv';a.click()
  setTimeout(()=>URL.revokeObjectURL(url),5000)
 }
 render()
 let request=0
 search.refresh=async()=>{
  const n=++request
  try{
   if(!await signedIn()){if(search.isConnected)login('Admin access required.');return}
   const fresh=await (leads?getLeads():getInquiries())
   if(n===request && search.isConnected && !saving){records=fresh.reverse();render()}
  }catch(err){if(search.isConnected)notify(err.message)}
 }
}
function save(value,operation){
 return pending('Saving…', async()=>{
    const warning=operation ? await operation() : await saveSection(tab,value,baseline)
  if($('#content'))await openTab(tab)
  return warning || 'Changes saved.'
 })
}
const moves=(i,count)=>`<button type="button" aria-label="Move up" data-move="-1" ${i===0?'disabled':''}>↑</button><button type="button" aria-label="Move down" data-move="1" ${i===count-1?'disabled':''}>↓</button>`
function move(list,i,step){
 const [row]=list.splice(i,1)
 list.splice(i+Number(step),0,row)
}
function showList(){
  const gallery=tab==='gallery', service=tab==='services'
  const kind=gallery?'project':service?'service':'offer'
  $('#tools').innerHTML=`<button class="primary" id="add">＋ Add ${kind}</button>`
 $('#add').onclick=()=>editItem(draft.length)
 $('#body').innerHTML=draft.map((r,i)=>`<article class="item">
    ${gallery||service?`<img src="${h(r.image)}" alt="">`:''}
    <div class="summary"><h2>${h(r.title)}</h2><p>${service?h(r.category)+' · '+h(r.spec):gallery?h(r.category)+' · '+(r.rotatable?'3D view':'Image only'):h(r.details)}</p></div>
    <div class="actions">${gallery||service?moves(i,draft.length):''}
      ${gallery?'':`<button data-toggle aria-pressed="${r.active}">${r.active?'Active':'Hidden'}</button>`}
 <button data-edit>Edit</button><button class="danger" data-remove>Delete</button></div></article>`).join('')||'<section class="empty">No items yet.</section>'
 document.querySelectorAll('.item').forEach((el,i)=>{
  el.querySelector('[data-edit]').onclick=()=>editItem(i)
    el.querySelector('[data-remove]').onclick=()=>ask('Delete this '+kind+'?',draft[i].title,()=>
      service ? save(null,()=>deleteService(draft[i].id,baseline)) : save(draft.filter((_,j)=>i!==j)))
    if(gallery||service) el.querySelectorAll('[data-move]').forEach(b=>b.onclick=()=>{
      const next=[...draft];move(next,i,b.dataset.move)
      if(service) save(null,()=>reorderServices(next.map(r=>r.id),baseline))
      else save(next)
  })
    if(!gallery) el.querySelector('[data-toggle]').onclick=()=>{
      const item={...draft[i],active:!draft[i].active}
      if(service) save(null,()=>saveService(item,baseline))
      else save(draft.map((r,j)=>j===i?item:r))
    }
 })
}
function field(label,key,value='',type='text',required=true){
 const attrs=`name="${key}" ${required?'required':''}`
 return `<label>${label}${type==='area'?`<textarea ${attrs} rows="4">${h(value)}</textarea>`:`<input ${attrs} type="${type}" value="${h(value)}">`}</label>`
}
function editor(html,submit){
 $('#tools').innerHTML=''
 $('#body').innerHTML=`<form class="editor" novalidate>${html}<div role="alert" id="validation"></div><div class="actions"><button type="submit" class="primary">Save changes</button><button type="button" id="back">Cancel</button></div></form>`
 const form=$('.editor')
 $('#back').onclick=()=>openTab(tab)
 form.onsubmit=e=>{
  e.preventDefault()
  const invalid=[...form.querySelectorAll('[required]')].find(el=>!el.value.trim()||!el.validity.valid)
  if(invalid){
   $('#validation').textContent='Complete all required fields before saving.'
   invalid.focus()
   return
  }
  submit(Object.fromEntries(Array.from(new FormData(form),([key,value])=>[key,typeof value==='string'?value.trim():value])))
 }
}
function editBusinessProfile(profile){
  editor($('#profile-help').innerHTML+
    field('Business Email','email',profile.email,'email')+
    field('Phone Number','phone',profile.phone,'tel')+
    field('Business Address','address',profile.address,'area'),values=>{
    const {email,phone,address}=values
    const digits=phone.replace(/\D/g,'')
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254)
      return invalid('email','Enter a valid business email address.')
    if(!/^\+?[\d ().-]+$/.test(phone) || digits.length<7 || digits.length>15 || phone.length>24)
      return invalid('phone','Enter a phone number with 7 to 15 digits.')
    if(address.length>500) return invalid('address','Limit the address to 500 characters.')
    pending('Saving business profile…',async()=>{
      const saved=await saveBusinessProfile(values)
      if(tab==='contact' && $('#content')) editBusinessProfile(saved)
      return 'Business profile saved.'
    })
  })
  $('.editor').addEventListener('submit',event=>{
    const email=event.target.elements.email
    if(!email.validity.valid){
      event.preventDefault()
      event.stopImmediatePropagation()
      invalid('email','Enter a valid business email address.')
    }
  },true)
  function invalid(name,message){
    $('#validation').textContent=message
    $('.editor').elements[name].focus()
  }
}

function editItem(index){
  const gallery=tab==='gallery', service=tab==='services', hasImage=gallery||service
 const item=draft[index]||{id:crypto.randomUUID(),active:true,rotatable:true}
 const flag=gallery?'rotatable':'active'
 let image=item.image||'', ready=false
  editor(`<h2>${draft[index]?'Edit':'Add'} ${gallery?'project':service?'service or product':'offer'}</h2>
 ${field('Title','title',item.title)}
    ${hasImage?`<label>Category<select name="category">${categories.slice(1).map(c=>`<option ${item.category===c?'selected':''}>${c}</option>`).join('')}</select></label>
      ${service ? field('Description / Summary','summary',item.summary,'area')+
        '<div class="pair">'+field('Spec','spec',item.spec)+field('Finish','finish',item.finish)+'</div>' :
        `${field('Description (optional)','description',item.description,'area',false)}
 <div class="pair">${field('Glass type','type',item.type)}${field('Thickness','thickness',item.thickness)}</div>
      ${field('Application','application',item.application)}`}
 ${field('Image URL','imageUrl',image.startsWith('data:')?'':image,'text',false)}
 <label>Or upload JPEG, PNG or WebP · maximum 1 MB<input type="file" id="upload" accept="image/jpeg,image/png,image/webp"></label>
 <div id="imageError" role="alert"></div><img id="preview" hidden alt="Project preview">`:field('Details','details',item.details,'area')}
    <label class="toggle"><input type="checkbox" name="${flag}" ${item[flag]?'checked':''}>${gallery?'3D / Rotatable View':service?'Active on Services':'Active on landing page'}</label>`,values=>{
    if(hasImage && !ready) {
    $('#imageError').textContent='Wait for a valid image preview before saving.'
    return
   }
    delete values.imageUrl
    if(service) return save(null,()=>saveService({...item,...values,active:!!values.active,image},baseline))
   const next=[...draft]
   next[index]={...item,...values,[flag]:!!values[flag],...(gallery?{image}:{})}
   save(next)
 })
  if(!hasImage)return
 const file=$('#upload'),url=$('[name=imageUrl]'),error=$('#imageError')
 let version=0
 function clearImage(){
  version++
  ready=false
  image=''
  $('#preview').hidden=true
  error.textContent=''
 }
 function preview(src){
  clearImage()
  const ticket=version
  if(!src)return
  if(!/^(https?:\/\/[^/\s]+\/?|\/assets\/[\w.-]+$|data:image\/(jpeg|png|webp);base64,)/i.test(src)||src.length>1400000){
   error.textContent='Use an HTTP(S) image URL or a supported image up to 1 MB.'
   return
  }
  const img=new Image()
  img.id='preview';img.alt='Project preview'
  img.onload=()=>{
   if(ticket!==version)return
   $('#preview').replaceWith(img)
   ready=true;image=src
  }
  img.onerror=()=>{if(ticket===version)error.textContent='This image could not be loaded.'}
  img.src=src
 }
  let previewTimer
  url.oninput=()=>{
    file.value=''
    clearImage()
    clearTimeout(previewTimer)
    previewTimer=setTimeout(()=>{if(url.isConnected && url.value.trim())preview(url.value.trim())},200)
  }
 file.onchange=()=>{
  const chosen=file.files[0]
  if(!chosen)return
  clearImage()
  url.value=''
  const ticket=version
  if(chosen.size>1048576||!/^image\/(jpeg|png|webp)$/.test(chosen.type)){
   error.textContent='Choose a JPEG, PNG or WebP image up to 1 MB.'
   return
  }
  const reader=new FileReader()
  reader.onload=()=>{if(ticket===version)preview(reader.result)}
  reader.onerror=()=>{error.textContent='Cannot read this file.'}
  reader.readAsDataURL(chosen)
 }
 preview(image)
}
function editPage(){
 const about=tab==='about'
 const groups=about?['paragraphs','metrics']:['sections']
 const labels={paragraphs:'paragraph',metrics:'metric',sections:'section'}
 editor((about?field('Headline','headline',draft.headline):field('Effective date','date',draft.date,'date'))+
 groups.map(group=>`<section><h2>${group[0].toUpperCase()+group.slice(1)}</h2><div id="${group}"></div><button type="button" id="add-${group}">＋ Add ${labels[group]}</button></section>`).join(''),values=>{
   const key=about?'headline':'date'
   save({...draft,[key]:values[key]})
 })
 function render(group){
  const rows=draft[group]
  const box=$('#'+group)
  box.innerHTML=rows.map((row,i)=>`<fieldset><legend>${labels[group]} ${i+1}</legend>
    ${group==='paragraphs'?field('Text','text',row,'area'):group==='metrics'?`<div class="pair">${field('Value','value',row[0])}${field('Label','label',row[1])}</div>`:field('Section title','title',row[0])+field('Section text','body',row[1],'area')}
    <div class="actions">${group==='sections'?moves(i,rows.length):''}<button type="button" class="danger" data-remove>Remove</button></div></fieldset>`).join('')
  box.querySelectorAll('fieldset').forEach((el,i)=>{
   el.querySelectorAll('input,textarea').forEach((input,j)=>input.oninput=()=>{
    if(group==='paragraphs')rows[i]=input.value.trim()
    else rows[i][j]=input.value.trim()
   })
   el.querySelector('[data-remove]').onclick=()=>{rows.splice(i,1);render(group)}
   el.querySelectorAll('[data-move]').forEach(btn=>btn.onclick=()=>{move(rows,i,btn.dataset.move);render(group)})
  })
 }
 for(const group of groups){
  render(group)
  $('#add-'+group).onclick=()=>{
   draft[group].push(group==='paragraphs'?'':['',''])
   render(group)
   $('#'+group+' fieldset:last-child label').querySelector('input,textarea').focus()
  }
 }
}
watchStore(key=>{
 if(saving || !$('#content'))return
 if((key===tab || key==='refresh') && ['leads','inquiries'].includes(tab)) $('input[type=search]')?.refresh?.()
 if(key==='content' && !['leads','inquiries'].includes(tab)){
  if($('.editor'))notify('Content changed in another tab. Reopen this section to refresh.')
  else openTab(tab)
 }
})
async function restore() {
 try{
  if(await signedIn()){
   if(!$('#content'))dashboard()
  }else login()
 }catch(err){ login(err.message) }
}
window.addEventListener('pageshow',e=>{if(e.persisted)restore()})
$('#app').textContent='Checking session…'
try {
 await onAuthStateChange((event,session)=>{
  if(authBusy||event==='INITIAL_SESSION')return
  if(!session)login()
  else if(event==='SIGNED_IN'||event==='TOKEN_REFRESHED')restore()
 })
 await restore()
} catch(err) { login(err.message) }
