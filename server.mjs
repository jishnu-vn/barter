import { createMarket } from './market.mjs'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'

export const { db, handler } = createMarket(process.env.BARTER_DB || 'barter-accounts.sqlite')
const port = Number(process.env.PORT || 4173)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  createServer(handler).listen(port, '127.0.0.1', async () => {
    const url = 'http://127.0.0.1:' + port
    console.log('Barter at ' + url)
    if (process.argv.includes('--open')) {
      const { spawn } = await import('node:child_process')
      spawn('explorer.exe', [url], { windowsHide: true }).on('error', () =>
        console.log('Open ' + url + ' in your browser'),
      )
    }
  })
