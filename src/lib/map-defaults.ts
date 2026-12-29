/**
 * Initial view and style of the home map. Shared with the prerendered
 * placeholder (public/map/placeholder-*.webp, from
 * scripts/generate-map-placeholder.ts), which has to show exactly this view;
 * regenerate it when any of these change.
 */
export const MAP_STYLE_OWNER = "skulipardus";
export const MAP_STYLE_ID = "cmkzwe4f2005s01skane25k5g";
export const MAP_STYLE_URL = `mapbox://styles/${MAP_STYLE_OWNER}/${MAP_STYLE_ID}`;

/** Overrides for the imported Mapbox Standard basemap ("basemap" import id). */
export const MAP_BASEMAP_CONFIG = {
  basemap: { show3dObjects: false },
};

export const DEFAULT_MAP_CENTER = {
  lng: -21.954,
  lat: 64.071, // Hafnarfjörður, Iceland
};

export const DEFAULT_MAP_ZOOM = 15;

/** Pixel sizes of the generated placeholders (rendered unscaled, centred). */
export const MAP_PLACEHOLDERS = {
  mobile: { width: 640, height: 960 },
  desktop: { width: 1280, height: 1100 },
} as const;

/**
 * Height of the search and filter controls over the top of the mobile map: two
 * rows, or one on a short screen (Tailwind's `short`, see tailwind.config.ts).
 */
export function getMobileMapControlsHeight(): number {
  return window.innerHeight <= 500 ? 68 : 124;
}
