export interface PhilatlasProvince {
  name: string;
  path: string;
  region?: string;
}

export interface PhilatlasMunicipality {
  name: string;
  path: string;
  isCity?: boolean;
}

export interface PhilatlasBarangay {
  name: string;
  path?: string;
}

interface OfflineLocationsBundle {
  provinces: PhilatlasProvince[];
  municipalitiesByProvincePath: Record<string, PhilatlasMunicipality[]>;
  barangaysByMunicipalityPath: Record<string, PhilatlasBarangay[]>;
}

const PROVINCES_STORAGE_KEY = 'certiflow_philatlas_provinces_v1';
const MUNICIPALITIES_STORAGE_KEY = 'certiflow_philatlas_municipalities_v1';
const BARANGAYS_STORAGE_KEY = 'certiflow_philatlas_barangays_v1';

function readJsonStorage<T>(key: string): T | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJsonStorage(key: string, value: unknown): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / private mode issues
  }
}

function hydrateCacheMap<T>(storageKey: string): Map<string, T> {
  const stored = readJsonStorage<Record<string, T>>(storageKey);
  const map = new Map<string, T>();
  if (stored && typeof stored === 'object') {
    for (const [k, v] of Object.entries(stored)) {
      if (Array.isArray(v)) {
        map.set(k, v);
      }
    }
  }
  return map;
}

function persistCacheMap<T>(storageKey: string, map: Map<string, T>, maxEntries = 120): void {
  const obj: Record<string, T> = {};
  const entries = Array.from(map.entries()).slice(-maxEntries);
  for (const [k, v] of entries) {
    obj[k] = v;
  }
  writeJsonStorage(storageKey, obj);
}

let offlineBundle: OfflineLocationsBundle | null = null;
let offlineBundlePromise: Promise<OfflineLocationsBundle | null> | null = null;

async function loadOfflineLocationsBundle(): Promise<OfflineLocationsBundle | null> {
  if (offlineBundle) return offlineBundle;
  if (offlineBundlePromise) return offlineBundlePromise;

  offlineBundlePromise = (async () => {
    try {
      const res = await fetch('/assets/ph-locations.json');
      if (!res.ok) return null;
      const json = (await res.json()) as Partial<OfflineLocationsBundle>;
      if (
        json &&
        Array.isArray(json.provinces) &&
        json.municipalitiesByProvincePath &&
        json.barangaysByMunicipalityPath
      ) {
        offlineBundle = {
          provinces: json.provinces,
          municipalitiesByProvincePath: json.municipalitiesByProvincePath,
          barangaysByMunicipalityPath: json.barangaysByMunicipalityPath,
        };
        if (!cachedProvinces || cachedProvinces.length === 0) {
          cachedProvinces = offlineBundle.provinces;
          writeJsonStorage(PROVINCES_STORAGE_KEY, offlineBundle.provinces);
        }
        return offlineBundle;
      }
      return null;
    } catch {
      return null;
    } finally {
      offlineBundlePromise = null;
    }
  })();

  return offlineBundlePromise;
}

function findProvinceInBundle(
  bundle: OfflineLocationsBundle,
  params: { provincePath?: string; province?: string }
): PhilatlasProvince | null {
  if (params.provincePath) {
    const cleaned = params.provincePath.trim().replace(/^\/+/, '').toLowerCase();
    const byPath = bundle.provinces.find((p) => p.path.toLowerCase() === cleaned);
    if (byPath) return byPath;
  }
  if (params.province) {
    const target = normalizePhilatlasKey(params.province);
    if (!target) return null;
    return (
      bundle.provinces.find((p) => normalizePhilatlasKey(p.name) === target) ||
      bundle.provinces.find(
        (p) =>
          normalizePhilatlasKey(p.name).includes(target) ||
          target.includes(normalizePhilatlasKey(p.name))
      ) ||
      null
    );
  }
  return null;
}

let cachedProvinces: PhilatlasProvince[] | null =
  readJsonStorage<PhilatlasProvince[]>(PROVINCES_STORAGE_KEY);
let provincesPromise: Promise<PhilatlasProvince[]> | null = null;

export function getCachedPhilatlasProvinces(): PhilatlasProvince[] | null {
  return cachedProvinces || offlineBundle?.provinces || null;
}

export function prefetchOfflineLocationsBundle(): void {
  void loadOfflineLocationsBundle();
}

const municipalitiesCache = hydrateCacheMap<PhilatlasMunicipality[]>(MUNICIPALITIES_STORAGE_KEY);
const municipalitiesPromises = new Map<string, Promise<PhilatlasMunicipality[]>>();

const barangaysCache = hydrateCacheMap<PhilatlasBarangay[]>(BARANGAYS_STORAGE_KEY);
const barangaysPromises = new Map<string, Promise<PhilatlasBarangay[]>>();

