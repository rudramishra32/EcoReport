import test from 'node:test'
import assert from 'node:assert/strict'
import {
  formatAddress,
  isValidCoordinates,
  mapsUrl,
  parseCoordinatesFromGoogleMapsUrl,
} from './location.ts'

test('isValidCoordinates validates latitude and longitude ranges', () => {
  assert.equal(isValidCoordinates(19.0596, 72.8295), true)
  assert.equal(isValidCoordinates(-90, 180), true)
  assert.equal(isValidCoordinates(91, 72.8), false)
  assert.equal(isValidCoordinates(19, -181), false)
  assert.equal(isValidCoordinates(Number.NaN, 72.8), false)
})

test('parseCoordinatesFromGoogleMapsUrl extracts coords from @, query, and !3d/!4d formats', () => {
  assert.deepEqual(
    parseCoordinatesFromGoogleMapsUrl('https://www.google.com/maps/@19.0596,72.8295,16z'),
    { latitude: 19.0596, longitude: 72.8295 },
  )
  assert.deepEqual(
    parseCoordinatesFromGoogleMapsUrl('https://www.google.com/maps?q=28.6139,77.2090'),
    { latitude: 28.6139, longitude: 77.209 },
  )
  assert.deepEqual(
    parseCoordinatesFromGoogleMapsUrl('https://www.google.com/maps/place/Test/@19.1,72.9,17z/data=!3d19.1176!4d72.906'),
    { latitude: 19.1, longitude: 72.9 },
  )
  assert.equal(parseCoordinatesFromGoogleMapsUrl('https://example.com/no-coords'), null)
})

test('mapsUrl and formatAddress generate expected outputs', () => {
  assert.equal(
    mapsUrl({ latitude: 19.0596, longitude: 72.8295 }),
    'https://www.google.com/maps?q=19.0596%2C72.8295',
  )
  assert.equal(
    formatAddress({ road: 'Carter Road', suburb: 'Bandra West', city: 'Mumbai' }, 'Fallback'),
    'Carter Road, Bandra West, Mumbai',
  )
  assert.equal(formatAddress({}, 'Fallback'), 'Fallback')
})
