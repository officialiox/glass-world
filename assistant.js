import {addLead, currentVisitor, getChat, saveChat} from './services/dataStore.js'
import {createAssistant, welcome, suggestions} from './services/aiAssistant.js'
import {studio} from './data.js'

const reply = createAssistant()
const voiceConfig = {
  rate: 0.96,
  pitch: 0.95,
  preferred: ['Daniel', 'Ryan', 'Sonia', 'Samantha', 'Google UK English Male', 'Microsoft David', 'Karen'],
  greeting: 'Welcome to Glass World. How may I help you today?'
}

function mountVoice(dialog) {
  const synth = window.speechSynthesis
  const supported = !!(window.Audio || (synth && window.SpeechSynthesisUtterance))
  const audio = window.Audio ? new Audio() : null
  let request = null, source = null
  let enabled = supported, current = null, speaking = false, thinking = false
  let lastText = voiceConfig.greeting
  const toggle = document.createElement('button')
  toggle.type = 'button'
  toggle.id = 'voice'
  toggle.hidden = !supported
  dialog.querySelector('#close').before(toggle)

  function icon(button, sound, label) {
    button.title = label
    button.setAttribute('aria-label', label)
    const path = sound ? 'M16 8q4 4 0 8M19 5q7 7 0 14' : 'M16 9l6 6m0-6-6 6'
    button.innerHTML = `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h4l6-5v16l-6-5H3Z"/><path d="${path}"/></svg>`
  }
  function update(reply = false) {
    dialog.dispatchEvent(new CustomEvent('concierge-state', {detail:{speaking, thinking, reply}}))
  }
  function stop() {
    request?.abort()
    request = null
    if (audio && source) {
      audio.onplay = audio.onpause = audio.onended = null
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
    if (source) URL.revokeObjectURL(source)
    source = null
    const pending = current
    current = null
    speaking = false
    if (pending) synth.cancel()
    update()
  }
  async function speak(text, reply = true) {
    if (!text || (reply && !dialog.open)) return
    lastText = text
    if (!enabled) return
    stop()
    const job = new AbortController()
    request = job
    const timeout = setTimeout(() => job.abort(), 16000)
    try {
      const response = await fetch('/api/tts', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify(reply ? {text} : {welcome:true}),
        signal:job.signal
      })
      if (!response.ok || !response.headers.get('content-type')?.startsWith('audio/')) throw Error()
      const blob = await response.blob()
      if (request !== job || !audio) throw Error()
      source = URL.createObjectURL(blob)
      audio.src = source
      audio.onplay = () => {
        if (request !== job) return
        speaking = true
        update(reply)
      }
      audio.onpause = audio.onended = () => {
        if (request !== job || !audio.paused) return
        speaking = false
        update()
      }
      await audio.play()
      return
    } catch {
      if (request !== job) return
      stop()
    } finally {
      clearTimeout(timeout)
    }
    if (!synth || !window.SpeechSynthesisUtterance) return
    try {
      const line = new SpeechSynthesisUtterance(text)
      const english = synth.getVoices().filter(v => /^en(-|_|$)/i.test(v.lang))
      const selected = voiceConfig.preferred.map(name => english.find(v => v.name.includes(name))).find(Boolean)
        || english.find(v => v.default) || english[0]
      if (selected) line.voice = selected
      line.lang = selected?.lang || 'en-GB'
      line.rate = voiceConfig.rate
      line.pitch = voiceConfig.pitch
      current = line
      line.onstart = () => {
        if (current !== line) return
        speaking = true
        update(reply)
      }
      line.onend = line.onerror = () => {
        if (current !== line) return
        current = null
        speaking = false
        update()
      }
      synth.speak(line)
    } catch {
      current = null
      speaking = false
      update()
    }
  }
  function setEnabled(value) {
    enabled = value
    try { sessionStorage.setItem('gw.concierge.muted', enabled ? '0' : '1') } catch {}
    icon(toggle, enabled, enabled ? 'Mute voice' : 'Unmute voice')
    if (!enabled) stop()
  }
  const greetedKey = 'gw.concierge.welcomed'
  let welcomed = false, muted = false
  try {
    welcomed = sessionStorage.getItem(greetedKey) === '1'
    muted = sessionStorage.getItem('gw.concierge.muted') === '1'
  } catch {}
  setEnabled(supported && !muted)

  // Prime the same media element synchronously inside the visitor gesture.
  let unlocked = false
  function unlock() {
    if (!audio || !enabled || unlocked || request || speaking) return
    unlocked = true
    audio.src = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACAgA=='
    audio.play().catch(() => { unlocked = false })
  }
  function welcomeOnce() {
    unlock()
    if (welcomed || !enabled || thinking || request) return
    welcomed = true
    try { sessionStorage.setItem(greetedKey,'1') } catch {}
    dialog.dispatchEvent(new Event('concierge-greet'))
    speak(voiceConfig.greeting, false)
  }
  window.addEventListener('click', event => {
    if (/^\/home\/?$/.test(location.pathname) && !dialog.open && !event.composedPath().some(el=>el.id==='dismiss')) welcomeOnce()
  }, true)
  window.addEventListener('concierge-entry', welcomeOnce)
  dialog.addEventListener('assistant-open', welcomeOnce)
  toggle.onclick = () => {
    setEnabled(!enabled)
    if (enabled && !thinking) speak(lastText, lastText !== voiceConfig.greeting)
  }
  dialog.addEventListener('click', unlock, true)
  dialog.addEventListener('submit', unlock, true)
  dialog.addEventListener('close', stop)
  window.addEventListener('pagehide', stop)
  return {
    wait(value) {
      thinking = value
      if (value) stop()
      else update()
    },
    speak,
    replay(row, text) {
      if (!supported) return
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'replay'
      icon(button, true, 'Replay reply')
      button.onclick = () => {
        if (!enabled) setEnabled(true)
        speak(text)
      }
      row.append(button)
    }
  }
}
const mark = `<i class="opal" aria-hidden="true" inert>
  <svg viewBox="0 0 64 64" fill="none">
    <path d="M12 61Q12 44 32 44T52 61Z" fill="#26282A"/>
    <path d="M24 46L32 60 40 46" fill="white"/>
    <g fill="#fff8ec" stroke="#cdbcaa"><ellipse cx="23" cy="16" rx="5" ry="14" transform="rotate(-15 23 16)"/><ellipse cx="41" cy="16" rx="5" ry="14" transform="rotate(15 41 16)"/><ellipse cx="32" cy="34" rx="16" ry="15"/></g>
    <g stroke="#946e48" stroke-width="1.4"><circle cx="25" cy="33" r="6"/><circle cx="39" cy="33" r="6"/><path d="M31 33h2"/></g>
    <g fill="#26282a"><circle cx="25" cy="33" r="2"/><circle cx="39" cy="33" r="2"/></g><path d="M29 39h6l-3 3Z" fill="#b77f72"/>
  </svg>
</i>`

