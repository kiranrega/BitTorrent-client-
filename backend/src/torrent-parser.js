'use strict';

const fs = require('fs');
const bencode = require('bencode');
const crypto = require('crypto');

/** Standard block size: 2^14 = 16,384 bytes */
const BLOCK_LEN = Math.pow(2, 14);
module.exports.BLOCK_LEN = BLOCK_LEN;

/**
 * Open and decode a .torrent file using bencode.
 * Returns the decoded torrent object (values are mostly Buffers).
 */
module.exports.open = (filepath) => {
  return bencode.decode(fs.readFileSync(filepath));
};

module.exports.decode = (data) => {
  return bencode.decode(data);
};

/**
 * Returns the total size of the torrent's file(s) as an 8-byte big-endian buffer.
 * Supports both single-file and multi-file torrents.
 * Uses Node.js native BigInt to avoid the `bignum` native dependency.
 */
module.exports.size = (torrent) => {
  const size = module.exports.sizeBytes(torrent);

  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(size));
  return buf;
};

module.exports.sizeBytes = (torrent) => {
  return torrent.info.files
    ? torrent.info.files.map(file => file.length).reduce((a, b) => a + b, 0)
    : torrent.info.length;
};

/**
 * Computes the 20-byte SHA-1 info hash of the torrent.
 * This uniquely identifies the torrent and is required for tracker requests.
 */
module.exports.infoHash = (torrent) => {
  const info = bencode.encode(torrent.info);
  return crypto.createHash('sha1').update(info).digest();
};

/**
 * Returns the byte length of a specific piece by index.
 * All pieces are `piece length` bytes long except possibly the last one.
 */
module.exports.pieceLen = (torrent, pieceIndex) => {
  const totalLength = module.exports.sizeBytes(torrent);

  const pieceLength = torrent.info['piece length'];
  const lastPieceLength = totalLength % pieceLength;
  const lastPieceIndex = Math.floor(totalLength / pieceLength);

  // If total is divisible by piece length, last piece is full-sized
  return (lastPieceIndex === pieceIndex && lastPieceLength > 0)
    ? lastPieceLength
    : pieceLength;
};

/**
 * Returns the number of blocks in a given piece.
 * Each block is BLOCK_LEN bytes except possibly the last.
 */
module.exports.blocksPerPiece = (torrent, pieceIndex) => {
  const pieceLength = module.exports.pieceLen(torrent, pieceIndex);
  return Math.ceil(pieceLength / BLOCK_LEN);
};

/**
 * Returns the byte length of a specific block within a piece.
 * All blocks are BLOCK_LEN except possibly the last block of a piece.
 */
module.exports.blockLen = (torrent, pieceIndex, blockIndex) => {
  const pieceLength = module.exports.pieceLen(torrent, pieceIndex);
  const lastBlockLength = pieceLength % BLOCK_LEN;
  const lastBlockIndex = Math.floor(pieceLength / BLOCK_LEN);

  return (blockIndex === lastBlockIndex && lastBlockLength > 0)
    ? lastBlockLength
    : BLOCK_LEN;
};
