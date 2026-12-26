# Emoji Studio

Free, local-first Telegram video emoji converter. Preserves source animation and supports batch conversion, optional alpha trimming and WEBM/ZIP downloads. No accounts, uploads or monetization. The browser downloads the FFmpeg engine on first use. Overlapping characters require manual editing; cropping only isolates separated subjects. Browser and Telegram acceptance tests remain required.

## Development

Node 22: `npm install` then `npm run dev`.

## Cloudflare Workers Builds

Production branch `main`, root directory repository root, build command `npm run build`, deploy command `npx wrangler deploy`. The committed configuration includes the assets directory and compatibility date.

## TGS experimental export

GIF frames are traced to grouped Lottie rectangle shapes and gzip-compressed to TGS. No raster images are embedded. Default format is TGS. Detail can be reduced to meet the size cap; the preview is the source GIF. Telegram acceptance is not yet verified. WEBM remains available.
