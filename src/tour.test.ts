import test from 'node:test'
import assert from 'node:assert/strict'
import { placeTourCard, safeTourSeen, saveTourResult, TOUR_STEPS, TOUR_STORAGE_KEY, visibleSpotlight } from './tour.ts'

test('tour covers real public routes and a safe manual report flow', () => {
  assert.deepEqual([...new Set(TOUR_STEPS.map(step => step.view))], ['Home', 'Map', 'Reports', 'Dashboard', 'Report an Issue'])
  assert.equal(new Set(TOUR_STEPS.map(step => step.id)).size, TOUR_STEPS.length)
  assert.ok(TOUR_STEPS.some(step => step.account))
  assert.ok(TOUR_STEPS.find(step => step.id === 'pin')?.body.includes('0 for Latitude and 0 for Longitude'))
  assert.ok(TOUR_STEPS.find(step => step.id === 'submit')?.hint.includes('never submit'))
})

test('skip and completion persist only a versioned outcome; storage errors never throw', () => {
  const values = new Map<string, string>()
  const storage = { getItem: (key: string) => values.get(key) || null, setItem: (key: string, value: string) => { values.set(key, value) } }
  assert.equal(safeTourSeen(storage), false)
  saveTourResult(storage, 'skipped')
  assert.equal(values.get(TOUR_STORAGE_KEY), 'skipped')
  assert.equal(safeTourSeen(storage), true)
  saveTourResult(storage, 'completed')
  assert.equal(values.get(TOUR_STORAGE_KEY), 'completed')
  assert.equal(safeTourSeen({ getItem: () => { throw Error('blocked') } }), false)
  assert.doesNotThrow(() => saveTourResult({ setItem: () => { throw Error('blocked') } }, 'completed'))
})

test('spotlight clips offscreen anchors and handles missing controls', () => {
  assert.equal(visibleSpotlight(null, 390, 844), null)
  assert.equal(visibleSpotlight({ left: 0, top: -100, width: 100, height: 10 }, 390, 844), null)
  assert.deepEqual(visibleSpotlight({ left: 20, top: 80, width: 100, height: 45 }, 390, 844), { left: 12, top: 72, width: 116, height: 61 })
  const clipped = visibleSpotlight({ left: -20, top: 810, width: 500, height: 100 }, 390, 844)
  assert.ok(clipped && clipped.left >= 4 && clipped.left + clipped.width <= 386 && clipped.top + clipped.height <= 840)
})

test('card follows an anchor on desktop and stays inside small viewport bounds', () => {
  const target = { left: 80, top: 140, width: 300, height: 60 }
  assert.deepEqual(placeTourCard(target, 1440, 900, 388, 300), { left: 398, top: 20 })
  assert.deepEqual(placeTourCard(target, 390, 844, 366, 300), { left: 12, top: 532 })
  const p = placeTourCard({ left: 1000, top: 700, width: 420, height: 200 }, 1440, 900, 388, 300)
  assert.ok(p.left >= 12 && p.top >= 12 && p.left + 388 <= 1428 && p.top + 300 <= 888)
})
