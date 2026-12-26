# Emoji Studio

Free, local-first Telegram video emoji converter. Preserves source animation and supports batch conversion, optional alpha trimming and WEBM/ZIP downloads. No accounts, uploads or monetization. The browser downloads the FFmpeg engine on first use. Overlapping characters require manual editing; cropping only isolates separated subjects. Browser and Telegram acceptance tests remain required.

## Development

Node 22: `npm install` then `npm run dev`.

## Cloudflare Workers Builds

Production branch `main`, root directory repository root, build command `npm run build`, deploy command `npx wrangler deploy`. The committed configuration includes the assets directory and compatibility date.
