// Footer language dropdown + back-to-top — Footer.astro
;(function () {
  const btn = document.getElementById('footer-lang-btn')
  const dropdown = document.getElementById('footer-lang-dropdown')
  const chevron = document.getElementById('footer-lang-chevron')
  const scrollTopBtn = document.getElementById('footer-scroll-top')

  const closeDropdown = (restoreFocus = false) => {
    if (dropdown) dropdown.style.display = 'none'
    if (chevron) chevron.style.transform = 'rotate(0deg)'
    if (btn) {
      btn.setAttribute('aria-expanded', 'false')
      btn.removeAttribute('data-open')
      if (restoreFocus) btn.focus()
    }
  }

  scrollTopBtn?.addEventListener('click', () => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' })
  })

  btn?.addEventListener('click', () => {
    const isOpen = dropdown?.style.display === 'block'
    if (dropdown) dropdown.style.display = isOpen ? 'none' : 'block'
    if (chevron) chevron.style.transform = isOpen ? 'rotate(0deg)' : 'rotate(180deg)'
    if (btn) {
      btn.setAttribute('aria-expanded', String(!isOpen))
      if (isOpen) {
        closeDropdown()
      } else {
        btn.setAttribute('data-open', 'true')
      }
    }
  })

  document.addEventListener('click', (e) => {
    if (!btn?.contains(e.target) && !dropdown?.contains(e.target)) {
      closeDropdown()
    }
  })

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && dropdown?.style.display === 'block') {
      event.preventDefault()
      closeDropdown(true)
    }
  })
})()
