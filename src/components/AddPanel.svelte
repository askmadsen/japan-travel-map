<script lang="ts">
  import { app } from '../lib/state.svelte';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';
  import { checkMessage } from '../lib/messages';
  import { nearestPlace, readPhotoGps, whyNoGps, formatDistance } from '../lib/travel';
  import type { LatLng } from '../lib/coords';
  import type { Place } from '../lib/db';

  let locating = $state(false);
  let photoInput: HTMLInputElement | undefined = $state();
  /** no type filter: Chrome then opens the Files browser, which hands over the original file with its location */
  let fileInput: HTMLInputElement | undefined = $state();
  let reading = $state(false);
  /** photos with a position near a saved place: ask whether to add them there */
  let choice = $state<{ files: File[]; point: LatLng; near: Place; km: number } | null>(null);

  const IMAGE = /\.(jpe?g|png|webp|heic|heif|avif|gif)$/i;
  async function fromPhotos(e: Event) {
    // the Files browser shows every file type: keep only the pictures
    const files = [...((e.target as HTMLInputElement).files ?? [])].filter((f) => f.type.startsWith('image/') || IMAGE.test(f.name));
    (e.target as HTMLInputElement).value = '';
    if (!files.length) return;
    reading = true;
    let point: LatLng | null = null;
    for (const f of files) {
      point = await readPhotoGps(f);
      if (point) break;
    }
    if (!point) {
      const why = await whyNoGps(files);
      reading = false;
      const f = files[0];
      const what = `The app received “${f.name}” (${(f.size / 1048576).toFixed(1)} MB)`;
      app.notify(
        why === 'stripped'
          ? `${what} with its camera data but without the location: Android removes it when a photo is picked from Images, Recent or a gallery. In the file browser open ☰ → your phone’s storage → DCIM → Camera and pick it there, or place the pin yourself.`
          : `${what}, and it has no camera data at all (screenshots and copies sent through chat apps lose it). Choose the spot on the map or enter coordinates.`,
        'error',
      );
      app.pendingFiles = files;
      coordinates();
      return;
    }
    reading = false;
    const c = app.geo!.index.check(point);
    if (!c.ok) return app.notify('This photo was not taken in Japan. ' + checkMessage(c), 'error');
    const near = nearestPlace(app.places, point, 0.2);
    if (near) {
      choice = { files, point, near: near.place, km: near.km };
      return;
    }
    newPlaceAt(files, point);
  }
  function newPlaceAt(files: File[], point: LatLng) {
    app.pendingFiles = files;
    app.panel = 'none';
    app.mode = 'map';
    app.draft = { placeId: null, point };
  }
  function addToExisting() {
    if (!choice) return;
    app.pendingFiles = choice.files;
    app.panel = 'none';
    app.selectedId = choice.near.id;
    app.visitEdit = { placeId: choice.near.id, visitId: null };
  }

  function tapMap() {
    app.panel = 'none';
    app.mode = 'map';
    app.pickingOnMap = true;
  }
  function myLocation() {
    if (!navigator.geolocation) return app.notify('Location is not available on this device.', 'error');
    locating = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        locating = false;
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (!app.geo!.index.check(p).ok) return app.notify('You are not in Japan right now, so a pin can’t be placed here.', 'error');
        app.panel = 'none';
        app.mode = 'map';
        app.draft = { placeId: null, point: p };
      },
      () => {
        locating = false;
        app.notify('Could not get your location. Check that location is allowed for this app.', 'error');
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }
  function coordinates() {
    app.panel = 'none';
    app.mode = 'map';
    app.draft = { placeId: null, point: null };
  }
</script>

<Sheet onclose={() => (app.panel = 'none')} compact>
  {#snippet header()}<h2>Add a place</h2>{/snippet}
  {#if choice}
    <div class="choice">
      <p><strong>{choice.near.title}</strong> is {formatDistance(choice.km)} from where the photo was taken.</p>
      <button class="btn primary block" onclick={addToExisting}>Add the photos to {choice.near.title}</button>
      <button class="btn block" onclick={() => choice && newPlaceAt(choice.files, choice.point)}>Make a new place there</button>
      <button class="btn small" onclick={() => (choice = null)}>Cancel</button>
    </div>
  {:else}
  <div class="opts">
    <input bind:this={photoInput} type="file" accept="image/*" multiple hidden onchange={fromPhotos} />
    <button onclick={() => photoInput?.click()} disabled={reading}>
      <span class="ic"><Icon name="image" /></span>
      <span><strong>{reading ? 'Reading the photos…' : 'From a photo'}</strong><span class="muted small">The pin goes where the photo was taken; the photos become the visit</span></span>
    </button>
    <input bind:this={fileInput} type="file" multiple hidden onchange={fromPhotos} />
    <button onclick={() => fileInput?.click()} disabled={reading}>
      <span class="ic"><Icon name="upload" /></span>
      <span><strong>From a photo, via Files</strong><span class="muted small">Use this if the photo picker loses the location of your photos</span></span>
    </button>
    <button onclick={tapMap}>
      <span class="ic"><Icon name="map" /></span>
      <span><strong>Tap on the map</strong><span class="muted small">Choose the spot yourself</span></span>
    </button>
    <button onclick={myLocation} disabled={locating}>
      <span class="ic"><Icon name="locate" /></span>
      <span><strong>{locating ? 'Finding you…' : 'Use my location'}</strong><span class="muted small">Where you are standing right now</span></span>
    </button>
    <button onclick={coordinates}>
      <span class="ic"><Icon name="pin" /></span>
      <span><strong>Enter coordinates</strong><span class="muted small">Type or paste latitude and longitude</span></span>
    </button>
  </div>
  {/if}
</Sheet>

<style>
  .choice {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-bottom: 8px;
  }
  .opts {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-bottom: 8px;
  }
  .opts button {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 14px;
    border-radius: 16px;
    border: 1px solid var(--line);
    text-align: left;
  }
  .opts button > span:last-child {
    display: flex;
    flex-direction: column;
  }
  .ic {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    background: #fef2f2;
    color: var(--red);
    display: grid;
    place-items: center;
    flex: none;
  }
</style>
