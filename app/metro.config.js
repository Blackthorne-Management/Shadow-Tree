// Lets the app import the shared rules engine from ../engine (outside this folder),
// and refreshes the list of demo clips and setup photos on every start.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');
require('./scripts/media-index').build();

const config = getDefaultConfig(__dirname);
config.watchFolders = [path.resolve(__dirname, '../engine')];
module.exports = config;
