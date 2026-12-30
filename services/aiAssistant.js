import {connect} from './supabaseClient.js'
import {getContent,defaults,getBusinessProfile} from './dataStore.js'
import {studio, finishes} from '../data.js'

export const suggestions = ['Current offers', 'Fluted partitions', 'Book measurement']
const aliases = {
  rail: /balustrad|railing|stair|landing/,
  screen: /reeded|flut|partition|divider/,
  arch: /mirror|vanit/,
  wall: /fa[cç]ade|pavilion|exterior|glazing/,
  shower: /shower|bath/,
  table: /table|furniture/
}

const clean = text => text.toLowerCase().trim()
const match = (item, q) => q.includes(clean(item.title)) || aliases[item.id]?.test(q)
const describe = item => `${item.title} — ${item.summary}. ${item.spec}. Finishes: ${item.finish}.`

const link = (text, href, label) => ({text, href, label})

export function welcome(email) {
  const first = email.split('@')[0].split(/[._+\-\d]/)[0]
  const name = /^[a-z]{2,24}$/i.test(first) ? first[0].toUpperCase() + first.slice(1).toLowerCase() : 'there'
  return {text:'Welcome, ' + name + '. What are you planning for your space? I can help with glass options, offers or a measurement request.'}
}

const asksForStudio = text => /\b(contact|reach you|reach glass world|get in touch|call|phone|telephone|mobile|number|e-?mail|address|location|located|directions|visit|showroom|hours?|open|close[ds]?|closing|timings?|weekend|sunday|where are you|where is glass world|find you)\b/i.test(text)

async function studioReply(){
  const {email,phone,address,hours}=await getBusinessProfile().catch(()=>studio.contact)
  return link([
    'Email: '+email, 'Phone: '+phone,
    address ? 'Address: '+address : 'Please contact the studio for directions.',
    'Studio hours: '+hours
  ].join('\n'),'/contact','Studio details')
}

export async function localReply(question, history = []) {
  if(asksForStudio(question)) return studioReply()
  const {gallery,offers,services} = await getContent().catch(()=>({...defaults(),offers:[]}))
  const q = clean(question)
  const exact = gallery.find(p => q.includes(clean(p.title)))
  const item = services.find(s => exact ? s.id === exact.id : match(s, q))
  const previous = history.slice().reverse().find(m => m.user && services.some(s => match(s, clean(m.text))))
  const context = item || (previous && services.find(s => match(s, clean(previous.text))))
  if (/offer|promo|discount|deal|sale|special/.test(q)) {
    return link(offers.filter(o=>o.active).map(o=>o.title+' — '+o.details).join('\n\n') || 'There are no active offers today.', '/', 'View offers')
  }

  if (/quot|price|pricing|cost|measur|book|estimate|appointment|how much|contact|call|email|phone/.test(q)) {
    const href = '/contact' + (context ? '?service=' + encodeURIComponent(context.id) : '')
    return link('For a quote or measurement visit' + (context ? ' for ' + clean(context.title) : '') +
      ', include your location, approximate dimensions and preferred finish. Send the details through the Contact form for studio follow-up.', href, 'Contact the studio')
  }
  if (exact || /gallery|portfolio|project|example|show me|photos?|images?/.test(q)) {
    const works = gallery.filter(p => !item || item.id === p.id)
    const summary = works.map(p => p.title + ' — ' + p.category + (exact ? '\n' +
      [p.description,p.type,p.thickness,p.application].filter(Boolean).join(' · ') : '')).join('\n')
    return link(summary || 'There are no matching projects on display.', '/gallery', 'Explore gallery')
  }
  if (item || (context && /finish|thick|type|option|colour|color|spec/.test(q))) {
    const example = gallery.find(p => p.id === context.id)
    return link(describe(context) + (example ? ' See “' + example.title + '” in the gallery.' : ''), '/gallery', 'View gallery')
  }
  if (/finish|frost|smok|clear|privacy|tint|opaque|bronze|grey|silver/.test(q)) {
    return link('Preview ' + finishes.join(', ') + ' in the gallery. Clear preserves views, frosted softens outlines and smoked adds a darker tint.\n\n' +
      services.map(s => s.title + ' — ' + s.finish).join('\n'), '/services', 'Compare products')
  }
  if (/product|service|glass|catalog|architect|custom|interior|provide|sell|range/.test(q)) {
    const group = services.find(s => q.includes(clean(s.category)))?.category
    if(!services.length) return link('There are no active products listed today.', '/contact', 'Contact the studio')
    return link(services.filter(s => !group || s.category === group).map(s => s.title + ' — ' + s.summary).join('\n') +
      '\n\nWhich one would you like to explore?', '/services', 'Browse services')
  }
  return {text:'I can help with Glass World products, finishes, current offers, gallery projects and studio hours. What would you like to explore?'}
}

// Send only the question and catalog answer. Contact records and history stay out.
export function createAssistant() {
  return async (question, history) => {
    // Return exact public details without asking the language model to rewrite them.
    if(asksForStudio(question)) return studioReply()
    const {endpoint}=await connect().catch(()=>({}))
    if (endpoint && /^\/[a-z0-9/_-]+$/i.test(endpoint)) {
      const fallback=await localReply(question,history)
      try {
        const response = await fetch(endpoint, {
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({question,catalog:fallback.text}), signal:AbortSignal.timeout(12000)
        })
        if (response.ok) {
          const result = await response.json()
          if (typeof result.text === 'string' && result.text.trim()) return {...fallback,text:result.text}
        }
      } catch { /* Return a labeled catalog response below. */ }
      return {...fallback,text:'Live assistant unavailable. From the studio catalog:\n'+fallback.text}
    }
    return localReply(question, history)
  }
}
