# BitTorrent Client

A minimal, fully-functional BitTorrent client built from scratch in Node.js, based on Allen Kim's guide:  
https://allenkim67.github.io/programming/2016/05/04/how-to-make-your-own-bittorrent-client.html

---

## Requirements

- **Node.js** v12 or higher (uses built-in `BigInt` — no native addons needed)
- **npm** (comes with Node.js)

Check your version:
```bash
node --version
```

---

## Installation

```bash
# 1. Unzip the project
unzip bittorrent-client.zip
cd bittorrent-client

# 2. Install dependencies (only `bencode`)
npm install
```

---

## Usage

```bash
node index.js <path-to-your.torrent>
```

**Example:**
```bash
node index.js ubuntu.torrent
```

The downloaded file will be saved in the **current directory** with the filename stored inside the torrent.

## Web UI

You can now run the same backend downloader behind a browser UI:

```bash
npm run web
```

Then open:

```text
http://127.0.0.1:3000
```

From the UI you can:

- Upload a `.torrent` file directly from the browser
- Start a download on the existing Node.js backend
- Watch live progress, speed, peer count, and output path

Downloads started from the UI are saved into the `downloads/` directory.

---

## How It Works

### Architecture

```
index.js
  └── src/torrent-parser.js   — Decodes .torrent files (bencode), computes info hash & size
  └── src/tracker.js           — UDP tracker protocol (BEP 15): connect → announce → peers
  └── src/download.js          — TCP connections to peers, message handling, file writing
  └── src/message.js           — Builds & parses all BitTorrent wire protocol messages
  └── src/Pieces.js            — Tracks requested/received blocks; handles retry logic
  └── src/Queue.js             — Per-peer queue of piece blocks to request
  └── src/util.js              — Generates a unique peer ID for this client
server.js                      — HTTP server for the browser UI + API
public/                        — Static frontend assets
src/download-manager.js        — In-memory job manager for live UI updates
```

### Protocol Flow

1. **Parse torrent** — Decode the `.torrent` file with bencode; extract tracker URL, info hash, piece count.
2. **Contact tracker (UDP)** — Send connect → get connection ID → send announce → get peer list.
3. **Connect to peers (TCP)** — For each peer, open a TCP socket and exchange handshakes.
4. **Download pieces** — Send `interested`, wait for `unchoke`, then request blocks one at a time per peer.
5. **Write to disk** — As each block arrives, write it at the correct byte offset in the output file.

### Key Design Decisions

- **Shared `Pieces` object** — All peer connections share one `Pieces` instance so no block is requested twice.
- **Per-peer `Queue`** — Each peer has its own queue; we request one block at a time to let faster peers do more work.
- **Recovery logic** — If all pieces were requested but some never arrived (dropped connections), `Pieces.needed()` resets and allows re-requesting.
- **No `bignum` dependency** — Uses Node.js built-in `BigInt` + `Buffer.writeBigUInt64BE` instead.
- **Live browser integration** — The web UI uses HTTP for starting jobs and Server-Sent Events for streaming progress updates.

---

## Notes

- Only supports **single-file** and **multi-file** torrents with a **UDP tracker**.
- HTTP trackers are not supported (most modern torrents use UDP).
- The client downloads only — it does not seed/upload.
- If the download hangs, the UDP tracker may have dropped your connect packet. Just re-run.

---

## File Structure

```
bittorrent-client/
├── index.js              # Entry point — opens torrent, calls download()
├── server.js             # Web server for the browser UI
├── package.json
├── public/
│   ├── app.css
│   ├── app.js
│   └── index.html
├── README.md
└── src/
    ├── download.js        # TCP peer connections, wire protocol, file writing
    ├── download-manager.js# Tracks web-triggered download jobs
    ├── message.js         # Message builders and parser
    ├── Pieces.js          # Block-level download state tracker
    ├── Queue.js           # Per-peer request queue
    ├── torrent-parser.js  # .torrent file decoder, info hash, size, block lengths
    ├── tracker.js         # UDP tracker communication
    └── util.js            # Peer ID generation
```
