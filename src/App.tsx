import { useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import { CircleMarker, GeoJSON, MapContainer, Popup, TileLayer, ZoomControl, useMap, useMapEvents } from 'react-leaflet'
import type { GeoJsonObject } from 'geojson'
import { csvCell, safeMapLink } from './safe-output'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import 'leaflet/dist/leaflet.css'
import './map.css'
import TourGuide from './TourGuide'
import {
  Activity, AlertCircle, ArrowRight, ArrowUpDown, ArrowUpRight, BarChart3, Bell, Camera, Check, CheckCircle2, ChevronDown, ChevronRight,
  CircleHelp, Clock3, CloudSun, Compass, Crosshair, Download, Droplets, ExternalLink, FileText, Filter, Globe2, House, Leaf, LogIn, LogOut, MapPin, Menu,
  Navigation, Plus, Search, ShieldCheck, SlidersHorizontal, ThumbsUp, Trash2, Trees, Upload, Users, Volume2, Waves, Wind, X, type LucideIcon,
} from 'lucide-react'
import heroCityImg from './assets/images/hero_green_city_1797499401092.jpg'
import civicInspectionImg from './assets/images/civic_field_inspection_1797499401124.jpg'
import waterfrontImg from './assets/images/urban_waterfront_park_1797499399155.jpg'
import { api, apiConfigured, ApiError, mediaUrl } from './api'
import { applyOptimisticVerification, filterCommunityReports, hasBeforeAfterProof, type CommunitySort } from './community'
import {
  formatAddress, forwardGeocode, getCurrentLocation, isValidCoordinates, mapsUrl,
  parseCoordinatesFromGoogleMapsUrl, reverseGeocode,
} from './location'
import type { AdminUser, Report, ReportStatus, User } from './types'

type View = 'Home' | 'Dashboard' | 'Report an Issue' | 'Map' | 'Reports' | 'Analytics' | 'SDG Goals' | 'Notifications' | 'About EcoReport'

const baseTopNav: { label: string; view: View; adminOnly?: boolean }[] = [
  { label: 'Home', view: 'Home' },
  { label: 'Overview', view: 'Dashboard' },
  { label: 'Reports', view: 'Reports' },
  { label: 'Issue Map', view: 'Map' },
  { label: 'Analytics', view: 'Analytics', adminOnly: true },
  { label: 'Notifications', view: 'Notifications' },
  { label: 'About', view: 'About EcoReport' },
]

const workspaceNavIcons: Partial<Record<View, LucideIcon>> = {
  Home: House, Dashboard: Activity, Reports: FileText, Map: MapPin, Analytics: BarChart3,
  Notifications: Bell, 'About EcoReport': Leaf,
}

const issueTypes = ['Waste', 'Water', 'Air', 'Noise', 'Trees', 'Drainage', 'Other']
const statusClass: Record<ReportStatus, string> = { Pending: 'pending', 'In Progress': 'progress', Resolved: 'resolved' }
const typeIcons: Record<string, LucideIcon> = {
  Waste: Trash2,
  Garbage: Trash2,
  'Illegal Dumping': Trash2,
  Water: Droplets,
  'Water Pollution': Droplets,
  Air: Wind,
  'Air Pollution': Wind,
  Noise: Volume2,
  'Noise Pollution': Volume2,
  Trees: Trees,
  'Tree Cutting': Trees,
  Drainage: Waves,
  Other: AlertCircle,
}

function IssueGlyph({ type }: { type: string }) {
  const Icon = typeIcons[type] || AlertCircle
  return <Icon size={17} strokeWidth={1.9} />
}

function StatusLabel({ status }: { status: ReportStatus }) {
  const Icon = status === 'Resolved' ? CheckCircle2 : status === 'In Progress' ? Activity : Clock3
  return (
    <span className={`status-badge ${statusClass[status]}`}>
      <Icon size={13} strokeWidth={2.1} />
      <span>{status}</span>
    </span>
  )
}

const readableDate = (date: string) => new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(date))
const STATUS_COLORS: Record<ReportStatus, string> = { Pending: '#B49A60', 'In Progress': '#2C5F6E', Resolved: '#163B2B' }
const CHART_COLORS = ['#163B2B', '#A8B89A', '#B49A60', '#2C5F6E', '#6B7A6E']

type NationalIssue = {
  state: string
  code: string
  lat: number
  lng: number
  issue: string
  category: string
  summary: string
  source: string
  sourceUrl: string
}

type IssueSeverity = 'low' | 'medium' | 'high' | 'critical'
type StateIssueData = {
  stateName: string
  totalReports: number
  resolvedReports: number
  pendingReports: number
  severity: IssueSeverity
  issueType: string
  coordinates: [number, number]
}

type EnvironmentalIssue = {
  id: string
  title: string
  category: 'Garbage' | 'Air Pollution' | 'Water Pollution' | 'Illegal Dumping' | 'Tree Cutting' | 'Noise Pollution'
  state: string
  city: string
  locality: string
  roadName: string
  latitude: number
  longitude: number
  imageUrl: string
  description: string
  status: ReportStatus
  createdAt: string
}

type CityPoint = { state: string; city: string; district: string; latitude: number; longitude: number; reportCount: number }

const severityForCategory = (category: string): IssueSeverity => {
  const severity = ({ Air: 'critical', Pollution: 'critical', Water: 'high', Climate: 'high', Land: 'medium', Coast: 'medium' } as Record<string, IssueSeverity>)[category]
  return severity || 'low'
}
const stateNameAliases: Record<string, string> = {
  'Andaman and Nicobar': 'Andaman & Nicobar Islands', 'Dadra and Nagar Haveli': 'Dadra & Nagar Haveli and Daman & Diu', 'Daman and Diu': 'Dadra & Nagar Haveli and Daman & Diu',
  'Jammu and Kashmir': 'Jammu & Kashmir', Orissa: 'Odisha', Uttaranchal: 'Uttarakhand',
}

const issueMarkerType = (issue: NationalIssue) => issue.category === 'Air' ? 'Air Pollution' : issue.category === 'Water' ? 'Water Pollution' : issue.category === 'Land' ? 'Illegal Dumping' : issue.category === 'Coast' ? 'Garbage' : issue.category === 'Pollution' ? 'Noise Pollution' : 'Tree Cutting'

const nationalIssues: NationalIssue[] = [
  { state: 'Andhra Pradesh', code: 'AP', lat: 15.9129, lng: 79.7400, issue: 'Coastal erosion & cyclones', category: 'Climate', summary: 'Cyclone exposure and coastal erosion remain recurring risks along the Bay of Bengal coast.', source: 'NDMA · Cyclones', sourceUrl: 'https://ndma.gov.in/Natural-Hazards/Cyclone' },
  { state: 'Arunachal Pradesh', code: 'AR', lat: 28.2180, lng: 94.7278, issue: 'Landslides & flash floods', category: 'Climate', summary: 'Mountain terrain and intense monsoon rainfall create recurring landslide and flood risks.', source: 'NDMA · Landslides', sourceUrl: 'https://ndma.gov.in/Natural-Hazards/Landslide' },
  { state: 'Assam', code: 'AS', lat: 26.2006, lng: 92.9376, issue: 'River floods & erosion', category: 'Water', summary: 'Brahmaputra and Barak basin flooding and bank erosion affect communities each monsoon.', source: 'CWC · Flood Forecasting', sourceUrl: 'https://ffs.india-water.gov.in/' },
  { state: 'Bihar', code: 'BR', lat: 25.0961, lng: 85.3131, issue: 'Flooding & groundwater stress', category: 'Water', summary: 'Flood-prone river systems coexist with local groundwater quality and availability concerns.', source: 'CWC · Flood Forecasting', sourceUrl: 'https://ffs.india-water.gov.in/' },
  { state: 'Chhattisgarh', code: 'CG', lat: 21.2787, lng: 81.8661, issue: 'Mining & forest pressure', category: 'Land', summary: 'Mining activity and land-use change put pressure on forest and local water systems.', source: 'MoEFCC · Forest reports', sourceUrl: 'https://moef.gov.in/' },
  { state: 'Goa', code: 'GA', lat: 15.2993, lng: 74.1240, issue: 'Coastal waste & erosion', category: 'Coast', summary: 'Tourism pressure, shoreline erosion and marine litter are persistent coastal concerns.', source: 'MoEFCC · Coastal regulation', sourceUrl: 'https://moef.gov.in/' },
  { state: 'Gujarat', code: 'GJ', lat: 22.2587, lng: 71.1924, issue: 'Industrial air & water pollution', category: 'Pollution', summary: 'Industrial clusters and dense coastal development require continuing pollution monitoring.', source: 'CPCB · Pollution control', sourceUrl: 'https://cpcb.nic.in/' },
  { state: 'Haryana', code: 'HR', lat: 29.0588, lng: 76.0856, issue: 'Winter air pollution', category: 'Air', summary: 'NCR-adjacent districts face recurring winter particulate pollution and crop-residue smoke episodes.', source: 'CPCB · AQI', sourceUrl: 'https://airquality.cpcb.gov.in/AQI_India/' },
  { state: 'Himachal Pradesh', code: 'HP', lat: 31.1048, lng: 77.1734, issue: 'Landslides & cloudbursts', category: 'Climate', summary: 'Steep slopes and extreme rainfall make landslides and flash floods recurring hazards.', source: 'NDMA · Landslides', sourceUrl: 'https://ndma.gov.in/Natural-Hazards/Landslide' },
  { state: 'Jharkhand', code: 'JH', lat: 23.6102, lng: 85.2799, issue: 'Mining & groundwater quality', category: 'Land', summary: 'Coal and mineral extraction create ongoing land, air and water management challenges.', source: 'CPCB · Pollution control', sourceUrl: 'https://cpcb.nic.in/' },
  { state: 'Karnataka', code: 'KA', lat: 15.3173, lng: 75.7139, issue: 'Urban water stress', category: 'Water', summary: 'Rapid urban growth and variable rainfall intensify water-supply and lake-management pressure.', source: 'CGWB · Ground water', sourceUrl: 'https://cgwb.gov.in/' },
  { state: 'Kerala', code: 'KL', lat: 10.8505, lng: 76.2711, issue: 'Floods & landslides', category: 'Climate', summary: 'Monsoon flooding, landslides and coastal vulnerability remain recurring public-safety issues.', source: 'NDMA · Floods', sourceUrl: 'https://ndma.gov.in/Natural-Hazards/Floods' },
  { state: 'Madhya Pradesh', code: 'MP', lat: 22.9734, lng: 78.6569, issue: 'Forest & river pollution', category: 'Land', summary: 'Forest conservation and pollution in urban and river corridors remain active priorities.', source: 'MoEFCC · Environment', sourceUrl: 'https://moef.gov.in/' },
  { state: 'Maharashtra', code: 'MH', lat: 19.7515, lng: 75.7139, issue: 'Urban air & waste', category: 'Pollution', summary: 'Mumbai–Pune urban corridors face recurring air-quality, solid-waste and flood-management pressure.', source: 'CPCB · AQI', sourceUrl: 'https://airquality.cpcb.gov.in/AQI_India/' },
  { state: 'Manipur', code: 'MN', lat: 24.6637, lng: 93.9063, issue: 'Floods & wetland pressure', category: 'Water', summary: 'Flooding and pressure on wetlands and water bodies are recurring environmental concerns.', source: 'NDMA · Floods', sourceUrl: 'https://ndma.gov.in/Natural-Hazards/Floods' },
  { state: 'Meghalaya', code: 'ML', lat: 25.4670, lng: 91.3662, issue: 'Mining & water quality', category: 'Water', summary: 'Mining and intense rainfall create continuing water-quality and erosion concerns.', source: 'CPCB · Pollution control', sourceUrl: 'https://cpcb.nic.in/' },
  { state: 'Mizoram', code: 'MZ', lat: 23.1645, lng: 92.9376, issue: 'Landslides & erosion', category: 'Climate', summary: 'Hilly terrain and heavy rainfall make landslides and soil erosion recurring risks.', source: 'NDMA · Landslides', sourceUrl: 'https://ndma.gov.in/Natural-Hazards/Landslide' },
  { state: 'Nagaland', code: 'NL', lat: 26.1584, lng: 94.5624, issue: 'Landslides & waste', category: 'Land', summary: 'Hilly settlements face slope instability alongside growing solid-waste management needs.', source: 'NDMA · Landslides', sourceUrl: 'https://ndma.gov.in/Natural-Hazards/Landslide' },
  { state: 'Odisha', code: 'OD', lat: 20.9517, lng: 85.0985, issue: 'Cyclones & coastal flooding', category: 'Climate', summary: 'Low-lying coastal districts remain exposed to cyclones, storm surge and flooding.', source: 'NDMA · Cyclones', sourceUrl: 'https://ndma.gov.in/Natural-Hazards/Cyclone' },
  { state: 'Punjab', code: 'PB', lat: 31.1471, lng: 75.3412, issue: 'Crop-residue smoke', category: 'Air', summary: 'Seasonal crop-residue burning contributes to recurring particulate pollution episodes.', source: 'CPCB · AQI', sourceUrl: 'https://airquality.cpcb.gov.in/AQI_India/' },
  { state: 'Rajasthan', code: 'RJ', lat: 27.0238, lng: 74.2179, issue: 'Water scarcity & heat', category: 'Water', summary: 'Arid districts face persistent groundwater stress, drought exposure and extreme heat.', source: 'CGWB · Ground water', sourceUrl: 'https://cgwb.gov.in/' },
  { state: 'Sikkim', code: 'SK', lat: 27.5330, lng: 88.5122, issue: 'Glacial floods & landslides', category: 'Climate', summary: 'Mountain hazards, including landslides and glacial-lake outburst risk, need continued monitoring.', source: 'NDMA · Landslides', sourceUrl: 'https://ndma.gov.in/Natural-Hazards/Landslide' },
  { state: 'Tamil Nadu', code: 'TN', lat: 11.1271, lng: 78.6569, issue: 'Urban floods & water stress', category: 'Water', summary: 'Cities alternate between heavy-rain flooding and water stress, with coastal pollution also a concern.', source: 'NDMA · Floods', sourceUrl: 'https://ndma.gov.in/Natural-Hazards/Floods' },
  { state: 'Telangana', code: 'TS', lat: 18.1124, lng: 79.0193, issue: 'Urban air & water stress', category: 'Pollution', summary: 'Urban expansion increases pressure on air quality, lakes, drainage and water supply.', source: 'CPCB · Pollution control', sourceUrl: 'https://cpcb.nic.in/' },
  { state: 'Tripura', code: 'TR', lat: 23.9408, lng: 91.9882, issue: 'Floods & forest pressure', category: 'Climate', summary: 'Monsoon flooding and pressure on forest and wetland systems remain recurring concerns.', source: 'NDMA · Floods', sourceUrl: 'https://ndma.gov.in/Natural-Hazards/Floods' },
  { state: 'Uttar Pradesh', code: 'UP', lat: 26.8467, lng: 80.9462, issue: 'Air pollution & river health', category: 'Air', summary: 'Large urban and industrial belts face recurring particulate pollution and river-restoration challenges.', source: 'CPCB · AQI', sourceUrl: 'https://airquality.cpcb.gov.in/AQI_India/' },
  { state: 'Uttarakhand', code: 'UK', lat: 30.0668, lng: 79.0193, issue: 'Landslides & flash floods', category: 'Climate', summary: 'Himalayan terrain and extreme rainfall create recurring landslide and flash-flood risks.', source: 'NDMA · Landslides', sourceUrl: 'https://ndma.gov.in/Natural-Hazards/Landslide' },
  { state: 'West Bengal', code: 'WB', lat: 22.9868, lng: 87.8550, issue: 'Cyclones & urban flooding', category: 'Climate', summary: 'Coastal cyclones, river flooding and drainage stress affect both rural and urban areas.', source: 'NDMA · Cyclones', sourceUrl: 'https://ndma.gov.in/Natural-Hazards/Cyclone' },
  { state: 'Andaman & Nicobar Islands', code: 'AN', lat: 11.7401, lng: 92.6586, issue: 'Coastal erosion & coral pressure', category: 'Coast', summary: 'Island ecosystems face coastal hazards, marine litter and pressure on coral and mangrove habitats.', source: 'MoEFCC · Environment', sourceUrl: 'https://moef.gov.in/' },
  { state: 'Chandigarh', code: 'CH', lat: 30.7333, lng: 76.7794, issue: 'Urban air & waste', category: 'Pollution', summary: 'A dense urban area with recurring air-quality, traffic and solid-waste management concerns.', source: 'CPCB · AQI', sourceUrl: 'https://airquality.cpcb.gov.in/AQI_India/' },
  { state: 'Dadra & Nagar Haveli and Daman & Diu', code: 'DN', lat: 20.1809, lng: 73.0169, issue: 'Industrial & coastal pollution', category: 'Pollution', summary: 'Industrial growth and coastal development require ongoing air, water and waste monitoring.', source: 'CPCB · Pollution control', sourceUrl: 'https://cpcb.nic.in/' },
  { state: 'Delhi', code: 'DL', lat: 28.7041, lng: 77.1025, issue: 'Severe winter air pollution', category: 'Air', summary: 'Particulate pollution is a recurring public-health issue, especially during winter inversion episodes.', source: 'CPCB · AQI', sourceUrl: 'https://airquality.cpcb.gov.in/AQI_India/' },
  { state: 'Jammu & Kashmir', code: 'JK', lat: 33.7782, lng: 76.5762, issue: 'Landslides & floods', category: 'Climate', summary: 'Mountain hazards, flash floods and slope instability remain recurring risks.', source: 'NDMA · Landslides', sourceUrl: 'https://ndma.gov.in/Natural-Hazards/Landslide' },
  { state: 'Ladakh', code: 'LA', lat: 34.1526, lng: 77.5771, issue: 'Water scarcity & fragile ecology', category: 'Water', summary: 'A cold-arid landscape faces water scarcity, climate sensitivity and waste-management pressure.', source: 'CGWB · Ground water', sourceUrl: 'https://cgwb.gov.in/' },
  { state: 'Lakshadweep', code: 'LD', lat: 10.5667, lng: 72.6417, issue: 'Coastal erosion & marine waste', category: 'Coast', summary: 'Low-lying islands are vulnerable to coastal erosion, marine litter and climate impacts.', source: 'MoEFCC · Coastal regulation', sourceUrl: 'https://moef.gov.in/' },
  { state: 'Puducherry', code: 'PY', lat: 11.9416, lng: 79.8083, issue: 'Coastal erosion & flooding', category: 'Coast', summary: 'Coastal erosion, storm impacts and urban drainage are recurring local risks.', source: 'NDMA · Cyclones', sourceUrl: 'https://ndma.gov.in/Natural-Hazards/Cyclone' },
]

