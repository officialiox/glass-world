import { readFile } from 'node:fs/promises'

const cache = new Map()
const pending = new Map()
const clients = new Map()
let windowEnd = 0, requests = 0

function allow(req) {
  if (Date.now() >= windowEnd) {
    clients.clear()
    windowEnd = Date.now() + 60000
    requests = 0
  }
  const ip = req.socket?.remoteAddress
  const id = process.env.VERCEL ? req.headers['x-real-ip'] || ip : ip
  const count = clients.get(id) || 0
  if (count >= 12 || requests >= 60 || pending.size >= 4) return false
  clients.set(id, count + 1)
  requests++
  return true
}

async function generate(text) {
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: {'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY},
    signal: AbortSignal.timeout(14000),
    body: JSON.stringify({
      model: 'gemini-3.8-flash-tts', store: false,
      input: [{type:'user_input',content:[{type:'text',text,annotations:[{
        type:'speech_metadata',
        style:'Warm, composed English studio concierge. Speak conversationally with a gentle smile, unhurried phrasing and natural pauses.'
      }]}]}],
      response_format: {type:'audio'},
      generation_config: {speech_config:[{voice:'Sulafat'}]}
    })
  })
  if (!response.ok) throw Error('Voice unavailable')
  const result = await response.json()
  const audio = result.steps?.filter(s=>s.type==='model_output')
    .flatMap(s=>s.content || []).find(c=>c.type==='audio')
  if (!audio?.data || audio.data.length > 5500000) throw Error('Invalid audio')
  const bytes = Buffer.from(audio.data,'base64')
  if (bytes.toString('ascii',0,4)!=='RIFF') throw Error('Expected WAV')
  return bytes
}

export async function tts(req,res) {
  res.setHeader('Cache-Control','private, no-store')
  const end = status => res.writeHead(status).end()
  if (req.method !== 'POST') return end(405)
  const h = req.headers
  try {
    if (new URL(h.origin).host !== h.host || (h['sec-fetch-site'] && h['sec-fetch-site'] !== 'same-origin')) return end(403)
  } catch { return end(403) }
  if (h['content-type']?.split(';')[0] !== 'application/json') return end(415)
  if (+h['content-length'] > 6000) return end(413)
  let text, welcome
  try {
    let body = req.body
    if (body == null) {
      const chunks = []
      let size = 0
      for await (const part of req) {
        if ((size += part.length) > 6000) return end(413)
        chunks.push(part)
      }
      body = Buffer.concat(chunks)
    }
    if (typeof body === 'string' || Buffer.isBuffer(body)) body = JSON.parse(String(body))
    welcome = body.welcome === true
    text = welcome ? 'Welcome to Glass World. How may I help you today?' : body.text.trim()
    if (!text || text.length > 1200) return end(400)
  } catch { return end(400) }
  if (welcome) {
    try {
      const mp3 = await readFile(new URL('./assets/rabbit-greeting.mp3',import.meta.url))
      if (mp3.length && mp3.length < 4000000) return res.writeHead(200,{'Content-Type':'audio/mpeg'}).end(mp3)
    } catch { /* Optional recording */ }
  }
  if (!process.env.GEMINI_API_KEY) return end(204)
  try {
    const hit = cache.get(text)
    let bytes = hit?.until > Date.now() ? hit.bytes : null
    if (!bytes) {
      if (!pending.has(text)) {
        if (!allow(req)) return end(204)
        pending.set(text, generate(text).then(bytes => {
          if (cache.size >= 12) cache.delete(cache.keys().next().value)
          cache.set(text,{bytes,until:Date.now()+(welcome ? 86400000 : 600000)})
          return bytes
        }).finally(()=>pending.delete(text)))
      }
      bytes = await pending.get(text)
    }
    return res.writeHead(200,{'Content-Type':'audio/wav'}).end(bytes)
  } catch { return end(204) }
}
