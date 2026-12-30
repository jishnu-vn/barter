const fs = require('fs'),
  path = require('path'),
  tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'dashboard-')),
  file = path.join(tmp, 'test.html')
const fixture = `window.onerror=m=>document.title='FAIL '+m;window.barterServer=true;
window.fetch=async(url,opts)=>({ok:true,json:async()=>url==='/alerts'?{count:0,rows:[]}:{profile:{username:'Ravi',city:'Trichy'},items:sample.map(x=>({...x,wanted:x.id===3?'Electronics':'Sports',owner:x.id===3?'Ravi':'Meera'})),mutual:[{id:0,give:3,method:'Pickup'}],hidden:[2],reports:[],saved:[1],searches:[],reviews:[],offers:[{id:0,key:1,kind:'bid',amount:800,buyer:'Ravi',seller:'Meera',author:'Meera',status:'Pending',revision:1,method:'Pickup'}]}});`
const test = `
function check(ok,name){if(!ok)throw Error(name)}
setTimeout(()=>{
 check(matches().length===7,'feed')
 detail(0);$('reportItem').click();check($('reportForm'),'form');modal.close()
 for(const theme of ['light','dark']){
  localStorage.setItem('barter-theme',theme);applyTheme()
  page('Dashboard')
  reviewMatch(0,3,'Pickup');check($('give').value==='3'&&$('handover').value==='Pickup','match');modal.close()
  check(document.querySelectorAll('.dashStats button').length===4,'stats')
  check(document.querySelector('.taskRow').innerText.includes('Respond'),'tasks')
  check(suggestions().every(v=>![0,1,2,3].includes(v.x.id)),'picks')
  check(document.body.scrollWidth<=innerWidth,'overflow')
  dashboardLink('Your turn');check($('deal-1'),'deal')
  const deal=data.offers[0]
  const original={...deal}
  Object.assign(deal,{kind:'swap',give:3,method:'Shipping',parcels:[],status:'Accepted',revisions:[{author:'Meera',revision:1,amount:0},{author:'Ravi',revision:2,amount:20,payer:'Meera'}]})
  page('Offers')
  check(document.querySelectorAll('.parcels>div').length===2,'two parcels')
  check(document.querySelector('.termsHistory'),'terms')
  shipParcel(1)
  const sf=$('shipForm')
  sf.elements.tracking.value='DEMO-123'
  check(sf.elements.tracking.checkValidity(),'tracking reference')
  modal.close()
  deal.status='Disputed'
  deal.issues=[{id:7,reason:'Other',details:'<i>problem</i>',openedBy:'Ravi'}]
  render()
  check(document.querySelector('.paused')&&!document.querySelector('.paused i'),'issue text')
  check(!document.querySelector('.parcels button'),'paused shipping')
  data.offers[0]=original
  home()
 }
 document.title='PASS dashboard '+innerWidth
},100)`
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
  if (!title?.startsWith('PASS dashboard')) process.exitCode = 1
}