const stateIssueData: StateIssueData[] = nationalIssues.map(issue => ({
  stateName: issue.state,
  totalReports: 0,
  resolvedReports: 0,
  pendingReports: 0,
  severity: severityForCategory(issue.category),
  issueType: issueMarkerType(issue),
  coordinates: [issue.lat, issue.lng],
}))

const cityPoints: CityPoint[] = nationalIssues.map(issue => ({ state: issue.state, city: issue.state === 'Maharashtra' ? 'Mumbai' : issue.state === 'Delhi' ? 'New Delhi' : issue.state.replace(' & ', ' ').split(' ')[0] + ' City', district: issue.state, latitude: issue.lat, longitude: issue.lng, reportCount: issue.state === 'Maharashtra' ? 5 : 0 }))
cityPoints.push({ state: 'Maharashtra', city: 'Pune', district: 'Pune', latitude: 18.5204, longitude: 73.8567, reportCount: 0 })
cityPoints.push({ state: 'Maharashtra', city: 'Nashik', district: 'Nashik', latitude: 20.0059, longitude: 73.7910, reportCount: 0 })

const environmentalIssues: EnvironmentalIssue[] = [
  { id: 'ER-1042', title: 'Overflowing bins near park entrance', category: 'Garbage', state: 'Maharashtra', city: 'Mumbai', locality: 'Bandra West', roadName: 'Carter Road', latitude: 19.0596, longitude: 72.8295, imageUrl: '', description: 'Overflowing bins near the park entrance need attention.', status: 'In Progress', createdAt: '2026-10-18T09:30:00Z' },
  { id: 'ER-1041', title: 'Leaking public water tap', category: 'Water Pollution', state: 'Maharashtra', city: 'Mumbai', locality: 'Powai', roadName: 'Lake Road', latitude: 19.1176, longitude: 72.9060, imageUrl: '', description: 'A leaking public tap is leaving water pooled on the footpath.', status: 'Pending', createdAt: '2026-10-17T12:10:00Z' },
  { id: 'ER-1040', title: 'Damaged roadside trees', category: 'Tree Cutting', state: 'Maharashtra', city: 'Mumbai', locality: 'Powai', roadName: 'Hiranandani Gardens', latitude: 19.1197, longitude: 72.9050, imageUrl: '', description: 'Several young trees have been damaged beside the road.', status: 'Resolved', createdAt: '2026-10-16T07:20:00Z' },
  { id: 'ER-1039', title: 'Smoke and dust affecting homes', category: 'Air Pollution', state: 'Maharashtra', city: 'Mumbai', locality: 'Andheri East', roadName: 'Andheri-Kurla Road', latitude: 19.1136, longitude: 72.8697, imageUrl: '', description: 'Heavy smoke and dust are affecting nearby homes in the evening.', status: 'In Progress', createdAt: '2026-10-15T15:40:00Z' },
  { id: 'ER-1038', title: 'Late-night construction noise', category: 'Noise Pollution', state: 'Maharashtra', city: 'Mumbai', locality: 'Vashi', roadName: 'Palm Beach Road', latitude: 19.0771, longitude: 72.9980, imageUrl: '', description: 'Repeated late-night construction noise is disturbing residents.', status: 'Pending', createdAt: '2026-10-14T18:15:00Z' },
]

const fadeUp = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as const } },
}
const stagger = { hidden: {}, show: { transition: { staggerChildren: 0.06 } } }

