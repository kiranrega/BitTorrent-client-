'use strict';

const fs      = require('fs');
const net     = require('net');
const tracker = require('./tracker');
const message = require('./message');
const Pieces  = require('./Pieces');
const Queue   = require('./Queue');

/**
 * Main download function.
 * 1. Contacts the tracker to get a list of peers.
 * 2. Opens the output file.
 * 3. Connects to every peer and starts downloading.
 */
module.exports = (torrent, path) => {
  tracker.getPeers(torrent, peers => {
    console.log(`Got ${peers.length} peers from tracker`);
    const pieces = new Pieces(torrent);
    const file   = fs.openSync(path, 'w');
    peers.forEach(peer => download(peer, torrent, pieces, file));
  });
};

// ─── Per-peer connection ──────────────────────────────────────────────────────

function download(peer, torrent, pieces, file) {
  const socket = new net.Socket();
  socket.on('error', (err) => {
    // Silently drop bad connections — there will be many peers
  });

  socket.connect(peer.port, peer.ip, () => {
    socket.write(message.buildHandshake(torrent));
  });

  const queue = new Queue(torrent);
  onWholeMsg(socket, msg => msgHandler(msg, socket, pieces, queue, torrent, file));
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

function msgHandler(msg, socket, pieces, queue, torrent, file) {
  if (isHandshake(msg)) {
    // Respond to a valid handshake by expressing interest
    socket.write(message.buildInterested());
  } else {
    const m = message.parse(msg);

    if (m.id === 0) chokeHandler(socket, pieces, queue);
    if (m.id === 1) unchokeHandler(socket, pieces, queue);
    if (m.id === 4) haveHandler(m.payload, socket, pieces, queue);
    if (m.id === 5) bitfieldHandler(m.payload, socket, pieces, queue);
    if (m.id === 7) pieceHandler(m.payload, socket, pieces, queue, torrent, file);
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
function chokeHandler(socket) {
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
  payload.forEach((byte, i) => {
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
function pieceHandler(pieceResp, socket, pieces, queue, torrent, file) {
  pieces.addReceived(pieceResp);

  // Absolute byte offset in the output file
  const offset =
    pieceResp.index * torrent.info['piece length'] + pieceResp.begin;

  fs.write(file, pieceResp.block, 0, pieceResp.block.length, offset, () => {});

  if (pieces.isDone()) {
    console.log('\nDownload complete!');
    socket.end();
    try { fs.closeSync(file); } catch (e) {}
  } else {
    process.stdout.write(`\rProgress: ${pieces.progress()}`);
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

  while (queue.length()) {
    const pieceBlock = queue.deque();
    if (pieces.needed(pieceBlock)) {
      socket.write(message.buildRequest(pieceBlock));
      pieces.addRequested(pieceBlock);
      break;
    }
  }
}
