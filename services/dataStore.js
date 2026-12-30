import {studio, services, gallery} from '../data.js'
import {connect, checked} from './supabaseClient.js'

const serviceDefaults = () => services.map((s,i)=>({
  id:s.id, title:s.name, category:s.category, summary:s.application,
  spec:s.type+' · '+s.thickness, finish:s.finishes.join(', '),
  image:gallery.find(p=>p.id===s.id).image, active:true, order:i
}))

export function defaults() {
  return {
    services: serviceDefaults(),
    gallery: gallery.map(project => {
      const {category,type,thickness,application} = services.find(s => s.id === project.id)
      return {...project,category,type,thickness,application,description:'',rotatable:true}
    }),
    offers: studio.offers.map(([title, details], i) => ({id:'offer-'+i,tag:'',title,details,active:true})),
    about: {headline:studio.about, paragraphs:[...studio.story], metrics:studio.metrics.map(pair=>[...pair])},
    privacy: {date:studio.effectiveDate, sections:studio.privacy.map(pair=>[...pair])}
  }
}



const bucket = 'gallery-images'
const events = typeof BroadcastChannel==='function' ? new BroadcastChannel('glassWorld.updates') : null
function signal(key) { events?.postMessage(key) }

// Page through the API rather than silently truncating CSV exports or editor drafts.
async function list(table, columns, order, admin=false) {
  const {client} = await connect()
  const rows = []
  for (;;) {
    let query = client.from(table).select(columns,{count:'exact'}).order(order).order('id')
    if ((table==='offers'||table==='services') && !admin) query=query.eq('is_active',true)
    const result = await query.range(rows.length,rows.length+499)
    const page = checked(result)
    rows.push(...page)
    if (!page.length || rows.length >= result.count || (result.count==null && page.length<500)) return rows
  }
}

const serviceRow = (s,i=s.order) => ({
  id:s.id,title:s.title,category:s.category,summary:s.summary,spec:s.spec,finish:s.finish,
  image_url:s.image,is_active:s.active,sort_order:i
})
const serviceItem = ({image_url,is_active,sort_order,...item}) => ({
  ...item,image:image_url,active:is_active,order:sort_order
})
export async function getServices({admin=false}={}) {
  const rows=await list('services','id,title,category,summary,spec,finish,image_url,is_active,sort_order','sort_order',admin)
  return rows.map(serviceItem)
}

async function editServices(baseline,change) {
  const state=baseline || (await getContent({admin:true})).snapshot
  if(!state.services) throw Error('Services unavailable. Check supabase/add_services.sql.')
  const items=state.services.map(serviceItem)
  return saveSection('services',change(items),state)
}

export async function saveService(item,baseline) {
  return editServices(baseline,items=>{
    const row={active:true,id:crypto.randomUUID(),...item}
    const index=items.findIndex(s=>s.id===row.id)
    items[index<0?items.length:index]=row
    return items
  })
}
export async function deleteService(id,baseline) {
  return editServices(baseline,items=>items.filter(s=>s.id!==id))
}
export async function reorderServices(ids,baseline) {
  return editServices(baseline,items=>{
    const byId=new Map(items.map(s=>[s.id,s]))
    if(ids.length!==items.length || new Set(ids).size!==items.length || ids.some(id=>!byId.has(id)))
      throw Error('Catalog changed. Reload Services before reordering.')
    return ids.map(id=>byId.get(id))
  })
}

const profileSignal='gw.businessProfile.updated'
function signalProfile(){
  signal('content')
  try { localStorage.setItem(profileSignal,String(Date.now())) } catch {}
}

function profileWithDefaults(value) {
  const profile={...studio.contact}
  for(const key of Object.keys(profile)) {
    if(typeof value?.[key]==='string' && value[key].trim()) profile[key]=value[key].trim()
  }
  return profile
}

export async function getBusinessProfile() {
  const {client}=await connect()
  const row=checked(await client.from('site_content').select('value').eq('key','contact').maybeSingle())
  return profileWithDefaults(row?.value)
}

