// Only the public project URL, browser key and optional same-origin proxy path.
let init
export function connect() {
  if (!init) init = initialize().catch(error => { init = null; throw error })
  return init
}

async function initialize() {
  let config
  try {
    const response = await fetch('/config.json', {signal:AbortSignal.timeout(6000)})
    if (!response.ok) throw Error()
    config = await response.json()
  } catch {
    throw Error('Cannot load site configuration. Check the server and retry.')
  }
  if (!config.url || !config.key) {
    throw Error('Supabase is not configured. Check SUPABASE_URL and SUPABASE_ANON_KEY in .env and restart the server.')
  }
  let sdk
  try {
    sdk = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/+esm')
  } catch {
    throw Error('Cannot load the Supabase client. Check your connection and reload.')
  }
  const client = sdk.createClient(config.url, config.key, {
    auth: {detectSessionInUrl:false, persistSession:true, autoRefreshToken:true},
    global: {fetch: (url, opts={}) => fetch(url, {...opts,signal:opts.signal || AbortSignal.timeout(20000)})}
  })
  return {client, endpoint:config.endpoint, url:config.url}
}

export function checked({data,error}) {
  if (!error) return data
  if (error.code === '40001') throw Error('This section changed. Reopen it before saving.')
  if (error.code === '42501') throw Error('Access denied. Check the admin account and database policies.')
  if (error.code === '23514') throw Error('Check your entries and try again.')
  if (error.code === 'PGRST205' || error.code === 'PGRST202') throw Error('Database setup is incomplete. Run supabase/schema.sql.')
  throw Error('The database request failed. Check your connection and Supabase setup, then retry.')
}
