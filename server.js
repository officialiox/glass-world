import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {routes} from './data.js'
import {answer} from './gemini.js'
import {loadEnvFile} from 'node:process'
import {watchFile} from 'node:fs'
import {parseEnv} from 'node:util'
const envPath=new URL('./.env',import.meta.url)
const externallyManaged=!!process.env.GEMINI_API_KEY
try { loadEnvFile(new URL('./.env',import.meta.url)) }
catch (err) { if(err.code!=='ENOENT')throw err }

function isPublicKey(key) {
  if(/^sb_publishable_[\w-]+$/.test(key))return true
  if(!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(key))return false
  try { return JSON.parse(Buffer.from(key.split('.')[1],'base64url')).role==='anon' }
  catch { return false }
}
const {SUPABASE_URL='',SUPABASE_ANON_KEY='',AI_API_ENDPOINT=''}=process.env
const config={
  url:/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(SUPABASE_URL)?SUPABASE_URL.replace(/\/$/,''):'',
  key:isPublicKey(SUPABASE_ANON_KEY)?SUPABASE_ANON_KEY:'',
  endpoint:process.env.GEMINI_API_KEY?'/api/assistant':(/^\/[a-z0-9][a-z0-9/_-]*$/i.test(AI_API_ENDPOINT)?AI_API_ENDPOINT:'')
}

// A local setup:ai run takes effect on the next page load. Hosting
// environment variables always take precedence over the local file.
if(!externallyManaged)watchFile(envPath,{interval:1000,persistent:false},async()=>{
  let value=''
  try {value=parseEnv(await readFile(envPath,'utf8')).GEMINI_API_KEY || ''} catch {}
  process.env.GEMINI_API_KEY=value
  config.endpoint=value?'/api/assistant':''
})

const types = {html:'text/html',js:'text/javascript',css:'text/css',jpg:'image/jpeg',webp:'image/webp',glb:'model/gltf-binary'}
import { tts } from './tts.js'
import { pathToFileURL } from 'node:url'

export default async function handler(req,res){
  const path=req.url.split('?')[0].replace(/\/$/,'') || '/'
  if(path==='/api/tts')return tts(req,res)
  if(path==='/api/assistant')return answer(req,res)
  if(path==='/config.json'){
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'})
    return res.end(JSON.stringify(config))
  }
  const file=path==='/admin' ? '/admin.html' : path==='/' || Object.hasOwn(routes,path) ? '/index.html' : path
  try {
    // Public media only. Keep Blender sources, dotfiles and traversal paths private.
    const asset = /^\/assets\/(?:[\w-]+\/)*[\w-]+\.(?:jpg|webp|glb)$/.test(file)
    if(!asset && !/^\/(index\.html|admin\.(html|js|css)|style\.css|app\.js|viewer\.js|data\.js|services\/(aiAssistant|dataStore|adminSession|supabaseClient)\.js|assistant\.(js|css))$/.test(file)) throw Error()
    const bytes=await readFile(new URL('.'+file,import.meta.url))
    res.writeHead(200,{'Content-Type':types[file.split('.').pop()],'Cache-Control':'no-cache'})
    res.end(bytes)
  } catch {res.writeHead(404).end()}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createServer(handler).listen(Number(process.env.PORT||4173),process.env.HOST || '0.0.0.0')
}
