/**
 * Renders the home map's initial view (style, centre, zoom from
 * src/lib/map-defaults.ts) through the Mapbox Static Images API and writes the
 * placeholders shown until the WebGL map has loaded.
 *
 *   pnpm map:placeholder
 *
 * Run again whenever the map style or default view changes.
 */
import "dotenv/config";
import sharp from "sharp";
import {
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  MAP_PLACEHOLDERS,
  MAP_STYLE_ID,
  MAP_STYLE_OWNER,
} from "../src/lib/map-defaults";

const token = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN;
if (!token) throw new Error("NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN is not set");

for (const [name, { width, height }] of Object.entries(MAP_PLACEHOLDERS)) {
  const url =
    `https://api.mapbox.com/styles/v1/${MAP_STYLE_OWNER}/${MAP_STYLE_ID}/static/` +
    `${DEFAULT_MAP_CENTER.lng},${DEFAULT_MAP_CENTER.lat},${DEFAULT_MAP_ZOOM}/` +
    `${width}x${height}?attribution=false&logo=false&access_token=${token}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text()}`);
  const out = `public/map/placeholder-${name}.webp`;
  const info = await sharp(Buffer.from(await res.arrayBuffer()))
    .webp({ quality: 50, effort: 6 })
    .toFile(out);
  console.log(`${out} ${info.width}x${info.height} ${info.size} bytes`);
}
