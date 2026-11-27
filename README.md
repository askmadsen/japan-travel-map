# Japan Travel Map

**Your own map of the places you have visited and still want to visit in Japan, with your photos and memories.**

Pin every shrine, onsen, ramen shop and viewpoint, attach photos and notes to each visit, and watch Japan turn red prefecture by prefecture. It installs like an app on your Android phone and your PC, works offline, and keeps everything on your own device. No account, no server, no costs.

<table>
<tr>
<td width="25%"><img src="docs/images/japan-overview.png" alt="All of Japan with place counts"></td>
<td width="25%"><img src="docs/images/place-card.png" alt="A place with photos and visits"></td>
<td width="25%"><img src="docs/images/visited-prefectures.png" alt="Visited prefectures"></td>
<td width="25%"><img src="docs/images/visited-cities.png" alt="Visited cities"></td>
</tr>
<tr>
<td align="center">All of Japan at a glance</td>
<td align="center">Every place with photos and visits</td>
<td align="center">Prefectures you have visited</td>
<td align="center">…and every city, town and village</td>
</tr>
<tr>
<td><img src="docs/images/trip-route.png" alt="A trip drawn as a route"></td>
<td><img src="docs/images/timeline.png" alt="Timeline of visits"></td>
<td><img src="docs/images/stamp-book.png" alt="Prefecture stamp book"></td>
<td><img src="docs/images/day-plan.png" alt="Day plan with route"></td>
</tr>
<tr>
<td align="center">Trips drawn as routes</td>
<td align="center">A timeline of every visit</td>
<td align="center">A stamp for every prefecture</td>
<td align="center">Day plans in the best order</td>
</tr>
</table>

