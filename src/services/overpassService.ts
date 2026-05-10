import axios from 'axios';
import {
  getBoundingBox,
  polygonToLocalCoords,
  extractBuildingHeight,
  polygonCentroid,
} from '../utils/geoUtils';
import type { SceneObject } from '../types/scene';

interface OverpassElement {
  type: string;
  id: number;
  tags?: Record<string, string>;
  geometry?: { lat: number; lon: number }[];
  members?: {
    type: string;
    role: string;
    geometry?: { lat: number; lon: number }[];
  }[];
}

interface OverpassResponse {
  elements: OverpassElement[];
}

const OVERPASS_API = 'https://overpass-api.de/api/interpreter';

/**
 * Fetch building footprints from OpenStreetMap Overpass API
 */
export async function fetchBuildingFootprints(
  lat: number,
  lng: number,
  radiusMeters: number = 400
): Promise<SceneObject[]> {
  const bbox = getBoundingBox(lat, lng, radiusMeters);

  const query = `
    [out:json][timeout:25];
    (
      way["building"](${bbox});
      relation["building"](${bbox});
    );
    out body;
    >;
    out geom;
  `;

  const response = await axios.post<OverpassResponse>(
    OVERPASS_API,
    `data=${encodeURIComponent(query)}`,
    {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    }
  );

  const elements = response.data.elements;
  const buildings: SceneObject[] = [];

  for (const el of elements) {
    if (el.type === 'way' && el.geometry && el.geometry.length > 2) {
      const polygon: [number, number][] = el.geometry.map((g) => [g.lon, g.lat]);
      const localCoords = polygonToLocalCoords(polygon, lat, lng);
      const centroid = polygonCentroid(localCoords);
      const height = extractBuildingHeight(el.tags || {});

      const buildingName = el.tags?.name || el.tags?.['addr:street'] || `Building ${el.id}`;

      // Normalize footprint relative to centroid
      const normalizedFootprint: [number, number][] = localCoords.map(([x, z]) => [
        x - centroid[0],
        z - centroid[1],
      ]);

      buildings.push({
        id: `osm-${el.id}`,
        name: buildingName,
        type: 'osm-building',
        position: [centroid[0], 0, centroid[1]],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        dimensions: {
          width: 1,
          height: height,
          depth: 1,
        },
        material: {
          name: 'Concrete_Exposed_01',
          color: '#5A5A5A',
        },
        footprint: normalizedFootprint,
        visible: true,
      });
    }
  }

  return buildings;
}

/**
 * Fetch building footprints from OpenStreetMap Overpass API using a bounding box
 */
export async function fetchBuildingFootprintsByBounds(
  south: number,
  west: number,
  north: number,
  east: number,
  centerLat: number,
  centerLng: number
): Promise<SceneObject[]> {
  const bbox = `${south},${west},${north},${east}`;

  const query = `
    [out:json][timeout:25];
    (
      way["building"](${bbox});
      relation["building"](${bbox});
    );
    out body;
    >;
    out geom;
  `;

  const response = await axios.post<OverpassResponse>(
    OVERPASS_API,
    `data=${encodeURIComponent(query)}`,
    {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    }
  );

  const elements = response.data.elements;
  const buildings: SceneObject[] = [];

  for (const el of elements) {
    if (el.type === 'way' && el.geometry && el.geometry.length > 2) {
      const polygon: [number, number][] = el.geometry.map((g) => [g.lon, g.lat]);
      const localCoords = polygonToLocalCoords(polygon, centerLat, centerLng);
      const centroid = polygonCentroid(localCoords);
      const height = extractBuildingHeight(el.tags || {});

      const buildingName = el.tags?.name || el.tags?.['addr:street'] || `Building ${el.id}`;

      // Normalize footprint relative to centroid
      const normalizedFootprint: [number, number][] = localCoords.map(([x, z]) => [
        x - centroid[0],
        z - centroid[1],
      ]);

      buildings.push({
        id: `osm-${el.id}`,
        name: buildingName,
        type: 'osm-building',
        position: [centroid[0], 0, centroid[1]],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        dimensions: {
          width: 1,
          height: height,
          depth: 1,
        },
        material: {
          name: 'Concrete_Exposed_01',
          color: '#5A5A5A',
        },
        footprint: normalizedFootprint,
        visible: true,
      });
    }
  }

  return buildings;
}

/**
 * Geocode an address to lat/lng using Nominatim
 */
export async function geocodeAddress(
  address: string
): Promise<{ lat: number; lng: number; displayName: string } | null> {
  try {
    const response = await axios.get(
      `https://nominatim.openstreetmap.org/search`,
      {
        params: {
          q: address,
          format: 'json',
          limit: 1,
        },
        headers: {
          'User-Agent': 'Jaza-3D-Platform/1.0',
        },
      }
    );

    if (response.data && response.data.length > 0) {
      const result = response.data[0];
      return {
        lat: parseFloat(result.lat),
        lng: parseFloat(result.lon),
        displayName: result.display_name,
      };
    }
    return null;
  } catch {
    return null;
  }
}
