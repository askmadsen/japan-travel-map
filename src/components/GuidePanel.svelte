<script lang="ts">
  import { app, type Panel } from '../lib/state.svelte';
  import { setSetting } from '../lib/db';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';

  /** One topic of the guide: a title, short steps, and optionally a button that opens the feature. */
  interface Topic {
    icon: string;
    title: string;
    intro: string;
    steps: string[];
    show?: { label: string; panel?: Panel; mode?: 'map' | 'overview' };
  }

  const TOPICS: Topic[] = [
    {
      icon: 'pin',
      title: 'The map and its pins',
      intro: 'Only Japan is shown. The closer you zoom in, the more detail you see.',
      steps: [
        'Zoomed out, each prefecture shows one bubble with the number of places in it. Green bubbles contain visited places, blue ones only want-to-go places. Tap a bubble to zoom in.',
        'Further in, bubbles become pins: green with ✓ = visited, light with a blue ★ = want to go. The small picture is the place’s first tag (⛩️, 🍜, ♨️ …).',
        'Close by, city borders and city names appear.',
        'All / Visited / Want to go at the top filters the pins. The round buttons on the right zoom, turn the map north, show all of Japan and jump to where you are.',
      ],
    },
    {
      icon: 'plus',
      title: 'Adding places',
      intro: 'Tap the red ＋ at the bottom right. There are four ways:',
      steps: [
        'From a photo: pick photos from your gallery. The pin goes where the photo was taken and the photos become a visit. If you already have a place within 200 m, the app offers to add them there.',
        'Tap on the map: choose the spot yourself. You can also tap any empty spot on the map and press “Add place here”.',
        'Use my location: the pin goes where you are standing.',
        'Enter coordinates: paste e.g. 35.6595, 139.7005 or a Google Maps link, press Go and drag the pin to fine-tune.',
        'Then give it a name, choose Visited or Want to go, pick tags and save. Pins must be on Japanese land.',
      ],
      show: { label: 'Add a place', panel: 'add' },
    },
    {
      icon: 'camera',
      title: 'Visits, photos and check-in',
      intro: 'Tap a pin to open the place. A place can have many visits, each with its own date, note and photos.',
      steps: [
        'Add visit & photos: pick photos; the date is taken from the photos. ★ makes a photo the cover, ‹ › changes the order, and you can type a caption.',
        'Swipe through the photos on the place card; tap one for full screen.',
        'Standing at a want-to-go place? Press “I’m here now – check in”: a visit dated today is added and the place turns visited.',
        'If the app may use your location, it offers the check-in by itself when you open it near a want-to-go place.',
        'Edit (on the place card) renames, moves or deletes a place.',
      ],
    },
    {
      icon: 'nearby',
      title: 'On the trip: Nearby and day plans',
      intro: 'Two tools for when you are in Japan.',
      steps: [
        'Nearby lists your want-to-go places by distance from where you are (“1.2 km · Nikko Toshogu”). Filter by tag, e.g. only food.',
        'Day plans: make a plan for a day, add stops, press “Best order” (or “from where I am”) and follow the dashed route on the map.',
        '“Open route in Google Maps” gives turn-by-turn directions by train & bus, walking or car.',
      ],
      show: { label: 'Open Nearby', panel: 'nearby' },
    },
    {
      icon: 'route',
      title: 'Memories: trips, timeline, year, stamps',
      intro: 'Your visits turn into a travel diary by themselves.',
      steps: [
        'Trips: give a trip a name and dates. Every visit in between belongs to it and is drawn on the map as a numbered route. The app suggests trips from your visit dates.',
        'Timeline & photos: every visit by month, or all your photos as one wall.',
        'Year in review: places, prefectures, furthest points and favourite tags per year, with a card to share.',
        'Stamp book: a red stamp for each prefecture you have visited, 47 to collect.',
      ],
      show: { label: 'Open Trips', panel: 'trips' },
    },
    {
      icon: 'list',
      title: 'Lists',
      intro: 'Your own collections, like “Ramen to try” or “Onsen ranking”.',
      steps: [
        'Create a list with an emoji, then add places by name or from a place card (“On your lists”).',
        'The order is your ranking: move places up and down.',
        '“Show only this list on the map” filters the pins; tap ✕ on the chip at the top to see everything again.',
        'Share sends the list as text with Google Maps links.',
      ],
      show: { label: 'Open Lists', panel: 'lists' },
    },
    {
      icon: 'layers',
      title: 'Visited Japan',
      intro: 'How much of Japan have you seen?',
      steps: [
        'Tap “Visited Japan” at the bottom left. Prefectures you have visited turn red, darker with more places; want-to-go areas are light blue.',
        'Switch between Prefectures and Cities (all 1,747 cities, towns and villages).',
        'Tap an area to see your places there.',
      ],
      show: { label: 'Show Visited Japan', mode: 'overview' },
    },
    {
      icon: 'search',
      title: 'Search',
      intro: 'The search bar at the top searches only your own places.',
      steps: [
        'It finds names, notes, tags, cities and prefectures, in English or Japanese, even with typos.',
        'Filter by status, prefecture, tag or year; tap a result to fly there.',
      ],
      show: { label: 'Open search', panel: 'search' },
    },
    {
      icon: 'download',
      title: 'Offline maps – before you travel',
      intro: 'Your places, photos and Japan’s borders always work offline. The street map comes from the internet, so download it first.',
      steps: [
        'Open Offline maps, pick a region (e.g. Kansai) and a detail level. The app shows the size first.',
        'Tap Download on Wi-Fi and wait until it finishes. Then the streets of that region work without internet.',
        'Delete regions on the same screen when you are home again.',
      ],
      show: { label: 'Open Offline maps', panel: 'offline' },
    },
    {
      icon: 'sync',
      title: 'Backup and phone ↔ PC',
      intro: 'Everything is stored on this device only. Keep a backup, and use it to move your data.',
      steps: [
        'Backup & transfer → Export backup file. The first time choose “Everything”; later “Only new photos” is much smaller.',
        'On the phone the share menu opens: save the file to Google Drive, or send it to yourself.',
        'On the other device: Backup & transfer → Import backup file. Importing merges: nothing is wiped, and the newest edit wins.',
      ],
      show: { label: 'Open Backup & transfer', panel: 'backup' },
    },
    {
      icon: 'info',
      title: 'Install it and keep your data safe',
      intro: 'The app works best installed on the home screen.',
      steps: [
        'Android (Chrome): ⋮ → Add to home screen → Install. iPhone (Safari): Share → Add to Home Screen.',
        'Allow location when asked, for “My location”, Nearby and check-in.',
        'About & storage shows how much space the app uses and whether your data is protected from automatic clean-up.',
        'Clearing your browser’s data deletes the app’s data too, so export a backup now and then.',
        'Tried the sample places? About & storage → Start over deletes all places at once (offline maps stay).',
      ],
      show: { label: 'Open About & storage', panel: 'about' },
    },
  ];

  let open = $state<number | null>(0);

  function close() {
    setSetting('guideSeen', true);
    app.panel = 'none';
  }
  function show(t: Topic) {
    setSetting('guideSeen', true);
    app.closeSheets();
    if (t.show?.mode) app.mode = t.show.mode;
    if (t.show?.panel) app.panel = t.show.panel;
  }
