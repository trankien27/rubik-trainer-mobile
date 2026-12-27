const { withAndroidStyles } = require('expo/config-plugins');

module.exports = function withInstantLaunch(config) {
  return withAndroidStyles(config, (cfg) => {
    const styles = cfg.modResults.resources.style || [];
    for (const style of styles) {
      if (style.$?.name === 'Theme.App.SplashScreen') {
        const items = style.item || [];
        const upsert = (name, value) => {
          const existing = items.find((i) => i.$?.name === name);
          if (existing) existing._ = value;
          else items.push({ $: { name }, _: value });
        };
        upsert('android:windowBackground', '#f8f8f6');
        upsert('android:windowSplashScreenBackground', '#f8f8f6');
        upsert('android:windowSplashScreenAnimatedIcon', '@android:color/transparent');
        upsert('android:windowSplashScreenAnimationDuration', '0');
        style.item = items;
      }
    }
    return cfg;
  });
};
