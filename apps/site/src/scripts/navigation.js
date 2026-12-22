const $ = selector => document.querySelector(selector)
const menu = $('#menu')
const sections = $('#sections')
function closeMenu() {
  if (menu.getAttribute('aria-expanded') !== 'true') return
  if (sections.contains(document.activeElement)) menu.focus()
  menu.setAttribute('aria-expanded', 'false')
}
menu.onclick = () => menu.setAttribute('aria-expanded', menu.getAttribute('aria-expanded') !== 'true')
for (const event of ['pointerdown', 'focusin']) {
  document.addEventListener(event, e => {
    if (!menu.contains(e.target) && !sections.contains(e.target)) closeMenu()
  })
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeMenu()
})
matchMedia('(max-width: 850px)').addEventListener('change', closeMenu)
sections.addEventListener('click',closeMenu)
const theme = $('#theme')
function updateTheme() {
  theme.setAttribute('aria-label', document.documentElement.classList.contains('dark') ? 'Switch to light mode' : 'Switch to dark mode')
}
theme.onclick = () => {
  const dark = document.documentElement.classList.toggle('dark')
  try { localStorage.setItem('site-theme', dark ? 'dark' : 'light') } catch {}
  updateTheme()
}
updateTheme()
$('#footer-home').onclick = () => {
  $('.brand').focus({preventScroll:true})
  window.scrollTo({top:0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'})
}
