export type Coordinates = { latitude: number; longitude: number }

export type AddressResult = {
  displayName: string
  address: Record<string, string>
}

export function isValidCoordinates(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  )
}

function getPositionOnce(options: PositionOptions): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      position => resolve({
        latitude: Number(position.coords.latitude.toFixed(6)),
        longitude: Number(position.coords.longitude.toFixed(6)),
      }),
      error => reject(error),
      options,
    )
  })
}

export async function getCurrentLocation(): Promise<Coordinates> {
  if (!navigator.geolocation) {
    throw new Error('Browser GPS is unavailable. Click the map or enter coordinates manually.')
  }
  try {
    return await getPositionOnce({ enableHighAccuracy: true, timeout: 9000, maximumAge: 30000 })
  } catch (error) {
    const geoErr = error as GeolocationPositionError | undefined
    if (geoErr?.code === 1) {
      throw new Error('Location access was blocked. Click the map pin, search your area, or enter coordinates directly.')
    }
    try {
      return await getPositionOnce({ enableHighAccuracy: false, timeout: 7000, maximumAge: 60000 })
    } catch {
      throw new Error('Could not detect GPS automatically. Click the map below or search an area to set exact coordinates.')
    }
  }
}

export async function reverseGeocode({ latitude, longitude }: Coordinates): Promise<AddressResult> {
  const url = new URL('https://nominatim.openstreetmap.org/reverse')
  url.searchParams.set('format', 'jsonv2')
  url.searchParams.set('lat', String(latitude))
  url.searchParams.set('lon', String(longitude))
  url.searchParams.set('addressdetails', '1')
  const response = await fetch(url.toString(), { headers: { Accept: 'application/json' } })
  if (!response.ok) throw new Error('Address lookup unavailable. You can edit the area name manually.')
  const data = await response.json() as { display_name?: string; address?: Record<string, string> }
  return { displayName: data.display_name || '', address: data.address || {} }
}

export async function forwardGeocode(query: string): Promise<{ latitude: number; longitude: number; displayName: string }> {
  const trimmed = query.trim()
  if (!trimmed) throw new Error('Enter an area, landmark, or street name to locate.')
  const url = new URL('https://nominatim.openstreetmap.org/search')
  url.searchParams.set('format', 'jsonv2')
  url.searchParams.set('limit', '1')
  url.searchParams.set('addressdetails', '1')
  url.searchParams.set('q', trimmed)
  const response = await fetch(url.toString(), { headers: { Accept: 'application/json' } })
  if (!response.ok) throw new Error('Location search is temporarily unavailable.')
  const results = await response.json() as Array<{ lat?: string; lon?: string; display_name?: string; address?: Record<string, string> }>
  if (!results.length) throw new Error('No matching coordinates found. Click directly on the map to drop a pin.')
  const first = results[0]
  const latitude = Number(first.lat)
  const longitude = Number(first.lon)
  if (!isValidCoordinates(latitude, longitude)) {
    throw new Error('Found location did not include valid coordinates.')
  }
  const formatted = first.address ? formatAddress(first.address, first.display_name || trimmed) : (first.display_name || trimmed)
  return {
    latitude: Number(latitude.toFixed(6)),
    longitude: Number(longitude.toFixed(6)),
    displayName: formatted,
  }
}

export function parseCoordinatesFromGoogleMapsUrl(rawUrl: string): Coordinates | null {
  const trimmed = rawUrl.trim()
  if (!trimmed) return null
  const patterns = [
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|query|ll|center)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
  ]
  for (const regex of patterns) {
    const match = trimmed.match(regex)
    if (match) {
      const latitude = Number(match[1])
      const longitude = Number(match[2])
      if (isValidCoordinates(latitude, longitude)) {
        return { latitude: Number(latitude.toFixed(6)), longitude: Number(longitude.toFixed(6)) }
      }
    }
  }
  return null
}

export function formatAddress(address: Record<string, string>, fallback: string) {
  const parts = [
    address.road || address.pedestrian || address.footway,
    address.neighbourhood || address.suburb || address.quarter,
    address.landmark,
    address.city || address.town || address.village || address.municipality,
    address.state,
    address.postcode,
  ].filter(Boolean)
  return parts.length ? parts.join(', ') : fallback
}

export function mapsUrl({ latitude, longitude }: Coordinates) {
  return `https://www.google.com/maps?q=${encodeURIComponent(`${latitude},${longitude}`)}`
}