// The SVG is reserved for failed loads, never layered over the GLB.
function showFallback(slot) {
  slot.classList.remove('ready')
  slot.classList.add('failed')
  slot.querySelector('model-viewer')?.remove()
}

async function mountRabbit(root, dialog) {
  if (!window.WebGL2RenderingContext) throw new Error('WebGL 2 unavailable')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const slots = [...root.querySelectorAll('.opal')]
  const [trigger, header] = slots
  const hello = root.querySelector('#hello')
  let greeting = hello.hidden ? null : trigger
  const viewers = new Map()

  let thinking = false, speaking = false
  function play(slot, greet = false) {
    const viewer = viewers.get(slot)
    if (!viewer) return
    const active = !reduced.matches && !document.hidden && dialog.open === (slot === header)
    const clip = !active ? 'idle' : greet ? 'greet' : speaking ? 'talk' : thinking ? 'think' : 'idle'
    if (active && viewer.animationName === clip && !viewer.paused) return
    viewer.pause()
    viewer.animationName = clip
    viewer.currentTime = 0
    if (active) viewer.play({repetitions: clip === 'greet' ? 1 : Infinity})
  }

  function refresh() {
    for (const slot of slots) play(slot, greeting === slot)
  }
  dialog.addEventListener('concierge-state', ({detail}) => {
    speaking = detail.speaking
    thinking = detail.thinking
    if (thinking || detail.reply) greeting = null
    refresh()
  })
  dialog.addEventListener('assistant-open', () => {
    greeting = speaking ? null : header
    refresh()
  })
  dialog.addEventListener('concierge-greet', () => {
    greeting = dialog.open ? header : trigger
    refresh()
  })
  dialog.addEventListener('close', () => {
    greeting = null
    refresh()
  })
  root.querySelector('#dismiss').addEventListener('click', () => {
    greeting = null
    play(trigger)
  })
  reduced.addEventListener('change', () => {
    greeting = null
    refresh()
  })
  document.addEventListener('visibilitychange', refresh)

  if (!customElements.get('model-viewer')) {
    await import('https://cdn.jsdelivr.net/npm/@google/model-viewer@4.1.0/dist/model-viewer.min.js')
  }
  for (const slot of slots) {
    const viewer = document.createElement('model-viewer')
    viewer.setAttribute('interaction-prompt', 'none')
    // The GLB is 8.8 m tall with its origin between the shoes.
    const portrait = slot === header
    const radius = portrait ? '7.7m' : '21.5m'
    if (portrait) viewer.setAttribute('min-camera-orbit', 'auto auto 7m')
    const orbit = (x = 0, y = 0) => `${-10*x}deg ${89-(portrait ? 6 : 2)*y}deg ${radius}`
    viewer.setAttribute('camera-target', portrait ? '0m 6.22m 0m' : '0m 4.4m 0m')
    viewer.setAttribute('field-of-view', portrait ? '24deg' : '25deg')
    viewer.setAttribute('camera-orbit', orbit())
    viewer.setAttribute('reveal', 'auto')
    viewer.setAttribute('environment-image', 'neutral')
    viewer.setAttribute('loading', 'eager')
    viewer.setAttribute('animation-crossfade-duration', '120')
    viewer.setAttribute('alt', '')
    viewer.addEventListener('load', () => {
      viewers.set(slot, viewer)
      slot.classList.add('ready')
      play(slot, greeting === slot)
    })
    viewer.addEventListener('finished', () => {
      if (greeting === slot) {
        greeting = null
        play(slot)
      }
    })
    viewer.addEventListener('error', () => {
      viewers.delete(slot)
      showFallback(slot)
    })
    const area = slot.parentElement
    const rest = () => { viewer.cameraOrbit = orbit() }
    area.addEventListener('pointermove', event => {
      if (reduced.matches || event.pointerType === 'touch') return
      const rect = area.getBoundingClientRect()
      const x = (event.clientX - rect.left) / rect.width - .5
      const y = (event.clientY - rect.top) / rect.height - .5
      viewer.cameraOrbit = orbit(x, y)
    })
    area.addEventListener('pointerleave', rest)
    reduced.addEventListener('change', rest)
    viewer.src = '/assets/rabbit-concierge.glb'
    slot.append(viewer)
  }
}