> The places and photos in these pictures are **placeholders**. Put your own trips in [`my-places/`](my-places/README.md) and run two commands to rebuild every picture in this README from them ([section 12](#12-your-own-places-and-pictures)).

---

## Contents

1. [Get the app](#1-get-the-app)
2. [The screen](#2-the-screen)
3. [The map: zoom levels and pins](#3-the-map-zoom-levels-and-pins)
4. [Adding places](#4-adding-places)
5. [Places, visits and photos](#5-places-visits-and-photos)
6. [Search and filters](#6-search-and-filters)
7. [Visited Japan](#7-visited-japan)
8. [On the trip: nearby, check-in and day plans](#8-on-the-trip-nearby-check-in-and-day-plans)
9. [Memories: trips, timeline, year in review and stamps](#9-memories-trips-timeline-year-in-review-and-stamps)
10. [Lists](#10-lists)
11. [Offline, backup and moving between devices](#11-offline-backup-and-moving-between-devices)
12. [Your own places and pictures](#12-your-own-places-and-pictures)
13. [On a PC](#13-on-a-pc)
14. [Troubleshooting](#14-troubleshooting)
15. [Limitations](#15-limitations)
16. [Credits and license](#16-credits-and-license)

---

## 1. Get the app

The app is a website that installs itself like an app. Open its address once and add it to your home screen.

| Where                        | How                                                                                                                                                                  |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Android phone**            | Open the app's address in **Chrome** → tap **⋮** → **Add to home screen** → **Install**. It gets its own icon, opens full screen and works offline.                  |
| **PC (Windows, Mac, Linux)** | Open the address in **Chrome** or **Edge** → click the **install icon** at the right end of the address bar (or ⋮ → *Cast, save and share* → *Install page as app*). |
| **iPhone / iPad / Mac** | **Safari** → **Share** → **Add to Home Screen** (Mac: **File → Add to Dock**). Works the same way, but hasn't been tested on Apple devices yet. Keep it on the home screen: Safari may clear data of websites you haven't opened for a few weeks, but not of home-screen apps. iPhones can leave the location out of photos you pick, so *From a photo* may ask you to place the pin yourself. |

**Where is the address?** Once the project is published on GitHub Pages it is `https://<your-github-name>.github.io/japan-travel-map/`. [docs/SETUP.md](docs/SETUP.md) walks you through publishing it, which takes about 10 minutes and is free.

**Just trying it on your PC?** You need [Node.js](https://nodejs.org) 20 or newer:

```bash
npm install          # first time only
npm run dev          # then open http://localhost:5173
```

To fill the map with example places straight away: **☰ → About & storage → Load sample places**. To remove them again: **☰ → About & storage → Start over**.

**A guide is built in.** The first time the app opens, a short guide explains every feature, with buttons that open each one. Open it again any time under **☰ → Guide**.

**Your data stays with you.** Everything is stored in your browser on your device. Nobody else who opens the same address sees your places, and nothing is uploaded anywhere.

---

## 2. The screen

<img src="docs/images/city-level.png" align="right" width="260" alt="The main screen">

| Where | What it does |
|---|---|
| **Search bar** (top) | Searches your own places ([section 6](#6-search-and-filters)). |
| **☰ menu** (top right) | *On the trip:* Nearby, Day plans. *Memories:* Trips, Timeline & photos, Year in review, Stamp book. *Organise:* Lists. Then Offline maps, Backup & transfer, About & storage and *Tint visited prefectures*. |
| **All / Visited / Want to go** | Shows all pins, or only one kind. |
| **＋ and －** | Zoom in and out. Pinch and scroll also work. |
| **Compass** | Turns the map back to north-up. |
| **Frame** | Shows all of Japan. |
| **Target** | Jumps to where you are now (only inside Japan). |
| **Pins / Visited Japan** (bottom left) | Switches between the pin map and the colour overview ([section 7](#7-visited-japan)). |
| **Red ＋** (bottom right) | Adds a place ([section 4](#4-adding-places)). |
| **ⓘ** (bottom left corner) | Map credits. |

Only Japan is shown, from Hokkaido to Okinawa and the Ogasawara islands. Neighbouring countries are greyed out, so your map stays about Japan.
<br clear="right">

---

## 3. The map: zoom levels and pins

The map shows more detail the closer you zoom in.

| Zoomed out: whole country | Region | City |
|---|---|---|
| ![Prefecture bubbles](docs/images/japan-overview.png) | ![Pins and groups](docs/images/region-pins.png) | ![Single pins and city level](docs/images/city-level.png) |
| One **bubble per prefecture** with the number of places in it. **Green** bubbles contain visited places, **blue** ones only want-to-go places. Tap a bubble to zoom in. | Bubbles turn into **pins**. Pins very close to each other are grouped into a small **dark numbered circle**; tap it to zoom in. Prefecture borders and names stay visible. | Every pin on its own, with **city borders** (dashed) and **city names**. |

**The two kinds of pins:**

| Pin | Meaning |
|---|---|
| Green, filled, with a ✓ | **Visited** |
| Light, blue outline, with a ★ | **Want to go** |

The little picture inside a pin is the icon of the place's first tag: ⛩️ shrine, 🛕 temple, 🍜 food, ♨️ onsen, 🌲 nature, 🏯 castle and so on.

**Tint:** with **☰ → Tint visited prefectures** switched on, prefectures where you have visited something get a faint red wash on the pin map, so you see your coverage even there.

---

## 4. Adding places

| ① Tap ＋ | ② Enter coordinates | ③ Outside Japan? |
|---|---|---|
| ![Add menu](docs/images/add-menu.png) | ![New place form](docs/images/add-coordinates.png) | ![Not in Japan warning](docs/images/not-in-japan.png) |

**Four ways to add a place** (the red **＋** button):

1. **From a photo:** pick one or more photos from your gallery. The pin goes where the first photo was taken (from the location the phone stored in it). The photos become a visit, dated from the photos.
   - If one of your places is within 200 m, the app asks whether to **add the photos to that place** instead of making a new one.
   - Photos without a location open the normal form, so you can place the pin yourself; the photos are still attached afterwards.
2. **Tap on the map:** choose the spot yourself. You can also tap any empty spot on the map: the app shows which city and prefecture it is, with an **Add place here** button.
3. **Use my location:** puts the pin where you are standing (only works inside Japan; allow location access the first time).
4. **Enter coordinates:** type or paste a position. All of these work:
   - `35.6595, 139.7005` (decimal degrees, as Google Maps shows them)
   - `N35.6595 E139.7005`
   - `35°39'34"N 139°42'02"E`
   - a Google Maps link containing `@35.6595,139.7005` or `query=35.6595,139.7005`

   Press **Go**. The app shows the city and prefecture the point is in, and you can **drag the pin** on the map to fine-tune it.

**Then fill in the form:**
- **Name.**
- **Status:** *Visited* or *Want to go*.
- **Tags:** pick from Food, Café, Temple, Shrine, Castle, Nature, Mountain, Beach, Onsen, Shopping, Museum, Viewpoint, Nightlife, Stay and Station, or type your own.
- **Notes** and a **link**.

Press **Add place** to save.

| From a photo near a saved place | The photos become a visit |
|---|---|
| ![Add the photos to Fushimi Inari?](docs/images/add-from-photo.png) | ![The visit form with the photo attached](docs/images/add-from-photo-visit.png) |

**Japan only.** A pin must be on Japanese land, or at most about 1 km off the coast for harbours and beaches. Anything else is refused with a clear message, and there is no "add anyway". If latitude and longitude look swapped, the app offers a one-tap **Swap them** fix. A decimal comma (`35,6595`) is refused because it is ambiguous; use a point.

---

## 5. Places, visits and photos

<img src="docs/images/place-card.png" align="right" width="260" alt="Place card">

**Tap a pin** to open its **place card** (picture on the right):
- **Photos:** swipe through them. The date label shows which visit each photo belongs to. Tap a photo for full screen with pinch-zoom.
- **Visit chips:** *All photos*, or one visit at a time.
- **The place:** name, city and prefecture in English and Japanese, status, tags, notes and link.
- **Open in Google Maps:** for directions.
- **Visits:** every visit with its date, note and number of photos.
- **Edit:** rename, change status, tags, notes or link, **move the pin** (drag it or edit the coordinates), or **delete** the place.
- **On your lists:** tap a list to add or remove the place ([section 10](#10-lists)).
<br clear="right">

<img src="docs/images/checkin.png" align="right" width="260" alt="Check-in button on a want-to-go place">

**Quick check-in.** A want-to-go place has a big **I'm here now – check in** button. One tap adds a visit dated today, marks the place visited and opens the visit so you can add photos straight away.

If you open the app within 300 m of one of your want-to-go places, a bar at the bottom offers the check-in by itself. This only happens when the app is already allowed to use your location; it never asks just for this.
<br clear="right">

<img src="docs/images/visit-form.png" align="right" width="260" alt="Visit form">

**Visits.** A place can have many visits, each with its own **date**, **note** and **photos**, so the photos from 2024 never mix with the ones from 2026. Tap **Add visit & photos**, then:
- pick photos from the gallery or take new ones with the camera;
- the **date is suggested from the photos** themselves;
- tap **★** on a photo to make it the place's **cover**;
- type a **caption** under a photo;
- use **‹ ›** to change the order.

Adding a visit to a *want to go* place turns it into *visited*. To delete a visit, open it and tap **Delete visit**.

**About photos:**
- The app keeps a resized copy: at most 1280 px on the long side, about 150–300 KB, plus a small thumbnail. Your originals stay untouched in your gallery.
- Location data (GPS) is removed from the stored copies.
- Rough storage: 3,000–5,000 photos take about 0.6–1 GB.
<br clear="right">

---

## 6. Search and filters

<img src="docs/images/search.png" align="right" width="260" alt="Search">

Tap the **search bar**. It searches only **your own places**: names, notes, tags, cities and prefectures, in English or Japanese. Typos are fine (*"temle"* still finds temples).

**Filters** narrow the list down by **status**, **prefecture**, **tag** and **year** of visit. Tap a result to fly to it and open its card.

The **All / Visited / Want to go** chips under the search bar filter the pins on the map itself.
<br clear="right">

---

## 7. Visited Japan

Tap **Visited Japan** (bottom left) to see how much of Japan you have covered.

| Prefectures | Cities |
|---|---|
| ![Visited prefectures](docs/images/visited-prefectures.png) | ![Visited cities](docs/images/visited-cities.png) |

**Colours:**
- **Grey:** not visited yet.
- **Light blue:** only want-to-go places.
- **Red:** visited. It gets darker with more places: 1, 2–3, 4–9, 10+.

**The panel shows:**
- the number and percentage of the **47 prefectures** and **1,747 cities, towns and villages** you have visited;
- a list of your areas with their place counts;
- the prefectures you haven't visited yet.

Switch between **Prefectures** and **Cities** at the top. Tap an area on the map or in the list to see your places there.

An area counts as visited as soon as one place in it is *visited*. Big cities such as Osaka or Yokohama count as one area; Tokyo's 23 wards each count separately.

---

## 8. On the trip: nearby, check-in and day plans

### Nearby

<img src="docs/images/nearby.png" align="right" width="260" alt="Nearby list">

**☰ → Nearby** lists your places by distance from where you are now: "1.2 km · Nikko Toshogu". It starts with your **want-to-go** places; switch to *Visited* or *All*, and filter by a tag (for example only 🍜 food). Tap a place to fly there and open it; **Update** measures again after you have moved.

If your location isn't available (for example on a PC), distances are measured from the middle of the map instead, and the panel says so.
<br clear="right">

### Day plans

<img src="docs/images/day-plan.png" align="right" width="260" alt="A day plan with its route">

**☰ → Day plans** turns your wish list into a plan for one day:

1. **Create** a plan, e.g. "Kyoto day 1", with an optional date.
2. **Add stops:** type a name, or pick from the suggested want-to-go places.
3. **Best order** puts the stops in a short route. **Best order from where I am** starts the route at your current position. You can still move stops up and down by hand.
4. The plan is drawn on the map as a **dashed line with numbered stops**, with the total straight-line distance.
5. **Open route in Google Maps** opens the whole day as one route with turn-by-turn directions by *train & bus*, *walking* or *car* (Google takes up to 11 stops in one link).

Plans work offline; only the Google Maps directions need internet.
<br clear="right">

---

## 9. Memories: trips, timeline, year in review and stamps

### Trips

| Your trips | A trip on the map |
|---|---|
| ![Trip list with suggestions](docs/images/trips.png) | ![A trip drawn as a numbered route](docs/images/trip-route.png) |

**☰ → Trips.** A trip is a name, a start date, an end date and a colour: every visit between those dates belongs to it, so you never have to add visits to a trip one by one.

- **New trip**, or tap a **suggestion**: the app proposes trips from visits that are close together in time and don't belong to a trip yet.
- **Open a trip** to see its visits in date order as a numbered list, and on the map as a **coloured route** from stop to stop. While a route is shown, the count bubbles step aside so the numbers are easy to read.
- Each trip shows its number of days, places and prefectures and the straight-line distance travelled.
- **Edit** changes the name, dates or colour; deleting a trip keeps all its visits.

### Timeline and photo wall

| Timeline | Photo wall |
|---|---|
| ![Visits by month with trip labels](docs/images/timeline.png) | ![All photos as a grid](docs/images/photo-wall.png) |

**☰ → Timeline & photos** shows every visit in date order, grouped by month, with the trip it belongs to and its photos. Switch to **Photo wall** for all your photos as one grid. Both can be filtered by year; tap anything to open the place.

### Year in review

<img src="docs/images/year-in-review.png" align="right" width="260" alt="Year in review">

**☰ → Year in review** turns your visits into numbers for one year (or all time):
- places, prefectures, visits and photos;
- prefectures you visited for the first time that year;
- your furthest points north, south, east and west;
- what you did most (top tags) and your busiest month;
- a bar chart of places per year.

**Share a summary card** makes a picture of the year ("My 2024 in Japan") and opens the share menu on the phone, or downloads it on a PC.
<br clear="right">

### Stamp book

<img src="docs/images/stamp-book.png" align="right" width="260" alt="Stamp book">

**☰ → Stamp book** has a stamp for each of the 47 prefectures, in the style of the red ink stamps you collect at Japanese stations and temples. A stamp is filled in with the month of your **first visit** to that prefecture; the others wait, greyed out. Stamps are grouped by region, with your progress per region. Tap a stamp to see that prefecture on the map.

When a visit gives you a **new prefecture**, a message tells you ("New stamp: Nara – 8 of 47"); completing a whole region is celebrated too.
<br clear="right">

---

## 10. Lists

| Your lists | A list | The map showing one list |
|---|---|---|
| ![Lists](docs/images/lists.png) | ![One list with its ranking](docs/images/list.png) | ![Only the places on one list](docs/images/list-filter.png) |

**☰ → Lists** keeps your own collections across places, such as "Ramen to try", "Onsen ranking" or "With the kids". Tags say what a place *is*; lists say what *you* want to do with it.

- **Create** a list with a name and an emoji.
- **Add places** by typing their name, or from a place's card (*On your lists*).
- The **order is your ranking**: move places up and down.
- **Show only this list on the map:** the map then shows just those places, with a chip at the top (tap ✕ to show everything again).
- **Share** sends the list as text with a Google Maps link for each place, through the phone's share menu (or copies it on a PC).

---

## 11. Offline, backup and moving between devices

| Menu | Offline maps | Backup & transfer | About & storage |
|---|---|---|---|
| ![Menu](docs/images/menu.png) | ![Offline maps](docs/images/offline-maps.png) | ![Backup](docs/images/backup.png) | ![About](docs/images/about.png) |

### Offline

These always work without internet:
- the app itself,
- Japan's outline, prefecture and city borders and names,
- all your places, visits and photos.

The **street map** comes from the internet. Areas you have looked at are kept for a while (up to about 4,000 map tiles or 60 days). **Before a trip, download the region:**

1. **☰ → Offline maps.**
2. Pick a region:
   - *All of Japan* (overview detail),
   - Hokkaido, Tohoku, Kanto, Chubu, Kansai, Chugoku, Shikoku, Kyushu or Okinawa,
   - or *Area currently on screen*.
3. Pick the detail level (zoom 8 to 14). The app shows an **estimated size** first. Sea-only areas are skipped.
4. Tap **Download** and stay on Wi-Fi until it finishes. You can cancel at any time, and delete downloaded regions on the same screen.

<img src="docs/images/offline-kyoto.png" align="right" width="220" alt="Street map of Kyoto shown offline">

**Tested:** the picture on the right is central Kyoto after downloading it at street detail, with the browser switched **offline** and the app reloaded: streets, names and road numbers all come from the download. Areas you haven't downloaded show only Japan's outline, borders and your pins.
<br clear="right">

### Backup and moving between phone and PC

Everything lives on the device, so a backup is a single `.zip` file you move yourself:

1. On the device with the changes: **☰ → Backup & transfer → Export backup file**. Pick what to include:
   - **Everything:** use this the first time.
   - **Only new photos:** all places and visits, but only the photos added since the last export. Much smaller.
   - **Without photos:** places, visits and notes only.

   On the **phone** the Android share menu opens: send the file to Google Drive, Nearby Share, email or a chat with yourself. On the **PC** the file is downloaded.
2. On the other device: **☰ → Backup & transfer → Import backup file** and pick the zip.

**Import merges, it never wipes:**
- If the same place was changed on both devices, the **newest edit wins**.
- **Deletions** are carried over too.
- Importing the same file twice changes nothing.
- The summary shows what was added, updated and deleted.

### Keep your data safe

- **About & storage** shows how much space the app uses, and whether the browser has agreed to **protect** the storage from automatic clean-up. The app asks for this protection after your first saved place.
- Clearing your browser's site data deletes the app's data too. **Keep a recent export.**

---

## 12. Your own places and pictures

You can add places in the app one by one. You can also write them in one file on your PC and import them in one go. The same file also produces all the pictures in this README.

```
my-places/
├── places.json          your destinations: name, position, status, tags, notes, visits
├── places.schema.json   lets VS Code autocomplete and check places.json
├── README.md            how to fill it in
└── photos/
    └── fushimi-inari/   one folder per place (its "id")
        ├── 2024-04-08-gates.jpg
        └── …
```

1. **Edit `my-places/places.json`.** Besides places, it can hold your **trips**, **lists** and **day plans**, so they come along with the import. Replace the placeholder places with your own. Every place needs an `id` (lowercase, dashes), a `title`, `lat`/`lng` and a `status` (`visited` or `want`). See [my-places/README.md](my-places/README.md) for every field.
2. **Put your photos** in `my-places/photos/<id>/` and list their file names under the visit.
3. **Build the import file:**
   ```bash
   npm run places
   ```
   This checks every position (it must be on Japanese land), resizes the photos exactly like the app, and writes `my-places/my-places.zip`.
4. **Import it** in the app: **☰ → Backup & transfer → Import backup file**. Doing this again later *updates* the same places instead of adding copies.
5. **Rebuild the README pictures** from your places (needs Google Chrome and internet):
   ```bash
   npm run screenshots
   ```

> **Private photos:** if the project is public on GitHub, everything in `my-places/` is public too. Decide before you commit your own photos; [`.gitignore`](.gitignore) is where to exclude them.

---

## 13. On a PC

On a wide screen the place card and all panels open as a **side panel** next to the map, so you can keep browsing while a place is open.

![The app on a PC with a place open](docs/images/desktop-place-card.png)

![Visited Japan on a PC](docs/images/desktop-visited-japan.png)

---

## 14. Troubleshooting

| Problem | What to do |
|---|---|
| Japan's outline shows, but no streets or labels | You are offline in an area you haven't downloaded, or the map server is unreachable. Your pins and the overview still work. Download the region under **Offline maps** next time. |
| "You are not in Japan right now" | *Use my location* only works inside Japan. Use *Tap on the map* or *Enter coordinates*. |
| Location doesn't work | Allow location for Chrome: Android **Settings → Apps → Chrome → Permissions → Location**, and turn on the phone's location. |
| Photos are missing after an import | The file was exported *Without photos* or *Only new photos*. Export **Everything** once on the other device and import that. |
| Sharing the backup fails on the phone | Very large files can't always be shared. The app then saves the file to **Downloads**; upload it from the Files app. |
| `npm run places` says a place "is not on Japanese land" | Check the numbers. Latitude comes first (Japan: about 24–45), then longitude (about 123–146). |
| Data disappeared | The browser's storage was cleared. Import your last backup. Check *About & storage* that storage is protected. |
| The published site shows 404 or a blank page | See the troubleshooting table in [docs/SETUP.md](docs/SETUP.md#12-troubleshooting). |

---

## 15. Limitations

- **No automatic sync** between devices; you move a backup file yourself.
- **Browser storage can be cleared** by "clear browsing data", or when space runs out and storage isn't protected. Keep a recent export.
- **Large backups:** thousands of photos make a file of about 1 GB, which some share targets refuse; the app downloads it instead.
- **Simplified borders:** points right next to a border may be counted in the neighbouring city, and tiny islands look coarse.
- **Boundary data is from 2021,** so later municipal mergers are missing.
- **No pins on open water** more than about 1 km from the coast (a ferry mid-crossing, for example).
- **Offline download sizes** are rough estimates.
- **English interface only.**

Feature proposals for later and the technical details are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md#feature-proposals).

---

## 16. Credits and license

- **Code:** MIT license, © 2026 Ask Madsen ([LICENSE](LICENSE)).
- **Map tiles:** [OpenFreeMap](https://openfreemap.org). Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.
- **Boundaries:** 「国土数値情報（行政区域データ）」, Ministry of Land, Infrastructure, Transport and Tourism (MLIT), processed by SmartNews Media Research Institute. The MLIT credit must stay visible; it is shown in the app's ⓘ and About panel.
- **Romanised names:** [geolonia/japanese-addresses](https://github.com/geolonia/japanese-addresses).
- **Other countries' outlines:** [Natural Earth](https://www.naturalearthdata.com), public domain.
- Built with MapLibre GL JS, Svelte, Vite, Dexie, Workbox, Turf, Fuse.js, PhotoSwipe, fflate, exifr and browser-image-compression.
