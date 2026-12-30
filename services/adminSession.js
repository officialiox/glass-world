import {connect, checked} from './supabaseClient.js'

// The UI gate is for navigation. Postgres and Storage RLS enforce all access.
export async function signedIn() {
  const {client} = await connect()
  const {session} = checked(await client.auth.getSession())
  if (!session) return false
  const row = checked(await client.from('admin_users').select('user_id')
    .eq('user_id', session.user.id).maybeSingle())
  return !!row
}

export async function signIn(email, password) {
  const {client} = await connect()
  const {error} = await client.auth.signInWithPassword({email:email.trim(), password})
  if (error) throw Error(error.status===400 ? 'Check your email and password.' : 'Sign-in unavailable. Check your connection and project settings.')
  if (await signedIn()) return true
  await signOut()
  return false
}

export async function signOut() {
  const {client} = await connect()
  checked(await client.auth.signOut({scope:'local'}))
}

export async function onAuthStateChange(callback) {
  const {client} = await connect()
  const {data} = client.auth.onAuthStateChange((event, session) => {
    // Run callbacks after the Auth client has released its session lock.
    setTimeout(() => callback(event,session),0)
  })
  return () => data.subscription.unsubscribe()
}
