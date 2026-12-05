const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

if (!config.resolver.assetExts.includes('wasm')) {
  config.resolver.assetExts.push('wasm');
}

const existingBlockList = config.resolver.blockList;
const extraBlocks = [
  /[\\/]backend[\\/].*/,
  /[\\/]admin-web[\\/].*/,
  /[\\/]\.expo-web-check[\\/].*/,
];
config.resolver.blockList = Array.isArray(existingBlockList)
  ? [...existingBlockList, ...extraBlocks]
  : existingBlockList
    ? [existingBlockList, ...extraBlocks]
    : extraBlocks;

config.server = config.server || {};
const previousEnhanceMiddleware = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (metroMiddleware, metroServer) => {
  const enhanced = previousEnhanceMiddleware
    ? previousEnhanceMiddleware(metroMiddleware, metroServer)
    : metroMiddleware;
  return (req, res, next) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    return enhanced(req, res, next);
  };
};

const defaultResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (
    moduleName.startsWith('./MaterialSymbols_') &&
    context.originModulePath.includes('material-symbols')
  ) {
    return { type: 'empty' };
  }
  if (defaultResolveRequest) {
    return defaultResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
