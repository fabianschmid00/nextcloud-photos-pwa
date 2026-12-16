# Fotos – a mobile photo app for Nextcloud Memories

A Nextcloud app (`fotopwa`) that turns [Memories](https://github.com/pulsejet/memories) into a photo app that feels native on the iPhone home screen, in the spirit of Google Photos. Memories does all the work in the background (indexing, previews, albums, faces, places); this app is only a fast, touch-first front end on top of its API.

## Features

- **Photos:** virtualized timeline for tens of thousands of photos, month/day headers, pinch to change the grid (3–7 columns), fast scroller with year marks, pull to refresh.
- **Memories ("Vor X Jahren"):** photos from this day in earlier years, played as full-screen stories.
- **Viewer:** shared-element open/close animation, swipe between photos, pinch and double-tap zoom, swipe down to close, swipe up for details (date, camera, file, location with a small map), videos with custom controls, live photos (press and hold).
- **Selection:** long-press and drag to select, select a whole day; share (iOS share sheet), add to album, favorite, delete (to the Nextcloud trash).
- **Collections:** favorites, videos and your albums (create new ones).
- **Search:** people, places, things (from Recognize/Memories), albums, and dates ("Dezember 2023", "2019").
- **Upload** from the phone's photo library into the Memories timeline folder.
- Thumbnails cached on the device by a service worker; the open app reloads itself when a new version is deployed.
- UI language: German.

It also adds home-screen meta tags and standalone styling to the regular Memories page (`css/standalone.css`, generated from `src/app.css` by `build.py`).

## Requirements

- Nextcloud 30–40 with the Memories app (tested with Nextcloud 35 and Memories 11.1).
- Optional: Recognize (people/things) and Memories places setup (places).

## Install

```sh
cd /var/www/nextcloud/apps            # or your custom apps directory
git clone https://github.com/fabianschmid00/nextcloud-photos-pwa.git fotopwa
chown -R www-data:www-data fotopwa
sudo -u www-data php ../occ app:enable fotopwa
```

The folder must be called `fotopwa` (the app id).

Then open `https://<your-cloud>/index.php/apps/fotopwa/` in Safari on the iPhone and choose **Share → Add to Home Screen**.

To update: `git pull` in the app folder (and `occ upgrade` if the version in `appinfo/info.xml` changed). Open apps pick up the new version automatically when you switch back to them.

## iOS notes (why some things are the way they are)

- **Status bar:** the app uses the opaque `default` status bar. With `black-translucent`, recent iOS versions put a system blur over the top of the screen that no CSS can remove. iOS reads this setting only when the icon is added, so re-add the icon after changing it.
- **Empty band at the bottom:** with `black-translucent`, iOS launches home-screen apps one status bar too short and only grows them if the root element is `100vh` tall (not `100%`/`100dvh`). The CSS sets this in standalone mode, both via the `display-mode` media query and via a class set before the CSS loads. Background: [ios-pwa-status-bar-gap](https://github.com/LivingSparks10/ios-pwa-status-bar-gap).
- **Previews:** the grid only requests 256 px squares and the viewer 1024 px previews, because Nextcloud pre-generates these sizes; other sizes are rendered on demand, which is slow on small servers. Full resolution loads only when zooming in.
- **Layout report:** on iPhones the app posts its viewport measurements once per launch to `/apps/fotopwa/metrics`, which writes them to the Nextcloud log (warning level, app `fotopwa`). This was used to debug the layout on a real device and can be removed in `js/fotos.js` (`reportLayout`).

## Files

| Path | Purpose |
|---|---|
| `lib/Controller/PageController.php`, `templates/app.php` | the Fotos page, web manifest, service worker, version endpoint |
| `js/fotos.js`, `css/fotos.css`, `js/sw.js` | the app (vanilla JS, no build step) |
| `lib/Listener/AddPwaTags.php`, `src/app.css` → `css/standalone.css`, `js/pwa.js` | home-screen polish for the regular Memories page |
| `extras/memories-manifest/` | optional Apache snippet that replaces Nextcloud's generated Memories manifest |
