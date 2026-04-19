'use strict';

const dgram = require('dgram');
const Buffer = require('buffer').Buffer;
const urlParse = require('url').parse;
const crypto = require('crypto');
const torrentParser = require('./torrent-parser');
const util = require('./util');

/**
 * Main entry point: contacts the tracker via UDP and returns a list of peers.
 * Follows the 4-step UDP tracker protocol (BEP 15):
 *   1. Send connect request
 *   2. Receive connection ID from connect response
 *   3. Send announce request with connection ID + torrent info
 *   4. Receive announce response with list of peers
 */
module.exports.getPeers = (torrent, callback, onError = () => {}) => {
  const socket = dgram.createSocket('udp4');
  const url = torrent.announce.toString('utf8');
  // console.log('📡 Starting tracker connection to:', url);
  let settled = false;

  // Add timeout to prevent hanging
  const timeout = setTimeout(() => {
    if (settled) return;
    settled = true;
    console.error('⏰ Tracker timeout - no response received');
    socket.close();
    onError(new Error('Tracker timeout - no response received'));
  }, 5000);

  // Step 1: send connect request
  udpSend(socket, buildConnReq(), url);

  socket.on('message', response => {
    if (settled && respType(response) !== 'announce') return;
    // console.log('📨 Received response, action:', respType(response), 'size:', response.length);
    if (respType(response) === 'connect') {
      // Step 2: parse connect response, extract connection ID
      const connResp = parseConnResp(response);
      // console.log('✅ Connected! Connection ID:', connResp.connectionId.toString('hex'));
      // Step 3: send announce request
      const announceReq = buildAnnounceReq(connResp.connectionId, torrent);
      udpSend(socket, announceReq, url);
    } else if (respType(response) === 'announce') {
      if (settled) return;
      settled = true;
      // Step 4: parse announce response, pass peers to callback
      const announceResp = parseAnnounceResp(response);
      // console.log('🔗 Found peers:', announceResp.peers.length, 'seeders:', announceResp.seeders);
      clearTimeout(timeout);
      socket.close();
      callback(announceResp.peers);
    }
  });

  socket.on('error', (err) => {
    if (settled) return;
    settled = true;
    clearTimeout(timeout);
    console.error('❌ Tracker socket error:', err.message);
    onError(err);
  });
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Sends a UDP message to the given raw URL. */
function udpSend(socket, message, rawUrl, callback = () => {}) {
  const url = urlParse(rawUrl);
  // console.log('🔍 Parsed URL:', { host: url.host, port: url.port, hostname: url.hostname });
  // Extract port as number (url.parse returns string with colon sometimes)
  const port = parseInt(url.port) || 1337;
  const host = url.hostname || url.host;
  // console.log(`📤 Sending ${message.length} bytes to ${host}:${port}`);
  socket.send(message, 0, message.length, port, host, callback);
}

/**
 * Determines whether the response is for a 'connect' or 'announce' request
 * by reading the action field (first 4 bytes).
 */
function respType(resp) {
  const action = resp.readUInt32BE(0);
  if (action === 0) return 'connect';
  if (action === 1) return 'announce';
}

// ─── Connect Request / Response ───────────────────────────────────────────────

/**
 * Builds the 16-byte UDP connect request buffer.
 * Format (BEP 15):
 *   Offset  Size  Name            Value
 *   0       8     connection_id   0x41727101980
 *   8       4     action          0 (connect)
 *   12      4     transaction_id  random
 */
function buildConnReq() {
  const buf = Buffer.alloc(16);
  // Connection ID: magic constant 0x41727101980 split into two 32-bit writes
  buf.writeUInt32BE(0x00000417, 0);
  buf.writeUInt32BE(0x27101980, 4);
  // Action: 0 = connect
  buf.writeUInt32BE(0, 8);
  // Transaction ID: random 4 bytes
  crypto.randomBytes(4).copy(buf, 12);
  return buf;
}

/**
 * Parses the 16-byte connect response.
 * Returns { action, transactionId, connectionId (8-byte buffer) }
 */
function parseConnResp(resp) {
  return {
    action: resp.readUInt32BE(0),
    transactionId: resp.readUInt32BE(4),
    connectionId: resp.slice(8)   // 64-bit int kept as buffer
  };
}

// ─── Announce Request / Response ──────────────────────────────────────────────

/**
 * Builds the 98-byte UDP announce request buffer.
 * Format (BEP 15):
 *   Offset  Size  Name            Value
 *   0       8     connection_id
 *   8       4     action          1 (announce)
 *   12      4     transaction_id  random
 *   16      20    info_hash
 *   36      20    peer_id
 *   56      8     downloaded      0
 *   64      8     left            torrent size
 *   72      8     uploaded        0
 *   80      4     event           0 (none)
 *   84      4     IP address      0 (default)
 *   88      4     key             random
 *   92      4     num_want        -1 (default)
 *   96      2     port
 */
function buildAnnounceReq(connId, torrent, port = 6881) {
  const buf = Buffer.allocUnsafe(98);

  connId.copy(buf, 0);                          // connection_id
  buf.writeUInt32BE(1, 8);                      // action = 1 (announce)
  crypto.randomBytes(4).copy(buf, 12);          // transaction_id
  torrentParser.infoHash(torrent).copy(buf, 16); // info_hash
  util.genId().copy(buf, 36);                   // peer_id
  Buffer.alloc(8).copy(buf, 56);                // downloaded = 0
  torrentParser.size(torrent).copy(buf, 64);    // left = total size
  Buffer.alloc(8).copy(buf, 72);                // uploaded = 0
  buf.writeUInt32BE(0, 80);                     // event = 0 (none)
  buf.writeUInt32BE(0, 84);                     // IP = 0 (use sender's)
  crypto.randomBytes(4).copy(buf, 88);          // key (random)
  buf.writeInt32BE(-1, 92);                     // num_want = -1 (default)
  buf.writeUInt16BE(port, 96);                  // port

  return buf;
}

/**
 * Parses the announce response.
 * Peer addresses are packed as 6 bytes each: 4-byte IP + 2-byte port.
 */
function parseAnnounceResp(resp) {
  function group(iterable, groupSize) {
    const groups = [];
    for (let i = 0; i < iterable.length; i += groupSize) {
      groups.push(iterable.slice(i, i + groupSize));
    }
    return groups;
  }

  return {
    action: resp.readUInt32BE(0),
    transactionId: resp.readUInt32BE(4),
    leechers: resp.readUInt32BE(8),
    seeders: resp.readUInt32BE(12),
    peers: group(resp.slice(20), 6).map(address => ({
      ip: address.slice(0, 4).join('.'),
      port: address.readUInt16BE(4)
    }))
  };
}