export default function App() {
  const [view, setView] = useState<View>('Home')
  const [reports, setReports] = useState<Report[]>([])
  const [user, setUser] = useState<User | null>(null)
  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<'user-login' | 'admin-login' | 'signup'>('user-login')
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')
  const [mobileNav, setMobileNav] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [detail, setDetail] = useState<Report | null>(null)
  const [toast, setToast] = useState('')
  const [apiNotice, setApiNotice] = useState('')
  const [search, setSearch] = useState('')
  const [filterStatus, setFilterStatus] = useState('All')
  const [filterType, setFilterType] = useState('All issues')
  const [feedScope, setFeedScope] = useState<'all' | 'mine'>('all')
  const [sortBy, setSortBy] = useState<CommunitySort>('recent')
  const [loading, setLoading] = useState(false)
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([])
  const [formKey, setFormKey] = useState(0)
  const lastFetchRef = useRef(0)
  const authResolvedRef = useRef(false)
  const reportRequestRef = useRef(0)

  const overHero = view === 'Home' && !scrolled && !mobileNav

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (authOpen) setAuthOpen(false)
      else if (detail) setDetail(null)
      else if (mobileNav) setMobileNav(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [detail, authOpen, mobileNav])

  // Keep keyboard focus within the topmost dialog, and return it when closed.
  const activeDialog = authOpen ? 'auth' : detail ? 'detail' : null
  useEffect(() => {
    if (!activeDialog) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = document.querySelector<HTMLElement>(activeDialog === 'auth' ? '.auth-modal' : '.detail-modal')
    if (!dialog) return
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const frame = requestAnimationFrame(() => dialog.focus())
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return
      const items = [...dialog.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]')]
        .filter(item => item.offsetParent !== null && item.getAttribute('aria-hidden') !== 'true')
      if (!items.length) { event.preventDefault(); return }
      const first = items[0], last = items[items.length - 1]
      if (!dialog.contains(document.activeElement) || document.activeElement === dialog) {
        event.preventDefault(); (event.shiftKey ? last : first).focus()
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault(); last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus()
      }
    }
    document.addEventListener('keydown', trap)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('keydown', trap)
      document.body.style.overflow = overflow
      if (previous?.isConnected) previous.focus()
    }
  }, [activeDialog])

  const visibleTopNav = useMemo(
    () => baseTopNav.filter(item => !item.adminOnly || user?.role === 'admin'),
    [user?.role],
  )

  async function refreshReports(currentUser: User | null, includeAdminUsers = false) {
    const requestId = ++reportRequestRef.current
    lastFetchRef.current = Date.now()
    try {
      const { reports: data } = await api.reports()
      if (requestId !== reportRequestRef.current) return
      setReports(data)
      setApiNotice('')
      if (currentUser?.role === 'admin' && includeAdminUsers) {
        const { users } = await api.adminUsers()
        if (requestId === reportRequestRef.current) setAdminUsers(users)
      } else if (currentUser?.role !== 'admin') {
        setAdminUsers([])
      }
    } catch (error) {
      if (requestId !== reportRequestRef.current) return
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        setReports([])
        setAdminUsers([])
        setDetail(null)
        setUser(null)
      }
      if (error instanceof ApiError) setApiNotice(error.message)
      throw error
    }
  }

  useEffect(() => {
    if (!apiConfigured) return
    let active = true
    const requestId = ++reportRequestRef.current
    Promise.allSettled([api.me(), api.reports()]).then(([meRes, reportsRes]) => {
      if (!active || requestId !== reportRequestRef.current) return
      authResolvedRef.current = true
      if (reportsRes.status === 'fulfilled') {
        lastFetchRef.current = Date.now()
        setReports(reportsRes.value.reports)
        setApiNotice('')
      } else if (reportsRes.reason instanceof ApiError) {
        setApiNotice(reportsRes.reason.message)
      }
      if (meRes.status === 'fulfilled') {
        setUser(meRes.value.user)
      }
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!apiConfigured) return
    const onFocus = () => {
      if (document.hidden || Date.now() - lastFetchRef.current < 30000) return
      void refreshReports(user, user?.role === 'admin' && view === 'Dashboard').catch(() => {})
    }
    const interval = window.setInterval(() => {
      if (document.hidden) return
      void refreshReports(user, user?.role === 'admin' && view === 'Dashboard').catch(() => {})
    }, 60000)
    window.addEventListener('focus', onFocus)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', onFocus)
    }
  }, [user, view])

  useEffect(() => {
    if (!apiConfigured || !authResolvedRef.current) return
    if (user?.role === 'admin' && view === 'Dashboard') {
      const requestId = reportRequestRef.current
      api.adminUsers().then(({ users }) => { if (requestId === reportRequestRef.current) setAdminUsers(users) }).catch(() => {})
    }
  }, [user, view])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(''), 3200)
    return () => window.clearTimeout(t)
  }, [toast])

  const stats = useMemo(() => ({
    total: reports.length,
    pending: reports.filter(r => r.status === 'Pending').length,
    progress: reports.filter(r => r.status === 'In Progress').length,
    resolved: reports.filter(r => r.status === 'Resolved').length,
  }), [reports])

  const myReports = useMemo(() => (
    user ? reports.filter(r => r.user_id === user.id) : reports
  ), [reports, user])

  const myStats = useMemo(() => ({
    total: myReports.length,
    pending: myReports.filter(r => r.status === 'Pending').length,
    progress: myReports.filter(r => r.status === 'In Progress').length,
    resolved: myReports.filter(r => r.status === 'Resolved').length,
  }), [myReports])

  const filtered = useMemo(() => filterCommunityReports(reports, {
    search,
    status: filterStatus,
    issueType: filterType,
    onlyMine: Boolean(user && feedScope === 'mine'),
    userId: user?.id,
    sortBy,
  }), [reports, search, filterStatus, filterType, user, feedScope, sortBy])

  function go(next: View) {
    setView(next)
    setMobileNav(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  function openAuth(mode: 'user-login' | 'admin-login' | 'signup' = 'user-login') {
    setAuthMode(mode)
    setAuthError('')
    setAuthOpen(true)
  }
  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAuthBusy(true)
    setAuthError('')
    const values = new FormData(event.currentTarget)
    try {
      const result = authMode === 'signup'
        ? await api.signup({ name: String(values.get('name')).trim(), email: String(values.get('email')).trim(), password: String(values.get('password')) })
        : await api.login({ email: String(values.get('email')).trim(), password: String(values.get('password')), role: authMode === 'admin-login' ? 'admin' : 'user' })
      reportRequestRef.current++
      setReports([])
      setAdminUsers([])
      setDetail(null)
      authResolvedRef.current = true
      setUser(result.user)
      setAuthOpen(false)
      void refreshReports(result.user, result.user.role === 'admin').catch(() => {})
      if (result.user.role === 'admin') setView('Dashboard')
      else if (view === 'Analytics') setView('Home')
      setToast(authMode === 'signup' ? 'Account created and signed in.' : `Welcome back, ${result.user.name}.`)
    } catch (e) {
      setAuthError(e instanceof Error ? e.message : 'Could not sign in. Please try again.')
    } finally {
      setAuthBusy(false)
    }
  }
  async function logout() {
    try {
      await api.logout()
      reportRequestRef.current++
      setReports([])
      setDetail(null)
      setUser(null)
      setFeedScope('all')
      setAdminUsers([])
      if (view === 'Analytics') setView('Home')
      void refreshReports(null).catch(() => {})
      setToast('You are logged out.')
    } catch (e) {
      setToast(e instanceof Error ? e.message : 'Could not log out.')
    }
  }
  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user) { openAuth('user-login'); setToast('Sign in to submit a report.'); return }
    setLoading(true)
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const photo = form.get('photo') as File
    if (!photo?.size) form.delete('photo')
    try {
      const { report } = await api.createReport(form)
      setReports(current => [report, ...current.filter(item => item.id !== report.id)])
      setFormKey(key => key + 1)
      formElement.reset()
      setApiNotice('')
      try {
        const { report: saved } = await api.report(report.id)
        setReports(current => [saved, ...current.filter(item => item.id !== saved.id)])
      } catch {
        // Keep committed report visible if follow-up detail request is unavailable.
      }
      setToast(`Report ${report.id} saved successfully.`)
      go('Reports')
    } catch (e) {
      setToast(e instanceof Error ? e.message : 'Could not submit report. Please try again.')
    } finally {
      setLoading(false)
    }
  }
  async function openReport(report: Report) {
    setDetail(report)
    if (!apiConfigured || report.user_id === 'map') return
    try {
      const { report: full } = await api.report(report.id)
      setDetail(current => current?.id === report.id ? full : current)
      setReports(current => current.map(item => item.id === full.id ? { ...item, ...full } : item))
    } catch {
      setDetail(current => current?.id === report.id ? report : current)
    }
  }
  async function toggleVerify(report: Report) {
    if (!user) {
      openAuth('user-login')
      setToast('Sign in to verify neighborhood reports.')
      return
    }
    const previous = reports
    const optimisticList = applyOptimisticVerification(reports, report.id)
    const optimisticTarget = optimisticList.find(r => r.id === report.id)
    setReports(optimisticList)
    if (detail?.id === report.id && optimisticTarget) {
      setDetail(optimisticTarget)
    }
    try {
      const res = await api.verifyReport(report.id)
      setReports(current => current.map(item => item.id === report.id ? {
        ...item,
        verifications_count: res.verifications_count,
        verified_by_me: res.verified_by_me,
      } : item))
      setDetail(current => current?.id === report.id ? {
        ...current,
        verifications_count: res.verifications_count,
        verified_by_me: res.verified_by_me,
      } : current)
      setToast(res.verified_by_me ? `Verified ${report.id} with neighbors.` : `Verification removed on ${report.id}.`)
    } catch (e) {
      setReports(previous)
      if (detail?.id === report.id) setDetail(report)
      setToast(e instanceof Error ? e.message : 'Could not update verification.')
    }
  }
  async function setStatus(report: Report, status: ReportStatus, note = 'Status updated by review team.', resolutionPhoto?: File | null) {
    if (!user || user.role !== 'admin') return
    try {
      const { report: updated } = await api.updateStatus(report.id, status, note, resolutionPhoto)
      setReports(rs => rs.map(r => r.id === updated.id ? updated : r))
      setDetail(updated)
      setToast(resolutionPhoto ? 'Status and cleanup proof saved.' : 'Report status updated.')
    } catch (e) {
      setToast(e instanceof Error ? e.message : 'Could not update status.')
    }
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className={`app-shell${view !== 'Home' ? ' workspace-shell' : ''}`}>
        <header className={`topbar ${overHero ? 'over-hero' : 'scrolled'}${view !== 'Home' ? ' workspace-nav' : ''}`}>
          <button className="brand" onClick={() => go('Home')} aria-label="EcoReport home">
            <span className="brand-mark"><Leaf size={17} strokeWidth={2.1} /></span>
            <span className="brand-wordmark">EcoReport</span>
          </button>

          <nav className="topnav" aria-label="Main navigation">
            {visibleTopNav.map(({ label, view: target }) => {
              const Icon = workspaceNavIcons[target]
              const active = view === target || (target === 'About EcoReport' && view === 'SDG Goals')
              return (
                <button key={label} className={active ? 'nav-active' : ''} aria-current={active ? 'page' : undefined} onClick={() => go(target)}>
                  {view !== 'Home' && Icon && <Icon size={14} aria-hidden="true" />}{label}
                </button>
              )
            })}
          </nav>

          <div className="top-actions">
            {user ? (
              <>
                <button className="user-chip" onClick={() => go('Dashboard')} title={`${user.name} · ${user.role}`}>
                  <span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span>
                  <span className="user-name">{user.name.split(' ')[0]}</span>
                  {user.role === 'admin' && <span className="role-tag">Admin</span>}
                  <ChevronDown size={14} />
                </button>
                <button className="icon-button" onClick={logout} aria-label="Log out" title="Log out"><LogOut size={16} /></button>
              </>
            ) : (
              <button className="text-button" onClick={() => openAuth('user-login')}>Log in</button>
            )}
            <button
              className={`button nav-report-btn ${overHero ? 'button-gold' : 'button-dark'}`}
              onClick={() => go('Report an Issue')}
            >
              Report an Issue
            </button>
            <button
              className="mobile-menu"
              onClick={() => setMobileNav(open => !open)}
              aria-label="Toggle navigation"
              aria-expanded={mobileNav}
              aria-controls="mobile-navigation"
            >
              {mobileNav ? <X size={19} /> : <Menu size={19} />}
            </button>
          </div>
        </header>

        <AnimatePresence>
          {mobileNav && (
            <motion.div
              id="mobile-navigation"
              className={`mobile-drawer${view !== 'Home' ? ' workspace-drawer' : ''}`}
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              aria-label="Mobile navigation"
            >
              <div className="mobile-drawer-links">
                {visibleTopNav.map(({ label, view: target }) => (
                  <button
                    key={label}
                    className={view === target || (target === 'About EcoReport' && view === 'SDG Goals') ? 'nav-active' : ''}
                    aria-current={view === target || (target === 'About EcoReport' && view === 'SDG Goals') ? 'page' : undefined}
                    onClick={() => go(target)}
                  >
                    <span>{label}</span>
                    <ChevronRight size={16} />
                  </button>
                ))}
              </div>
              <div className="mobile-drawer-actions">
                <button className="button button-dark" onClick={() => go('Report an Issue')}>
                  Report an Issue <ArrowRight size={16} />
                </button>
                {user ? (
                  <button className="button button-plain" onClick={() => { setMobileNav(false); void logout() }}>
                    <LogOut size={16} /> Log out ({user.name.split(' ')[0]})
                  </button>
                ) : (
                  <button className="button button-plain" onClick={() => { setMobileNav(false); openAuth('user-login') }}>
                    <LogIn size={16} /> Log in or Sign up
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <main className={`main-content ${view === 'Home' ? '' : 'with-offset'}`}>
          {apiNotice && (
            <div className={`notice ${view === 'Home' ? 'notice-float' : ''}`}>
              <CloudSun size={17} /> {apiNotice}
            </div>
          )}
          <motion.div
            key={view}
            initial={{ opacity: 0, y: view === 'Home' ? 0 : 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          >
            {view === 'Home' && <Home reports={reports} stats={stats} isAdmin={user?.role === 'admin'} onNavigate={go} onOpenReport={openReport} />}
            {view !== 'Home' && (
              <div className="inner-stage">
                {view === 'Dashboard' && (user?.role === 'admin'
                  ? <AdminDashboard reports={reports} stats={stats} users={adminUsers} onNavigate={go} onOpenReport={openReport} onStatus={setStatus} />
                  : <Dashboard reports={myReports} stats={myStats} onNavigate={go} onOpenReport={openReport} isPersonal={Boolean(user)} />)}
                {view === 'Report an Issue' && <ReportForm key={formKey} user={user} onSubmit={submitReport} onLogin={() => openAuth('user-login')} busy={loading} />}
                {view === 'Reports' && (
                  <ReportsView
                    reports={filtered}
                    user={user}
                    search={search}
                    setSearch={setSearch}
                    status={filterStatus}
                    setStatus={setFilterStatus}
                    issueType={filterType}
                    setIssueType={setFilterType}
                    feedScope={feedScope}
                    setFeedScope={setFeedScope}
                    sortBy={sortBy}
                    setSortBy={setSortBy}
                    onVerify={toggleVerify}
                    onOpen={openReport}
                    onCreate={() => go('Report an Issue')}
                  />
                )}
                {view === 'Map' && <MapView reports={filtered} issueType={filterType} setIssueType={setFilterType} status={filterStatus} setStatus={setFilterStatus} onOpen={openReport} />}
                {view === 'Analytics' && (user?.role === 'admin'
                  ? <Analytics reports={reports} stats={stats} />
                  : (
                    <div className="page-wrap">
                      <div className="panel empty-state">
                        <span><ShieldCheck size={20} /></span>
                        <b>Administrator access required</b>
                        <p>Full analytics and operations insights are restricted to EcoReport administrators.</p>
                        <button className="button button-dark" onClick={() => openAuth('admin-login')}>Admin Login</button>
                      </div>
                    </div>
                  ))}
                {view === 'Notifications' && <NotificationsView reports={reports} />}
                {view === 'About EcoReport' && <SdgPage />}
                {view === 'SDG Goals' && <SdgPage />}
              </div>
            )}
          </motion.div>
        </main>

        <footer className="site-footer">
          <div className="footer-inner">
            <div className="footer-grid">
              <div className="footer-brand-block">
                <button className="footer-brand" onClick={() => go('Home')} aria-label="EcoReport home">
                  <span className="brand-mark"><Leaf size={17} strokeWidth={2.1} /></span>
                  <span className="brand-wordmark">EcoReport</span>
                </button>
                <p>A civic environmental registry turning neighborhood observations into verified, transparent local action across India.</p>
              </div>
              <div className="footer-col">
                <h4>Platform</h4>
                <button onClick={() => go('Home')}>Home</button>
                <button onClick={() => go('Reports')}>Community Feed</button>
                <button onClick={() => go('Map')}>Issue Map</button>
                <button onClick={() => go('Notifications')}>Activity Updates</button>
              </div>
              <div className="footer-col">
                <h4>Participate</h4>
                <button onClick={() => go('Report an Issue')}>Report an Issue</button>
                <button onClick={() => go('Dashboard')}>Dashboard</button>
                {!user && <button onClick={() => openAuth('user-login')}>Citizen Sign In</button>}
                {!user && <button onClick={() => openAuth('signup')}>Create Account</button>}
                {user?.role === 'admin' && <button onClick={() => go('Analytics')}>Analytics</button>}
              </div>
              <div className="footer-col">
                <h4>Alignment</h4>
                <button onClick={() => go('About EcoReport')}>UN SDG 11 &amp; SDG 13</button>
                <p>Supporting sustainable cities, climate resilience, and open environmental accountability.</p>
              </div>
            </div>
            <div className="footer-bottom">
              <span>© 2026 EcoReport · Civic Environmental Registry</span>
              <span>36 States &amp; Union Territories · Aligned with UN SDG 11 &amp; 13</span>
            </div>
          </div>
        </footer>

        <AnimatePresence>
          {authOpen && (
            <AuthModal
              mode={authMode}
              setMode={m => { setAuthMode(m); setAuthError('') }}
              busy={authBusy}
              error={authError}
              apiReady={apiConfigured}
              onClose={() => setAuthOpen(false)}
              onSubmit={submitAuth}
            />
          )}
        </AnimatePresence>
        <AnimatePresence>
          {detail && !authOpen && (
            <ReportModal
              report={detail}
              canModerate={user?.role === 'admin'}
              onVerify={toggleVerify}
              onClose={() => setDetail(null)}
              onStatus={(s, note, photo) => setStatus(detail, s, note, photo)}
            />
          )}
        </AnimatePresence>
        <AnimatePresence>
          {toast && (
            <motion.div className="toast" role="status" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}>
              <CheckCircle2 size={17} />{toast}
              <button onClick={() => setToast('')} aria-label="Dismiss"><X size={15} /></button>
            </motion.div>
          )}
        </AnimatePresence>
        <TourGuide view={view} signedIn={Boolean(user)} suppressed={authOpen || Boolean(detail) || mobileNav} onNavigate={go} onOpenSignup={() => openAuth('signup')} />
      </div>
    </MotionConfig>
  )
}

function PageTitle({ eyebrow, title, text, action }: { eyebrow?: string; title: string; text?: string; action?: ReactNode }) {
  return (
    <motion.div className="page-heading" variants={fadeUp} initial="hidden" animate="show">
      <div className="page-heading-copy">
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {text && <p>{text}</p>}
      </div>
      {action && <div className="page-heading-actions">{action}</div>}
    </motion.div>
  )
}

function MediaFrame({
  src, alt, className = '', loading = 'lazy', priority = false, children,
}: {
  src: string; alt: string; className?: string; loading?: 'lazy' | 'eager'; priority?: boolean; children?: ReactNode
}) {
  const [failed, setFailed] = useState(false)
  return (
    <div className={`media-frame ${className}`}>
      {!failed ? (
        <img
          src={src}
          alt={alt}
          loading={loading}
          decoding="async"
          fetchPriority={priority ? 'high' : 'auto'}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="media-fallback">
          <Leaf size={28} />
          <span>{alt}</span>
        </div>
      )}
      {children}
    </div>
  )
}

function AnimatedCount({ value }: { value: number }) {
  const [display, setDisplay] = useState(value)
  useEffect(() => {
    const start = display
    if (start === value) return
    const duration = 420
    const t0 = performance.now()
    let raf = 0
    const step = (now: number) => {
      const progress = Math.min(1, (now - t0) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplay(Math.round(start + (value - start) * eased))
      if (progress < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value])
  return <>{display}</>
}

function Home({ reports, stats, isAdmin, onNavigate, onOpenReport }: {
  reports: Report[]
  stats: { total: number; pending: number; progress: number; resolved: number }
  isAdmin: boolean
  onNavigate: (v: View) => void
  onOpenReport: (r: Report) => void
}) {
  const featuredReport = reports.find(r => Boolean(r.resolution_photo_url)) || reports.find(r => Boolean(r.photo_url)) || reports[0]
  const secondaryReports = reports.filter(r => r.id !== featuredReport?.id).slice(0, 4)
  const totalVerifications = reports.reduce((sum, r) => sum + (r.verifications_count ?? 0), 0)
  const resolutionRate = stats.total ? Math.round((stats.resolved / stats.total) * 100) : 0

  return (
    <>
      {/* 1. Cinematic Full-Bleed Hero */}
      <section className="cinema-hero">
        <div className="cinema-hero-bg" aria-hidden="true">
          <img
            src={heroCityImg}
            alt="Tree-lined sustainable neighborhood boulevard at golden hour"
            className="cinema-hero-img"
            loading="eager"
            decoding="async"
            fetchPriority="high"
          />
        </div>
        <div className="cinema-hero-scrim" aria-hidden="true" />

        <div className="cinema-hero-inner">
          <motion.div className="cinema-hero-copy" variants={stagger} initial="hidden" animate="show">
            <motion.div className="eyebrow eyebrow-light" variants={fadeUp}>
              Environmental Stewardship Registry
            </motion.div>
            <motion.h1 variants={fadeUp}>
              Protecting shared places,<br />one <em>verified</em> report at a time.
            </motion.h1>
            <motion.p variants={fadeUp}>
              Document local environmental concerns with exact GPS coordinates, rally neighbor verification, and track transparent cleanup outcomes across your city.
            </motion.p>
            <motion.div className="hero-buttons" variants={fadeUp}>
              <motion.button whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }} className="button button-gold" onClick={() => onNavigate('Report an Issue')}>
                Report an Issue <ArrowRight size={16} />
              </motion.button>
              <motion.button whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }} className="button button-ivory-outline" onClick={() => onNavigate('Map')}>
                <MapPin size={16} /> Explore Issue Map
              </motion.button>
            </motion.div>
          </motion.div>

          <motion.div
            className="hero-meta-bar"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="hero-meta-items">
              <div className="hero-meta-item">
                <b className="tabular-nums">36 States &amp; UTs</b>
                <span>National monitoring coverage</span>
              </div>
              <div className="hero-meta-item">
                <b className="tabular-nums">{stats.total} Reports</b>
                <span>Logged in the public registry</span>
              </div>
              <div className="hero-meta-item">
                <b className="tabular-nums">{resolutionRate}% Resolved</b>
                <span>Verified completion rate</span>
              </div>
            </div>
            <span className="hero-caption-note">
              <ShieldCheck size={15} /> Aligned with UN SDG 11 &amp; SDG 13
            </span>
          </motion.div>
        </div>
      </section>

      {/* 2. Impact Statistics Band */}
      <section className="impact-band" aria-label="Community impact statistics">
        <div className="section-container impact-inner">
          <div className="impact-header">
            <div>
              <span className="eyebrow">Community Impact</span>
              <h2>Measured civic follow-through</h2>
            </div>
            <p>Live registry metrics reflecting citizen reports, neighbor verifications, and field resolutions.</p>
          </div>
          <motion.div
            className="impact-strip"
            variants={stagger}
            initial="hidden"
            whileInView="show"
            viewport={{ once: true, amount: 0.15 }}
          >
            <motion.div className="impact-metric" variants={fadeUp}>
              <div className="impact-metric-top"><span>Reports Logged</span><FileText size={16} /></div>
              <span className="impact-value tabular-nums"><AnimatedCount value={stats.total} /></span>
              <span className="impact-caption">Active public submissions</span>
            </motion.div>
            <motion.div className="impact-metric" variants={fadeUp}>
              <div className="impact-metric-top"><span>Verifications</span><ThumbsUp size={16} /></div>
              <span className="impact-value tabular-nums"><AnimatedCount value={totalVerifications} /></span>
              <span className="impact-caption">Neighbor confirmations</span>
            </motion.div>
            <motion.div className="impact-metric" variants={fadeUp}>
              <div className="impact-metric-top"><span>In Progress</span><Activity size={16} /></div>
              <span className="impact-value tabular-nums"><AnimatedCount value={stats.progress} /></span>
              <span className="impact-caption">Awaiting field completion</span>
            </motion.div>
            <motion.div className="impact-metric" variants={fadeUp}>
              <div className="impact-metric-top"><span>Resolved</span><CheckCircle2 size={16} /></div>
              <span className="impact-value tabular-nums"><AnimatedCount value={stats.resolved} /></span>
              <span className="impact-caption">Closed with audit trail</span>
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* 3. Recent Environmental Reports */}
      <section className="editorial-reports">
        <div className="section-container">
          <div className="section-head">
            <div>
              <span className="eyebrow">Recent Activity</span>
              <h2>Latest environmental reports</h2>
            </div>
            <button className="link-button" onClick={() => onNavigate('Reports')}>
              View community feed <ArrowRight size={15} />
            </button>
          </div>

          <motion.div
            className="reports-editorial-grid"
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.1 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          >
            {featuredReport && (
              <button className="featured-report" onClick={() => onOpenReport(featuredReport)}>
                <div className="featured-report-media">
                  <MediaFrame
                    src={featuredReport.resolution_photo_url ? mediaUrl(featuredReport.resolution_photo_url) : featuredReport.photo_url ? mediaUrl(featuredReport.photo_url) : civicInspectionImg}
                    alt={`${featuredReport.type} concern in ${featuredReport.location}`}
                    loading="lazy"
                  >
                    <div className="media-scrim" />
                  </MediaFrame>
                </div>
                <div className="featured-report-body">
                  <div className="featured-report-meta">
                    <span className="eyebrow eyebrow-plain tabular-nums">
                      {featuredReport.id}{featuredReport.resolution_photo_url ? ' · Before & After Proof' : ''}
                    </span>
                    <StatusLabel status={featuredReport.status} />
                  </div>
                  <h3>{featuredReport.type} concern — {featuredReport.location.split(',')[0]}</h3>
                  <p>{featuredReport.description}</p>
                  <div className="featured-report-foot">
                    <span className="featured-report-loc"><MapPin size={14} /> {featuredReport.location}</span>
                    <span className="row-verify-chip tabular-nums"><ThumbsUp size={12} /> {featuredReport.verifications_count ?? 0} verified</span>
                  </div>
                </div>
              </button>
            )}

            <div className="editorial-list-panel">
              {secondaryReports.map(r => (
                <ReportRow key={r.id} report={r} onClick={() => onOpenReport(r)} />
              ))}
            </div>
          </motion.div>
        </div>
      </section>

      {/* 4. Reporting Process Section */}
      <section className="process-band">
        <div className="section-container process-grid">
          <motion.div
            className="process-copy"
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.1 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          >
            <span className="eyebrow">How It Works</span>
            <h2>From observation to verified cleanup</h2>
            <p className="process-lead">
              Every submission moves through a transparent civic workflow—giving neighbors visibility and officials exact location evidence.
            </p>
            <div className="process-steps">
              <div className="process-step">
                <span className="process-num tabular-nums">01</span>
                <div>
                  <h3>Document</h3>
                  <p>Describe the waste, water, air, or canopy concern and attach clear field photo evidence.</p>
                </div>
              </div>
              <div className="process-step">
                <span className="process-num tabular-nums">02</span>
                <div>
                  <h3>Pinpoint</h3>
                  <p>Capture exact device GPS coordinates or place a marker directly on the interactive map.</p>
                </div>
              </div>
              <div className="process-step">
                <span className="process-num tabular-nums">03</span>
                <div>
                  <h3>Verify &amp; Track</h3>
                  <p>Neighbors confirm active issues while administrators publish before-and-after cleanup proof.</p>
                </div>
              </div>
            </div>
            <div className="process-cta">
              <motion.button whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }} className="button button-dark" onClick={() => onNavigate('Report an Issue')}>
                Submit a Report <ArrowRight size={16} />
              </motion.button>
            </div>
          </motion.div>

          <motion.div
            className="process-media"
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.1 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          >
            <MediaFrame src={civicInspectionImg} alt="Field specialists inspecting urban sorting stations" loading="lazy">
              <div className="media-scrim" />
              <div className="process-media-caption">
                <small>Field Accountability</small>
                <b>Every report carries a timestamped audit trail.</b>
              </div>
            </MediaFrame>
          </motion.div>
        </div>
      </section>

      {/* 5. Urban Resilience Spotlight */}
      <section className="spotlight-band">
        <div className="section-container spotlight-grid">
          <motion.div
            className="spotlight-media"
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.1 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          >
            <MediaFrame src={waterfrontImg} alt="Restored urban waterfront promenade lined with native trees" loading="lazy" />
          </motion.div>
          <motion.div
            className="spotlight-copy"
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.1 }}
            transition={{ duration: 0.4, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
          >
            <span className="eyebrow eyebrow-light">National Coverage</span>
            <h2>Cleaner shared spaces begin with open environmental data.</h2>
            <p>
              Explore regional priorities across 36 Indian states and union territories, inspect neighborhood hotspots, and follow resolution progress backed by citizen verification.
            </p>
            <div className="spotlight-actions">
              <motion.button whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }} className="button button-gold" onClick={() => onNavigate(isAdmin ? 'Analytics' : 'Map')}>
                {isAdmin ? 'Inspect Analytics' : 'Explore Issue Map'} <ArrowUpRight size={16} />
              </motion.button>
              <button className="button button-ivory-outline" onClick={() => onNavigate('About EcoReport')}>
                Our SDG Alignment
              </button>
            </div>
          </motion.div>
        </div>
      </section>
    </>
  )
}