export async function saveBusinessProfile({email,phone,address}) {
  const {client}=await connect()
  const {hours}=await getBusinessProfile()
  const value={email:email.trim(),phone:phone.trim(),address:address.trim(),hours}
  const result=await client.from('site_content').upsert({key:'contact',value},{onConflict:'key'})
  if(result.error?.code==='23514') throw Error('Allow the contact key in site_content before saving. Run the Business Profile SQL update.')
  checked(result)
  signalProfile()
  return value
}

export async function getContent({admin=false}={}) {
  const {client} = await connect()
  const [projects, deals, sections, catalog] = await Promise.all([
    list('gallery_items','id,title,category,description,glass_type,thickness,application,image_url,is_3d_enabled,sort_order','sort_order'),
    list('offers','id,tag,title,detail,is_active,sort_order','sort_order',admin),
    client.from('site_content').select('key,value'),
    getServices({admin}).catch(error=>({error}))
  ])
  const pages = Object.fromEntries(checked(sections).map(row=>[row.key,row.value]))
  const fallback=defaults()
  return {
    gallery: projects.map(p=>({id:p.id,title:p.title,category:p.category,description:p.description,type:p.glass_type,
      thickness:p.thickness,application:p.application,image:p.image_url,rotatable:p.is_3d_enabled})),
    offers: deals.map(o=>({id:o.id,tag:o.tag,title:o.title,details:o.detail,active:o.is_active})),
    about:pages.about ?? fallback.about, privacy:pages.privacy ?? fallback.privacy,
    contact:profileWithDefaults(pages.contact),
    services:catalog.error ? fallback.services : catalog,
    serviceError:catalog.error?.message,
    snapshot:{gallery:projects,offers:deals,...pages,services:catalog.error ? null : catalog.map(s=>serviceRow(s))}
  }
}

async function uploadImage(client, data, folder='projects') {
  const blob = await (await fetch(data)).blob()
  if (!['image/jpeg','image/png','image/webp'].includes(blob.type) || !blob.size || blob.size>1048576)
    throw Error('Choose a JPEG, PNG or WebP up to 1 MB.')
  const path=folder+'/'+crypto.randomUUID()+'.'+blob.type.split('/')[1]
  const files=client.storage.from(bucket)
  checked(await files.upload(path,blob,{contentType:blob.type,upsert:false}))
  return files.getPublicUrl(path).data.publicUrl
}

