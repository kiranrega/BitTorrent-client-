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
    const buildPiecesArray = () => {
      const nPieces = torrent.info.pieces.length / 20;
      return new Array(nPieces)
        .fill(null)
        .map((_, i) => new Array(tp.blocksPerPiece(torrent, i)).fill(false));
    };

    this._requested = buildPiecesArray();
    this._received  = buildPiecesArray();
  }

  /** Mark a block as requested (called when a request message is sent). */
  addRequested(pieceBlock) {
    const blockIndex = pieceBlock.begin / tp.BLOCK_LEN;
    this._requested[pieceBlock.index][blockIndex] = true;
  }

  /** Mark a block as received (called when piece data arrives). */
  addReceived(pieceBlock) {
    const blockIndex = pieceBlock.begin / tp.BLOCK_LEN;
    this._received[pieceBlock.index][blockIndex] = true;
  }

  /**
   * Returns true if this block still needs to be downloaded.
   * If every block has been requested (but some haven't been received due to
   * dropped connections), resets _requested from _received so those blocks
   * can be requested again.
   */
  needed(pieceBlock) {
    if (this._requested.every(blocks => blocks.every(b => b))) {
      this._requested = this._received.map(blocks => blocks.slice());
    }
    const blockIndex = pieceBlock.begin / tp.BLOCK_LEN;
    return !this._requested[pieceBlock.index][blockIndex];
  }

  /** Returns true when every block of every piece has been received. */
  isDone() {
    return this._received.every(blocks => blocks.every(b => b));
  }

  /** Returns a progress percentage string (for logging). */
  progress() {
    const total    = this._received.reduce((sum, b) => sum + b.length, 0);
    const received = this._received.reduce((sum, b) => sum + b.filter(Boolean).length, 0);
    return `${((received / total) * 100).toFixed(1)}%`;
  }
};
