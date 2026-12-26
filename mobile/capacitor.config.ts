import type { CapacitorConfig } from "@capacitor/cli";

/* The app is the files in www/, carried inside the app. It never loads its pages from a website, so only GradePath's own code runs in it. */
const config: CapacitorConfig = {
  appId: "com.gradepath.app",
  appName: "GradePath",
  webDir: "www",
  loggingBehavior: "debug", // nothing is written to the phone's log in a release build
  backgroundColor: "#0f1b2d",
  android: { minWebViewVersion: 90, allowMixedContent: false },
  ios: { contentInset: "never", limitsNavigationsToAppBoundDomains: false },
  plugins: {
    SplashScreen: { launchAutoHide: false, backgroundColor: "#14243A", showSpinner: false, androidScaleType: "CENTER_CROP" },
    LocalNotifications: { smallIcon: "ic_stat_gradepath", iconColor: "#1F4FD1" },
    Keyboard: { resizeOnFullScreen: true }
  }
};
export default config;
