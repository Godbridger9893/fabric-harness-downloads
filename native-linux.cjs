// Run inside the installed app (ELECTRON_RUN_AS_NODE=1): opens a real terminal and saves,
// reads and deletes one test entry in the password store.
const { createRequire } = require('node:module')
const load = createRequire(process.argv[2] + '/package.json')
const { Entry } = load('@napi-rs/keyring')
const entry = new Entry('Fabric Harness installer test', 'test')
entry.setPassword('works')
if (entry.getPassword() !== 'works') throw new Error('password store did not return the value')
entry.deletePassword()
console.log('password store: ok')
const pty = load('node-pty').spawn('/bin/sh', ['-c', 'echo terminal-$((40+2)); exit 7'], { cols: 80, rows: 24 })
let out = ''
pty.onData((d) => (out += d))
pty.onExit(({ exitCode }) => {
  const ok = out.includes('terminal-42') && exitCode === 7
  console.log(ok ? 'terminal: ok' : `terminal failed: ${exitCode} ${JSON.stringify(out)}`)
  process.exit(ok ? 0 : 1)
})
setTimeout(() => { console.log('terminal timed out'); process.exit(1) }, 20000)