</script>

<Sheet onclose={close} startFull>
  {#snippet header()}
    <div>
      <h2>Guide</h2>
      <div class="muted small">How everything works, in short. Open it again any time under ☰ → Guide.</div>
    </div>
  {/snippet}

  <ul class="topics">
    {#each TOPICS as t, i (t.title)}
      <li class:open={open === i}>
        <button class="head" aria-expanded={open === i} onclick={() => (open = open === i ? null : i)}>
          <span class="ic"><Icon name={t.icon} size={20} /></span>
          <strong>{t.title}</strong>
          <span class="chev"><Icon name={open === i ? 'up' : 'down'} size={18} /></span>
        </button>
        {#if open === i}
          <div class="body">
            <p>{t.intro}</p>
            <ol>
              {#each t.steps as s (s)}<li>{s}</li>{/each}
            </ol>
            {#if t.show}
              <button class="btn small" onclick={() => show(t)}>{t.show.label} <Icon name="chevron" size={14} /></button>
            {/if}
          </div>
        {/if}
      </li>
    {/each}
  </ul>

  <div class="sample">
    <p class="muted small">Want to see a filled-in map first? Load 18 example places with photos (you can delete them later).</p>
    <button class="btn small" onclick={() => { setSetting('guideSeen', true); app.panel = 'about'; }}>Load sample places (About & storage)</button>
  </div>

  {#snippet footer()}
    <button class="btn primary" style="flex:1" onclick={close}>Got it – start using the map</button>
  {/snippet}
</Sheet>

<style>
  .topics {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .topics > li {
    border: 1px solid var(--line);
    border-radius: 14px;
    margin-bottom: 8px;
    overflow: hidden;
  }
  .topics > li.open {
    border-color: var(--ink-3);
  }
  .head {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px;
    text-align: left;
  }
  .head strong {
    flex: 1;
  }
  .ic {
    width: 36px;
    height: 36px;
    border-radius: 10px;
    background: #fef2f2;
    color: var(--red);
    display: grid;
    place-items: center;
    flex: none;
  }
  .chev {
    color: var(--ink-3);
  }
  .body {
    padding: 0 14px 14px 60px;
  }
  .body p {
    margin: 0 0 6px;
  }
  .body ol {
    margin: 0 0 10px;
    padding-left: 18px;
    line-height: 1.45;
  }
  .body ol li + li {
    margin-top: 6px;
  }
  .sample {
    margin-top: 14px;
  }
  @media (max-width: 420px) {
    .body {
      padding-left: 14px;
    }
  }
</style>
