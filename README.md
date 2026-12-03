# DateWise — Important Dates & Reminders

A dark, mobile-first important-dates app built with React, TypeScript, Vite and Capacitor 8. It stores reminders locally on the device and uses Capacitor Local Notifications for Android notifications.

## Features
- Add, edit and delete dates
- Search and category filters
- Countdown to the next occurrence
- Optional annual repeat (including safe handling of Feb 29 in non-leap years)
- Optional alarm notification with selected time
- Offline-first local storage
- GitHub Actions workflow to build an Android debug APK

## Run locally
Requires Node.js 22+ and Java 21 for the Android build.

```bash
npm install
npm run build
npx cap add android
npx cap sync android
npx cap open android
```

For a local debug APK:

```bash
cd android
./gradlew assembleDebug
```

APK output: `android/app/build/outputs/apk/debug/app-debug.apk`.

## Build APK on GitHub
1. Create a new GitHub repository.
2. Upload/push all files in this project to the repository's `main` branch.
3. Open **Actions** → **Build DateWise Android APK**.
4. Run the workflow with **Run workflow**, or push a commit to `main`.
5. Open the completed workflow run and download the **DateWise-debug-apk** artifact.
6. Extract the ZIP to get `app-debug.apk`, then transfer it to your Android phone and install it.

The workflow creates a debug APK for personal testing. For a public Play Store release, create a signed release build and protect the signing key/passwords with GitHub Actions secrets. Do not publish a debug APK as a production release.

## Alarm and Android permissions
- Android 13+ requires notification permission. The app asks for it when setting up notifications.
- Android 12+ may require the user to allow **Alarms & reminders** for exact-time notifications. The app checks this setting and warns if it is not enabled.
- Android may still delay notifications due to manufacturer battery restrictions, Do Not Disturb, or user-disabled notification channels. The app cannot override those settings.
- This is a notification alarm, not a full-screen alarm-clock replacement.

## Annual dates
Annual items are scheduled using a calendar-based month/day/time rule, so they roll into each following year. For Feb 29 dates, the countdown uses Feb 28 in non-leap years, but the yearly alarm itself only fires in leap years. One-time dates are scheduled only for their selected future date.

## Data and privacy
Reminders are saved in this app's local browser storage on the phone. There is no account or cloud sync in this starter version. Clearing app data or uninstalling the app can erase saved reminders. Export/backup can be added in a later version.

## Publish an APK as a GitHub Release
After pushing your source code to `main`, create and push a version tag:

```bash
git tag v1.0.0
git push origin v1.0.0
```

The workflow builds the APK and attaches it to a GitHub Release for that tag. The APK is still a debug build; sign a release APK before treating it as a production/public app.
