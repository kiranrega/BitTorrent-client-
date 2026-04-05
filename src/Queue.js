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
    this._queue   = [];
    this.choked   = true;   // public: we start choked until the peer unchokes us
  }

  /**
   * Adds all blocks for the given pieceIndex to the back of the queue.
   */
  queue(pieceIndex) {
    const nBlocks = tp.blocksPerPiece(this._torrent, pieceIndex);
    for (let i = 0; i < nBlocks; i++) {
      this._queue.push({
        index:  pieceIndex,
        begin:  i * tp.BLOCK_LEN,
        length: tp.blockLen(this._torrent, pieceIndex, i)
      });
    }
  }

  /** Removes and returns the front item. */
  deque() { return this._queue.shift(); }

  /** Returns (but does not remove) the front item. */
  peek()  { return this._queue[0]; }

  /** Returns the number of items currently in the queue. */
  length() { return this._queue.length; }
};
