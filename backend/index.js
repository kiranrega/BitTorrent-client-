'use strict';

const download = require('./src/download');
const torrentParser = require('./src/torrent-parser');

const torrentFile = process.argv[2];

if (!torrentFile) {
  console.error('Usage: node index.js <path-to-torrent-file>');
  process.exit(1);
}

const torrent = torrentParser.open(torrentFile);
const outputName = torrent.info.name.toString('utf8');

console.log(`Starting download: ${outputName}`);
download(torrent, outputName);
