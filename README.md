# OpenCloud PDF Editor Plugin (`pdf-editor`)

A lightweight, browser-only OpenCloud Web extension for viewing, annotating, filling out forms, and **saving PDFs directly back to OpenCloud** (via the **Save** button or `Ctrl+S` / `Cmd+S`), without downloading and re-uploading and without modifying `opencloud-eu/web`.

## AI Usage
This project was AI generated.

## Features

- Runs 100% in the browser using `pdfjs-dist` (CSP-safe: local worker, fonts, CMaps, no CDN, no WebAssembly, no PDF form scripts).
- Annotate PDFs: **Highlight** (with colors & thickness), **Text** (color & size), **Draw / Ink** (color, thickness, opacity), **Images** (with alt-text modal), and **Form filling**.
- Apple Pencil support with automatic Draw mode and optional palm rejection.
- Direct **Save** button in the toolbar + `Ctrl+S` / `Cmd+S` + OpenCloud top-bar **Save** / **Save as** / unsaved-changes guard + ETag conflict protection + version history via `AppWrapper`.
- Page navigation, zoom (`Auto`, `Actual size`, `Page fit`, `Page width`, `%`, `Ctrl+wheel`), rotation, search (`Ctrl+F`), print (with annotations), download, and password-protected PDF support.

## Build

```sh
npm install
npm run build
```

The production bundle is written to `dist/`.

## Install in OpenCloud

1. Copy the contents of `dist/` into your OpenCloud web apps folder as `pdf-editor`:
   - Default OpenCloud: `$OC_DATA_DIR/web/assets/apps/pdf-editor/`
   - `opencloud-compose`: `opencloud-compose/config/opencloud/apps/pdf-editor/`
2. Restart OpenCloud.
3. Opening any `.pdf` file opens it in **PDF Editor** by default. To keep the built-in viewer as default and offer **PDF Editor** under **Open with**, set in `apps.yaml`:

```yaml
pdf-editor:
  config:
    hasPriority: false
```

## Local Development with Docker

```sh
npm run build:w
docker compose up
```

Open `https://host.docker.internal:9200` and log in with `admin` / `admin`.

## Tests & Checks

```sh
npm run check:types
npm run lint
npm run test:unit
```
