# Changelog

## 1.12.0
Closes the gap to the browser versions of Memories and Nextcloud Photos (everything except folder browsing).
- Needs Nextcloud 35 or 36 and PHP 8.3
- Albums: leave a shared album, remove your own photos from it, download a whole album, sort the list, fill an album automatically by date, place, tag (Nextcloud 36) and file name
- Details: change the location (search or map), title, description, label, copyright, camera data and tags, also for several photos; change the date of several photos and keep the time between them; the details show people and albums; read a photo's metadata again
- People: delete a person, move photos to another or a new person, see and assign faces that belong to nobody
- Viewer: slideshow, 360° panoramas, video quality and conversion of videos the device cannot play
- Editor: sliders for light and colour, sharpness, blur and vignette; straighten; the preview matches the saved picture
- Rotate or mirror several photos without loss; also HEIC and AVIF, and live photos together with their video
- Compare 2 to 4 photos side by side; "Year in numbers" with a picture to share
- Collections: photos without a location, panoramas; empty the trash (only photos and videos)
- Settings page: timeline folders, RAW stacking, identical photos, memories, video, map style and more; most are shared with Memories
- RAW files are stacked behind their JPEG and are deleted, archived and changed together with it
- Changed: albums show the oldest photos first, as in Memories (can be changed in the settings); memories show up to 10 photos per year (setting)
- Fixed: removing a photo from an album failed
- Fixed: edited photos with a rotation in the file were saved turned the wrong way
- Fixed: the date dialog showed UTC instead of the local time for photos with a time zone
- Fixed: the editor could not be closed when its picture did not load
- Security: lists kept on the device belong to one account and are deleted on logout

## 1.11.0
- Albums: "Add people" in the album menu shares an album with other users or groups on your Nextcloud and shows who is in it; they can view the album and add their own photos. People can be removed there again

## 1.10.0
- Security: "Search with a photo" and "Similar photos" send the user's timeline folders to Lens, which ranks and cuts only among the user's own photos; before, other users' photos could change which of your photos came back
- Security: the Lens service can require a shared token and serve HTTPS (see lens/README.md); the app sends the token from `memories.lens.daemon_url` (`https://lens:<token>@host:8790`) as a Bearer header, also for faces
- Security: Lens refuses oversized pictures before decoding them (decompression bombs), limits request bodies and ignores forwarded client addresses
- Security: thumbnails kept on the device belong to the logged-in account; other accounts' caches are deleted, also when the session ends. New "Log out" entry in the account menu, which clears them first
## 1.9.3
- The small map in a photo's details no longer spills out of its box, oversized and off-centre (the link box was inline, so its size and clipping were ignored).

## 1.9.2
- "Add to album" also offers albums others share with you, so both people can add photos to a shared album (like Google Photos' shared albums)

## 1.9.1
- Naming a person with a name that already exists in another spelling (upper/lower case, spaces) offers to merge them instead of failing silently; a refused rename now says why

## 1.9.0
- Search uses SigLIP 2 (better, also in German): results are cut by a real match probability, so a search for something that isn't in the library shows nothing instead of the "closest" photos
- Faces: the app can be Recognize's face detector (TaskProcessing provider "recognize:image:facerecognition") backed by the Lens service's InsightFace (buffalo_l), which finds and tells apart far more faces than Recognize's own model
- Deleting shows a progress bar and a running count, removes photos from the view as they go and deletes 4 at a time
- Lens: optional low-memory loading of the model from a local bf16 file (LENS_WEIGHTS) for small servers

## 1.8.1
- Photos opened from search results, topics and "Similar photos" show the right favorite star (and live photo/video info)

## 1.8.0
- Search: "Things" are now topics found by the photo search (beach, mountains, food, sunsets, documents, …) instead of Recognize's object tags
- Faster: thumbnails are fetched in batches of up to 40 per request; only rows near the screen load; nothing loads while flinging; at most 2 day requests at a time, nearest first
- Less server work: person/place/album covers are cacheable pre-generated previews; video posters use the 1024 px preview; coming back to the app keeps the loaded timeline
- The phone keeps up to 20,000 thumbnails and 400 large previews
- Fixed: after a partly failed archive/remove/delete, the wrong photos disappeared from the view; failures are now reported
- Fixed: Search showed deleted albums and missed new ones
- Fixed: picking photos for an album ended when the last one was deselected
- Fixed: albums opened from Search had no menu
- Fixed: the editor gave no feedback while saving (and could save twice), kept running after closing, and closed without asking when there were changes
- Fixed: grid cells were not square in landscape on phones with a notch
- Share links can be removed again
- Tapping a photo in the search results opens that photo
- Clear error messages instead of HTTP codes; larger touch areas

## 1.7.0
- Search with a photo: take a picture, or choose one from the phone, and see the photos in your library that look like it (camera button in the search field)
- "Similar photos" for any photo, in the viewer and selection menus
- Both need a Lens service (see lens/); results are checked against the user's own files

## 1.6.1
- Map: the back button was hidden behind the map; it is now a white round button

## 1.6.0
- Search by what is in a photo ("ice cream", "Hund am Strand") when a Memories Lens service is configured; works in German and English
- Map of all photos with location; open the photos of a place or of the visible area
- Edit photos: crop (free or fixed aspect ratio), rotate, flip, filters; save as a copy or replace the original
- Change the date and time of a photo
- Share links for single photos, several photos (creates an album) and albums
- Download several photos as one ZIP
- Archive: hide photos from the timeline and find them under Collections → Archive
- Albums: add photos from inside the album, set the album cover, albums shared with you are listed separately
- People: remove photos that were wrongly assigned to a person
- "More" menu in the selection bar and in the viewer

## 1.5.0
- People: add or change names, merge two people (Recognize)
- Things found by Recognize are shown in German and can be searched in German and English

## 1.4.0
- Ready for the Nextcloud app store: entry in the Nextcloud app menu, store metadata and screenshots, release workflow
- Shows a notice instead of a broken page when Memories is not enabled
- Removed the home-screen tweaks that were injected into every Nextcloud page (the app no longer changes other apps)

## 1.3.0
- English user interface (follows the Nextcloud language, switchable in the account menu)
- Trash: press and hold, then drag to select several items
- Account menu opens the Nextcloud app

## 1.2.1
- Fixed confirmation dialogs (deleting photos, albums and trash items did nothing)

## 1.2.0
- Trash view with restore and permanent delete
- Rename and delete albums, remove photos from albums
- Place name in the viewer header, faster swiping and start-up

## 1.1.x
- First versions of the app: timeline, viewer, selection, collections, search, upload