async function removeUnused(client, before, after, folder='projects') {
  const files=client.storage.from(bucket)
  const prefix=files.getPublicUrl(folder+'/marker').data.publicUrl.slice(0,-6)
  const remaining=new Set(after.map(row=>row.image_url.split(/[?#]/)[0]))
  const obsolete=before.map(row=>row.image_url).filter(url=>url.startsWith(prefix) && !remaining.has(url))
    .map(url=>url.slice(prefix.length)).filter(name=>/^[a-f0-9-]+\.(jpeg|png|webp)$/.test(name))
    .map(name=>folder+'/'+name)
  if(obsolete.length) checked(await files.remove([...new Set(obsolete)]))
}

// baseline is the unmodified DB snapshot from when this editor was opened.
export async function saveSection(key, value, baseline) {
  const {client} = await connect()
  const expected=baseline || (await getContent({admin:true})).snapshot
  const changes=key==='reset' ? defaults() : {[key]:value}
  if(changes.services) {
    if(!expected.services) throw Error('Services unavailable. Check the connection and run add_services.sql.')
    changes.services=await Promise.all(changes.services.map(async (s,i)=>{
      const row=serviceRow(s,i)
      if(s.image.startsWith('data:')) row.image_url=await uploadImage(client,s.image,'services')
      return row
    }))
  }
  if(changes.gallery) {
    changes.gallery=await Promise.all(changes.gallery.map(async (p,i)=>({
      id:p.id,title:p.title,category:p.category,description:p.description,glass_type:p.type,
      thickness:p.thickness,application:p.application,is_3d_enabled:p.rotatable,sort_order:i,
      image_url:p.image.startsWith('data:') ? await uploadImage(client,p.image) : p.image
    })))
  }
  if(changes.offers) changes.offers=changes.offers.map((o,i)=>({
    id:o.id,tag:o.tag||'',title:o.title,detail:o.details,is_active:o.active,sort_order:i
  }))
  const result=await client.rpc(changes.services?'gw_save_services':'gw_save',{p_changes:changes,p_expected:expected})
  // On a lost response the commit may have succeeded. Never delete an image
  // unless the database explicitly rejected its transaction.
  const cleanup=async ()=>{
    for(const [key,folder,other] of [['gallery','projects','services'],['services','services','gallery']]) {
      if(!changes[key] || !expected[other]) continue
      const shared=changes[other] || expected[other]
      await removeUnused(client,expected[key],changes[key].concat(shared),folder)
    }
  }
  if(result.error && result.status>=400 && result.status<500) {
    // Roll back only new uploads, never URLs pasted from existing Storage objects.
    for(const [section,folder] of [['services','services'],['gallery','projects']]) {
      if(key!==section)continue
      const uploads=changes[section].filter((_,i)=>value[i].image.startsWith('data:'))
      if(uploads.length) await removeUnused(client,uploads,[],folder)
    }
  }
  checked(result)
  signal('content')
  try { await cleanup() }
  catch { return 'Content saved. Check Storage for unused images.' }
}

// Only tab UI state is local. Never cache the inbox or look up leads publicly.
const temporary=new Map()
function remember(key,value) {
  temporary.set(key,value)
  try { sessionStorage.setItem('gw.tab.'+key,JSON.stringify(value)) } catch {}
}
function recall(key) {
  if(temporary.has(key))return temporary.get(key)
  try {return JSON.parse(sessionStorage.getItem('gw.tab.'+key))} catch {return null}
}
export const currentVisitor=()=>recall('visitor')
export const greeted=()=>recall('greeted')===true
export const markGreeted=()=>remember('greeted',true)
export const saveChat=(id,messages)=>remember('chat.'+id,messages)
export const getChat=id=>recall('chat.'+id)||[]

export async function addLead({phone,email}) {
  const {client}=await connect()
  checked(await client.from('leads').insert({phone,email,source_page:location.pathname}))
  // The chat identifier is private to this tab, not a database row ID.
  const visitor={id:crypto.randomUUID(),first:email.split('@')[0].split(/[._+\-\d]/)[0]}
  remember('visitor',visitor)
  signal('leads')
  return visitor
}
export async function addInquiry({name,phone,email,projectDetails}) {
  const {client}=await connect()
  checked(await client.from('inquiries').insert({name,phone,email,message:projectDetails}))
  signal('inquiries')
}

async function inbox(table) {
  return (await list(table,'*','created_at')).map(r=>({
    id:r.id,email:r.email,phone:r.phone,createdAt:r.created_at,sourcePage:r.source_page||'/contact',
    name:r.name,projectDetails:r.message
  }))
}
export const getLeads=()=>inbox('leads')
export const getInquiries=()=>inbox('inquiries')

async function remove(table,id) {
  const {client}=await connect()
  checked(await client.from(table).delete().eq('id',id).select('id').single())
  signal(table)
}
export const deleteLead=id=>remove('leads',id)
export const deleteInquiry=id=>remove('inquiries',id)

export function watchStore(listener,{publicSite=false}={}) {
  window.addEventListener('storage',event=>{
    if(event.key===profileSignal)listener('content')
  })
  // Broadcast only change hints. Each tab fetches its own authorized copy.
  events?.addEventListener('message',e=>listener(e.data))
  window.addEventListener('focus',()=>listener('refresh'))
  setInterval(()=>{if(!document.hidden)listener('refresh')},publicSite?60000:20000)
  if(!publicSite)return
  let timer
  const changed=()=>{
    clearTimeout(timer)
    timer=setTimeout(()=>listener('content'),200)
  }
  connect().then(({client})=>{
    const channel=client.channel('gw-public')
    for(const table of ['gallery_items','offers','site_content','services']){
      channel.on('postgres_changes',{event:'*',schema:'public',table},changed)
    }
    channel.subscribe(status=>{
      if(status==='CHANNEL_ERROR'||status==='TIMED_OUT')listener('offline')
    })
  }).catch(()=>listener('offline'))
}

export function escapeHTML(value) {
  return String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
}
