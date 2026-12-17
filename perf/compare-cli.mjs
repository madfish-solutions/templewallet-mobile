// Read the comparison arguments. Exits the process when they are not usable.
import { validateAddress, ValidationResult } from '@taquito/utils';
import { isAddress } from 'viem';

const PROFILES = {
  tezos: { name: 'whale-tezos', address: 'tz2RDjqC2bpUPvy43C7DNFNUuV6Ma5R9fcab' },
  etherlink: { name: 'whale-etherlink', address: '0xb4a28bec10175315bafce05c5d474cee14e18971' }
};

const APP_IDS = {
  android: 'com.templewallet',
  ios: 'com.madfish.temple-wallet'
};

const FLOW_DEPS = {
  unlock: [],
  tokens: [],
  nfts: [],
  send: [],
  activity: [],
  assets: [],
  collectible: [],
  buy: [],
  network: ['tokens', 'nfts'],
  jank: []
};

const PROBE_ORDER = ['unlock', 'tokens', 'nfts', 'network', 'send', 'activity', 'assets', 'collectible', 'buy', 'jank'];

const usage = () => {
  process.stderr.write(
    'Usage: node perf/compare.mjs --platform android|ios [--profile tezos|etherlink] [--account address] [--unlocks 5] [--flow unlock|tokens|nfts|send|activity|assets|collectible|buy|network|jank] [--iterations N] [--no-warmup] [--out dir] name=ref ...\n'
  );
  process.exit(1);
};

export const parseArgs = argv => {
  let platform;
  let profileName = 'tezos';
  let unlocks = 5;
  let whaleAccount;
  let flowName;
  let iterations;
  let warmup = true;
  let outDir;
  const versions = [];

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--platform') platform = argv[++index];
    else if (arg === '--profile') profileName = argv[++index];
    else if (arg === '--account') whaleAccount = argv[++index];
    else if (arg === '--unlocks') unlocks = Number(argv[++index]);
    else if (arg === '--flow') flowName = argv[++index];
    else if (arg === '--iterations') iterations = Number(argv[++index]);
    else if (arg === '--no-warmup') warmup = false;
    else if (arg === '--out') outDir = argv[++index];
    else if (arg.includes('=')) {
      const eq = arg.indexOf('=');
      versions.push({ name: arg.slice(0, eq), source: arg.slice(eq + 1) });
    } else usage();
  }

  const accountIsValid =
    Boolean(whaleAccount) &&
    (validateAddress(whaleAccount) === ValidationResult.VALID || isAddress(whaleAccount));

  if (
    !APP_IDS[platform] ||
    (!PROFILES[profileName] && !accountIsValid) ||
    (whaleAccount && !accountIsValid) ||
    !Number.isInteger(unlocks) ||
    unlocks < 1 ||
    (flowName && !FLOW_DEPS[flowName]) ||
    (iterations !== undefined && (!flowName || !Number.isInteger(iterations) || iterations < 1)) ||
    !versions.length
  )
    usage();

  const repeatCount = probe => {
    if (flowName && probe !== flowName) return 1;
    if (probe === flowName && iterations) return iterations;
    return probe === 'unlock' ? unlocks : 1;
  };
  const activeProbes = !flowName
    ? PROBE_ORDER
    : PROBE_ORDER.includes(flowName)
      ? PROBE_ORDER.filter(probe => probe === flowName || FLOW_DEPS[flowName].includes(probe))
      : [flowName];

  return {
    platform,
    appId: APP_IDS[platform],
    profileName,
    profile: whaleAccount ? { name: 'custom', address: whaleAccount } : PROFILES[profileName],
    unlocks,
    flowName,
    iterations,
    warmup,
    outDir,
    versions,
    repeatCount,
    activeProbes
  };
};
