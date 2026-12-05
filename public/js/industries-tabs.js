// Accessible capability tabs for the English and Spanish home pages.
;(function () {
  const section = document.querySelector('#industries')
  if (!section || section.dataset.tabsInitialized === 'true') return

  const isES = document.documentElement.lang === 'es'
  const tabs = Array.from(section.querySelectorAll('[data-tab]'))
  const panels = Array.from(section.querySelectorAll('[data-panel]'))
  const dotsContainer = section.querySelector('[data-tab-dots]')
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  if (!tabs.length || tabs.length !== panels.length) return
  section.dataset.tabsInitialized = 'true'

  let current = 0
  let autoplay = null
  let transitionTimer = null
  let animationFrame = null
  let pointerPaused = false
  let focusPaused = false

  const panelContainer = panels[0].parentElement
  if (panelContainer) {
    panelContainer.style.position = 'relative'
    panelContainer.style.overflow = 'hidden'
  }

  panels.forEach((panel, index) => {
    const active = index === 0
    panel.style.position = active ? 'relative' : 'absolute'
    panel.style.inset = '0 auto auto 0'
    panel.style.width = '100%'
    panel.style.opacity = active ? '1' : '0'
    panel.style.transform = active ? 'translateX(0)' : 'translateX(100%)'
    panel.style.pointerEvents = active ? 'auto' : 'none'
    panel.style.transition = 'none'
    panel.setAttribute('aria-hidden', String(!active))
    panel.inert = !active
  })

  const dots = []
  if (dotsContainer) {
    if (!dotsContainer.querySelector('button')) {
      tabs.forEach((tab, index) => {
        const dot = document.createElement('button')
        const label = (tab.textContent || '').trim()
        dot.type = 'button'
        dot.setAttribute('aria-label', isES ? 'Mostrar ' + label : 'Show ' + label)
        dot.setAttribute('aria-controls', panels[index].id)
        dot.style.cssText =
          'display:grid;place-items:center;width:32px;height:32px;min-width:32px;min-height:32px;background:transparent;border:0;cursor:pointer;padding:0;'

        const indicator = document.createElement('span')
        indicator.setAttribute('aria-hidden', 'true')
        indicator.style.cssText =
          'display:block;width:7px;height:7px;border-radius:50%;background:#DADCE0;transition:background 200ms ease,transform 200ms ease;'
        dot.appendChild(indicator)
        dotsContainer.appendChild(dot)
      })
    }

    dots.push(...dotsContainer.querySelectorAll('button'))
  }

  function updateState(next) {
    tabs.forEach((tab, index) => {
      const active = index === next
      tab.setAttribute('aria-selected', String(active))
      tab.tabIndex = active ? 0 : -1
      tab.style.borderBottomColor = active
        ? tab.dataset.color || '#1557B0'
        : 'transparent'
      tab.style.color = active ? '#1557B0' : '#5F6368'
      tab.style.fontWeight = active ? '600' : '500'

      panels[index].setAttribute('aria-hidden', String(!active))
      panels[index].inert = !active
    })

    dots.forEach((dot, index) => {
      const active = index === next
      const indicator = dot.firstElementChild
      if (indicator instanceof HTMLElement) {
        indicator.style.background = active ? '#1557B0' : '#DADCE0'
        indicator.style.transform = active ? 'scale(1.35)' : 'scale(1)'
      }
      if (active) dot.setAttribute('aria-current', 'true')
      else dot.removeAttribute('aria-current')
    })
  }

  function normalizePanels(activeIndex) {
    panels.forEach((panel, index) => {
      const active = index === activeIndex
      panel.style.transition = 'none'
      panel.style.position = active ? 'relative' : 'absolute'
      panel.style.transform = active ? 'translateX(0)' : 'translateX(100%)'
      panel.style.opacity = active ? '1' : '0'
      panel.style.pointerEvents = active ? 'auto' : 'none'
      panel.setAttribute('aria-hidden', String(!active))
      panel.inert = !active
    })
  }

  function goTo(next, direction) {
    if (next < 0 || next >= tabs.length || next === current) return

    if (transitionTimer !== null) window.clearTimeout(transitionTimer)
    if (animationFrame !== null) window.cancelAnimationFrame(animationFrame)
    normalizePanels(current)

    const previousIndex = current
    const previous = panels[previousIndex]
    const target = panels[next]
    const motionIsReduced = reduceMotion.matches
    const slideDirection = direction || (next > current ? 'left' : 'right')

    current = next
    updateState(next)

    if (motionIsReduced) {
      normalizePanels(next)
      return
    }

    target.style.position = 'absolute'
    target.style.transform =
      slideDirection === 'left' ? 'translateX(100%)' : 'translateX(-100%)'
    target.style.opacity = '0'
    target.style.pointerEvents = 'none'
    target.getBoundingClientRect()

    animationFrame = window.requestAnimationFrame(() => {
      const transition = 'opacity 350ms ease, transform 350ms ease'
      target.style.transition = transition
      target.style.transform = 'translateX(0)'
      target.style.opacity = '1'
      target.style.pointerEvents = 'auto'

      previous.style.transition = transition
      previous.style.transform =
        slideDirection === 'left' ? 'translateX(-100%)' : 'translateX(100%)'
      previous.style.opacity = '0'
      previous.style.pointerEvents = 'none'

      transitionTimer = window.setTimeout(() => {
        previous.style.position = 'absolute'
        target.style.position = 'relative'
        transitionTimer = null
        animationFrame = null
      }, 370)
    })
  }

  function updateAutoplay() {
    if (autoplay !== null) {
      window.clearInterval(autoplay)
      autoplay = null
    }
    if (
      reduceMotion.matches ||
      tabs.length < 2 ||
      document.hidden ||
      pointerPaused ||
      focusPaused
    ) return

    autoplay = window.setInterval(() => {
      if (!pointerPaused && !focusPaused && !document.hidden) {
        goTo((current + 1) % tabs.length, 'left')
      }
    }, 7000)
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => {
      goTo(index, index > current ? 'left' : 'right')
      updateAutoplay()
    })
    tab.addEventListener('keydown', (event) => {
      let next
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length
      if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length
      if (event.key === 'Home') next = 0
      if (event.key === 'End') next = tabs.length - 1
      if (next === undefined) return
      event.preventDefault()
      tabs[next].focus()
      goTo(next, next > current ? 'left' : 'right')
      updateAutoplay()
    })
  })

  dots.forEach((dot, index) => {
    dot.addEventListener('click', () => {
      goTo(index, index > current ? 'left' : 'right')
      updateAutoplay()
    })
  })

  section.addEventListener('mouseenter', () => {
    pointerPaused = true
    updateAutoplay()
  })
  section.addEventListener('mouseleave', () => {
    pointerPaused = false
    updateAutoplay()
  })
  section.addEventListener('focusin', () => {
    focusPaused = true
    updateAutoplay()
  })
  section.addEventListener('focusout', (event) => {
    if (!section.contains(event.relatedTarget)) {
      focusPaused = false
      updateAutoplay()
    }
  })
  document.addEventListener('visibilitychange', updateAutoplay)
  reduceMotion.addEventListener('change', () => {
    if (reduceMotion.matches) {
      if (transitionTimer !== null) window.clearTimeout(transitionTimer)
      if (animationFrame !== null) window.cancelAnimationFrame(animationFrame)
      transitionTimer = null
      animationFrame = null
      normalizePanels(current)
    }
    updateAutoplay()
  })

  updateState(0)
  updateAutoplay()
})()
