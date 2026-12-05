// Accessible capability tabs for the English and Spanish home pages.
;(function () {
  const isES = document.documentElement.lang === 'es'
  const tabs = Array.from(document.querySelectorAll('#industries [data-tab]'))
  const panels = Array.from(document.querySelectorAll('#industries [data-panel]'))
  const dotsContainer = document.querySelector('#industries [data-tab-dots]')
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  if (!tabs.length || !panels.length || tabs.length !== panels.length) return

  let current = 0
  let autoplay
  let paused = false
  const section = tabs[0].closest('section')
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
    panel.inert = !active
  })

  const dots = tabs.map((tab, index) => {
    if (!dotsContainer) return null
    const dot = document.createElement('button')
    const label = tab.textContent?.trim() || ''
    dot.type = 'button'
    dot.setAttribute('aria-label', isES ? `Mostrar ${label}` : `Show ${label}`)
    dot.setAttribute('aria-controls', panels[index].id)
    dot.style.cssText = 'display:grid;place-items:center;width:32px;height:32px;min-width:32px;min-height:32px;background:transparent;border:0;cursor:pointer;padding:0;'
    const indicator = document.createElement('span')
    indicator.setAttribute('aria-hidden', 'true')
    indicator.style.cssText = `display:block;width:7px;height:7px;border-radius:50%;background:${index === 0 ? '#1557B0' : '#DADCE0'};transition:background 200ms ease,transform 200ms ease;`
    dot.appendChild(indicator)
    dot.addEventListener('click', () => goTo(index, index > current ? 'left' : 'right'))
    dotsContainer.appendChild(dot)
    return dot
  })

  function updateState(next) {
    tabs.forEach((tab, index) => {
      const active = index === next
      tab.setAttribute('aria-selected', String(active))
      tab.tabIndex = active ? 0 : -1
      tab.style.borderBottomColor = active ? tab.dataset.color || '#1557B0' : 'transparent'
      tab.style.color = active ? '#1557B0' : '#5F6368'
      tab.style.fontWeight = active ? '600' : '500'
      panels[index].setAttribute('aria-hidden', String(!active))
      panels[index].inert = !active
    })
    dots.forEach((dot, index) => {
      const active = index === next
      const indicator = dot?.firstElementChild
      if (indicator instanceof HTMLElement) {
        indicator.style.background = active ? '#1557B0' : '#DADCE0'
        indicator.style.transform = active ? 'scale(1.35)' : 'scale(1)'
      }
      if (active) dot?.setAttribute('aria-current', 'true')
      else dot?.removeAttribute('aria-current')
    })
  }

  function goTo(next, direction) {
    if (next === current || next < 0 || next >= tabs.length) return
    const previous = panels[current]
    const target = panels[next]
    const motionIsReduced = reduceMotion.matches

    target.style.transition = 'none'
    target.style.position = 'absolute'
    target.style.transform = motionIsReduced ? 'translateX(0)' : direction === 'left' ? 'translateX(100%)' : 'translateX(-100%)'
    target.style.opacity = motionIsReduced ? '1' : '0'
    target.style.pointerEvents = 'auto'
    target.inert = false
    target.setAttribute('aria-hidden', 'false')
    target.getBoundingClientRect()

    if (motionIsReduced) {
      target.style.position = 'relative'
      target.style.transition = 'none'
      previous.style.position = 'absolute'
      previous.style.opacity = '0'
      previous.style.pointerEvents = 'none'
      previous.inert = true
      previous.setAttribute('aria-hidden', 'true')
    } else {
      requestAnimationFrame(() => {
        const transition = 'opacity 350ms ease, transform 350ms ease'
        target.style.transition = transition
        target.style.transform = 'translateX(0)'
        target.style.opacity = '1'
        previous.style.transition = transition
        previous.style.transform = direction === 'left' ? 'translateX(-100%)' : 'translateX(100%)'
        previous.style.opacity = '0'
        previous.style.pointerEvents = 'none'
        previous.inert = true
        previous.setAttribute('aria-hidden', 'true')
        window.setTimeout(() => {
          previous.style.position = 'absolute'
          target.style.position = 'relative'
        }, 360)
      })
    }

    current = next
    updateState(next)
    startAutoplay()
  }

  function startAutoplay() {
    window.clearInterval(autoplay)
    if (reduceMotion.matches || tabs.length < 2) return
    autoplay = window.setInterval(() => {
      if (!paused && !document.hidden) goTo((current + 1) % tabs.length, 'left')
    }, 7000)
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => goTo(index, index > current ? 'left' : 'right'))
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
    })
  })

  section?.addEventListener('mouseenter', () => { paused = true })
  section?.addEventListener('mouseleave', () => { paused = false })
  section?.addEventListener('focusin', () => { paused = true })
  section?.addEventListener('focusout', (event) => {
    if (!section.contains(event.relatedTarget)) paused = false
  })
  reduceMotion.addEventListener('change', startAutoplay)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) window.clearInterval(autoplay)
    else startAutoplay()
  })

  updateState(0)
  startAutoplay()
})()