export function normalizePhilatlasKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\bcity of\b/g, '')
    .replace(/\bprovince of\b/g, '')
    .replace(/\bmunicipality of\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export async function fetchPhilatlasProvinces(): Promise<PhilatlasProvince[]> {
  if (cachedProvinces && cachedProvinces.length > 0) return cachedProvinces;
  if (provincesPromise) return provincesPromise;

  provincesPromise = (async () => {
    try {
      const bundle = await loadOfflineLocationsBundle();
      if (bundle?.provinces?.length) {
        cachedProvinces = bundle.provinces;
        writeJsonStorage(PROVINCES_STORAGE_KEY, bundle.provinces);
        return bundle.provinces;
      }

      const res = await fetch('/api/locations/provinces');
      const json = (await res.json()) as {
        ok?: boolean;
        provinces?: PhilatlasProvince[];
        error?: string;
      };
      if (!res.ok || !json.ok || !Array.isArray(json.provinces)) {
        throw new Error(json.error || 'Could not load provinces.');
      }
      cachedProvinces = json.provinces;
      writeJsonStorage(PROVINCES_STORAGE_KEY, json.provinces);
      return json.provinces;
    } catch (err) {
      if (cachedProvinces) return cachedProvinces;
      throw err;
    } finally {
      provincesPromise = null;
    }
  })();

  return provincesPromise;
}

export async function fetchPhilatlasMunicipalities(params: {
  provincePath?: string;
  province?: string;
}): Promise<PhilatlasMunicipality[]> {
  const key = (params.provincePath || normalizePhilatlasKey(params.province || '')).trim();
  if (!key) return [];

  const cached = municipalitiesCache.get(key);
  if (cached) return cached;

  const pending = municipalitiesPromises.get(key);
  if (pending) return pending;

  const reqPromise = (async () => {
    try {
      const bundle = await loadOfflineLocationsBundle();
      if (bundle) {
        const prov = findProvinceInBundle(bundle, params);
        const list = prov ? bundle.municipalitiesByProvincePath[prov.path] : undefined;
        if (Array.isArray(list) && list.length > 0) {
          municipalitiesCache.set(key, list);
          if (prov?.path) {
            municipalitiesCache.set(prov.path, list);
          }
          return list;
        }
      }

      const qs = new URLSearchParams();
      if (params.provincePath) qs.set('provincePath', params.provincePath);
      if (params.province) qs.set('province', params.province);

      const res = await fetch(`/api/locations/municipalities?${qs.toString()}`);
      const json = (await res.json()) as {
        ok?: boolean;
        municipalities?: PhilatlasMunicipality[];
        province?: PhilatlasProvince;
        error?: string;
      };
      if (!res.ok || !json.ok || !Array.isArray(json.municipalities)) {
        throw new Error(json.error || 'Could not load cities/municipalities.');
      }
      municipalitiesCache.set(key, json.municipalities);
      if (json.province?.path) {
        municipalitiesCache.set(json.province.path, json.municipalities);
      }
      persistCacheMap(MUNICIPALITIES_STORAGE_KEY, municipalitiesCache, 100);
      return json.municipalities;
    } finally {
      municipalitiesPromises.delete(key);
    }
  })();

  municipalitiesPromises.set(key, reqPromise);
  return reqPromise;
}

export async function fetchPhilatlasBarangays(params: {
  municipalityPath?: string;
  provincePath?: string;
  province?: string;
  municipality?: string;
}): Promise<PhilatlasBarangay[]> {
  const key = (
    params.municipalityPath ||
    `${normalizePhilatlasKey(params.province || '')}::${normalizePhilatlasKey(params.municipality || '')}`
  ).trim();
  if (!key || key === '::') return [];

  const cached = barangaysCache.get(key);
  if (cached) return cached;

  const pending = barangaysPromises.get(key);
  if (pending) return pending;

  const reqPromise = (async () => {
    try {
      const bundle = await loadOfflineLocationsBundle();
      if (bundle) {
        let muniPath = params.municipalityPath?.trim().replace(/^\/+/, '');
        if (!muniPath && params.municipality && (params.provincePath || params.province)) {
          const prov = findProvinceInBundle(bundle, {
            provincePath: params.provincePath,
            province: params.province,
          });
          const munis = prov ? bundle.municipalitiesByProvincePath[prov.path] : undefined;
          if (Array.isArray(munis)) {
            const targetKey = normalizePhilatlasKey(params.municipality);
            const matched =
              munis.find((m) => normalizePhilatlasKey(m.name) === targetKey) ||
              munis.find(
                (m) =>
                  normalizePhilatlasKey(m.name).includes(targetKey) ||
                  targetKey.includes(normalizePhilatlasKey(m.name))
              );
            if (matched) muniPath = matched.path;
          }
        }
        const list = muniPath ? bundle.barangaysByMunicipalityPath[muniPath] : undefined;
        if (Array.isArray(list)) {
          barangaysCache.set(key, list);
          if (muniPath) {
            barangaysCache.set(muniPath, list);
          }
          return list;
        }
      }

      const qs = new URLSearchParams();
      if (params.municipalityPath) qs.set('municipalityPath', params.municipalityPath);
      if (params.provincePath) qs.set('provincePath', params.provincePath);
      if (params.province) qs.set('province', params.province);
      if (params.municipality) qs.set('municipality', params.municipality);

      const res = await fetch(`/api/locations/barangays?${qs.toString()}`);
      const json = (await res.json()) as {
        ok?: boolean;
        barangays?: PhilatlasBarangay[];
        municipalityPath?: string;
        error?: string;
      };
      if (!res.ok || !json.ok || !Array.isArray(json.barangays)) {
        throw new Error(json.error || 'Could not load barangays.');
      }
      barangaysCache.set(key, json.barangays);
      if (json.municipalityPath) {
        barangaysCache.set(json.municipalityPath, json.barangays);
      }
      persistCacheMap(BARANGAYS_STORAGE_KEY, barangaysCache, 150);
      return json.barangays;
    } finally {
      barangaysPromises.delete(key);
    }
  })();

  barangaysPromises.set(key, reqPromise);
  return reqPromise;
}
