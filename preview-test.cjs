const fs = require('fs'),
  path = require('path'),
  tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'dashboard-')),
  file = path.join(tmp, 'test.html')
const fixture = "window.onerror=m=>document.title='FAIL '+m"
const test = `
function check(ok,name){if(!ok)throw Error(name)}
check(!shared&&matches().length===8,'catalog')
$('trySwap').click()
check($('give').value==='99'&&$('amount').value==='500','sample')
$('proposal').requestSubmit()
$('confirm').click()
check(data.offers.length===1&&view==='Offers','submit')
home()
detail(0)
checkout(0,false)
$('checkout').requestSubmit()
check(sold(0)&&!matches().some(x=>x.id===0),'checkout')
document.title='PASS preview '+innerWidth
`
const html = fs
  .readFileSync('index.html', 'utf8')
  .replace('<!-- runtime -->', () => '<script>' + fixture + '</script>')
  .replace(
    /<script src="([^"]+)"><\/script>/g,
    (_, src) => '<script>' + fs.readFileSync(src, 'utf8') + '</script>',
  )
  .replace(
    /<link rel="stylesheet" href="web\/styles.css"\s*\/?>/,
    () => '<style>' + fs.readFileSync('web/styles.css', 'utf8') + '</style>',
  )
fs.writeFileSync(
  file,
  html.replace('</body>', () => '<script>' + test + '</script></body>'),
)
for (const width of [500, 1280]) {
  let p = require('child_process').spawnSync(
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--window-size=' + width + ',900',
      '--user-data-dir=' + path.join(tmp, 'profile' + width),
      '--virtual-time-budget=1500',
      '--dump-dom',
      require('url').pathToFileURL(file).href,
    ],
    { timeout: 12000, encoding: 'utf8', windowsHide: true },
  )
  const title = p.stdout?.match(/<title>(.*?)<[/]title>/)?.[1]
  console.log(title || p.error)
  if (!title?.startsWith('PASS preview')) process.exitCode = 1
}
