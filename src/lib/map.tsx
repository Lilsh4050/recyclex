import L from 'leaflet'
import { useEffect, useRef } from 'react'
import 'leaflet/dist/leaflet.css'

export type Point = { lat: number; lng: number; label: string }

export function MapView({ points }: { points: Point[] }) {
  const el = useRef<HTMLDivElement>(null)
  const key = JSON.stringify(points)
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs only when the listed values change, on purpose
  useEffect(() => {
    if (!el.current || !points.length) return
    const map = L.map(el.current)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' }).addTo(map)
    for (const p of points) {
      const tip = document.createElement('span')
      tip.textContent = p.label // text only, never HTML
      L.circleMarker([p.lat, p.lng], { radius: 9, color: '#14532d', fillColor: '#16a34a', fillOpacity: 0.9 }).bindPopup(tip).addTo(map)
    }
    map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng])), { padding: [30, 30], maxZoom: 14 })
    return () => {
      map.remove()
    }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return points.length ? <div className="map" ref={el} /> : null
}

/** Asks for the device position only when the person presses a button that needs it. */
export const locate = () =>
  new Promise<{ lat: number; lng: number }>((ok, no) =>
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => no(new Error('Location was not shared')),
      { timeout: 10000 },
    ),
  )
export const directions = (lat: number, lng: number) => `https://www.openstreetmap.org/directions?to=${lat}%2C${lng}`
