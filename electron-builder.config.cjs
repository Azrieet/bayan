// electron-builder configuration. See docs/SIGNING.md for how to sign the Windows builds.
//
// Signing is picked automatically from environment variables, so no secrets live in this repo:
//   • Azure Trusted Signing:  AZURE_SIGN_ENDPOINT, AZURE_SIGN_ACCOUNT, AZURE_SIGN_PROFILE, AZURE_SIGN_PUBLISHER
//                             (+ AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET for the login)
//   • Certificate in Windows' store / USB token:  BAYAN_CERT_SHA1 (the certificate thumbprint)
//   • .pfx file:  CSC_LINK (path to the .pfx) and CSC_KEY_PASSWORD — read by electron-builder itself
// Set BAYAN_REQUIRE_SIGNING=1 to make a release build fail instead of producing unsigned files.

const env = process.env

const win = {
  target: ['nsis', 'portable'],
  icon: 'resources/icon.png'
}

if (env.AZURE_SIGN_ENDPOINT) {
  win.azureSignOptions = {
    endpoint: env.AZURE_SIGN_ENDPOINT,
    codeSigningAccountName: env.AZURE_SIGN_ACCOUNT,
    certificateProfileName: env.AZURE_SIGN_PROFILE,
    publisherName: env.AZURE_SIGN_PUBLISHER
  }
} else if (env.BAYAN_CERT_SHA1) {
  win.signtoolOptions = {
    certificateSha1: env.BAYAN_CERT_SHA1,
    rfc3161TimeStampServer: 'http://timestamp.digicert.com'
  }
}

if (env.BAYAN_REQUIRE_SIGNING) win.forceCodeSigning = true

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: 'app.bayan.desktop',
  productName: 'Bayan',
  copyright: 'Bayan contributors',
  directories: { output: 'release', buildResources: 'resources' },
  files: ['out/**', 'resources/icon.png', 'package.json', '!out/test/**', '!**/*.map', '!node_modules/@node-llama-cpp/win-arm64/**'],
  // Native llama.cpp binaries must live outside the asar archive to be loadable.
  asarUnpack: ['node_modules/node-llama-cpp/**', 'node_modules/@node-llama-cpp/**'],
  npmRebuild: false,
  // Switches that other programs could use to run code inside Bayan, turned off.
  electronFuses: {
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: env.BAYAN_TEST_BUILD === '1',
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true
  },
  win,
  portable: {
    // A single .exe that runs without installing.
    artifactName: 'Bayan-Portable-${version}.${ext}'
  },
  nsis: {
    artifactName: 'Bayan-Setup-${version}.${ext}',
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    shortcutName: 'Bayan',
    // User data (chats, models) belongs to the user and is never removed by the uninstaller.
    deleteAppDataOnUninstall: false
  }
}
