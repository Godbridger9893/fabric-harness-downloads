// Starts an installed Fabric Harness, waits for its window, and checks that it works.
// node smoke.mjs <label> <executable> [arguments...]
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
const [label, exe, ...args] = process.argv.slice(2)
const PORT = '9333'
mkdirSync('results', { recursive: true })
const env = { ...process.env, HARNESS_DEBUG_PORT: PORT }
delete env.ELECTRON_RUN_AS_NODE
const child = spawn(exe, args, { env, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' })
let log = '', ended
for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { log += d; process.stdout.write(d) })
child.on('error', (e) => { ended = `could not start: ${e.message}` })
child.on('exit', (code, signal) => { ended ??= `exited early: code ${code}, signal ${signal}` })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failure
try {
  let page
  for (const end = Date.now() + 120000; !page; await sleep(500)) {
    if (ended) throw new Error(ended)
    if (Date.now() > end) throw new Error('no window within 120 seconds')
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
      page = list.find((t) => t.type === 'page' && !t.url.startsWith('devtools'))
    } catch {}
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('debug connection failed')) })
  let id = 0; const waits = new Map()
  ws.onmessage = (m) => { const d = JSON.parse(m.data); waits.get(d.id)?.(d) }
  const send = (method, params = {}) => new Promise((ok, no) => {
    waits.set(++id, ok); setTimeout(() => no(new Error(`${method} timed out`)), 30000)
    ws.send(JSON.stringify({ id, method, params }))
  })
  const js = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.result?.value
  let text = ''
  for (const end = Date.now() + 90000; text.length < 80; await sleep(500)) {
    if (ended) throw new Error(ended)
    if (Date.now() > end) throw new Error(`the window stayed empty: ${JSON.stringify(text)}`)
    text = (await js('document.body.innerText')) ?? ''
  }
  await sleep(8000)
  if (ended) throw new Error(ended)
  text = await js('document.body.innerText')
  console.log('\n--- window text ---\n' + text)
  const shot = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`results/${label}.png`, Buffer.from(shot.result.data, 'base64'))
  ws.close()
} catch (e) { failure = e.message }
writeFileSync(`results/${label}.log`, log)
ended ??= 'stopping'
if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'])
else try { process.kill(-child.pid, 'SIGTERM') } catch {}
await sleep(3000)
console.log(failure ? `FAILED ${label}: ${failure}` : `PASSED ${label}`)
process.exit(failure ? 1 : 0)
