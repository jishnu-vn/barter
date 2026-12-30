import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
const url = 'http://127.0.0.1:4180/'
for (let i = 0; i < 20; i++) {
  try {
    const page = await fetch(url, { signal: AbortSignal.timeout(1000) })
    if (page.ok && (await page.text()).includes('window.barterServer=true')) {
      spawn('explorer.exe', [url], { windowsHide: true }).on('error', () =>
        console.log('Open ' + url),
      )
      break
    }
  } catch {}
  await delay(350)
  if (i === 19) console.log('Could not reach Barter. Check the server output above.')
}
