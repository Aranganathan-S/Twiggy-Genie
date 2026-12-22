export const SUPPORTED_CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Pune",
  "Chennai",
] as const;

export type SupportedCity = (typeof SUPPORTED_CITIES)[number];

export const CITY_CENTERS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.96801, lng: 77.5871 },
  Mumbai: { lat: 19.05897, lng: 72.87822 },
  Delhi: { lat: 28.62248, lng: 77.21457 },
  Hyderabad: { lat: 17.38923, lng: 78.48036 },
  Pune: { lat: 18.51159, lng: 73.87447 },
  Chennai: { lat: 13.06893, lng: 80.27467 },
};

export function getCityCenter(city: string): { lat: number; lng: number } {
  const normalized = Object.keys(CITY_CENTERS).find(
    (k) => k.toLowerCase() === city.trim().toLowerCase()
  );
  return normalized ? CITY_CENTERS[normalized] : CITY_CENTERS.Bengaluru;
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function estimateTravelMinutes(
  userLat: number,
  userLng: number,
  restLat: number,
  restLng: number
): { distanceKm: number; travelMinutes: number } {
  const distanceKm = haversineKm(userLat, userLng, restLat, restLng);
  const travelMinutes = Math.max(4, Math.round(distanceKm * 2.5));
  return {
    distanceKm: Math.round(distanceKm * 100) / 100,
    travelMinutes,
  };
}

export function calculateDeliveryEta(
  prepMinutes: number,
  userLat: number,
  userLng: number,
  restLat: number,
  restLng: number
): { etaMinutes: number; prepMinutes: number; travelMinutes: number; distanceKm: number } {
  const { distanceKm, travelMinutes } = estimateTravelMinutes(
    userLat,
    userLng,
    restLat,
    restLng
  );
  return {
    etaMinutes: prepMinutes + travelMinutes,
    prepMinutes,
    travelMinutes,
    distanceKm,
  };
}
