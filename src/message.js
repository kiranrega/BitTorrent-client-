'use strict';

const Buffer = require('buffer').Buffer;
const torrentParser = require('./torrent-parser');
const util = require('./util');

// ─── Message Builders ─────────────────────────────────────────────────────────

/**
 * Builds the 68-byte handshake message.
 * Format: <pstrlen><pstr><reserved><info_hash><peer_id>
 *   pstrlen (1)  = 19
 *   pstr (19)    = "BitTorrent protocol"
 *   reserved (8) = all zeros
 *   info_hash (20)
 *   peer_id (20)
 */
module.exports.buildHandshake = (torrent) => {
  const buf = Buffer.alloc(68);
  buf.writeUInt8(19, 0);                           // pstrlen
  buf.write('BitTorrent protocol', 1);             // pstr
  buf.writeUInt32BE(0, 20);                        // reserved (bytes 20-23)
  buf.writeUInt32BE(0, 24);                        // reserved (bytes 24-27)
  torrentParser.infoHash(torrent).copy(buf, 28);   // info_hash (bytes 28-47)
  util.genId().copy(buf, 48);                      // peer_id  (bytes 48-67)
  return buf;
};

/** Keep-alive: just 4 zero bytes (length = 0). */
module.exports.buildKeepAlive = () => Buffer.alloc(4);

/** Choke message (id=0): tells the remote peer we won't upload to them. */
module.exports.buildChoke = () => {
  const buf = Buffer.alloc(5);
  buf.writeUInt32BE(1, 0);
  buf.writeUInt8(0, 4);
  return buf;
};

/** Unchoke message (id=1): tells the remote peer we will upload to them. */
module.exports.buildUnchoke = () => {
  const buf = Buffer.alloc(5);
  buf.writeUInt32BE(1, 0);
  buf.writeUInt8(1, 4);
  return buf;
};

/** Interested message (id=2): tells the peer we want pieces they have. */
module.exports.buildInterested = () => {
  const buf = Buffer.alloc(5);
  buf.writeUInt32BE(1, 0);
  buf.writeUInt8(2, 4);
  return buf;
};

/** Not-interested message (id=3). */
module.exports.buildUninterested = () => {
  const buf = Buffer.alloc(5);
  buf.writeUInt32BE(1, 0);
  buf.writeUInt8(3, 4);
  return buf;
};

/** Have message (id=4): announces that we have a specific piece. */
module.exports.buildHave = (pieceIndex) => {
  const buf = Buffer.alloc(9);
  buf.writeUInt32BE(5, 0);
  buf.writeUInt8(4, 4);
  buf.writeUInt32BE(pieceIndex, 5);
  return buf;
};

/**
 * Request message (id=6): requests a specific block of a piece.
 * payload: { index, begin, length }
 */
module.exports.buildRequest = (payload) => {
  const buf = Buffer.alloc(17);
  buf.writeUInt32BE(13, 0);
  buf.writeUInt8(6, 4);
  buf.writeUInt32BE(payload.index, 5);
  buf.writeUInt32BE(payload.begin, 9);
  buf.writeUInt32BE(payload.length, 13);
  return buf;
};

// ─── Message Parser ───────────────────────────────────────────────────────────

/**
 * Parses any non-handshake message buffer into { size, id, payload }.
 * For request (6), piece (7), and cancel (8) messages the payload is broken
 * into { index, begin, block/length }.
 */
module.exports.parse = (msg) => {
  const id = msg.length > 4 ? msg.readInt8(4) : null;
  let payload = msg.length > 5 ? msg.slice(5) : null;

  if (id === 6 || id === 7 || id === 8) {
    const rest = payload.slice(8);
    payload = {
      index: payload.readInt32BE(0),
      begin: payload.readInt32BE(4)
    };
    // 'piece' messages carry a data block; request/cancel carry a length
    payload[id === 7 ? 'block' : 'length'] = rest;
  }

  return {
    size: msg.readInt32BE(0),
    id,
    payload
  };
};
