export type TourView = 'Home' | 'Map' | 'Reports' | 'Dashboard' | 'Report an Issue'
export type TourMode = 'demo' | 'private' | 'unknown'
export type TourBox = { left: number; top: number; width: number; height: number }
export type TourStep = {
  id: string; view: TourView; selector: string; title: string; category: string
  body: string; hint: string; practice?: boolean; account?: boolean
}
export const TOUR_STORAGE_KEY = 'ecoreport:tour:v1'

export const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome', view: 'Home', selector: '.cinema-hero .hero-buttons',
    category: 'Start here', title: 'Explore your civic registry',
    body: 'These two buttons are your starting points: open the issue map or begin a report. You can return to the home page at any time.',
    hint: 'This is a student prototype, not a municipal or emergency service.',
  },
  {
    id: 'map', view: 'Map', selector: '.map-toolbar',
    category: 'Explore', title: 'Discover environmental concerns',
    body: 'Use the map search or issue filter, then select a state to browse its context and sample report locations.',
    hint: 'On the public demo, no login is required to explore the map. You do not need to share your location.', practice: true,
  },
  {
    id: 'feed', view: 'Reports', selector: '.toolbar',
    category: 'Community', title: 'Find a report',
    body: 'Search by issue or area, filter by status, and open any report to inspect its details and cleanup timeline.',
    hint: 'Verification requires a citizen account. Browsing the public demo does not.', practice: true,
  },
  {
    id: 'dashboard', view: 'Dashboard', selector: '.stat-grid',
    category: 'Overview', title: 'Understand report progress',
    body: 'The four cards summarize total, pending, in-progress and resolved reports. The status chart shows the same counts.',
    hint: 'Once you sign in as a citizen, My Dashboard tracks your own reports.',
  },
  {
    id: 'account', view: 'Report an Issue', selector: '.signin-hint, .form-intro',
    category: 'Participation', title: 'Use a fictional citizen account',
    body: 'If you want to try reporting in the public demo, choose Sign Up and create a fictional account with an example.invalid email. You can continue this tour without signing in.',
    hint: 'Administrator access is private. This tutorial cannot grant roles or sign you in automatically.', account: true,
  },
  {
    id: 'details', view: 'Report an Issue', selector: '.form-intro',
    category: 'Report · 1 of 3', title: 'Describe the issue',
    body: 'Choose a category and severity, then enter a short fictional description. A meaningful example is “Synthetic demo: sample waste near an imaginary site.”',
    hint: 'Never enter real personal details, sensitive information or actual field evidence.', practice: true,
  },
  {
    id: 'pin', view: 'Report an Issue', selector: '.gps-coord-grid',
    category: 'Report · 2 of 3', title: 'Pin a fictional location manually',
    body: 'Enter 0 for Latitude and 0 for Longitude, or paste https://www.google.com/maps?q=0,0 in the Maps link. Use a fictional area name.',
    hint: 'Do not use Current Location in the demo. The guide never requests GPS or fills the form.', practice: true,
  },
  {
    id: 'submit', view: 'Report an Issue', selector: '.form-footer',
    category: 'Report · 3 of 3', title: 'Review, then decide whether to submit',
    body: 'A photo is optional. When you have signed in and are ready, you may choose Submit Report yourself; then use My Reports to follow the result.',
    hint: 'The tour will never submit a report, upload a photo or create an account. Demo records are temporary.',
    practice: true,
  },
  {
    id: 'finish', view: 'Report an Issue', selector: '.form-intro',
    category: 'You are ready', title: 'Explore at your own pace',
    body: 'You now know how to explore the map and registry, check your dashboard and navigate the reporting form.',
    hint: 'Finish the guide to return to the current screen. Replay it anytime with Help · Take a tour.',
  },
]

export function safeTourSeen(storage?: Pick<Storage, 'getItem'>): boolean {
  try {
    const value = storage?.getItem(TOUR_STORAGE_KEY)
    return value === 'completed' || value === 'skipped'
  } catch { return false }
}
export function saveTourResult(storage: Pick<Storage, 'setItem'> | undefined, outcome: 'completed' | 'skipped'): void {
  try { storage?.setItem(TOUR_STORAGE_KEY, outcome) } catch { /* Optional persistence must never stop the UI. */ }
}
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, Math.max(min, max)))

export function visibleSpotlight(box: TourBox | null, width: number, height: number, pad = 8): TourBox | null {
  if (!box || box.width <= 0 || box.height <= 0) return null
  const left = clamp(box.left - pad, 4, width - 4)
  const top = clamp(box.top - pad, 4, height - 4)
  const right = clamp(box.left + box.width + pad, 4, width - 4)
  const bottom = clamp(box.top + box.height + pad, 4, height - 4)
  return right - left > 12 && bottom - top > 12 ? { left, top, width: right - left, height: bottom - top } : null
}

export function placeTourCard(target: TourBox | null, width: number, height: number, cardWidth: number, cardHeight: number) {
  const margin = 12, gap = 18
  const maxX = Math.max(margin, width - cardWidth - margin)
  const maxY = Math.max(margin, height - cardHeight - margin)
  if (width <= 720) return { left: margin, top: maxY }
  const center = { left: clamp((width - cardWidth) / 2, margin, maxX), top: clamp((height - cardHeight) / 2, margin, maxY) }
  if (!target) return center
  const right = target.left + target.width
  const bottom = target.top + target.height
  const y = clamp(target.top + (target.height - cardHeight) / 2, margin, maxY)
  const x = clamp(target.left + (target.width - cardWidth) / 2, margin, maxX)
  if (right + gap + cardWidth <= width - margin) return { left: right + gap, top: y }
  if (target.left - gap - cardWidth >= margin) return { left: target.left - gap - cardWidth, top: y }
  if (bottom + gap + cardHeight <= height - margin) return { left: x, top: bottom + gap }
  if (target.top - gap - cardHeight >= margin) return { left: x, top: target.top - gap - cardHeight }
  // In cramped layouts the card remains reachable without overflowing the viewport.
  return { left: x, top: target.top + target.height / 2 > height / 2 ? margin : maxY }
}
