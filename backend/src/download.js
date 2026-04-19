'use strict';

const fs      = require('fs');
const net     = require('net');
const tracker = require('./tracker');
const message = require('./message');
const Pieces  = require('./Pieces');
const Queue   = require('./Queue');
const tp      = require('./torrent-parser');

const MAX_PIPELINE = 20;

/**
 * Main download function.
 * 1. Contacts the tracker to get a list of peers.
 * 2. Opens the output file.
 * 3. Connects to every peer and starts downloading.
 */
module.exports = (torrent, path, options = {}) => {
  const pieces = new Pieces(torrent);
  const file = fs.openSync(path, 'w');
  fs.ftruncateSync(file, tp.sizeBytes(torrent));

  let resolvePromise;
  let rejectPromise;
  const promise = new Promise((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });

  const shared = {
    done: false,
    failed: false,
    paused: false,
    stopped: false,
    file,
    fileClosed: false,
    outputPath: path,
    pendingWrites: 0,
    sockets: new Set(),
    torrent,
    pieces,
    options,
    resolvePromise,
    rejectPromise,
    stats: { startTime: Date.now(), lastUpdateTime: Date.now(), lastUpdateBytes: 0, speedKbps: 0 }
  };

  emitUpdate(shared, { status: 'starting' });

  tracker.getPeers(
    torrent,
    peers => {
      if (shared.failed || shared.done || shared.stopped) return;

      emitUpdate(shared, { status: 'downloading', peers: peers.length });

      if (peers.length === 0) {
        failDownload(shared, new Error('Tracker returned no peers'));
        return;
      }

      peers.forEach(peer => download(peer, torrent, pieces, file, shared));
    },
    err => failDownload(shared, err)
  );

  return {
    promise,
    outputPath: path,
    pause() {
      shared.paused = true;
      shared.sockets.forEach(socket => socket.pause());
      emitUpdate(shared, { status: 'paused' });
    },
    resume() {
      shared.paused = false;
      shared.sockets.forEach(socket => socket.resume());
      emitUpdate(shared, { status: 'downloading' });
    },
    stop() {
      shared.stopped = true;
      shared.sockets.forEach(socket => socket.destroy());
      shared.sockets.clear();
      finalizeDownload(shared, pieces);
    }
  };
};

// ─── Per-peer connection ──────────────────────────────────────────────────────

function download(peer, torrent, pieces, file, shared) {
  const socket = new net.Socket();
  const queue = new Queue(torrent);

  shared.sockets.add(socket);
  socket.setNoDelay(true);
  emitUpdate(shared);

  socket.on('error', (err) => {
    // console.log(`❌ Peer ${peer.ip} error: ${err.message}`);
  });
  socket.on('close', () => {
    shared.sockets.delete(socket);
    releasePeerRequests(queue, pieces);
    finalizeDownload(shared, pieces);
  });

  socket.connect(peer.port, peer.ip, () => {
    socket.write(message.buildHandshake(torrent));
  });

  onWholeMsg(socket, msg => msgHandler(msg, socket, pieces, queue, torrent, file, shared));
}

// ─── TCP message reassembly ───────────────────────────────────────────────────

/**
 * The BitTorrent wire protocol sends messages as a stream over TCP.
 * A single TCP data event may carry partial messages or multiple messages.
 * This wrapper accumulates data and only fires the callback with complete
 * individual messages, using the length prefix in each message to decide
 * when a full message has been buffered.
 *
 * Special case: the handshake is always the first message and does NOT
 * have a 4-byte length prefix — its length is derived from the pstrlen byte.
 */
