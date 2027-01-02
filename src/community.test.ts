import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { applyOptimisticVerification, filterCommunityReports, hasBeforeAfterProof } from './community.ts'
import type { Report } from './types'

const baseReports: Report[] = [
  {
    id: 'ER-1042',
    user_id: 'u1',
    type: 'Waste',
    description: 'Overflowing bins near park gate',
    location: 'Bandra West',
    latitude: 19.0596,
    longitude: 72.8295,
    severity: 'High',
    status: 'In Progress',
    photo_url: '/issues/waste-dumping.png',
    resolution_photo_url: null,
    verifications_count: 3,
    verified_by_me: false,
    created_at: '2026-10-18T09:30:00Z',
    updated_at: '2026-10-19T08:00:00Z',
    submitter: 'Aarav S.',
  },
  {
    id: 'ER-1041',
    user_id: 'u2',
    type: 'Water',
    description: 'Leaking public water tap',
    location: 'Powai',
    latitude: 19.1176,
    longitude: 72.906,
    severity: 'Medium',
    status: 'Pending',
    photo_url: '/issues/water-pollution.png',
    resolution_photo_url: null,
    verifications_count: 2,
    verified_by_me: true,
    created_at: '2026-10-17T12:10:00Z',
    updated_at: '2026-10-17T12:10:00Z',
    submitter: 'Mira P.',
  },
  {
    id: 'ER-1040',
    user_id: 'u3',
    type: 'Trees',
    description: 'Young roadside trees damaged',
    location: 'Hiranandani Gardens, Powai',
    latitude: 19.1197,
    longitude: 72.905,
    severity: 'Low',
    status: 'Resolved',
    photo_url: '/issues/tree-felling.png',
    resolution_photo_url: '/issues/restored-canopy.jpg',
    verifications_count: 5,
    verified_by_me: false,
    created_at: '2026-10-16T07:20:00Z',
    updated_at: '2026-10-18T15:00:00Z',
    submitter: 'Dev N.',
  },
]

describe('filterCommunityReports', () => {
  it('filters by user ownership when onlyMine is enabled', () => {
    const mine = filterCommunityReports(baseReports, {
      search: '',
      status: 'All',
      issueType: 'All issues',
      onlyMine: true,
      userId: 'u1',
      sortBy: 'recent',
    })
    assert.deepEqual(mine.map(r => r.id), ['ER-1042'])
  })

  it('sorts by most verified citizens descending when sortBy is verified', () => {
    const sorted = filterCommunityReports(baseReports, {
      search: '',
      status: 'All',
      issueType: 'All issues',
      sortBy: 'verified',
    })
    assert.deepEqual(sorted.map(r => r.id), ['ER-1040', 'ER-1042', 'ER-1041'])
  })

  it('matches search terms across id, type, location, and submitter', () => {
    const powai = filterCommunityReports(baseReports, {
      search: 'powai',
      status: 'All',
      issueType: 'All issues',
    })
    assert.deepEqual(powai.map(r => r.id), ['ER-1041', 'ER-1040'])
  })
})

describe('applyOptimisticVerification', () => {
  it('increments and sets verified_by_me when not yet verified', () => {
    const updated = applyOptimisticVerification(baseReports, 'ER-1042')
    const target = updated.find(r => r.id === 'ER-1042')
    assert.equal(target?.verified_by_me, true)
    assert.equal(target?.verifications_count, 4)
  })

  it('decrements without dropping below zero when already verified', () => {
    const updated = applyOptimisticVerification(baseReports, 'ER-1041')
    const target = updated.find(r => r.id === 'ER-1041')
    assert.equal(target?.verified_by_me, false)
    assert.equal(target?.verifications_count, 1)

    const zeroFloor = applyOptimisticVerification([{ ...baseReports[0], verified_by_me: true, verifications_count: 0 }], 'ER-1042')
    assert.equal(zeroFloor[0].verifications_count, 0)
    assert.equal(zeroFloor[0].verified_by_me, false)
  })
})

describe('hasBeforeAfterProof', () => {
  it('detects complete before-and-after pairs vs partial evidence', () => {
    assert.deepEqual(hasBeforeAfterProof(baseReports[2]), {
      hasBefore: true,
      hasAfter: true,
      isComparisonPair: true,
      hasAnyProof: true,
    })
    assert.deepEqual(hasBeforeAfterProof(baseReports[0]), {
      hasBefore: true,
      hasAfter: false,
      isComparisonPair: false,
      hasAnyProof: true,
    })
    assert.deepEqual(hasBeforeAfterProof({ photo_url: null, resolution_photo_url: null }), {
      hasBefore: false,
      hasAfter: false,
      isComparisonPair: false,
      hasAnyProof: false,
    })
  })
})
