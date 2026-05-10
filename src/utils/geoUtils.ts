/**
 * Geographic utilities for converting lat/lng coordinates to local XZ meter coordinates.
 * Uses a simplified Mercator projection adequate for small areas (~1km radius).
 */

const EARTH_RADIUS = 6371000; // meters

/**
 * Convert degrees to radians
 */
export function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Calculate the local XZ offset in meters from a center point.
 * X = East-West (longitude), Z = North-South (latitude)
 */
export function latLngToLocalXZ(
  lat: number,
  lng: number,
  centerLat: number,
  centerLng: number
): [number, number] {
  const dLat = toRadians(lat - centerLat);
  const dLng = toRadians(lng - centerLng);
  
  // Use a CONSTANT latitude scale factor for the whole local projection 
  // to prevent skewing rectangular shapes into trapezoids.
  const refLat = toRadians(centerLat);

  const x = dLng * EARTH_RADIUS * Math.cos(refLat);
  const z = -dLat * EARTH_RADIUS; // Negative because Three.js Z goes "into" the screen

  return [x, z];
}

/**
 * Convert an array of [lng, lat] coordinate pairs into local [x, z] meter pairs
 */
export function polygonToLocalCoords(
  polygon: [number, number][],
  centerLat: number,
  centerLng: number
): [number, number][] {
  return polygon.map(([lng, lat]) =>
    latLngToLocalXZ(lat, lng, centerLat, centerLng)
  );
}

/**
 * Extract building height from OSM tags.
 * Uses 'height' tag if available, otherwise estimates from 'building:levels' (3m per level).
 * Defaults to 10m.
 */
export function extractBuildingHeight(tags: Record<string, string>): number {
  if (tags.height) {
    const h = parseFloat(tags.height);
    if (!isNaN(h)) return h;
  }
  if (tags['building:levels']) {
    const levels = parseInt(tags['building:levels'], 10);
    if (!isNaN(levels)) return levels * 3;
  }
  return 10; // Default 10m
}

/**
 * Calculate the centroid of a polygon
 */
export function polygonCentroid(points: [number, number][]): [number, number] {
  let x = 0, z = 0;
  const n = points.length;
  for (const [px, pz] of points) {
    x += px;
    z += pz;
  }
  return [x / n, z / n];
}

/**
 * Calculate the area of a polygon using the Shoelace formula
 * Expects points in local meter coordinates [x, z]
 */
export function calculatePolygonArea(points: [number, number][]): number {
  if (!points || points.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    area += points[i][0] * points[j][1];
    area -= points[j][0] * points[i][1];
  }
  return Math.abs(area / 2);
}

/**
 * Generate a bounding box string for Overpass API queries.
 * Returns: "south,west,north,east"
 */
export function getBoundingBox(
  lat: number,
  lng: number,
  radiusMeters: number = 500
): string {
  const latOffset = radiusMeters / EARTH_RADIUS * (180 / Math.PI);
  const lngOffset = latOffset / Math.cos(toRadians(lat));

  const south = lat - latOffset;
  const north = lat + latOffset;
  const west = lng - lngOffset;
  const east = lng + lngOffset;

  return `${south},${west},${north},${east}`;
}
