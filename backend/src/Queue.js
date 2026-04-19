'use strict';

const tp = require('./torrent-parser');

/**
 * Per-connection queue of pieceBlock objects to request.
 *
 * When a peer tells us it has a piece (via 'have' or 'bitfield'), we add all
 * the blocks for that piece to the queue.  We then request one block at a
 * time, only moving to the next after the current one is received.  This
 * lets faster peers naturally handle more requests.
 *
 * Each pieceBlock object has the shape: { index, begin, length }
 * which maps directly to the payload of a 'request' message.
 */
module.exports = class Queue {
  constructor(torrent) {
    this._torrent = torrent;
    this._queue = [];
    this._queueOffset = 0;
    this._queuedPieces = new Set();
    this._pending = new Map();
    this.choked = true;
  }

  /**
   * Adds all blocks for the given pieceIndex to the back of the queue.
   */
  queue(pieceIndex) {
    const totalPieces = this._torrent.info.pieces.length / 20;
    if (pieceIndex >= totalPieces || this._queuedPieces.has(pieceIndex)) return;

    const nBlocks = tp.blocksPerPiece(this._torrent, pieceIndex);
    for (let i = 0; i < nBlocks; i++) {
      this._queue.push({
        index: pieceIndex,
        begin: i * tp.BLOCK_LEN,
        length: tp.blockLen(this._torrent, pieceIndex, i)
      });
    }

    this._queuedPieces.add(pieceIndex);
  }

  /** Removes and returns the front item. */
  deque() {
    if (this._queueOffset >= this._queue.length) return null;

    const pieceBlock = this._queue[this._queueOffset++];
    if (this._queueOffset >= 1024 && this._queueOffset * 2 >= this._queue.length) {
      this._queue = this._queue.slice(this._queueOffset);
      this._queueOffset = 0;
    }

    return pieceBlock;
  }

  /** Returns (but does not remove) the front item. */
  peek()  { return this._queue[this._queueOffset]; }

  /** Returns the number of items currently in the queue. */
  length() { return this._queue.length - this._queueOffset; }

  addPending(pieceBlock) {
    this._pending.set(this._key(pieceBlock), pieceBlock);
  }

  removePending(pieceBlock) {
    const key = this._key(pieceBlock);
    const pending = this._pending.get(key) || null;
    this._pending.delete(key);
    return pending;
  }

  pendingCount() {
    return this._pending.size;
  }

  clearPending() {
    const pending = Array.from(this._pending.values());
    this._pending.clear();
    return pending;
  }

  _key(pieceBlock) {
    return `${pieceBlock.index}:${pieceBlock.begin}`;
  }
};
