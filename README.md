# SiamDeck — free, offline-first flashcard app

SiamDeck is a small, mobile-friendly Progressive Web App (PWA). It stores folders, flashcards and uploaded pictures locally in your browser using IndexedDB. It does not require an account, paid app builder, subscription, or cloud service.

## Included features

- Create, rename and delete topic folders.
- Create, edit and delete flashcards inside each folder.
- Add text, pictures, or both to the front and back of a card.
- Study a folder, flip cards, and move to previous/next cards.
- Search text within a folder.
- Export a complete JSON backup and restore it later.
- Merge a backup into the current library or replace the current library.
- Offline app-shell caching after the first successful online visit.

## Important: first-time setup

The app must be served from an HTTPS website (or localhost) for browser installation and offline caching. Opening `index.html` directly from a ZIP or file manager is not enough for PWA installation/offline mode.

A free option is GitHub Pages:

1. Create or sign in to a GitHub account.
2. Create a new **public** repository, for example `siamdeck`.
3. Extract this ZIP on your computer.
4. Upload the contents of the `SiamDeck` folder to the repository's root (so `index.html` is at the repository root).
5. In the repository, open **Settings → Pages**.
6. Under **Build and deployment**, choose **Deploy from a branch**.
7. Choose branch `main` and folder `/(root)`, then save.
8. Wait for GitHub Pages to publish. Your link will look like:
   `https://YOUR-USERNAME.github.io/siamdeck/`
9. Open that link on your phone while online once. Wait for the page to finish loading, then reopen it once if needed so the service worker can cache the app shell.

GitHub Pages hosting for a public repository is free under GitHub's applicable plan terms. GitHub may change its interface or terms over time.

## Add it to your phone

### Android
1. Open the published link in Chrome.
2. Open Chrome's menu (⋮).
3. Choose **Install app** or **Add to Home screen** (the wording depends on the phone/browser).
4. Confirm. SiamDeck will appear on your home screen.

### iPhone
1. Open the published link in Safari.
2. Tap **Share**.
3. Choose **Add to Home Screen**.
4. Tap **Add**.

## Offline use

After the first successful online visit and app-shell caching, reopen SiamDeck from its home-screen icon. The interface and locally saved folders/cards/images are available offline.

The first visit, hosting setup, and any new deployment require internet. Browser storage is local to that browser profile on that device. Clearing browser data, uninstalling/resetting the browser, or losing the phone can remove local data. **Use Backup regularly** and keep the downloaded JSON file somewhere safe (for example, a computer or cloud drive). The app does not automatically sync between devices.

## Backup and restore

- Tap **Backup** to download a JSON file containing folders, cards and image data.
- Tap **Restore** and select a SiamDeck JSON backup.
- **Merge with this device** adds the backup as new folders and keeps current data.
- **Replace everything** clears current local data and restores the selected backup.

Keep backup files private if they contain personal notes or images.

## Storage notes

- Pictures are stored inside your browser's local database.
- Individual images are limited to 10 MB in this version.
- Available storage depends on the browser and device. Very large collections may eventually reach the browser's storage quota.
- No data is sent to a server by this app. The interface uses system fonts and has no external runtime dependencies.

## Updating the app

When you upload a new version to GitHub Pages, close and reopen the app while online. If an older version remains cached, fully close the browser/app and reopen it. The service worker cache is named `siamdeck-shell-v1`; change that name in `sw.js` when you make a new release that must replace cached files.

## Privacy

All flashcard data and images are saved in the browser's IndexedDB on the current device. There is no login, analytics, cloud sync, or server-side database in this project.
