// Mobile navigation menu toggle — Header.astro
;(function () {
  const btn = document.getElementById('mobile-menu-btn')
  const overlay = document.getElementById('mobile-overlay')
  const close = document.getElementById('mobile-close')
  const panel = overlay?.firstElementChild
  const focusableSelector = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
  const dropdowns = Array.from(document.querySelectorAll('details[data-nav-dropdown]'))

  const closeDropdowns = (restoreFocus = false) => {
    dropdowns.forEach((dropdown) => {
      if (!dropdown.open) return
      dropdown.open = false
      dropdown.querySelector('summary')?.setAttribute('aria-expanded', 'false')
    })
    if (restoreFocus && dropdowns.length) {
      dropdowns[0].querySelector('summary')?.focus()
    }
  }

  dropdowns.forEach((dropdown) => {
    const summary = dropdown.querySelector('summary')
    dropdown.addEventListener('toggle', () => {
      summary?.setAttribute('aria-expanded', String(dropdown.open))
      if (dropdown.open) {
        dropdowns.forEach((other) => {
          if (other !== dropdown) other.open = false
        })
      }
    })
    dropdown.querySelectorAll('a[href]').forEach((link) => {
      link.addEventListener('click', () => closeDropdowns())
    })
  })

  document.addEventListener('click', (event) => {
    if (!dropdowns.some((dropdown) => dropdown.contains(event.target))) closeDropdowns()
  })

  const closeFn = (restoreFocus = true) => {
    if (overlay) {
      overlay.style.display = 'none'
      overlay.setAttribute('aria-hidden', 'true')
    }
    document.body.style.overflow = ''
    btn?.setAttribute('aria-expanded', 'false')
    if (restoreFocus) btn?.focus()
  }

  btn?.addEventListener('click', () => {
    if (overlay) {
      overlay.style.display = 'block'
      overlay.setAttribute('aria-hidden', 'false')
    }
    document.body.style.overflow = 'hidden'
    btn.setAttribute('aria-expanded', 'true')
    close?.focus()
  })

  close?.addEventListener('click', closeFn)
  overlay?.addEventListener('click', (event) => {
    if (event.target === overlay) closeFn()
  })

  overlay?.querySelectorAll('a[href]').forEach((link) => {
    link.addEventListener('click', () => closeFn(false))
  })

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      const activeDropdown = dropdowns.find((dropdown) => dropdown.open)
      if (activeDropdown) {
        event.preventDefault()
        const summary = activeDropdown.querySelector('summary')
        activeDropdown.open = false
        summary?.setAttribute('aria-expanded', 'false')
        summary?.focus()
        return
      }
    }

    if (!overlay || overlay.style.display === 'none') return

    if (event.key === 'Escape') {
      event.preventDefault()
      closeFn()
      return
    }

    if (event.key === 'Tab' && panel) {
      const focusable = Array.from(panel.querySelectorAll(focusableSelector))
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
    }
  })

  window.addEventListener('resize', () => {
    if (window.innerWidth >= 1024 && overlay?.style.display !== 'none') closeFn(false)
  })
})()
