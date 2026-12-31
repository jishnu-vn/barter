import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs'

mkdirSync('public/web', { recursive: true })
for (const asset of [
  'catalog',
  'dashboard',
  'discovery',
  'fulfillment',
  'listings',
  'messages',
  'offers',
  'theme',
])
  copyFileSync('web/' + asset + '.js', 'public/web/' + asset + '.js')
copyFileSync('web/styles.css', 'public/web/styles.css')
copyFileSync('demo.js', 'public/demo.js')
const html = readFileSync('index.html', 'utf8')
writeFileSync(
  'public/index.html',
  html.replace('<!-- runtime -->', '<script>window.barterBetaAvailable=true</script>'),
)
writeFileSync(
  'public/live.html',
  html
    .replace('<!-- runtime -->', '<script>window.barterServer=true;window.hostedBeta=true</script>')
    .replace('Barter &middot; Marketplace', 'Barter | Shared beta'),
)
