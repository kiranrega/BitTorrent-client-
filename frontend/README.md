# Torrent Control Room — React/Vite Frontend

A modernized React + Vite UI for the BitTorrent Node.js backend.

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Start the Node backend (from the backend folder)

```bash
node server.js
# Backend runs on http://127.0.0.1:3000
```

### 3. Start the Vite dev server

```bash
npm run dev
# Opens at http://localhost:5173
```

Vite proxies all `/api/*` requests to `http://127.0.0.1:3000`, so the
frontend talks directly to your existing Node server — no CORS changes needed.

### 4. Production build

```bash
npm run build
# Outputs to dist/
```

Copy the `dist/` folder contents into your Node server's `public/` directory,
or serve `dist/` from any static host.

---

## Project structure

```
src/
  App.jsx               Main layout
  App.module.css        Layout styles
  index.css             Global variables & resets
  utils.js              formatBytes, formatETA, statusMeta
  hooks/
    useJobs.js          SSE + polling + REST hook
  components/
    UploadZone.jsx      Drag-and-drop torrent uploader
    UploadZone.module.css
    JobCard.jsx         Individual download card
    JobCard.module.css
    LiveIndicator.jsx   SSE connection status badge
    LiveIndicator.module.css
```