export function mountAssistant() {
  const host = document.createElement('div')
  host.dataset.conciergeHost = ''
  const root = host.attachShadow({mode:'open'})
  const $ = selector => root.querySelector(selector)
  root.innerHTML = '<link rel="stylesheet" href="/assistant.css">' +
    '<div id="dock" hidden><div id="hello" hidden><button id="invite">Welcome to Glass World<span>How can I help?</span></button><button id="dismiss" aria-label="Dismiss greeting">×</button></div>' +
    '<button id="launch" aria-label="Open Glass World assistant" aria-haspopup="dialog">' + mark + '</button></div>' +
    '<dialog aria-labelledby="heading"><header>' + mark + '<div><b id="heading"></b><span>Studio assistant</span></div><button id="close" aria-label="Close assistant">×</button></header>' +
    '<form id="gate" novalidate><h2>Welcome</h2><p>Enter your details to start a conversation about your project.</p>' +
    '<label for="phone">Phone number</label><input id="phone" type="tel" autocomplete="tel" maxlength="24" required aria-describedby="phoneError" placeholder="+91 98765 43210"><div id="phoneError" role="alert"></div>' +
    '<label for="email">Email address</label><input id="email" type="email" autocomplete="email" maxlength="254" required aria-describedby="emailError" placeholder="you@example.com"><div id="emailError" role="alert"></div>' +
    '<button class="primary">Start chat <span>→</span></button><small>Your details go to the studio. Questions may be processed by Google Gemini. Please keep personal details out of chat.</small></form>' +
    '<section id="chat" hidden><div id="log" role="log" aria-label="Conversation" tabindex="0"></div><div id="chips"></div>' +
    '<form id="compose"><input id="message" placeholder="Ask about glass…" aria-label="Chat message" maxlength="1000" autocomplete="off"><button aria-label="Send message" disabled>↑</button></form></section></dialog>'

  const dock = $('#dock'), dialog = $('dialog'), gate = $('#gate'), log = $('#log'), input = $('#message')
  const visitor = currentVisitor()
  let lead = visitor, messages = [], busy = false
  $('#heading').textContent = studio.name
  // Dismiss only for this page, independently of saved visitor details.
  $('#hello').hidden = false
  $('link').onload = () => { dock.hidden = false; position() }
  document.body.append(host)
  mountRabbit(root, dialog).catch(() => root.querySelectorAll('.opal').forEach(showFallback))
  const voice = mountVoice(dialog)

  // Keep the original offer carousel and footer links accessible.
  function position() {
    const edge = document.querySelector('main > aside, body > footer')
    const overlap = edge ? innerHeight - edge.getBoundingClientRect().top : 0
    dock.style.bottom = Math.max(16, overlap + 12) + 'px'
  }
  window.addEventListener('scroll',position,{passive:true})
  window.addEventListener('resize',position)
  new ResizeObserver(position).observe(document.body)
  new MutationObserver(position).observe(document.querySelector('main'),{childList:true})

  function dismiss() {
    $('#hello').hidden = true

  }
  $('#dismiss').onclick = dismiss
  $('#invite').onclick = $('#launch').onclick = () => {
    dismiss()
    lead = currentVisitor()
    gate.hidden = !!lead
    $('#chat').hidden = !lead
    if (lead) showChat()
    dialog.showModal()
    dialog.dispatchEvent(new Event('assistant-open'))
    ;(lead ? input : $('#phone')).focus()
    log.scrollTop = log.scrollHeight
  }
  $('#close').onclick = () => dialog.close()
  dialog.onclose = () => $('#launch').focus({preventScroll:true})
  dialog.onclick = e => {
    if (e.target !== dialog) return
    const box = dialog.getBoundingClientRect()
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) dialog.close()
  }

  function error(field, text) {
    field.setAttribute('aria-invalid',String(!!text))
    $('#' + field.id + 'Error').textContent = text
  }
  gate.oninput = e => error(e.target,'')
  gate.onsubmit = async e => {
    e.preventDefault()
    const phone = $('#phone'), email = $('#email')
    const number = phone.value.trim(), address = email.value.trim()
    const okPhone = /^\+?[\d ().-]+$/.test(number) && /^\d{7,15}$/.test(number.replace(/\D/g,''))
    const okEmail = email.validity.valid && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(address) && !address.includes('..') && !/^\.|\.@/.test(address)
    error(phone, !number ? 'Enter your phone number.' : okPhone ? '' : 'Use 7–15 digits, with an optional country code.')
    error(email, !address ? 'Enter your email address.' : okEmail ? '' : 'Enter a valid email, such as you@example.com.')
    if (!okPhone || !okEmail) return (!okPhone ? phone : email).focus()
    const button=gate.querySelector('button')
    if(button.disabled)return
    button.disabled=true
    const label=button.innerHTML
    button.textContent='Connecting…'
    try {
      lead = await addLead({phone:number,email:address})
      gate.reset()
      showChat()
      if(dialog.open)input.focus()
    } catch(err) {
      $('#emailError').textContent=err.message
    } finally {
      button.disabled=false
      button.innerHTML=label
    }
  }

  function render(message) {
    const row = document.createElement('div')
    row.className = message.user ? 'user' : 'answer'
    row.textContent = message.text
    if (typeof message.href === 'string' && /^\/(contact(\?service=[\w-]+)?|gallery|services)?$/.test(message.href)) {
      const link = document.createElement('a')
      link.href = message.href
      link.textContent = message.label + ' ↗'
      row.append(link)
    }
    if (!message.user) voice.replay(row, message.text)
    log.append(row)
    log.scrollTop = log.scrollHeight
  }
  function showChat() {
    gate.hidden = true
    $('#chat').hidden = false
    log.replaceChildren()
    messages = getChat(lead.id)
    if (!messages.length) {
      const first = welcome(lead.first || '')
      messages.push(first)
      saveChat(lead.id, messages)
    }
    messages.forEach(render)
  }
  function update() {
    $('#compose button').disabled = busy || !input.value.trim()
    for (const chip of $('#chips').children) chip.disabled = busy
  }
  async function send(value) {
    const question = value.trim()
    if (!lead || !question || busy || gate.hidden === false) return
    busy = true
    voice.wait(true)
    input.placeholder='Thinking…'
    input.value = ''
    update()
    const id = lead.id
    const message = {user:true, text:question}
    messages.push(message)
    render(message)
    saveChat(id, messages)
    try {
      const answer = await reply(question, messages.slice(0,-1))
      if (lead?.id !== id) return
      messages.push(answer)
      render(answer)
      voice.speak(answer.text)
      saveChat(id, messages)
    } catch(err) {
      render({text:err.message || 'Please try again in a moment.'})
    } finally {
      input.placeholder='Ask about glass…'
      busy = false
      voice.wait(false)
      update()
    }
  }
  for (const text of suggestions) {
    const chip = document.createElement('button')
    chip.textContent = text
    chip.onclick = () => send(text)
    $('#chips').append(chip)
  }
  input.oninput = update
  $('#compose').onsubmit = e => {e.preventDefault(); send(input.value); input.focus()}
}
