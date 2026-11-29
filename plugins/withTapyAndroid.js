const {
  withAndroidStyles,
  withAppBuildGradle,
  withGradleProperties,
  withProjectBuildGradle,
} = require('expo/config-plugins');

// Reproduces the Android customisations that used to be hand-edited into android/,
// so `npx expo prebuild --clean` stays reproducible.

const ABIS = ['armeabi-v7a', 'arm64-v8a'];
// NDK r28 aligns native libs to 16 KB pages (Google Play requirement for targetSdk 35+).
const NDK_VERSION = '28.0.12433566';
const MARKER = '// @generated tapy-android';

// Release signing is read from credentials/android/keystore.properties (git-ignored).
// When that file is missing (CI, EAS), the template's default signing is left alone.
const appBuildGradleSnippet = `
${MARKER}
def tapyKeystorePropsFile = new File(projectRoot, "credentials/android/keystore.properties")
if (tapyKeystorePropsFile.exists()) {
    def tapyKeystoreProps = new Properties()
    tapyKeystorePropsFile.withInputStream { tapyKeystoreProps.load(it) }
    android {
        signingConfigs {
            release {
                storeFile new File(projectRoot, tapyKeystoreProps['storeFile'])
                storePassword tapyKeystoreProps['storePassword']
                keyAlias tapyKeystoreProps['keyAlias']
                keyPassword tapyKeystoreProps['keyPassword']
            }
        }
        buildTypes.release.signingConfig signingConfigs.release
    }
}
android {
    defaultConfig {
        ndk {
            abiFilters ${ABIS.map((abi) => `"${abi}"`).join(', ')}
        }
    }
}
`;

function setStyleItem(style, name, value) {
  style.item = style.item ?? [];
  const existing = style.item.find((item) => item.$.name === name);
  if (existing) {
    existing._ = value;
  } else {
    style.item.push({ $: { name }, _: value });
  }
}

// The app is designed light-only, with black text and unpadded inputs.
function applyAppTheme(resources) {
  resources.style = resources.style ?? [];
  const appTheme = resources.style.find((style) => style.$.name === 'AppTheme');
  if (appTheme) {
    appTheme.$.parent = 'Theme.AppCompat.Light.NoActionBar';
    setStyleItem(appTheme, 'android:textColor', '@android:color/black');
    setStyleItem(appTheme, 'android:editTextStyle', '@style/ResetEditText');
  }
  if (!resources.style.some((style) => style.$.name === 'ResetEditText')) {
    const resetEditText = { $: { name: 'ResetEditText', parent: '@android:style/Widget.EditText' } };
    setStyleItem(resetEditText, 'android:padding', '0dp');
    setStyleItem(resetEditText, 'android:textColorHint', '#c8c8c8');
    setStyleItem(resetEditText, 'android:textColor', '@android:color/black');
    resources.style.push(resetEditText);
  }
}

function setGradleProperty(properties, key, value) {
  const existing = properties.find((item) => item.type === 'property' && item.key === key);
  if (existing) {
    existing.value = value;
  } else {
    properties.push({ type: 'property', key, value });
  }
}

module.exports = function withTapyAndroid(config) {
  config = withGradleProperties(config, (config) => {
    setGradleProperty(config.modResults, 'reactNativeArchitectures', ABIS.join(','));
    setGradleProperty(config.modResults, 'android.enableR8.fullMode', 'true');
    setGradleProperty(
      config.modResults,
      'org.gradle.jvmargs',
      // Release builds (R8 full mode + Kotlin) exhaust a 512m Metaspace.
      '-Xmx4096m -XX:MaxMetaspaceSize=1536m -Dfile.encoding=UTF-8'
    );
    return config;
  });

  config = withAndroidStyles(config, (config) => {
    applyAppTheme(config.modResults.resources);
    return config;
  });

  config = withProjectBuildGradle(config, (config) => {
    if (config.modResults.contents.includes(MARKER)) {
      return config;
    }
    // The template's unversioned KGP classpath resolves to React Native's pinned Kotlin,
    // ignoring expo-build-properties' kotlinVersion. DAT needs a compiler that reads 2.2 metadata.
    config.modResults.contents = config.modResults.contents.replace(
      "classpath('org.jetbrains.kotlin:kotlin-gradle-plugin')",
      `classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:\${findProperty('android.kotlinVersion')}")`
    );
    // expo-root-project only sets ndkVersion if it isn't already defined.
    const anchor = 'apply plugin: "expo-root-project"';
    config.modResults.contents = config.modResults.contents.replace(
      anchor,
      `${MARKER}\next.ndkVersion = "${NDK_VERSION}"\n\n${anchor}`
    );
    return config;
  });

  return withAppBuildGradle(config, (config) => {
    if (!config.modResults.contents.includes(MARKER)) {
      config.modResults.contents += appBuildGradleSnippet;
    }
    return config;
  });
};