function StatTile({ label, value, icon: Icon, tone, detail }: { label: string; value: number; icon: LucideIcon; tone: string; detail?: string }) {
  return (
    <motion.div className={`stat-tile stat-tone-${tone}`} variants={fadeUp}>
      <div className="stat-tile-top">
        <span className="stat-name">{label}</span>
        <span className={`stat-icon ${tone}`}><Icon size={16} /></span>
      </div>
      <span className="stat-value tabular-nums">{value}</span>
      {detail && <span className="stat-detail">{detail}</span>}
    </motion.div>
  )
}

function StatusBreakdown({ stats }: { stats: { total: number; pending: number; progress: number; resolved: number } }) {
  const rate = stats.total ? Math.round(stats.resolved / stats.total * 100) : 0
  const parts = [
    { label: 'Pending', value: stats.pending, color: STATUS_COLORS.Pending },
    { label: 'In progress', value: stats.progress, color: STATUS_COLORS['In Progress'] },
    { label: 'Resolved', value: stats.resolved, color: STATUS_COLORS.Resolved },
  ]
  let cursor = 0
  const arcs = parts.filter(part => part.value > 0).map(part => {
    const start = cursor
    cursor += part.value / stats.total * 100
    return `${part.color} ${start}% ${cursor}%`
  })
  const gradient = stats.total > 0 ? `conic-gradient(${arcs.join(', ')})` : undefined
  return (
    <div className="status-breakdown">
      <div className="status-ring" style={{ background: gradient }} aria-hidden="true">
        <div className="status-ring-center"><b className="tabular-nums">{rate}%</b><span>resolved</span></div>
      </div>
      <div className="status-legend">
        {parts.map(part => (
          <div className="status-legend-row" key={part.label}>
            <i className="status-dot" style={{ backgroundColor: part.color }} aria-hidden="true" />
            <span>{part.label}</span><b className="tabular-nums">{part.value}</b>
          </div>
        ))}
      </div>
      <p className="status-caption"><b className="tabular-nums">{rate}%</b> resolved · {stats.resolved} of {stats.total} reports completed</p>
    </div>
  )
}

function Dashboard({ reports, stats, onNavigate, onOpenReport, isPersonal }: {
  reports: Report[]
  stats: { total: number; pending: number; progress: number; resolved: number }
  onNavigate: (v: View) => void
  onOpenReport: (r: Report) => void
  isPersonal: boolean
}) {
  return (
    <div className="page-wrap">
      <PageTitle
        eyebrow={isPersonal ? 'Personal Activity' : 'Overview'}
        title={isPersonal ? 'My Dashboard' : 'Dashboard'}
        text={isPersonal ? 'Summary of environmental reports you have submitted and their resolution status.' : 'Summary of submitted neighborhood reports and resolution progress.'}
        action={
          <div className="admin-head-actions">
            <button className="button button-plain" onClick={() => onNavigate('Reports')}><Users size={16} /> Community Feed</button>
            <button className="button button-dark" onClick={() => onNavigate('Report an Issue')}><Plus size={16} /> New Report</button>
          </div>
        }
      />
      <div className="stat-grid">
        <StatTile label="Total Reports" value={stats.total} icon={FileText} tone="green" />
        <StatTile label="Awaiting Action" value={stats.pending} icon={Clock3} tone="gold" />
        <StatTile label="In Progress" value={stats.progress} icon={Activity} tone="blue" />
        <StatTile label="Resolved" value={stats.resolved} icon={CheckCircle2} tone="green" />
      </div>
      <div className="dashboard-grid">
        <section className="panel recent-panel">
          <div className="panel-head">
            <div><span className="eyebrow">{isPersonal ? 'Your Submissions' : 'Recent Submissions'}</span><h2>Latest reports</h2></div>
            <button className="link-button" onClick={() => onNavigate('Reports')}>Community feed <ArrowRight size={14} /></button>
          </div>
          {reports.length ? reports.slice(0, 4).map(r => <ReportRow key={r.id} report={r} onClick={() => onOpenReport(r)} />) : (
            <div className="empty-state">
              <span><FileText size={20} /></span>
              <b>{isPersonal ? 'No personal reports yet' : 'No reports in the registry yet'}</b>
              <p>Submit a neighborhood issue or browse the community feed.</p>
              <button className="link-button" onClick={() => onNavigate('Reports')}>Browse community feed <ArrowRight size={14} /></button>
            </div>
          )}
        </section>
        <section className="panel impact-panel">
          <div className="panel-head">
            <div><span className="eyebrow">Resolution Progress</span><h2>Status breakdown</h2></div>
            <span className="impact-icon"><Leaf size={17} /></span>
          </div>
          <StatusBreakdown stats={stats} />
          <button className="link-button" onClick={() => onNavigate('Reports')}>Community feed <ArrowRight size={14} /></button>
        </section>
      </div>
    </div>
  )
}

