/* eslint-disable @typescript-eslint/no-require-imports */
import { polyfillAbortSignal } from './src/utils/abort-signal';
import { isDefined } from './src/utils/is-defined';

polyfillAbortSignal();

// Taquito's tzip16 bundle extends Event on import and Beacon's relay client throws DOMException; RN keeps both private.
if (typeof global.Event === 'undefined') {
  global.Event = require('react-native/src/private/webapis/dom/events/Event').default;
}
if (typeof global.DOMException === 'undefined') {
  global.DOMException = require('react-native/src/private/webapis/errors/DOMException').default;
}

require('text-encoding');

XMLHttpRequest.prototype.overrideMimeType = () => null;

if (!isDefined(global.localStorage)) {
  global.localStorage = {
    getItem: () => null
  };
}

if (typeof __dirname === 'undefined') {
  global.__dirname = '/';
}
if (typeof __filename === 'undefined') {
  global.__filename = '';
}
if (typeof process === 'undefined') {
  global.process = require('process');
} else {
  const bProcess = require('process');
  for (var p in bProcess) {
    if (!(p in process)) {
      process[p] = bProcess[p];
    }
  }
}

process.browser = false;
if (typeof Buffer === 'undefined') {
  global.Buffer = require('buffer').Buffer;
}

// global.location = global.location || { port: 80 }
const isDev = typeof __DEV__ === 'boolean' && __DEV__;
process.env.NODE_ENV = isDev ? 'development' : 'production';
if (typeof localStorage !== 'undefined') {
  localStorage.debug = isDev ? '*' : '';
}

// If using the crypto shim, uncomment the following line to ensure
// crypto is loaded first, so it can populate global.crypto
require('crypto');
