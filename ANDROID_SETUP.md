# Android build notes

The GitHub Actions workflow generates the Android project during CI with `npx cap add android`, syncs the web app, adds `SCHEDULE_EXACT_ALARM`, and builds a debug APK.

For a local Android Studio build, install Android Studio + Android SDK, then run:

```bash
npm install
npm run build
npx cap add android
npx cap sync android
```

Add this permission inside the top-level `<manifest>` element in `android/app/src/main/AndroidManifest.xml`:

```xml
<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />
```

Then open the Android project and build it. On Android 12+, the user may need to enable the app under Settings → Apps → Special app access → Alarms & reminders. On Android 13+, allow notifications when prompted.
