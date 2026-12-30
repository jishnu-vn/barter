const systemTheme = matchMedia('(prefers-color-scheme: dark)')
function applyTheme() {
  const pref = localStorage.getItem('barter-theme') || 'system'
  document.documentElement.dataset.theme =
    pref === 'system' ? (systemTheme.matches ? 'dark' : 'light') : pref
  document.querySelectorAll('.themeChoice').forEach((el) => (el.value = pref))
}
function themeSelect() {
  return '<select aria-label="Appearance" title="Appearance" class="themeChoice"><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select>'
}
document.addEventListener('change', (e) => {
  if (e.target.matches('.themeChoice')) {
    localStorage.setItem('barter-theme', e.target.value)
    applyTheme()
  }
})
systemTheme.addEventListener('change', applyTheme)
window.addEventListener('storage', (e) => {
  if (e.key === 'barter-theme') applyTheme()
})
applyTheme()
