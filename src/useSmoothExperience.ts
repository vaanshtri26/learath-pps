import { useCallback, useEffect, useRef } from 'react'

/**
 * Checks whether an event target sits inside a nested scrollable container
 * or interactive 3D canvas that needs raw wheel events (e.g., OrbitControls zoom).
 */
function hasScrollableAncestor(target: EventTarget | null, deltaY: number): boolean {
  let el = target instanceof HTMLElement ? target : null
  while (el && el !== document.body && el !== document.documentElement) {
    if (el.classList.contains('quantum-3d-canvas') || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') {
      return true
    }
    const style = window.getComputedStyle(el)
    const overflowY = style.overflowY
    const isScrollable = (overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 2
    if (isScrollable) {
      const canScrollDown = deltaY > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1
      const canScrollUp = deltaY < 0 && el.scrollTop > 1
      if (canScrollDown || canScrollUp) return true
    }
    el = el.parentElement
  }
  return false
}

/**
 * Oryzo-inspired smoothness engine with zero external dependencies:
 * - Frame-rate-independent damped inertia wheel scrolling (desktop pointer devices)
 * - Direct GPU-composited scroll progress bar updates in rAF (zero React re-renders)
 * - Smooth programmatic chapter scrolling (`scrollToId`)
 * - IntersectionObserver reveal choreography (`[data-reveal]` -> `.is-visible`)
 * - Respects `prefers-reduced-motion: reduce` and native mobile touch momentum
 */
export function useSmoothExperience(progressBarRef: React.RefObject<HTMLDivElement | null>) {
  const targetYRef = useRef(0)
  const currentYRef = useRef(0)
  const animatingRef = useRef(false)
  const rafRef = useRef<number | null>(null)
  const lastTimeRef = useRef<number>(0)

  const updateProgressBar = useCallback(
    (scrollY: number) => {
      const bar = progressBarRef.current
      if (!bar) return
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
      const ratio = Math.min(1, Math.max(0, scrollY / maxScroll))
      bar.style.transform = `scaleX(${ratio.toFixed(4)})`
    },
    [progressBarRef]
  )

  const startLoop = useCallback(() => {
    if (animatingRef.current) return
    animatingRef.current = true
    lastTimeRef.current = performance.now()

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTimeRef.current) / 1000))
      lastTimeRef.current = now

      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
      targetYRef.current = Math.min(maxScroll, Math.max(0, targetYRef.current))

      // Exponential frame-rate-independent damping (silky Lenis-like feel)
      const factor = 1 - Math.exp(-10.5 * dt)
      const diff = targetYRef.current - currentYRef.current

      if (Math.abs(diff) < 0.35) {
        currentYRef.current = targetYRef.current
        window.scrollTo(0, currentYRef.current)
        updateProgressBar(currentYRef.current)
        animatingRef.current = false
        rafRef.current = null
        return
      }

      currentYRef.current += diff * factor
      window.scrollTo(0, currentYRef.current)
      updateProgressBar(currentYRef.current)
      rafRef.current = requestAnimationFrame(step)
    }

    rafRef.current = requestAnimationFrame(step)
  }, [updateProgressBar])

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    currentYRef.current = window.scrollY
    targetYRef.current = window.scrollY
    updateProgressBar(window.scrollY)

    // 1. Reveal choreography observer (chapters 01-08)
    const revealEls = Array.from(
      document.querySelectorAll<HTMLElement>('.chapter:not(#ch-00) .chapter-inner > *')
    )
    let revealObserver: IntersectionObserver | null = null

    if (prefersReduced || typeof IntersectionObserver === 'undefined') {
      revealEls.forEach(el => el.classList.add('is-visible'))
    } else {
      document.documentElement.classList.add('smooth-reveals-ready')
      revealObserver = new IntersectionObserver(
        entries => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-visible')
              revealObserver?.unobserve(entry.target)
            }
          }
        },
        { rootMargin: '0px 0px -6% 0px', threshold: 0.04 }
      )
      revealEls.forEach((el, idx) => {
        el.style.setProperty('--reveal-delay', `${Math.min(220, (idx % 3) * 70)}ms`)
        revealObserver?.observe(el)
      })
    }

    // 2. Native scroll sync (handles scrollbar drag, keyboard arrows, touch, hash jumps)
    const onScroll = () => {
      const y = window.scrollY
      updateProgressBar(y)
      if (!animatingRef.current) {
        currentYRef.current = y
        targetYRef.current = y
      }
    }
    window.addEventListener('scroll', onScroll, { passive: true })

    // 3. Damped inertia wheel scrolling on desktop pointer devices
    const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches
    const onWheel = (e: WheelEvent) => {
      if (prefersReduced || isCoarsePointer || e.ctrlKey || e.metaKey) return
      if (hasScrollableAncestor(e.target, e.deltaY)) return

      e.preventDefault()

      // Normalize deltaMode (pixels vs. lines vs. pages)
      let delta = e.deltaY
      if (e.deltaMode === 1) delta *= 32
      else if (e.deltaMode === 2) delta *= window.innerHeight * 0.85

      // Clamp extreme trackpad spikes while keeping crisp responsiveness
      delta = Math.max(-280, Math.min(280, delta))

      if (!animatingRef.current) {
        currentYRef.current = window.scrollY
        targetYRef.current = window.scrollY
      }
      targetYRef.current += delta * 0.95
      startLoop()
    }

    if (!prefersReduced && !isCoarsePointer) {
      window.addEventListener('wheel', onWheel, { passive: false })
    }

    return () => {
      revealObserver?.disconnect()
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('wheel', onWheel)
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    }
  }, [startLoop, updateProgressBar])

  const scrollToId = useCallback(
    (id: string) => {
      const el = document.getElementById(id)
      if (!el) return
      const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const navOffset = 68
      const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY - navOffset)

      if (prefersReduced) {
        window.scrollTo(0, top)
        currentYRef.current = top
        targetYRef.current = top
        updateProgressBar(top)
        return
      }

      currentYRef.current = window.scrollY
      targetYRef.current = top
      startLoop()
    },
    [startLoop, updateProgressBar]
  )

  return { scrollToId }
}
