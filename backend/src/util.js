'use strict';

const crypto = require('crypto');

let id = null;

/**
 * Generates a unique 20-byte peer ID for this client session.
 * Follows the Azureus-style convention: -AT0001-<random bytes>
 * "AT" = Allen Torrent client identifier, "0001" = version
 */
module.exports.genId = () => {
  if (!id) {
    id = crypto.randomBytes(20);
    Buffer.from('-AT0001-').copy(id, 0);
  }
  return id;
};
