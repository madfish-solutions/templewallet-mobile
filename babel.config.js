module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: [
    // The 0.89 preset no longer rewrites `export * as`. Metro still lowers modules to CommonJS.
    '@babel/plugin-transform-export-namespace-from',
    ...(process.env.NODE_ENV === 'production' ? ['transform-remove-console'] : []),
    // Reanimated 4 exports the Worklets plugin. It must stay last, and only once.
    'react-native-reanimated/plugin'
  ]
};