function NotificationsView({ reports }: { reports: Report[] }) {
  const notifications = [...reports]
    .sort((a, b) => new Date(b.updated_at || b.created_at).getTime() - new Date(a.updated_at || a.created_at).getTime())
    .slice(0, 12)
  return (
    <div className="page-wrap">
      <PageTitle eyebrow="Activity Feed" title="Notifications" text="Latest status changes and updates on submitted reports." />
      <section className="panel recent-panel">
        <div className="panel-head"><div><span className="eyebrow">Updates</span><h2>Report activity</h2></div><Bell size={18} /></div>
        {notifications.length ? notifications.map(report => (
          <div className="report-row" key={report.id}>
            <span className={`issue-symbol issue-${report.type.toLowerCase()}`}><IssueGlyph type={report.type} /></span>
            <span className="report-row-main">
              <b>{report.type} report · <span className="tabular-nums">{report.id}</span></b>
              <span>{report.location}</span>
            </span>
            <StatusLabel status={report.status} />
            <span className="row-date tabular-nums">{readableDate(report.updated_at || report.created_at)}</span>
          </div>
        )) : <div className="empty-state"><Bell size={22} /><b>No notifications yet</b><p>Submit a report to track status updates here.</p></div>}
      </section>
    </div>
  )
}

function AdminDashboard({ reports, stats, users, onNavigate, onOpenReport, onStatus }: {
  reports: Report[]
  stats: { total: number; pending: number; progress: number; resolved: number }
  users: AdminUser[]
  onNavigate: (v: View) => void
  onOpenReport: (r: Report) => void
  onStatus: (report: Report, status: ReportStatus, note?: string, resolutionPhoto?: File | null) => Promise<void> | void
}) {
  const [queueStatus, setQueueStatus] = useState<'All' | ReportStatus>('All')
  const [queueSeverity, setQueueSeverity] = useState<'All' | 'High' | 'Medium' | 'Low'>('All')
  const queueReports = useMemo(() => reports.filter(r =>
    (queueStatus === 'All' || r.status === queueStatus) &&
    (queueSeverity === 'All' || r.severity === queueSeverity)
  ), [reports, queueStatus, queueSeverity])
  const resolutionRate = stats.total ? Math.round((stats.resolved / stats.total) * 100) : 0

  function exportCsv() {
    const header = ['Report ID', 'Type', 'Severity', 'Status', 'Verifications', 'Proof Attached', 'Location', 'Submitter', 'Created At']
    const rows = queueReports.map(r => [
      r.id,
      r.type,
      r.severity,
      r.status,
      r.verifications_count ?? 0,
      r.resolution_photo_url ? 'Yes' : 'No',
      r.location,
      r.submitter || 'Community member',
      r.created_at,
    ].map(csvCell).join(','))
    const csv = [header.join(','), ...rows].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `ecoreport-registry-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="page-wrap">
      <PageTitle
        eyebrow="Administrator Governance"
        title="Operations Console"
        text="Triage citizen submissions across all neighborhoods, attach before-and-after cleanup proof photos, export registry logs, and oversee registered accounts."
        action={
          <div className="admin-head-actions">
            <button className="button button-plain" onClick={exportCsv}><Download size={16} /> Export CSV</button>
            <button className="button button-dark" onClick={() => onNavigate('Analytics')}><BarChart3 size={16} /> Full Analytics</button>
          </div>
        }
      />

      <div className="admin-capabilities panel">
        <div className="admin-cap-head">
          <ShieldCheck size={17} />
          <span><b>Administrator Access Active</b> — You can triage all community reports, attach after-cleanup resolution photos, add official audit notes, and oversee registered accounts.</span>
        </div>
        <div className="admin-progress-row">
          <span className="tabular-nums">Resolution progress: <b>{resolutionRate}%</b> ({stats.resolved} of {stats.total} closed)</span>
          <div className="admin-progress-track" aria-hidden="true">
            <motion.div
              className="admin-progress-fill"
              initial={{ width: 0 }}
              animate={{ width: `${resolutionRate}%` }}
              transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            />
          </div>
        </div>
      </div>

      <div className="stat-grid">
        <StatTile label="All Reports" value={stats.total} icon={FileText} tone="green" detail="System-wide queue" />
        <StatTile label="Pending Review" value={stats.pending} icon={Clock3} tone="gold" detail="Needs triage" />
        <StatTile label="In Progress" value={stats.progress} icon={Activity} tone="blue" detail="Field action active" />
        <StatTile label="Resolved" value={stats.resolved} icon={CheckCircle2} tone="green" detail="Verified closed" />
      </div>

      <section className="panel recent-panel">
        <div className="panel-head admin-queue-head">
          <div><span className="eyebrow">Triage &amp; Status Control</span><h2>Moderation queue</h2></div>
          <div className="admin-queue-filters">
            <label className="select-filter">
              <Filter size={14} />
              <select aria-label="Filter queue by status" value={queueStatus} onChange={e => setQueueStatus(e.target.value as 'All' | ReportStatus)}>
                <option value="All">All statuses</option>
                <option value="Pending">Pending</option>
                <option value="In Progress">In Progress</option>
                <option value="Resolved">Resolved</option>
              </select>
            </label>
            <label className="select-filter">
              <SlidersHorizontal size={14} />
              <select aria-label="Filter queue by severity" value={queueSeverity} onChange={e => setQueueSeverity(e.target.value as 'All' | 'High' | 'Medium' | 'Low')}>
                <option value="All">All severities</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </label>
          </div>
        </div>
        <div className="admin-report-list">
          {queueReports.map(report => (
            <div className="admin-report-item" key={report.id}>
              <button className="admin-report-main" onClick={() => onOpenReport(report)}>
                <span className={`issue-symbol issue-${report.type.toLowerCase()}`}><IssueGlyph type={report.type} /></span>
                <span>
                  <b>
                    {report.type} concern · <span className={`sev-label sev-${report.severity.toLowerCase()}`}>{report.severity}</span>
                    {report.resolution_photo_url && <span className="proof-tag"> · Proof attached</span>}
                  </b>
                  <small className="tabular-nums">{report.id} · {report.submitter || 'Community member'} · {report.verifications_count ?? 0} {(report.verifications_count ?? 0) === 1 ? 'neighbor verification' : 'neighbor verifications'} · {report.location}</small>
                </span>
              </button>
              <div className="admin-row-controls">
                <button className="text-button" onClick={() => onOpenReport(report)}>Add proof / note</button>
                <select aria-label={`Update status for ${report.id}`} value={report.status} onChange={event => onStatus(report, event.target.value as ReportStatus)}>
                  <option>Pending</option>
                  <option>In Progress</option>
                  <option>Resolved</option>
                </select>
              </div>
            </div>
          ))}
          {!queueReports.length && <div className="empty-state"><FileText size={22} /><b>No reports match the active filter</b></div>}
        </div>
      </section>

      <section className="panel recent-panel admin-users-panel">
        <div className="panel-head"><div><span className="eyebrow">User Directory</span><h2>Registered accounts</h2></div><span className="welcome-count tabular-nums"><b>{users.length}</b> accounts</span></div>
        <div className="admin-users-table">
          <div className="admin-user-row admin-user-head"><span>Name</span><span>Email</span><span>Role</span><span>Reports</span></div>
          {users.map(account => (
            <div className="admin-user-row" key={account.id}>
              <span><b>{account.name}</b><small className="tabular-nums">{account.created_at ? readableDate(account.created_at) : '—'}</small></span>
              <span>{account.email}</span>
              <span className={`role-text ${account.role === 'admin' ? 'is-admin' : ''}`}>{account.role}</span>
              <span className="tabular-nums">{account.report_count}</span>
            </div>
          ))}
          {!users.length && <div className="empty-state"><Users size={22} /><b>No registered accounts yet</b></div>}
        </div>
      </section>
    </div>
  )
}

function ReportRow({ report, onClick }: { report: Report; onClick: () => void }) {
  return (
    <button className="report-row" onClick={onClick}>
      <span className={`issue-symbol issue-${report.type.toLowerCase()}`}><IssueGlyph type={report.type} /></span>
      <span className="report-row-main">
        <b>
          {report.type} concern <small className="tabular-nums">· {report.id}</small>
          {report.resolution_photo_url && <small className="proof-tag"> · Before &amp; After</small>}
        </b>
        <span><MapPin size={13} /> {report.location}</span>
      </span>
      <span className="row-verify-chip tabular-nums" title="Neighbor verifications">
        <ThumbsUp size={12} /> {report.verifications_count ?? 0}
      </span>
      <StatusLabel status={report.status} />
      <span className="row-date tabular-nums">{readableDate(report.created_at)}</span>
      <ChevronRight size={16} className="row-arrow" />
    </button>
  )
}

function LocationPickerMap({ coordinates, onPick }: {
  coordinates: { latitude: number; longitude: number } | null
  onPick: (coords: { latitude: number; longitude: number }) => void
}) {
  const center: [number, number] = coordinates
    ? [coordinates.latitude, coordinates.longitude]
    : [19.076, 72.8777]

  return (
    <div className="gps-picker-map">
      <MapContainer center={center} zoom={coordinates ? 15 : 11} scrollWheelZoom={false} zoomControl>
        <TileLayer
          attribution='&copy; OpenStreetMap contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <PickerEvents coordinates={coordinates} onPick={onPick} />
        {coordinates && (
          <CircleMarker
            center={[coordinates.latitude, coordinates.longitude]}
            radius={9}
            pathOptions={{ color: '#0E281D', weight: 2.5, fillColor: '#B49A60', fillOpacity: 0.95 }}
          />
        )}
      </MapContainer>
    </div>
  )
}

function PickerEvents({ coordinates, onPick }: {
  coordinates: { latitude: number; longitude: number } | null
  onPick: (coords: { latitude: number; longitude: number }) => void
}) {
  const map = useMap()
  useEffect(() => {
    const timer = window.setTimeout(() => map.invalidateSize(), 200)
    return () => window.clearTimeout(timer)
  }, [map])

  useEffect(() => {
    if (coordinates) {
      map.setView([coordinates.latitude, coordinates.longitude], Math.max(map.getZoom(), 14), { animate: true })
    }
  }, [coordinates?.latitude, coordinates?.longitude, map])

  useMapEvents({
    click(event) {
      onPick({
        latitude: Number(event.latlng.lat.toFixed(6)),
        longitude: Number(event.latlng.lng.toFixed(6)),
      })
    },
  })
  return null
}

function ReportForm({ user, onSubmit, onLogin, busy }: {
  user: User | null
  onSubmit: (e: FormEvent<HTMLFormElement>) => void
  onLogin: () => void
  busy: boolean
}) {
  const [allowGps, setAllowGps] = useState(false)
  useEffect(() => { let active = true; api.health().then(result => { if (active) setAllowGps(result.mode === 'private') }).catch(() => {}); return () => { active = false } }, [])
  const [photoName, setPhotoName] = useState('')
  const [location, setLocation] = useState('')
  const [gmapsUrl, setGmapsUrl] = useState('')
  const [latInput, setLatInput] = useState('')
  const [lngInput, setLngInput] = useState('')
  const [coordinates, setCoordinates] = useState<{ latitude: number; longitude: number } | null>(null)
  const [locationState, setLocationState] = useState<'idle' | 'detecting' | 'found' | 'error'>('idle')
  const [locationMessage, setLocationMessage] = useState('')

  async function applyCoordinates(
    found: { latitude: number; longitude: number },
    shouldReverseGeocode = true,
    statusText?: string,
    overwriteLocation = true,
  ) {
    setCoordinates(found)
    setLatInput(found.latitude.toFixed(6))
    setLngInput(found.longitude.toFixed(6))
    setGmapsUrl(mapsUrl(found))
    setLocationState('found')
    setLocationMessage(statusText || `Exact GPS pinned: ${found.latitude.toFixed(5)}, ${found.longitude.toFixed(5)}`)
    if (shouldReverseGeocode && allowGps) {
      try {
        const address = await reverseGeocode(found)
        const hasSpecificPlace = Object.keys(address.address).some(key => key !== 'country' && key !== 'country_code')
        const formatted = hasSpecificPlace
          ? formatAddress(address.address, address.displayName || `${found.latitude.toFixed(5)}, ${found.longitude.toFixed(5)}`)
          : ''
        if (formatted) {
          setLocation(prev => (overwriteLocation || !prev.trim()) ? formatted : prev)
        }
      } catch {
        setLocation(prev => prev || `${found.latitude.toFixed(5)}, ${found.longitude.toFixed(5)}`)
      }
    }
  }

  async function detectLocation() {
    if (!allowGps) return
    setLocationState('detecting')
    setLocationMessage('Detecting your current GPS position…')
    try {
      const found = await getCurrentLocation()
      await applyCoordinates(found, true, `Device GPS captured (${found.latitude.toFixed(5)}, ${found.longitude.toFixed(5)}).`, true)
    } catch (error) {
      setLocationState('error')
      setLocationMessage(error instanceof Error ? error.message : 'Unable to fetch your location. Click the map or enter coordinates manually.')
    }
  }

  async function lookupArea() {
    if (!location.trim()) {
      setLocationState('error')
      setLocationMessage('Type a street, neighborhood, or city in the location field first.')
      return
    }
    setLocationState('detecting')
    setLocationMessage(`Locating "${location.trim()}"…`)
    try {
      const result = await forwardGeocode(location)
      await applyCoordinates(
        { latitude: result.latitude, longitude: result.longitude },
        false,
        `Coordinates matched for area (${result.latitude.toFixed(5)}, ${result.longitude.toFixed(5)}).`,
      )
      setLocation(result.displayName)
    } catch (error) {
      setLocationState('error')
      setLocationMessage(error instanceof Error ? error.message : 'Could not find coordinates for that address.')
    }
  }

  function handleCoordInput(nextLat: string, nextLng: string) {
    setLatInput(nextLat)
    setLngInput(nextLng)
    if (!nextLat.trim() && !nextLng.trim()) {
      setCoordinates(null)
      setLocationState('idle')
      setLocationMessage('')
      return
    }
    const lat = Number(nextLat)
    const lng = Number(nextLng)
    if (nextLat.trim() !== '' && nextLng.trim() !== '' && isValidCoordinates(lat, lng)) {
      const clean = { latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)) }
      setCoordinates(clean)
      setGmapsUrl(mapsUrl(clean))
      setLocationState('found')
      setLocationMessage(`Exact GPS pinned: ${clean.latitude.toFixed(5)}, ${clean.longitude.toFixed(5)}`)
    }
  }

  function handleGmapsChange(value: string) {
    setGmapsUrl(value)
    const parsed = parseCoordinatesFromGoogleMapsUrl(value)
    if (parsed) {
      setCoordinates(parsed)
      setLatInput(parsed.latitude.toFixed(6))
      setLngInput(parsed.longitude.toFixed(6))
      setLocationState('found')
      setLocationMessage(`Extracted GPS from Google Maps link: ${parsed.latitude.toFixed(5)}, ${parsed.longitude.toFixed(5)}`)
    }
  }

  function clearGps() {
    setCoordinates(null)
    setLatInput('')
    setLngInput('')
    setLocationState('idle')
    setLocationMessage('')
  }

  return (
    <div className="page-wrap">
      <PageTitle eyebrow="New Submission" title="Report an issue" text="Provide accurate GPS coordinates and field evidence to log a neighborhood environmental concern." />
      {!user && (
        <div className="signin-hint">
          <ShieldCheck size={19} />
          <span><b>Sign in to submit your report</b><small>Registered accounts keep submissions verified and allow status tracking.</small></span>
          <button className="button button-dark button-small" onClick={onLogin}><LogIn size={15} /> Log in</button>
        </div>
      )}
      <form className="report-form panel" onSubmit={onSubmit}>
        <div className="form-intro form-section-heading">
          <span className="step-number" aria-hidden="true">01</span>
          <div>
            <h2>Issue details</h2>
            <p>Specify the category, severity, and exact GPS location. Attaching a photo helps field verification.</p>
          </div>
        </div>
        <div className="form-grid">
          <label className="field"><span>Issue type <i>*</i></span><select name="type" required defaultValue=""><option value="" disabled>Choose a category</option>{issueTypes.map(x => <option key={x} value={x}>{x}</option>)}</select></label>
          <label className="field"><span>Severity <i>*</i></span><select name="severity" required defaultValue="Medium"><option>Low</option><option>Medium</option><option>High</option></select></label>
          <label className="field field-full"><span>Description <i>*</i></span><textarea name="description" required minLength={12} maxLength={1000} placeholder="Describe what is happening and any details relevant to field resolution." rows={4} /><small>Keep descriptions factual and avoid sharing private personal information.</small></label>

          <div className="form-section-heading field-full"><span className="step-number" aria-hidden="true">02</span><div><h2>Pin the location</h2><p>Give a precise location to support field review.</p></div></div>
          <div className="field field-full">
            <span>Location or area <i>*</i></span>
            <div className="location-input-row">
              <div className="input-icon location-input-grow">
                <MapPin size={17} />
                <input name="location" required maxLength={180} placeholder="Street, landmark, neighborhood (e.g. Bandra West, Mumbai)" value={location} onChange={e => setLocation(e.target.value)} />
              </div>
              <button type="button" className="button button-plain" onClick={lookupArea} disabled={!allowGps || locationState === 'detecting'}>
                <Crosshair size={15} /> Find GPS for Area
              </button>
            </div>
          </div>

          <div className="field field-full location-capture">
            <div className="location-capture-top">
              <div>
                <span className="gps-title"><Compass size={15} /> Exact GPS coordinates</span>
                <small>{allowGps ? 'Use device GPS, click anywhere on the map to drop a pin, or enter coordinates below.' : 'Demo: use a fictional location and manually drop a pin or enter coordinates. Device GPS and address lookup are disabled.'}</small>
              </div>
              <div className="gps-actions">
                <button type="button" className="button button-dark button-small" onClick={detectLocation} disabled={!allowGps || locationState === 'detecting'}>
                  <Navigation size={14} /> {locationState === 'detecting' ? 'Detecting…' : 'Use Current Location'}
                </button>
                {coordinates && (
                  <button type="button" className="button button-plain button-small" onClick={clearGps}>
                    Clear Pin
                  </button>
                )}
              </div>
            </div>

            <LocationPickerMap
              coordinates={coordinates}
              onPick={picked => void applyCoordinates(picked, true, undefined, false)}
            />

            <div className="gps-coord-grid">
              <label className="field">
                <span>Latitude</span>
                <input
                  name="latitude"
                  type="number"
                  step="any"
                  min={-90}
                  max={90}
                  placeholder="e.g. 19.059600"
                  value={latInput}
                  onChange={e => handleCoordInput(e.target.value, lngInput)}
                />
              </label>
              <label className="field">
                <span>Longitude</span>
                <input
                  name="longitude"
                  type="number"
                  step="any"
                  min={-180}
                  max={180}
                  placeholder="e.g. 72.829500"
                  value={lngInput}
                  onChange={e => handleCoordInput(latInput, e.target.value)}
                />
              </label>
            </div>

            <small className={locationState === 'error' ? 'location-error' : locationState === 'found' ? 'location-success' : ''} role={locationState === 'error' ? 'alert' : 'status'}>
              {locationMessage || (allowGps ? 'Click on the map to drop a GPS pin automatically, or use Current Location.' : 'For this demo, use a fictional pin such as latitude 0, longitude 0.')}
            </small>
          </div>

          <label className="field field-full">
            <span>Google Maps link <i>*</i></span>
            <div className="input-icon">
              <ExternalLink size={17} />
              <input name="gmaps_url" type="url" required placeholder="Auto-filled from GPS pin, or paste a Google Maps link" value={gmapsUrl} onChange={e => handleGmapsChange(e.target.value)} />
            </div>
            <small>{safeMapLink(gmapsUrl) ? <a href={safeMapLink(gmapsUrl)} target="_blank" rel="noreferrer">Open pinned location in Google Maps</a> : 'Auto-generated when you drop a pin or detect location—or paste any Google Maps link.'}</small>
          </label>
          <div className="form-section-heading field-full"><span className="step-number" aria-hidden="true">03</span><div><h2>Field evidence</h2><p>Add an observation date and optional photo.</p></div></div>
          <label className="field"><span>Date observed</span><input type="date" name="date" defaultValue={new Date().toISOString().slice(0, 10)} /></label>
          <div className="field"><span>Photo evidence</span><label className="upload-box"><Upload size={17} /><span>{photoName || 'Upload JPG, PNG, or WebP photo'}</span><input type="file" name="photo" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={e => setPhotoName(e.target.files?.[0]?.name || '')} /></label></div>
        </div>
        <div className="form-footer"><span><ShieldCheck size={16} /> Reviewed for status updates after submission.</span><button className="button button-dark" disabled={busy}>{busy ? 'Submitting…' : 'Submit Report'} {!busy && <ArrowRight size={16} />}</button></div>
      </form>
      <p className="form-footnote"><i>*</i> Required fields · In the public demo, use synthetic information only.</p>
    </div>
  )
}

function ReportsView({ reports, user, search, setSearch, status, setStatus, issueType, setIssueType, feedScope, setFeedScope, sortBy, setSortBy, onVerify, onOpen, onCreate }: {
  reports: Report[]
  user: User | null
  search: string
  setSearch: (s: string) => void
  status: string
  setStatus: (s: string) => void
  issueType: string
  setIssueType: (s: string) => void
  feedScope: 'all' | 'mine'
  setFeedScope: (scope: 'all' | 'mine') => void
  sortBy: CommunitySort
  setSortBy: (sort: CommunitySort) => void
  onVerify: (r: Report) => void
  onOpen: (r: Report) => void
  onCreate: () => void
}) {
  return (
    <div className="page-wrap">
      <PageTitle
        eyebrow="Neighborhood Feed"
        title="Community reports"
        text="Explore all neighborhood environmental issues, verify reports near you, and inspect before-and-after cleanup outcomes."
        action={<button className="button button-dark" onClick={onCreate}><Plus size={16} /> New Report</button>}
      />
      <div className="feed-controls">
        {user && (
          <div className="scope-tabs" role="tablist" aria-label="Report visibility scope">
            <button type="button" role="tab" aria-selected={feedScope === 'all'} className={feedScope === 'all' ? 'active' : ''} onClick={() => setFeedScope('all')}>
              All Neighborhood Reports
            </button>
            <button type="button" role="tab" aria-selected={feedScope === 'mine'} className={feedScope === 'mine' ? 'active' : ''} onClick={() => setFeedScope('mine')}>
              My Reports
            </button>
          </div>
        )}
      </div>
      <div className="toolbar panel">
        <div className="search-box">
          <Search size={17} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search reports or locations" aria-label="Search reports" />
        </div>
        <label className="select-filter">
          <Filter size={15} />
          <select value={status} onChange={e => setStatus(e.target.value)} aria-label="Filter by status">
            <option>All</option><option>Pending</option><option>In Progress</option><option>Resolved</option>
          </select>
        </label>
        <label className="select-filter">
          <SlidersHorizontal size={15} />
          <select value={issueType} onChange={e => setIssueType(e.target.value)} aria-label="Filter by issue type">
            <option>All issues</option>
            {issueTypes.map(t => <option key={t}>{t}</option>)}
          </select>
        </label>
        <label className="select-filter">
          <ArrowUpDown size={15} />
          <select value={sortBy} onChange={e => setSortBy(e.target.value as CommunitySort)} aria-label="Sort community reports">
            <option value="recent">Most Recent</option>
            <option value="verified">Most Verified</option>
          </select>
        </label>
      </div>
      <div className="results-meta">
        <span className="tabular-nums"><b>{reports.length}</b> {reports.length === 1 ? 'report' : 'reports'} in feed</span>
        <span>Community verification feed</span>
      </div>
      <div className="reports-table panel">
        <div className="table-header"><span>Issue</span><span>Location</span><span>Verify</span><span>Status</span><span>Date</span><span /></div>
        {reports.map(r => (
          <div
            className="table-row"
            key={r.id}
            onClick={() => onOpen(r)}
          >
            <button type="button" className="table-issue table-issue-button" onClick={e => { e.stopPropagation(); onOpen(r) }} aria-label={`Open report ${r.id}`}>
              <span className={`issue-symbol issue-${r.type.toLowerCase()}`}><IssueGlyph type={r.type} /></span>
              <span>
                <b>
                  {r.type} concern
                  {r.resolution_photo_url && <span className="proof-tag"> · Before &amp; After</span>}
                </b>
                <small className="tabular-nums">{r.id} · {r.submitter || 'Community member'} · <span className={`sev-label sev-${r.severity.toLowerCase()}`}>{r.severity}</span></small>
              </span>
            </button>
            <span className="table-location"><MapPin size={14} />{r.location}</span>
            <span>
              <button
                type="button"
                className={`verify-pill ${r.verified_by_me ? 'active' : ''}`}
                onClick={e => { e.stopPropagation(); onVerify(r) }}
                aria-label={r.verified_by_me ? `Remove verification on ${r.id}` : `Verify ${r.id}`}
                aria-pressed={Boolean(r.verified_by_me)}
              >
                <ThumbsUp size={13} />
                <span className="tabular-nums">{r.verifications_count ?? 0}</span>
              </button>
            </span>
            <span><StatusLabel status={r.status} /></span>
            <span className="table-date tabular-nums">{readableDate(r.created_at)}</span>
            <ChevronRight size={16} className="row-arrow" />
          </div>
        ))}
        {reports.length === 0 && (
          <div className="empty-state">
            <span><Search size={20} /></span>
            <b>No reports match those filters</b>
            <p>Try adjusting your search query, switching feed scope, or resetting status filters.</p>
            <button className="link-button" onClick={() => { setSearch(''); setStatus('All'); setIssueType('All issues'); setFeedScope('all') }}>Clear filters <X size={14} /></button>
          </div>
        )}
      </div>
    </div>
  )
}

const reportTypeToMapCategory: Record<string, EnvironmentalIssue['category']> = {
  Waste: 'Garbage',
  Water: 'Water Pollution',
  Air: 'Air Pollution',
  Noise: 'Noise Pollution',
  Trees: 'Tree Cutting',
  Drainage: 'Water Pollution',
  Other: 'Illegal Dumping',
}

function MapView({ reports, issueType, setIssueType, status, setStatus: _setStatus, onOpen }: { reports: Report[]; issueType: string; setIssueType: (s: string) => void; status: string; setStatus: (s: string) => void; onOpen: (r: Report) => void }) {
  const [level, setLevel] = useState<'india' | 'state' | 'city'>('india')
  const [selectedState, setSelectedState] = useState<string | null>(null)
  const [selectedCity, setSelectedCity] = useState<string | null>(null)
  const [selectedBounds, setSelectedBounds] = useState<[[number, number], [number, number]] | null>(null)
  const [search, setSearch] = useState('')
  const stateData = selectedState ? stateIssueData.find(item => item.stateName === selectedState) : null

  const combinedIssues = useMemo(() => {
    const liveIds = new Set(environmentalIssues.map(item => item.id))
    const liveIssues: EnvironmentalIssue[] = reports
      .filter(r => r.latitude != null && r.longitude != null && !liveIds.has(r.id))
      .map(r => {
        const parts = r.location.split(',').map(p => p.trim()).filter(Boolean)
        return {
          id: r.id,
          title: `${r.type} concern (${r.id})`,
          category: reportTypeToMapCategory[r.type] || 'Illegal Dumping',
          state: selectedState || 'Maharashtra',
          city: parts[parts.length - 1] || 'Mumbai',
          locality: parts[1] || parts[0] || r.location,
          roadName: parts[0] || r.location,
          latitude: Number(r.latitude),
          longitude: Number(r.longitude),
          imageUrl: r.photo_url || '',
          description: r.description,
          status: r.status,
          createdAt: r.created_at,
        }
      })
    return [...liveIssues, ...environmentalIssues]
  }, [reports, selectedState])

  const visibleIssues = combinedIssues.filter(issue => (issueType === 'All issues' || issue.category === issueType) && (status === 'All' || issue.status === status))
  const scopedIssues = selectedCity ? visibleIssues.filter(issue => issue.city === selectedCity) : selectedState ? visibleIssues.filter(issue => issue.state === selectedState) : visibleIssues
  const stats = { total: scopedIssues.length, resolved: scopedIssues.filter(i => i.status === 'Resolved').length, pending: scopedIssues.filter(i => i.status !== 'Resolved').length, critical: scopedIssues.filter(i => i.category === 'Air Pollution').length }
  const searchResults = search.trim() ? [...cityPoints.filter(city => `${city.state} ${city.city} ${city.district}`.toLowerCase().includes(search.toLowerCase())), ...combinedIssues.filter(issue => `${issue.state} ${issue.city} ${issue.locality} ${issue.roadName}`.toLowerCase().includes(search.toLowerCase()))].slice(0, 6) : []
  function chooseState(name: string, bounds: [[number, number], [number, number]]) { setSelectedState(name); setSelectedCity(null); setSelectedBounds(bounds); setLevel('state') }
  function resetMap() { setSelectedState(null); setSelectedCity(null); setSelectedBounds(null); setLevel('india') }
  return (
    <div className="page-wrap map-page">
      <PageTitle eyebrow="National Monitoring" title="India issue map" text="Drill down from national coverage to states, cities, and exact reported GPS locations." />
      <div className="map-toolbar panel">
        <div>
          <span className="eyebrow">{level === 'india' ? 'India' : `${selectedState}${selectedCity ? ` / ${selectedCity}` : ''}`}</span>
          <small>{level === 'india' ? '36 states and union territories' : level === 'state' ? 'District and city reporting view' : 'Exact GPS issue locations'}</small>
        </div>
        <label className="gis-search"><Search size={15} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search state, city, area or road" aria-label="Search state, city, area or road" /></label>
        <label className="select-filter"><Filter size={15} /><select aria-label="Filter map issues" value={issueType} onChange={e => setIssueType(e.target.value)}><option>All issues</option>{['Garbage', 'Air Pollution', 'Water Pollution', 'Illegal Dumping', 'Tree Cutting', 'Noise Pollution'].map(t => <option key={t}>{t}</option>)}</select></label>
        <button className="map-reset" onClick={() => level === 'city' ? (setSelectedCity(null), setLevel('state')) : resetMap()} disabled={level === 'india'}>{level === 'city' ? 'Back to state' : 'India view'}</button>
      </div>
      {searchResults.length > 0 && (
        <div className="map-search-results">
          {searchResults.map(result => 'state' in result && 'city' in result && 'roadName' in result
            ? <button key={result.id} onClick={() => { setSearch(''); setSelectedState(result.state); setSelectedCity(result.city); setLevel('city') }}><b>{result.title}</b><small>{result.city} · {result.locality} · {result.roadName}</small></button>
            : <button key={`${result.state}-${result.city}`} onClick={() => { setSearch(''); setSelectedState(result.state); setSelectedCity(result.city); setLevel('city') }}><b>{result.city}</b><small>{result.state} · {result.district}</small></button>)}
        </div>
      )}
      <div className="map-stat-row">
        <div><b className="tabular-nums">{stats.total}</b><span>Total reports</span></div>
        <div><b className="tabular-nums">{stats.resolved}</b><span>Resolved</span></div>
        <div><b className="tabular-nums">{stats.pending}</b><span>Pending</span></div>
        <div><b className="tabular-nums">{stats.critical}</b><span>Critical</span></div>
      </div>
      <div className="map-layout gis-layout">
        <div className="map-canvas india-map gis-map">
          <MapContainer center={[22.5, 79]} zoom={5} minZoom={4} maxZoom={18} maxBounds={[[4, 65], [39, 101]]} maxBoundsViscosity={0.9} zoomControl={false} scrollWheelZoom>
            <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <MapController level={level} bounds={selectedBounds} city={selectedCity ? cityPoints.find(item => item.city === selectedCity && item.state === selectedState) : null} />
            <StateBoundaryLayer selectedState={selectedState || undefined} onSelect={chooseState} />
            <CityLayer level={level} state={selectedState} onSelect={(city) => { setSelectedCity(city); setLevel('city') }} />
            <IssueMarkers issues={scopedIssues} onOpen={issue => {
              const matched = reports.find(r => r.id === issue.id)
              onOpen(matched || { id: issue.id, user_id: 'map', type: issue.category, description: issue.description, location: `${issue.roadName}, ${issue.locality}`, latitude: issue.latitude, longitude: issue.longitude, severity: issue.category === 'Air Pollution' ? 'High' : 'Medium', status: issue.status, photo_url: issue.imageUrl || null, created_at: issue.createdAt, updated_at: issue.createdAt, submitter: 'Environmental monitoring feed' })
            }} />
            <ZoomControl position="topright" />
          </MapContainer>
          <div className="map-stamp"><MapPin size={13} /> India OpenStreetMap Layer</div>
          <div className="severity-legend">
            <b>Issue Markers</b>
            <span><i className="marker-dot garbage" /> Garbage</span>
            <span><i className="marker-dot air" /> Air pollution</span>
            <span><i className="marker-dot water" /> Water pollution</span>
            <span><i className="marker-dot land" /> Illegal dumping</span>
          </div>
        </div>
        <aside className="state-panel panel" aria-live="polite">
          {stateData ? <StateDetail state={stateData} reports={scopedIssues} onClose={resetMap} /> : (
            <div className="state-empty">
              <MapPin size={22} />
              <span className="eyebrow">{level === 'india' ? 'India Overview' : 'Map Detail'}</span>
              <h2>{level === 'india' ? 'Select a state' : 'Select a city'}</h2>
              <p>{level === 'india' ? 'Click any state boundary on the map to zoom into its districts and cities.' : 'Select a city marker to inspect exact issue coordinates.'}</p>
              <div className="detail-hint"><ShieldCheck size={16} /> OpenStreetMap roads, localities, and landmarks remain visible underneath.</div>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}

function MapController({ level, bounds, city }: { level: 'india' | 'state' | 'city'; bounds: [[number, number], [number, number]] | null; city: CityPoint | null | undefined }) {
  const map = useMap()
  useEffect(() => {
    if (city) map.setView([city.latitude, city.longitude], 12, { animate: true })
    else if (level === 'state' && bounds) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 8, animate: true })
    else if (level === 'india') map.setView([22.5, 79], 5, { animate: true })
  }, [level, bounds, city, map])
  return null
}

let cachedIndiaGeoJson: GeoJsonObject | null = null

function StateBoundaryLayer({ selectedState, onSelect }: { selectedState?: string; onSelect: (state: string, bounds: [[number, number], [number, number]]) => void }) {
  const map = useMap()
  const [zoom, setZoom] = useState(map.getZoom())
  const [geoData, setGeoData] = useState<GeoJsonObject | null>(cachedIndiaGeoJson)
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) })
  useEffect(() => {
    if (cachedIndiaGeoJson) return
    let active = true
    fetch('/geo/india-states.json')
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (!data) return
        cachedIndiaGeoJson = data as GeoJsonObject
        if (active) setGeoData(cachedIndiaGeoJson)
      })
      .catch(() => {})
    return () => { active = false }
  }, [])
  if (!geoData) return null
  return (
    <GeoJSON
      key={`${selectedState || 'none'}-${zoom >= 8}`}
      data={geoData}
      style={feature => {
        const rawName = feature?.properties?.st_nm || feature?.properties?.NAME_1 || ''
        const stateName = stateNameAliases[rawName] || rawName
        return { color: stateName === selectedState ? '#163B2B' : '#526158', weight: stateName === selectedState ? 2.4 : 1.0, fillColor: stateName === selectedState ? '#A8B89A' : '#F6F2E8', fillOpacity: stateName === selectedState ? 0.22 : 0 }
      }}
      onEachFeature={(feature, layer) => {
        const rawName = feature.properties?.st_nm || feature.properties?.NAME_1 || 'India'
        const stateName = stateNameAliases[rawName] || rawName
        const issue = nationalIssues.find(item => item.state === stateName)
        layer.bindTooltip(`<b>${stateName}</b><br />${issue?.issue || 'No issue summary'}`, { sticky: true, permanent: zoom >= 8, direction: 'top', className: 'state-tooltip' })
        layer.on({
          mouseover: event => event.target.setStyle({ weight: 2.4, color: '#163B2B', fillColor: '#A8B89A', fillOpacity: 0.26 }),
          mouseout: event => event.target.setStyle({ weight: stateName === selectedState ? 2.4 : 1.0, color: stateName === selectedState ? '#163B2B' : '#526158', fillColor: stateName === selectedState ? '#A8B89A' : '#F6F2E8', fillOpacity: stateName === selectedState ? 0.22 : 0 }),
          click: () => {
            const b = (layer as unknown as { getBounds: () => { getSouth: () => number; getWest: () => number; getNorth: () => number; getEast: () => number } }).getBounds()
            onSelect(stateName, [[b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()]])
          },
        })
      }}
    />
  )
}

function CityLayer({ level, state, onSelect }: { level: 'india' | 'state' | 'city'; state: string | null; onSelect: (city: string) => void }) {
  if (level !== 'state' || !state) return null
  return (
    <>
      {cityPoints.filter(city => city.state === state).map(city => (
        <CircleMarker key={`${city.state}-${city.city}`} center={[city.latitude, city.longitude]} radius={city.reportCount > 0 ? 13 : 9} pathOptions={{ color: '#FCF9F2', weight: 2, fillColor: '#163B2B', fillOpacity: 0.95 }} eventHandlers={{ click: () => onSelect(city.city) }}>
          <Popup>
            <div className="map-popup">
              <b>{city.city}</b>
              <span>{city.district} district</span>
              <strong className="tabular-nums">{city.reportCount} reports</strong>
              <button className="map-popup-action" onClick={() => onSelect(city.city)}>Open city</button>
            </div>
          </Popup>
        </CircleMarker>
      ))}
    </>
  )
}

function IssueMarkers({ issues, onOpen }: { issues: EnvironmentalIssue[]; onOpen: (issue: EnvironmentalIssue) => void }) {
  const map = useMap()
  const [zoom, setZoom] = useState(map.getZoom())
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) })
  const clusters = zoom < 12
    ? Object.values(issues.reduce<Record<string, { lat: number; lng: number; items: EnvironmentalIssue[] }>>((acc, issue) => {
        const key = `${Math.floor(issue.latitude * 20)}-${Math.floor(issue.longitude * 20)}`
        const group = acc[key] || { lat: 0, lng: 0, items: [] }
        group.lat += issue.latitude
        group.lng += issue.longitude
        group.items.push(issue)
        acc[key] = group
        return acc
      }, {})).map(group => ({ ...group, lat: group.lat / group.items.length, lng: group.lng / group.items.length }))
    : issues.map(issue => ({ lat: issue.latitude, lng: issue.longitude, items: [issue] }))
  return (
    <>
      {clusters.map(cluster => (
        <CircleMarker key={cluster.items.map(item => item.id).join('-')} center={[cluster.lat, cluster.lng]} radius={cluster.items.length > 1 ? 15 : 8} pathOptions={{ color: '#FCF9F2', weight: 2, fillColor: cluster.items.length > 1 ? '#0E281D' : cluster.items[0].category === 'Air Pollution' ? '#9B3C2B' : cluster.items[0].category === 'Garbage' ? '#B49A60' : cluster.items[0].category === 'Water Pollution' ? '#2C5F6E' : '#163B2B', fillOpacity: 0.95 }} eventHandlers={{ click: () => cluster.items.length === 1 && onOpen(cluster.items[0]) }}>
          <Popup>{cluster.items.length > 1 ? <div className="map-popup"><b>{cluster.items.length} issue reports</b><span>Zoom in to inspect exact road locations.</span></div> : <IssuePopup issue={cluster.items[0]} />}</Popup>
        </CircleMarker>
      ))}
    </>
  )
}

function IssuePopup({ issue }: { issue: EnvironmentalIssue }) {
  return (
    <div className="map-popup issue-popup">
      {issue.imageUrl ? <img src={mediaUrl(issue.imageUrl)} alt="Report" referrerPolicy="no-referrer" /> : <div className="issue-image-placeholder">No report image attached</div>}
      <b>{issue.title}</b>
      <span>{issue.category} · {issue.status}</span>
      <span>{issue.description}</span>
      <small className="tabular-nums"><strong>GPS:</strong> {issue.latitude.toFixed(5)}, {issue.longitude.toFixed(5)}</small>
      <small><strong>Road:</strong> {issue.roadName}, {issue.locality}</small>
      <small className="tabular-nums"><strong>Date:</strong> {readableDate(issue.createdAt)}</small>
    </div>
  )
}

function StateDetail({ state, reports, onClose }: { state: StateIssueData; reports: EnvironmentalIssue[]; onClose: () => void }) {
  const issue = nationalIssues.find(item => item.state === state.stateName)
  return (
    <div className="state-detail">
      <div className="state-detail-head">
        <div><span className="eyebrow">State / Union Territory</span><h2>{state.stateName}</h2></div>
        <button className="panel-close" onClick={onClose} aria-label="Close state detail"><X size={16} /></button>
      </div>
      <div className="severity-summary">
        <span>Priority: {state.severity}</span>
        <b>{issue?.issue}</b>
      </div>
      <div className="state-stats">
        <div><b className="tabular-nums">{reports.length}</b><small>Total reports</small></div>
        <div><b className="tabular-nums">{reports.filter(r => r.status === 'Resolved').length}</b><small>Resolved</small></div>
        <div><b className="tabular-nums">{reports.filter(r => r.status !== 'Resolved').length}</b><small>Pending</small></div>
      </div>
      <div className="detail-section"><span className="eyebrow">Primary Environmental Risk</span><p>{issue?.summary || 'No issue summary available.'}</p></div>
      <div className="detail-section">
        <span className="eyebrow">Recent Reports</span>
        {reports.length ? reports.slice(0, 3).map(report => <div className="mini-report" key={report.id}><b>{report.category} · {report.status}</b><small>{report.roadName}, {report.locality}</small></div>) : <p className="detail-muted">No local reports logged in this state feed.</p>}
      </div>
      <div className="sdg-impact">
        <span className="eyebrow">SDG Alignment</span>
        <p>SDG 3 Good Health · SDG 6 Clean Water · SDG 11 Sustainable Cities · SDG 13 Climate Action</p>
      </div>
      <a className="source-link" href={issue?.sourceUrl} target="_blank" rel="noreferrer">Reference source: {issue?.source} <ExternalLink size={13} /></a>
    </div>
  )
}

function Analytics({ reports, stats }: { reports: Report[]; stats: { total: number; pending: number; progress: number; resolved: number } }) {
  const cats = issueTypes.map((type, i) => ({ type, count: reports.filter(r => r.type === type).length, fill: CHART_COLORS[i % CHART_COLORS.length] }))
  const maxCount = Math.max(1, ...cats.map(category => category.count))
  return (
    <div className="page-wrap">
      <PageTitle eyebrow="Analytics" title="Community insights" text="Breakdown of submitted reports by category and resolution state." />
      <div className="stat-grid">
        <StatTile label="Total Reports" value={stats.total} icon={FileText} tone="green" />
        <StatTile label="Pending" value={stats.pending} icon={Clock3} tone="gold" />
        <StatTile label="In Progress" value={stats.progress} icon={Activity} tone="blue" />
        <StatTile label="Resolved" value={stats.resolved} icon={CheckCircle2} tone="green" />
      </div>
      <div className="analytics-grid">
        <section className="panel chart-panel">
          <div className="panel-head">
            <div><span className="eyebrow">Categories</span><h2>Reports by issue type</h2></div>
            <span className="period-label">Active dataset</span>
          </div>
          <div className="category-chart" aria-label="Report categories">
            {cats.map(category => (
              <div className="category-chart-row" key={category.type}>
                <span>{category.type}</span>
                <span className="category-track" aria-hidden="true"><span style={{ width: `${category.count / maxCount * 100}%`, background: category.fill }} /></span>
                <b className="tabular-nums">{category.count}</b>
              </div>
            ))}
          </div>
          <p className="chart-note">Calculated live from currently loaded community report records.</p>
        </section>
        <section className="panel rate-panel">
          <div className="panel-head">
            <div><span className="eyebrow">Follow-Through</span><h2>Resolution rate</h2></div>
            <span className="rate-icon"><Check size={16} /></span>
          </div>
          <StatusBreakdown stats={stats} />
        </section>
      </div>
    </div>
  )
}

function SdgPage() {
  return (
    <div className="page-wrap">
      <PageTitle eyebrow="Global Framework" title="Sustainable cities & climate action" text="EcoReport supports transparent civic participation aligned with UN Sustainable Development Goals." />
      <div className="sdg-grid">
        <article className="sdg-card sdg-11">
          <div className="sdg-top"><span className="sdg-number tabular-nums">11</span><span className="sdg-wordmark">Sustainable Cities &amp; Communities</span></div>
          <div className="sdg-card-body">
            <span className="eyebrow">Target Alignment</span>
            <h2>Make cities inclusive, safe, resilient, and sustainable.</h2>
            <p>Gives residents a structured way to document local infrastructure, sanitation, and shared public space issues.</p>
            <div className="sdg-points">
              <span><Check size={15} /> Direct neighborhood reporting</span>
              <span><Check size={15} /> Geotagged verification</span>
              <span><Check size={15} /> Transparent status timelines</span>
            </div>
          </div>
        </article>
        <article className="sdg-card sdg-13">
          <div className="sdg-top"><span className="sdg-number tabular-nums">13</span><span className="sdg-wordmark">Climate Action</span></div>
          <div className="sdg-card-body">
            <span className="eyebrow">Target Alignment</span>
            <h2>Strengthen resilience to climate and environmental hazards.</h2>
            <p>Turns localized air, water, and urban canopy observations into searchable datasets for early intervention.</p>
            <div className="sdg-points">
              <span><Check size={15} /> Regional risk visibility across 36 states &amp; UTs</span>
              <span><Check size={15} /> Pattern discovery across wards</span>
              <span><Check size={15} /> Community-supported environmental monitoring</span>
            </div>
          </div>
        </article>
      </div>
      <div className="sdg-note">
        <Globe2 size={18} />
        <span><b>Platform Note</b><small>EcoReport is an independent civic environmental reporting platform supporting community awareness and local transparency.</small></span>
      </div>
    </div>
  )
}

function AuthModal({ mode, setMode, busy, error, apiReady, onClose, onSubmit }: {
  mode: 'user-login' | 'admin-login' | 'signup'
  setMode: (m: 'user-login' | 'admin-login' | 'signup') => void
  busy: boolean
  error: string
  apiReady: boolean
  onClose: () => void
  onSubmit: (e: FormEvent<HTMLFormElement>) => void
}) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  function switchMode(next: 'user-login' | 'admin-login' | 'signup') {
    setMode(next)
    setEmail('')
    setPassword('')
    setName('')
  }

  return (
    <motion.div className="modal-backdrop" role="presentation" onMouseDown={(e: MouseEvent<HTMLDivElement>) => { if (e.target === e.currentTarget) onClose() }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.section className="auth-modal" tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="auth-title" initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.98 }} transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}>
        <button className="modal-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        <div className="auth-emblem"><Leaf size={20} /></div>
        <h2 id="auth-title">{mode === 'signup' ? 'Create an account' : mode === 'admin-login' ? 'Administrator sign in' : 'Sign in to EcoReport'}</h2>
        <p>{mode === 'signup' ? 'Create a fictional demo account using an example.invalid email to practise reporting.' : mode === 'admin-login' ? 'Sign in to manage all submitted reports, record audit notes, and view registered accounts.' : 'Access your submitted reports and track resolution progress.'}</p>
        {!apiReady && (
          <div className="backend-hint">
            <CircleHelp size={16} />
            <span>
              <b>Service unavailable</b>
              <small>API connection is not configured.</small>
            </span>
          </div>
        )}
        <div className="auth-tabs">
          <button type="button" aria-pressed={mode === 'user-login'} className={mode === 'user-login' ? 'active' : ''} onClick={() => switchMode('user-login')}>
            User Login
            {mode === 'user-login' && <motion.span layoutId="authTabLine" className="auth-tab-line" />}
          </button>
          <button type="button" aria-pressed={mode === 'admin-login'} className={mode === 'admin-login' ? 'active' : ''} onClick={() => switchMode('admin-login')}>
            Admin Login
            {mode === 'admin-login' && <motion.span layoutId="authTabLine" className="auth-tab-line" />}
          </button>
          <button type="button" aria-pressed={mode === 'signup'} className={mode === 'signup' ? 'active' : ''} onClick={() => switchMode('signup')}>
            Sign Up
            {mode === 'signup' && <motion.span layoutId="authTabLine" className="auth-tab-line" />}
          </button>
        </div>

        {mode !== 'signup' && (
          <div className="backend-hint">
            <ShieldCheck size={16} />
            <span><b>{mode === 'admin-login' ? 'Restricted administrator access' : 'Use your own account'}</b>
              <small>{mode === 'admin-login' ? 'Use credentials configured privately by the owner.' : 'Create a synthetic account for the public demo. Private accounts are provisioned by the owner.'}</small>
            </span>
          </div>
        )}

        <form onSubmit={onSubmit} className="auth-form">
          {mode === 'signup' && (
            <label className="field">
              <span>Full name</span>
              <input name="name" autoComplete="name" required placeholder="Your full name" value={name} onChange={e => setName(e.target.value)} />
            </label>
          )}
          <label className="field">
            <span>Email</span>
            <input name="email" type="email" autoComplete="email" required placeholder={mode === 'signup' ? 'you@example.invalid' : 'you@example.com'} value={email} onChange={e => setEmail(e.target.value)} />
          </label>
          <label className="field">
            <span>Password</span>
            <input name="password" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required minLength={8} placeholder="Minimum 8 characters" value={password} onChange={e => setPassword(e.target.value)} />
          </label>
          {error && <div className="form-error" role="alert">{error}</div>}
          <motion.button whileHover={{ y: -1 }} whileTap={{ scale: 0.99 }} className="button button-dark auth-submit" disabled={busy || !apiReady}>
            {busy ? 'Please wait…' : mode === 'signup' ? 'Create Account' : mode === 'admin-login' ? 'Sign In as Admin' : 'Sign In'}
            {apiReady && !busy && <ArrowRight size={16} />}
          </motion.button>
        </form>
        <small className="auth-privacy"><ShieldCheck size={14} /> Protected session authentication</small>
      </motion.section>
    </motion.div>
  )
}

function ReportModal({ report, canModerate, onVerify, onClose, onStatus }: {
  report: Report
  canModerate: boolean
  onVerify: (r: Report) => void
  onClose: () => void
  onStatus: (s: ReportStatus, note?: string, resolutionPhoto?: File | null) => Promise<void> | void
}) {
  const [nextStatus, setNextStatus] = useState<ReportStatus>(report.status)
  const [note, setNote] = useState('')
  const [resolutionPhoto, setResolutionPhoto] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    setNextStatus(report.status)
    setNote('')
    setResolutionPhoto(null)
  }, [report.id, report.status, report.updated_at])

  const proof = hasBeforeAfterProof(report)
  const verificationCount = report.verifications_count ?? 0
  const updates = report.updates || [{ id: 'created', report_id: report.id, changed_by: report.submitter || 'Community member', old_status: null, new_status: 'Pending' as ReportStatus, note: 'Report logged in the community registry.', created_at: report.created_at }]

  async function saveUpdate() {
    setSaving(true)
    try {
      const defaultNote = resolutionPhoto
        ? 'Cleanup verification photo attached by administrator.'
        : 'Status updated by administrator.'
      await onStatus(nextStatus, note.trim() || defaultNote, resolutionPhoto)
      setNote('')
      setResolutionPhoto(null)
    } finally {
      setSaving(false)
    }
  }

  return (
    <motion.div className="modal-backdrop" role="presentation" onMouseDown={(e: MouseEvent<HTMLDivElement>) => { if (e.target === e.currentTarget) onClose() }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.section className="detail-modal" tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="detail-title" initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.98 }} transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}>
        <button className="modal-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        <div className="detail-topline">
          <span className="eyebrow tabular-nums">Report {report.id}</span>
          <StatusLabel status={report.status} />
        </div>
        <div className="detail-title-line">
          <span className={`issue-symbol issue-${report.type.toLowerCase()}`}><IssueGlyph type={report.type} /></span>
          <div>
            <h2 id="detail-title">{report.type} concern</h2>
            <span className="tabular-nums">{report.severity} severity · {readableDate(report.created_at)}</span>
          </div>
        </div>
        <p className="detail-description">{report.description}</p>

        <div className="detail-verify-bar">
          <div>
            <b className="tabular-nums">{verificationCount} {verificationCount === 1 ? 'neighbor' : 'neighbors'} verified</b>
            <small>Confirming active issues prioritizes ward cleanup.</small>
          </div>
          <button
            type="button"
            className={`verify-pill verify-pill-lg ${report.verified_by_me ? 'active' : ''}`}
            onClick={() => onVerify(report)}
            aria-pressed={Boolean(report.verified_by_me)}
          >
            <ThumbsUp size={14} />
            <span>{report.verified_by_me ? 'Verified by you' : 'Verify Issue'}</span>
          </button>
        </div>

        {proof.isComparisonPair ? (
          <div className="before-after-section">
            <div className="before-after-head">
              <span className="eyebrow">Before &amp; After Proof</span>
              <small>Verified cleanup comparison</small>
            </div>
            <div className="before-after-grid">
              <figure className="proof-card">
                <span className="proof-badge">Before · Reported Issue</span>
                <img
                  src={mediaUrl(report.photo_url)}
                  alt={`Before photo for ${report.id}`}
                  referrerPolicy="no-referrer"
                  onError={event => { event.currentTarget.style.display = 'none'; event.currentTarget.parentElement?.classList.add('photo-load-failed') }}
                />
                <span className="proof-fallback">Before evidence could not be loaded.</span>
              </figure>
              <figure className="proof-card">
                <span className="proof-badge after">After · Verified Cleanup</span>
                <img
                  src={mediaUrl(report.resolution_photo_url)}
                  alt={`After cleanup proof for ${report.id}`}
                  referrerPolicy="no-referrer"
                  onError={event => { event.currentTarget.style.display = 'none'; event.currentTarget.parentElement?.classList.add('photo-load-failed') }}
                />
                <span className="proof-fallback">Resolution photo could not be loaded.</span>
              </figure>
            </div>
          </div>
        ) : proof.hasAnyProof ? (
          <div className="detail-photo">
            <span className={`proof-badge ${proof.hasAfter ? 'after' : ''}`}>
              {proof.hasAfter ? 'After · Verified Resolution Proof' : 'Reported Field Evidence'}
            </span>
            <img
              src={mediaUrl(report.resolution_photo_url || report.photo_url)}
              alt={`Uploaded evidence for ${report.id}`}
              referrerPolicy="no-referrer"
              onError={event => { event.currentTarget.style.display = 'none'; event.currentTarget.parentElement?.classList.add('photo-load-failed') }}
            />
            <span className="proof-fallback">Uploaded evidence could not be loaded.</span>
          </div>
        ) : null}

        <div className="detail-location">
          <div className="detail-location-main">
            <MapPin size={17} />
            <span>
              <b>{report.location}</b>
              <small className="tabular-nums">
                {report.latitude != null && report.longitude != null
                  ? `Verified GPS: ${Number(report.latitude).toFixed(5)}, ${Number(report.longitude).toFixed(5)}`
                  : 'Approximate location provided'}
              </small>
            </span>
          </div>
          {safeMapLink(report.gmaps_url) && <a className="button button-plain button-small" href={safeMapLink(report.gmaps_url)} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open Map</a>}
        </div>
        <div className="timeline-head">
          <h3>Status timeline</h3>
          <span className="tabular-nums">{updates.length} {updates.length === 1 ? 'entry' : 'entries'}</span>
        </div>
        <div className="timeline">
          {updates.map((u, i) => (
            <div className="timeline-item" key={u.id}>
              <span className={`timeline-dot ${i === updates.length - 1 ? 'current' : ''}`}>{i === updates.length - 1 && <Check size={11} />}</span>
              <div>
                <b>{u.new_status}</b>
                <small>{u.note || `Updated by ${u.changed_by}`}</small>
                <span className="tabular-nums">{readableDate(u.created_at)}</span>
              </div>
            </div>
          ))}
        </div>
        {canModerate && (
          <div className="moderator-actions">
            <div className="moderator-row">
              <span><ShieldCheck size={15} /> Admin Review Action</span>
              <select aria-label="Update report status" value={nextStatus} onChange={e => setNextStatus(e.target.value as ReportStatus)}>
                <option>Pending</option><option>In Progress</option><option>Resolved</option>
              </select>
            </div>
            <label className="upload-box admin-proof-upload">
              <Camera size={16} />
              <span>{resolutionPhoto ? resolutionPhoto.name : 'Attach after-cleanup photo proof (optional JPG/PNG/WebP)'}</span>
              <input
                type="file"
                name="resolution_photo"
                aria-label="Resolution cleanup photo proof"
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                onChange={e => setResolutionPhoto(e.target.files?.[0] || null)}
              />
            </label>
            <div className="moderator-note-row">
              <input
                type="text"
                maxLength={500}
                placeholder="Optional audit note (e.g. Ward sanitation crew completed cleanup)"
                value={note}
                onChange={e => setNote(e.target.value)}
              />
              <button
                type="button"
                className="button button-dark button-small"
                disabled={saving}
                onClick={() => void saveUpdate()}
              >
                {saving ? 'Saving…' : 'Save Update'}
              </button>
            </div>
          </div>
        )}
      </motion.section>
    </motion.div>
  )
}
