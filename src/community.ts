import type { Report } from './types'

export type CommunitySort = 'recent' | 'verified'

export interface CommunityFilterOptions {
  search: string
  status: string
  issueType: string
  onlyMine?: boolean
  userId?: string | null
  sortBy?: CommunitySort
}

export function filterCommunityReports(reports: Report[], options: CommunityFilterOptions): Report[] {
  const query = options.search.trim().toLowerCase()
  const filtered = reports.filter(r => {
    if (options.status !== 'All' && r.status !== options.status) return false
    if (options.issueType !== 'All issues' && r.type !== options.issueType) return false
    if (options.onlyMine && options.userId && r.user_id !== options.userId) return false
    if (query) {
      const hay = `${r.type} ${r.location} ${r.id} ${r.description || ''} ${r.submitter || ''}`.toLowerCase()
      if (!hay.includes(query)) return false
    }
    return true
  })

  if (options.sortBy === 'verified') {
    return [...filtered].sort((a, b) => {
      const diff = Number(b.verifications_count || 0) - Number(a.verifications_count || 0)
      if (diff !== 0) return diff
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    })
  }

  return [...filtered].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
}

export function applyOptimisticVerification(reports: Report[], reportId: string): Report[] {
  return reports.map(report => {
    if (report.id !== reportId) return report
    const currentlyVerified = Boolean(report.verified_by_me)
    const currentCount = Number(report.verifications_count || 0)
    return {
      ...report,
      verified_by_me: !currentlyVerified,
      verifications_count: currentlyVerified ? Math.max(0, currentCount - 1) : currentCount + 1,
    }
  })
}

export function hasBeforeAfterProof(report: Pick<Report, 'photo_url' | 'resolution_photo_url'>): {
  hasBefore: boolean
  hasAfter: boolean
  isComparisonPair: boolean
  hasAnyProof: boolean
} {
  const hasBefore = Boolean(report.photo_url)
  const hasAfter = Boolean(report.resolution_photo_url)
  return {
    hasBefore,
    hasAfter,
    isComparisonPair: hasBefore && hasAfter,
    hasAnyProof: hasBefore || hasAfter,
  }
}