function onWholeMsg(socket, callback) {
  let savedBuf  = Buffer.alloc(0);
  let handshake = true;

  socket.on('data', recvBuf => {
    savedBuf = Buffer.concat([savedBuf, recvBuf]);

    // Keep consuming complete messages from the front of savedBuf
    while (savedBuf.length >= 4) {
      const msgLen = handshake
        ? savedBuf.readUInt8(0) + 49          // handshake: pstrlen + 49 bytes overhead
        : savedBuf.readInt32BE(0) + 4;         // normal msg: length prefix + 4 bytes for the prefix itself

      if (savedBuf.length < msgLen) break;    // not enough data yet

      callback(savedBuf.slice(0, msgLen));
      savedBuf  = savedBuf.slice(msgLen);
      handshake = false;
    }
  });
}

// ─── Message dispatcher ───────────────────────────────────────────────────────

function msgHandler(msg, socket, pieces, queue, torrent, file, shared) {
  if (isHandshake(msg)) {
    socket.write(message.buildInterested());
  } else {
    const m = message.parse(msg);

    if (m.id === 0) chokeHandler(socket, pieces, queue);
    if (m.id === 1) unchokeHandler(socket, pieces, queue);
    if (m.id === 4) haveHandler(m.payload, socket, pieces, queue);
    if (m.id === 5) bitfieldHandler(m.payload, socket, pieces, queue);
    if (m.id === 7) pieceHandler(m.payload, socket, pieces, queue, torrent, file, shared);
  }
}

function isHandshake(msg) {
  return (
    msg.length === msg.readUInt8(0) + 49 &&
    msg.toString('utf8', 1, 20) === 'BitTorrent protocol'
  );
}

// ─── Individual message handlers ──────────────────────────────────────────────

/** Choke (id=0): the peer refuses to send us data — close and move on. */
function chokeHandler(socket, pieces, queue) {
  queue.choked = true;
  releasePeerRequests(queue, pieces);
  socket.end();
}

/** Unchoke (id=1): the peer is now willing to send us data. */
function unchokeHandler(socket, pieces, queue) {
  queue.choked = false;
  requestPiece(socket, pieces, queue);
}

/**
 * Have (id=4): the peer has a specific piece.
 * We add all its blocks to our per-peer queue.
 */
function haveHandler(payload, socket, pieces, queue) {
  const pieceIndex = payload.readUInt32BE(0);
  const queueEmpty = queue.length() === 0;
  queue.queue(pieceIndex);
  if (queueEmpty) requestPiece(socket, pieces, queue);
}

/**
 * Bitfield (id=5): the peer sends a bitmap of which pieces it has.
 * Each bit corresponds to a piece index (MSB first within each byte).
 */
function bitfieldHandler(payload, socket, pieces, queue) {
  const queueEmpty = queue.length() === 0;
  payload.forEach((initialByte, i) => {
    let byte = initialByte;
    for (let j = 0; j < 8; j++) {
      if (byte % 2) queue.queue(i * 8 + (7 - j));
      byte = Math.floor(byte / 2);
    }
  });
  if (queueEmpty) requestPiece(socket, pieces, queue);
}

/**
 * Piece (id=7): the peer has sent us a block of data we requested.
 * Mark it received, write it to disk, then either request the next block
 * or close the socket if we're completely done.
 */
function pieceHandler(pieceResp, socket, pieces, queue, torrent, file, shared) {
  queue.removePending(pieceResp);
  pieces.addReceived(pieceResp);

  const offset =
    pieceResp.index * torrent.info['piece length'] + pieceResp.begin;

  shared.pendingWrites++;
  fs.write(file, pieceResp.block, 0, pieceResp.block.length, offset, (err) => {
    if (err) console.error('❌ Write error:', err.message);
    shared.pendingWrites--;
    finalizeDownload(shared, pieces);
  });

  shared.stats.lastUpdateBytes += pieceResp.block.length;
  const now = Date.now();
  const timeDiff = now - shared.stats.lastUpdateTime;
  if (timeDiff > 1000) {
    const speedKbps = (shared.stats.lastUpdateBytes / timeDiff * 1000 / 1024).toFixed(2);
    shared.stats.lastUpdateTime = now;
    shared.stats.speedKbps = Number(speedKbps);
    shared.stats.lastUpdateBytes = 0;
    process.stdout.write(`\r📊 ${pieces.progress()} | Speed: ${speedKbps} KB/s`);
    emitUpdate(shared);
  }

  if (pieces.isDone()) {
    markDownloadComplete(shared, pieces);
  } else {
    requestPiece(socket, pieces, queue);
  }
}

