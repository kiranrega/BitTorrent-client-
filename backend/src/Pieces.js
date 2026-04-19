'use strict';

const tp = require('./torrent-parser');

/**
 * Tracks the download state for all pieces and their blocks.
 *
 * Two parallel 2D arrays are maintained:
 *   _requested[pieceIndex][blockIndex] = bool  — has this block been requested?
 *   _received[pieceIndex][blockIndex]  = bool  — has this block been received?
 *
 * The separation lets us recover gracefully from dropped connections:
 * if all pieces have been requested but some haven't been received, we reset
 * _requested to mirror _received so those missing pieces can be re-requested.
 */
module.exports = class Pieces {
  constructor(torrent) {
    const nPieces = torrent.info.pieces.length / 20;
    this._requested = new Array(nPieces);
    this._received = new Array(nPieces);
    this._totalBlocks = 0;
    this._requestedCount = 0;
    this._receivedCount = 0;
    this._downloadedBytes = 0;

    for (let i = 0; i < nPieces; i++) {
      const blocks = tp.blocksPerPiece(torrent, i);
      this._requested[i] = new Uint8Array(blocks);
      this._received[i] = new Uint8Array(blocks);
      this._totalBlocks += blocks;
    }
  }

  /** Mark a block as requested (called when a request message is sent). */
  addRequested(pieceBlock) {
    const blockIndex = pieceBlock.begin / tp.BLOCK_LEN;
    if (!this._requested[pieceBlock.index][blockIndex]) {
      this._requested[pieceBlock.index][blockIndex] = 1;
      this._requestedCount++;
    }
  }

  /** Release a previously requested block so another peer can pick it up. */
  releaseRequested(pieceBlock) {
    const blockIndex = pieceBlock.begin / tp.BLOCK_LEN;
    if (
      this._requested[pieceBlock.index][blockIndex] &&
      !this._received[pieceBlock.index][blockIndex]
    ) {
      this._requested[pieceBlock.index][blockIndex] = 0;
      this._requestedCount--;
    }
  }

  /** Mark a block as received (called when piece data arrives). */
  addReceived(pieceBlock) {
    const blockIndex = pieceBlock.begin / tp.BLOCK_LEN;
    if (!this._received[pieceBlock.index][blockIndex]) {
      this._received[pieceBlock.index][blockIndex] = 1;
      this._receivedCount++;
      this._downloadedBytes += pieceBlock.block.length;
    }
  }

  /**
   * Returns true if this block still needs to be downloaded.
   * If every block has been requested (but some haven't been received due to
   * dropped connections), resets _requested from _received so those blocks
   * can be requested again.
   */
  needed(pieceBlock) {
    if (this._requestedCount === this._totalBlocks && this._receivedCount !== this._totalBlocks) {
      this._requested = this._received.map(blocks => Uint8Array.from(blocks));
      this._requestedCount = this._receivedCount;
    }
    const blockIndex = pieceBlock.begin / tp.BLOCK_LEN;
    return (
      !this._requested[pieceBlock.index][blockIndex] &&
      !this._received[pieceBlock.index][blockIndex]
    );
  }

  /** Returns true when every block of every piece has been received. */
  isDone() {
    return this._receivedCount === this._totalBlocks;
  }

  /** Returns a progress percentage string (for logging). */
  progress() {
    return `${((this._receivedCount / this._totalBlocks) * 100).toFixed(1)}%`;
  }

  /** Returns total bytes downloaded so far. */
  downloaded() {
    return this._downloadedBytes;
  }
};
