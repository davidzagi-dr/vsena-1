const {_electron} = require('playwright');
// Chromium's headless display backend is sufficient for Linux renderer tests.
exports.launch = options => _electron.launch({
  executablePath: require('electron'),
  ...options,
  args: [...(process.platform === 'linux' && !process.env.DISPLAY ? ['--ozone-platform=headless'] : []), ...options.args]
});