// ─── Request next block ───────────────────────────────────────────────────────

/**
 * Sends a request for the next needed block from the front of the queue.
 * Skips blocks that have already been requested (by any peer).
 * Does nothing if we are currently choked.
 */
function requestPiece(socket, pieces, queue) {
  if (queue.choked) return;

  while (queue.length() && queue.pendingCount() < MAX_PIPELINE) {
    const pieceBlock = queue.deque();
    if (pieces.needed(pieceBlock)) {
      socket.write(message.buildRequest(pieceBlock));
      pieces.addRequested(pieceBlock);
      queue.addPending(pieceBlock);
    }
  }
}

function releasePeerRequests(queue, pieces) {
  queue.clearPending().forEach(pieceBlock => pieces.releaseRequested(pieceBlock));
}

function markDownloadComplete(shared, pieces) {
  if (shared.done || shared.failed || shared.stopped) return;

  shared.done = true;
  const totalSeconds = (Date.now() - shared.stats.startTime) / 1000;
  const avgSpeed = (pieces.downloaded() / totalSeconds / 1024 / 1024).toFixed(2);
    //console.log(`\n✅ Download complete in ${totalSeconds.toFixed(2)}s | Avg: ${avgSpeed} MB/s`);
  emitUpdate(shared, {
    status: 'complete',
    speedKbps: Number((pieces.downloaded() / totalSeconds / 1024).toFixed(2)),
    avgSpeedMbps: Number(avgSpeed),
    completedAt: new Date().toISOString()
  });

  shared.sockets.forEach(socket => socket.end());
  finalizeDownload(shared, pieces);
}

function finalizeDownload(shared, pieces) {
  if ((!shared.done && !shared.failed && !shared.stopped) || shared.pendingWrites !== 0 || shared.fileClosed) return;
  if (shared.done && !pieces.isDone()) return;

  shared.fileClosed = true;
  try {
    fs.closeSync(shared.file);
  } catch (err) {
    console.error('❌ Close error:', err.message);
  }

  if (shared.done) {
    shared.resolvePromise({
      outputPath: shared.outputPath,
      downloadedBytes: pieces.downloaded()
    });
  } else if (shared.stopped) {
    shared.resolvePromise({
      outputPath: shared.outputPath,
      downloadedBytes: pieces.downloaded(),
      stopped: true
    });
  } else if (shared.failed) {
    shared.rejectPromise(shared.error || new Error('Download failed'));
  }
}

function failDownload(shared, err) {
  if (shared.done || shared.failed) return;

  shared.failed = true;
  shared.error = err;
  console.error(`❌ Download failed: ${err.message}`);
  emitUpdate(shared, {
    status: 'error',
    error: err.message
  });

  shared.sockets.forEach(socket => socket.destroy(err));
  finalizeDownload(shared, shared.pieces);
}

function emitUpdate(shared, overrides = {}) {
  if (!shared.options.onProgress) return;

  const totalBytes = tp.sizeBytes(shared.torrent);
  const downloadedBytes = shared.pieces.downloaded();
  let status = 'downloading';
  
  if (shared.done) status = 'complete';
  else if (shared.failed) status = 'error';
  else if (shared.paused) status = 'paused';
  else if (shared.stopped) status = 'stopped';
  
  const payload = {
    status,
    progress: Number(shared.pieces.progress()),
    downloadedBytes,
    totalBytes,
    speedKbps: shared.stats.speedKbps,
    peersConnected: shared.sockets.size,
    outputPath: shared.outputPath,
    ...overrides
  };

  shared.options.onProgress(payload);
}
