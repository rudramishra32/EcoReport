import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowRight, Check, CircleHelp, Compass, Leaf, Play, X } from 'lucide-react'
import { api } from './api'
import { placeTourCard, safeTourSeen, saveTourResult, TOUR_STEPS, visibleSpotlight, type TourBox, type TourMode, type TourView } from './tour'

type Props = {
  view: string
  signedIn: boolean
  suppressed: boolean
  onNavigate: (view: TourView) => void
  onOpenSignup: () => void
}
type Phase = 'invite' | 'running' | 'paused' | 'closed'
const getStorage = () => {
  try { return typeof window === 'undefined' ? undefined : window.localStorage } catch { return undefined }
}

export default function TourGuide({ view, signedIn, suppressed, onNavigate, onOpenSignup }: Props) {
  const [phase, setPhase] = useState<Phase>(() => safeTourSeen(getStorage()) ? 'closed' : 'invite')
  const [index, setIndex] = useState(0)
  const [mode, setMode] = useState<TourMode>('unknown')
  const [spotlight, setSpotlight] = useState<TourBox | null>(null)
  const [cardPosition, setCardPosition] = useState<{ left: number; top: number } | null>(null)
  const cardRef = useRef<HTMLElement>(null)
  const helpRef = useRef<HTMLButtonElement>(null)
  const step = TOUR_STEPS[index]
  const finalStep = index === TOUR_STEPS.length - 1
  const active = phase === 'running' && !suppressed

  useEffect(() => {
    let current = true
    void api.health().then(result => {
      if (current && (result.mode === 'demo' || result.mode === 'private')) setMode(result.mode)
    }).catch(() => {})
    return () => { current = false }
  }, [])

  function focusHelp() { requestAnimationFrame(() => helpRef.current?.focus({ preventScroll: true })) }
  function end(outcome: 'completed' | 'skipped') {
    saveTourResult(getStorage(), outcome)
    setPhase('closed')
    setSpotlight(null)
    setCardPosition(null)
    focusHelp()
  }
  function jump(nextIndex: number) {
    const next = Math.max(0, Math.min(nextIndex, TOUR_STEPS.length - 1))
    setIndex(next)
    setSpotlight(null)
    setCardPosition(null)
    if (view !== TOUR_STEPS[next].view) onNavigate(TOUR_STEPS[next].view)
    setPhase('running')
  }
  function start() { jump(0) }
  function pause() {
    const selector = step.selector
    setPhase('paused')
    requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(selector)
      const control = target?.querySelector<HTMLElement>('input:not([type="file"]), select, textarea, button[type="button"]')
      if (control && step.id !== 'submit') control.focus({ preventScroll: true })
      else helpRef.current?.focus({ preventScroll: true })
    })
  }
  function resume() {
    // A visitor may have submitted a fictional report while practising the form.
    if (step.id === 'submit' && view === 'Reports') {
      setIndex(TOUR_STEPS.length - 1)
      setPhase('running')
      return
    }
    jump(index)
  }

  // Reposition the coach mark after real route content settles, and on layout changes.
  useLayoutEffect(() => {
    if (!active) return
    let frame = 0
    let timer = 0
    let observer: ResizeObserver | null = null
    const selector = finalStep && view === 'Reports' ? '.toolbar' : step.selector
    let target: HTMLElement | null = document.querySelector<HTMLElement>(selector)
    const measure = () => {
      const width = window.innerWidth, height = window.innerHeight
      target = document.querySelector<HTMLElement>(selector)
      const targetRect = target?.getBoundingClientRect()
      const box = targetRect ? visibleSpotlight({
        left: targetRect.left, top: targetRect.top, width: targetRect.width, height: targetRect.height,
      }, width, height) : null
      const dimensions = cardRef.current?.getBoundingClientRect()
      setSpotlight(previous => previous && box && ['left', 'top', 'width', 'height'].every(key => Math.abs(previous[key as keyof TourBox] - box[key as keyof TourBox]) < .5) ? previous : box)
      const position = placeTourCard(box, width, height, dimensions?.width || Math.min(388, width - 24), dimensions?.height || 300)
      setCardPosition(previous => previous && Math.abs(previous.left - position.left) < .5 && Math.abs(previous.top - position.top) < .5 ? previous : position)
    }
    const reveal = () => {
      target = document.querySelector<HTMLElement>(selector)
      if (target) {
        const rect = target.getBoundingClientRect()
        const mobile = window.innerWidth <= 720
        const cardHeight = cardRef.current?.getBoundingClientRect().height || 300
        const topSpace = mobile ? Math.max(80, window.innerHeight - cardHeight - 20) : window.innerHeight - 24
        const minTop = 84
        if (rect.top < minTop || rect.bottom > topSpace) {
          const desired = mobile ? minTop + 10 : Math.max(minTop + 10, Math.min((window.innerHeight - rect.height) / 2, 160))
          window.scrollBy({ top: rect.top - desired, behavior: 'instant' })
        }
      }
      measure()
      if (typeof ResizeObserver !== 'undefined') {
        observer?.disconnect()
        observer = new ResizeObserver(measure)
        if (target) observer.observe(target)
        if (cardRef.current) observer.observe(cardRef.current)
      }
    }
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure) }
    measure()
    frame = requestAnimationFrame(reveal)
    // Route animation and font layout can shift the anchor slightly.
    timer = window.setTimeout(reveal, 260)
    window.addEventListener('resize', schedule)
    window.addEventListener('scroll', schedule, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
      observer?.disconnect()
      window.removeEventListener('resize', schedule)
      window.removeEventListener('scroll', schedule)
    }
  }, [active, index, view, signedIn, finalStep, step.selector])

  useEffect(() => {
    if (!active) return
    const frame = requestAnimationFrame(() => cardRef.current?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(frame)
  }, [active, index])

  useEffect(() => {
    if (!active) return
    const onKey = (event: KeyboardEvent) => {
      const card = cardRef.current
      if (!card) return
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation(); end('skipped'); return
      }
      if (event.key !== 'Tab') return
      const buttons = [...card.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]')]
      if (!buttons.length) { event.preventDefault(); return }
      const first = buttons[0], last = buttons[buttons.length - 1]
      if (!card.contains(document.activeElement) || document.activeElement === card) {
        event.preventDefault(); (event.shiftKey ? last : first).focus()
      } else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    const root = document.getElementById('root')
    const priorInert = root?.inert ?? false
    if (root) root.inert = true
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      if (root) root.inert = priorInert
    }
  }, [active])

  if (typeof document === 'undefined' || suppressed) return null

  let title = step.title
  let body = step.body
  let hint = step.hint
  if (step.id === 'account' && signedIn) {
    title = 'Your account is ready'
    body = 'You are signed in. The next steps explain where to enter the issue details, a safe fictional location and optional evidence.'
    hint = 'Your permissions are unchanged. Administrator privileges are never part of this tour.'
  } else if (step.id === 'account' && mode !== 'demo') {
    title = 'Sign-in is optional for this guide'
    body = mode === 'private'
      ? 'Private mode accepts only approved accounts. Contact the owner for access; the tutorial does not provision accounts.'
      : 'If you are in the public demo, you can use a fictional citizen account. Account creation is not needed to complete this guide.'
    hint = 'Never use real account details in the public demo. Administrator access remains private.'
  }
  if (mode === 'private' && (step.id === 'map' || step.id === 'feed')) {
    hint = 'Private registry data is available only to approved signed-in accounts. The guide does not change permissions.'
  }
  if (finalStep && view === 'Reports') {
    body = 'You are on the report feed. Choose My Reports when signed in to follow a report you created. Finish whenever you are ready.'
  }

  return createPortal(
    <>
      {phase === 'closed' || phase === 'paused' ? (
        <button type="button" className="eco-tour-help" ref={helpRef} onClick={phase === 'paused' ? resume : start}
          aria-label={phase === 'paused' ? 'Resume EcoReport tour' : 'Help · Take a tour'}>
          {phase === 'paused' ? <Play size={17} /> : <CircleHelp size={18} />}
          <span>{phase === 'paused' ? 'Resume tour' : 'Help · Take a tour'}</span>
        </button>
      ) : null}
      {phase === 'invite' && (
        <section className="eco-tour-invite" role="region" aria-label="Welcome to the EcoReport guide">
          <button type="button" className="eco-tour-close" onClick={() => end('skipped')} aria-label="Dismiss tutorial invitation"><X size={18} /></button>
          <div className="eco-tour-brand"><Leaf size={19} /><span>EcoReport guide</span></div>
          <span className="eco-tour-kicker">First visit · Optional walkthrough</span>
          <h2>New to EcoReport?</h2>
          <p>Take a short interactive tour of the map, citizen dashboard and reporting process, or explore independently.</p>
          <p className="eco-tour-note">Demo only: use fictional information, never real personal details.</p>
          <div className="eco-tour-invite-actions">
            <button type="button" className="eco-tour-secondary" onClick={() => end('skipped')}>Skip tour</button>
            <button type="button" className="eco-tour-primary" onClick={start}>Start tour <ArrowRight size={16} /></button>
          </div>
        </section>
      )}
      {active && (
        <div className="eco-tour-layer">
          {spotlight ? (
            <>
              <div className="eco-tour-dimmer" aria-hidden="true" style={{ top: 0, left: 0, right: 0, height: spotlight.top }} />
              <div className="eco-tour-dimmer" aria-hidden="true" style={{ top: spotlight.top + spotlight.height, left: 0, right: 0, bottom: 0 }} />
              <div className="eco-tour-dimmer" aria-hidden="true" style={{ top: spotlight.top, left: 0, width: spotlight.left, height: spotlight.height }} />
              <div className="eco-tour-dimmer" aria-hidden="true" style={{ top: spotlight.top, left: spotlight.left + spotlight.width, right: 0, height: spotlight.height }} />
              <div className="eco-tour-spotlight" style={spotlight} aria-hidden="true" />
            </>
          ) : <div className="eco-tour-shade" aria-hidden="true" />}
          <section className="eco-tour-card" ref={cardRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="eco-tour-title" aria-describedby="eco-tour-description"
            style={cardPosition || undefined} data-tour-step={step.id}>
            <button type="button" className="eco-tour-close" onClick={() => end('skipped')} aria-label="Close tour"><X size={18} /></button>
            <div className="eco-tour-brand"><Compass size={19} /><span>EcoReport guide</span></div>
            <div className="eco-tour-meta">
              <span className="eco-tour-kicker">{step.category}</span>
              <span className="eco-tour-counter">Step {index + 1} of {TOUR_STEPS.length}</span>
            </div>
            <div className="eco-tour-progress" role="progressbar" aria-label="Tour progress" aria-valuemin={0} aria-valuemax={TOUR_STEPS.length} aria-valuenow={index + 1}>
              {TOUR_STEPS.map((item, n) => <span key={item.id} className={n <= index ? 'is-done' : ''} aria-hidden="true" />)}
            </div>
            <h2 id="eco-tour-title">{title}</h2>
            <p id="eco-tour-description">{body}</p>
            <div className="eco-tour-note">{hint}</div>
            {step.account && !signedIn && mode === 'demo' && (
              <button type="button" className="eco-tour-practice" onClick={onOpenSignup}>Open demo sign-up <ArrowRight size={15} /></button>
            )}
            {step.practice && (
              <button type="button" className="eco-tour-practice" onClick={pause}><Play size={14} /> Try this screen <span>Pause &amp; resume</span></button>
            )}
            <div className="eco-tour-actions">
              <button type="button" className="eco-tour-skip" onClick={() => end('skipped')}>Skip tour</button>
              <button type="button" className="eco-tour-secondary" onClick={() => jump(index - 1)} disabled={index === 0}><ArrowLeft size={15} /> Back</button>
              {finalStep ? (
                <button type="button" className="eco-tour-primary" onClick={() => end('completed')}>Finish <Check size={16} /></button>
              ) : (
                <button type="button" className="eco-tour-primary" onClick={() => jump(index + 1)}>Next <ArrowRight size={16} /></button>
              )}
            </div>
          </section>
        </div>
      )}
    </>,
    document.body,
  )
}
