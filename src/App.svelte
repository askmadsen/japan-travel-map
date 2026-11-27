<script lang="ts">
  import { onMount } from 'svelte';
  import { Marker } from 'maplibre-gl';
  import { app } from './lib/state.svelte';
  import { loadGeoData } from './lib/geo';
  import { mapRef } from './lib/mapRef';
  import { fitJapan } from './lib/map';
  import { checkMessage } from './lib/messages';
  import { setSetting } from './lib/db';
  import MapView from './components/MapView.svelte';
  import PlaceCard from './components/PlaceCard.svelte';
  import PlaceForm from './components/PlaceForm.svelte';
  import VisitForm from './components/VisitForm.svelte';
  import SearchPanel from './components/SearchPanel.svelte';
  import OverviewPanel from './components/OverviewPanel.svelte';
  import OfflinePanel from './components/OfflinePanel.svelte';
  import BackupPanel from './components/BackupPanel.svelte';
  import AboutPanel from './components/AboutPanel.svelte';
  import AddPanel from './components/AddPanel.svelte';
  import NearbyPanel from './components/NearbyPanel.svelte';
  import TripsPanel from './components/TripsPanel.svelte';
  import TimelinePanel from './components/TimelinePanel.svelte';
  import StatsPanel from './components/StatsPanel.svelte';
  import StampsPanel from './components/StampsPanel.svelte';
  import ListsPanel from './components/ListsPanel.svelte';
  import PlansPanel from './components/PlansPanel.svelte';
  import GuidePanel from './components/GuidePanel.svelte';
  import Icon from './components/Icon.svelte';
  import { db, uid, getSetting } from './lib/db';
  import { REGIONS, nearestPlace, prefFirstVisit, formatDistance } from './lib/travel';
  import type { Place } from './lib/db';

  let loadError = $state('');
  let menuOpen = $state(false);
  let meMarker: Marker | null = null;
  let locating = $state(false);

  onMount(async () => {
    try {
      app.geo = await loadGeoData();
    } catch (e) {
      loadError = (e as Error).message;
    }
    offerCheckIn();
  });

  // first start with an empty map: open the guide once
  let guideChecked = false;
  $effect(() => {
    if (guideChecked || !app.loaded || !app.geo) return;
    guideChecked = true;
    getSetting<boolean>('guideSeen', false).then((seen) => {
      if (!seen && app.places.length === 0 && app.panel === 'none') app.panel = 'guide';
    });
  });

  // ------------------------------------------------ quick check-in when you arrive somewhere you wanted to go
  let nearWant = $state<{ place: Place; km: number } | null>(null);
  async function offerCheckIn() {
    // only if location is already allowed: never ask for permission just for this
    try {
      const perm = await navigator.permissions?.query({ name: 'geolocation' as PermissionName });
      if (perm?.state !== 'granted') return;
    } catch {
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const want = app.places.filter((p) => p.status === 'want');
        nearWant = nearestPlace(want, { lat: pos.coords.latitude, lng: pos.coords.longitude }, 0.3);
      },
      () => {},
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }
  async function checkInNear() {
    if (!nearWant) return;
    const place = nearWant.place;
    nearWant = null;
    const id = uid();
    const now = Date.now();
    await db.visits.put({ id, placeId: place.id, date: new Date().toISOString().slice(0, 10), note: '', updatedAt: now });
    await db.places.update(place.id, { status: 'visited', updatedAt: now });
    app.notify(`Checked in at ${place.title}`);
    app.selectedId = place.id;
    app.visitEdit = { placeId: place.id, visitId: id };
  }

  // ------------------------------------------------ stamp-book milestones
  let knownPrefs: Set<string> | null = null;
  $effect(() => {
    const now = new Set(prefFirstVisit(app.places, app.visits).keys());
    if (knownPrefs === null) {
      if (app.loaded) knownPrefs = now;      // first load: no toasts for what you already had
      return;
    }
    const added = [...now].filter((c) => !knownPrefs!.has(c));
    knownPrefs = now;
    if (!added.length || added.length > 3) return;               // a big import is not a milestone
    const code = added[0];
    const name = app.geo?.index.prefNames.get(code) ?? code;
    const region = REGIONS.find((r) => r.codes.includes(code));
    if (region && region.codes.every((c) => now.has(c))) app.notify(`🎉 All of ${region.name} collected!`);
    else app.notify(`🔴 New stamp: ${name} – ${now.size} of 47 prefectures`);
  });

  // a trip or day-plan route only stays on the map while its panel (or a place from it) is open
  $effect(() => {
    if (!app.selectedId && app.panel !== 'trips' && app.panel !== 'plans' && app.route) app.route = null;
  });
  const activeList = $derived(app.lists.find((l) => l.id === app.listFilter) ?? null);

  const tapCheck = $derived(app.tapPoint && app.geo ? app.geo.index.check(app.tapPoint) : null);

  // repeated taps add up, even while the previous zoom animation is still running
  let targetZoom: number | null = null;
  function zoom(d: number) {
    const map = mapRef.map;
    if (!map) return;
    const from = map.isMoving() && targetZoom !== null ? targetZoom : map.getZoom();
    targetZoom = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), from + d));
    map.easeTo({ zoom: targetZoom, duration: 250 });
  }
  function north() {
    mapRef.map?.easeTo({ bearing: 0, pitch: 0, duration: 400 });
  }
  function locate() {
    if (!navigator.geolocation) return app.notify('Location is not available on this device.', 'error');
    locating = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        locating = false;
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (!app.geo!.index.check(p).ok) return app.notify('You are not in Japan right now.', 'error');
        meMarker?.remove();
        const el = document.createElement('div');
        el.className = 'me-marker';
        meMarker = new Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(mapRef.map!);
        mapRef.map?.flyTo({ center: [p.lng, p.lat], zoom: 15 });
      },
      () => {
        locating = false;
        app.notify('Could not get your location. Check that location is allowed for this app.', 'error');
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }
  function toggleTint() {
    app.tint = !app.tint;
    setSetting('tint', app.tint);
    menuOpen = false;
  }
  function openPanel(p: typeof app.panel) {
    menuOpen = false;
    app.closeSheets();
    app.panel = p;
  }
  function addAtTap() {
    if (!app.tapPoint || !tapCheck?.ok) return;
    app.draft = { placeId: null, point: app.tapPoint };
    app.tapPoint = null;
  }
  function setMode(m: 'map' | 'overview') {
    app.mode = m;
    app.selectedArea = null;
    if (m === 'overview') {
      app.selectedId = null;
      app.tapPoint = null;
      if (mapRef.map) fitJapan(mapRef.map, Math.round(window.innerHeight * 0.46));
    }
  }

  const bigSheet = $derived(!!(app.selectedId || app.draft || app.visitEdit || app.panel !== 'none'));
  const sheetOpen = $derived(
    !!(app.selectedId || app.draft || app.visitEdit || app.panel !== 'none' || (app.mode === 'overview')),
  );
</script>

{#if loadError}
  <div class="splash"><p>Could not load the map data: {loadError}</p></div>
{:else if !app.geo}
  <div class="splash"><div class="logo"><Icon name="pin" size={40} /></div><p>Loading Japan…</p></div>
{:else}
  <MapView />

  <!-- top: search + menu -->
  <div class="topbar">
    <button class="search" onclick={() => openPanel('search')}>
      <Icon name="search" />
      <span>Search your places</span>
    </button>
    <div class="menu-wrap">
      <button class="round" aria-label="Menu" onclick={() => (menuOpen = !menuOpen)}><Icon name="menu" /></button>
      {#if menuOpen}
        <div class="menu" role="menu">
          <button onclick={() => openPanel('guide')}><Icon name="help" /> Guide</button>
          <div class="mhead">On the trip</div>
          <button onclick={() => openPanel('nearby')}><Icon name="nearby" /> Nearby</button>
          <button onclick={() => openPanel('plans')}><Icon name="flag" /> Day plans</button>
          <div class="mhead">Memories</div>
          <button onclick={() => openPanel('trips')}><Icon name="route" /> Trips</button>
          <button onclick={() => openPanel('timeline')}><Icon name="clock" /> Timeline & photos</button>
          <button onclick={() => openPanel('stats')}><Icon name="chart" /> Year in review</button>
          <button onclick={() => openPanel('stamps')}><Icon name="stamp" /> Stamp book</button>
          <div class="mhead">Organise</div>
          <button onclick={() => openPanel('lists')}><Icon name="list" /> Lists</button>
          <div class="msep"></div>
          <button onclick={() => openPanel('offline')}><Icon name="download" /> Offline maps</button>
          <button onclick={() => openPanel('backup')}><Icon name="sync" /> Backup & transfer</button>
          <button onclick={() => openPanel('about')}><Icon name="info" /> About & storage</button>
          <button onclick={toggleTint} role="menuitemcheckbox" aria-checked={app.tint}>
            <Icon name="layers" /> Tint visited prefectures <span class="check">{app.tint ? '✓' : ''}</span>
          </button>
        </div>
      {/if}
    </div>
  </div>

  {#if app.mode === 'map'}
    <div class="filters" class:hidden={sheetOpen && app.panel === 'search'}>
      <div class="seg">
        <button class:on={app.statusFilter === 'all'} onclick={() => (app.statusFilter = 'all')}>All</button>
        <button class:on={app.statusFilter === 'visited'} onclick={() => (app.statusFilter = 'visited')}>
          <span class="dot visited"></span>Visited
        </button>
        <button class:on={app.statusFilter === 'want'} onclick={() => (app.statusFilter = 'want')}>
          <span class="dot want"></span>Want to go
        </button>
      </div>
      {#if activeList}
        <button class="listchip" onclick={() => (app.listFilter = null)} aria-label="Show all places again">
          {activeList.emoji} {activeList.name} <span>✕</span>
        </button>
      {/if}
    </div>
  {/if}

  <!-- right: map navigation -->
  <div class="nav" class:raised={sheetOpen} class:hide-phone={bigSheet}>
    <button class="round" aria-label="Zoom in" onclick={() => zoom(1)}><Icon name="plus" /></button>
    <button class="round" aria-label="Zoom out" onclick={() => zoom(-1)}><Icon name="minus" /></button>
    <button class="round" aria-label="Reset north" onclick={north}><Icon name="compass" /></button>
    <button class="round" aria-label="Show all of Japan" onclick={() => mapRef.map && fitJapan(mapRef.map, app.mode === 'overview' ? Math.round(window.innerHeight * 0.46) : 90)}><Icon name="japan" /></button>
    <button class="round" aria-label="My location" class:busy={locating} onclick={locate}><Icon name="locate" /></button>
  </div>

  <!-- bottom: mode switch + add -->
  <div class="bottom" class:hidden={sheetOpen}>
    <div class="seg mode">
      <button class:on={app.mode === 'map'} onclick={() => setMode('map')}><Icon name="pin" size={16} /> Pins</button>
      <button class:on={app.mode === 'overview'} onclick={() => setMode('overview')}><Icon name="layers" size={16} /> Visited Japan</button>
    </div>
    <button class="fab" aria-label="Add place" onclick={() => openPanel('add')}><Icon name="plus" size={28} /></button>
  </div>

  {#if app.pickingOnMap}
    <div class="banner">
      <span>Tap the map where the place is</span>
      <button class="btn small" onclick={() => (app.pickingOnMap = false)}>Cancel</button>
    </div>
  {/if}

  {#if nearWant && !sheetOpen}
    <div class="tapbar">
      <div class="tap-info">
        <strong>You're at {nearWant.place.title}</strong>
        <span class="muted small">{formatDistance(nearWant.km)} away · on your want-to-go list</span>
      </div>
      <button class="btn primary" onclick={checkInNear}>Check in</button>
      <button class="round flat" aria-label="Not now" onclick={() => (nearWant = null)}><Icon name="close" /></button>
    </div>
  {/if}

  {#if app.tapPoint && !sheetOpen}
    <div class="tapbar">
      {#if tapCheck?.ok}
        <div class="tap-info">
          <strong>{tapCheck.area.muniName}</strong>
          <span class="muted small">{tapCheck.area.prefName}</span>
        </div>
        <button class="btn primary" onclick={addAtTap}><Icon name="plus" size={18} /> Add place here</button>
      {:else if tapCheck}
        <div class="tap-info"><span class="muted">{checkMessage(tapCheck)}</span></div>
      {/if}
      <button class="round flat" aria-label="Close" onclick={() => (app.tapPoint = null)}><Icon name="close" /></button>
    </div>
  {/if}

  {#if app.visitEdit}
    <VisitForm />
  {:else if app.draft}
    <PlaceForm />
  {:else if app.selectedId}
    <PlaceCard />
  {:else if app.panel === 'search'}
    <SearchPanel />
  {:else if app.panel === 'offline'}
    <OfflinePanel />
  {:else if app.panel === 'backup'}
    <BackupPanel />
  {:else if app.panel === 'about'}
    <AboutPanel />
  {:else if app.panel === 'add'}
    <AddPanel />
  {:else if app.panel === 'nearby'}
    <NearbyPanel />
  {:else if app.panel === 'trips'}
    <TripsPanel />
  {:else if app.panel === 'timeline'}
    <TimelinePanel />
  {:else if app.panel === 'stats'}
    <StatsPanel />
  {:else if app.panel === 'stamps'}
    <StampsPanel />
  {:else if app.panel === 'lists'}
    <ListsPanel />
  {:else if app.panel === 'plans'}
    <PlansPanel />
  {:else if app.panel === 'guide'}
    <GuidePanel />
  {:else if app.mode === 'overview'}
    <OverviewPanel />
  {/if}
{/if}

{#if app.toast}
  <div class="toast" class:error={app.toast.kind === 'error'} role="status">{app.toast.text}</div>
{/if}

<style>
  .splash {
    position: fixed;
    inset: 0;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 8px;
    background: var(--paper-2);
    color: var(--red);
  }
  .logo {
    width: 72px;
    height: 72px;
    border-radius: 20px;
    background: #fff;
    display: grid;
    place-items: center;
    box-shadow: var(--shadow);
  }
  .topbar {
    position: fixed;
    z-index: 10;
    top: calc(env(safe-area-inset-top, 0px) + 12px);
    left: 12px;
    right: 12px;
    display: flex;
    gap: 8px;
  }
  .search {
    flex: 1;
    max-width: 480px;
    height: 48px;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 16px;
    border-radius: 999px;
    background: #fff;
    box-shadow: var(--shadow);
    color: var(--ink-2);
    font-size: 16px;
  }
  .round {
    width: 48px;
    height: 48px;
    flex: none;
    border-radius: 50%;
    background: #fff;
    box-shadow: var(--shadow);
    display: grid;
    place-items: center;
    color: var(--ink);
  }
  .round.flat {
    box-shadow: none;
    background: var(--paper-2);
    width: 40px;
    height: 40px;
  }
  .round.busy {
    animation: pulse 1s infinite;
  }
  @keyframes pulse {
    50% {
      opacity: 0.5;
    }
  }
  .menu-wrap {
    position: relative;
    margin-left: auto;
  }
  .menu {
    position: absolute;
    right: 0;
    top: 56px;
    background: #fff;
    border-radius: 14px;
    box-shadow: var(--shadow);
    padding: 6px;
    min-width: 220px;
  }
  .menu button {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 10px 12px;
    border-radius: 10px;
    font-size: 15px;
    text-align: left;
  }
  .menu {
    max-height: calc(100vh - 140px);
    overflow-y: auto;
  }
  .mhead {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--ink-3);
    padding: 8px 12px 2px;
  }
  .msep {
    height: 1px;
    background: var(--line);
    margin: 6px 8px;
  }
  .listchip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-left: 6px;
    padding: 7px 12px;
    border-radius: 999px;
    background: var(--ink);
    color: #fff;
    font-size: 13px;
    font-weight: 600;
    box-shadow: var(--shadow);
  }
  .listchip span {
    opacity: 0.7;
  }
  .menu .check {
    margin-left: auto;
    color: var(--green);
    font-weight: 700;
  }
  .menu button:hover {
    background: var(--paper-2);
  }
  .filters {
    position: fixed;
    z-index: 9;
    top: calc(env(safe-area-inset-top, 0px) + 70px);
    left: 12px;
  }
  .filters .seg button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    font-size: 13px;
  }
  .dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
  }
  .dot.visited {
    background: var(--green);
  }
  .dot.want {
    background: #dbeafe;
    border: 2px solid var(--blue);
  }
  .nav {
    position: fixed;
    z-index: 9;
    right: 12px;
    top: calc(env(safe-area-inset-top, 0px) + 72px);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .nav .round {
    width: 44px;
    height: 44px;
  }
  .bottom {
    position: fixed;
    z-index: 9;
    left: 12px;
    right: 12px;
    bottom: calc(var(--safe-bottom) + 42px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    pointer-events: none;
  }
  .bottom > * {
    pointer-events: auto;
  }
  .mode button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .fab {
    width: 62px;
    height: 62px;
    border-radius: 20px;
    background: var(--red);
    color: #fff;
    display: grid;
    place-items: center;
    box-shadow: 0 8px 22px rgba(185, 28, 28, 0.45);
  }
  .hidden {
    display: none;
  }
  .banner {
    position: fixed;
    z-index: 12;
    left: 50%;
    transform: translateX(-50%);
    bottom: calc(var(--safe-bottom) + 124px);
    background: var(--ink);
    color: #fff;
    border-radius: 999px;
    padding: 8px 8px 8px 18px;
    display: flex;
    align-items: center;
    gap: 12px;
    box-shadow: var(--shadow);
    white-space: nowrap;
  }
  .tapbar {
    position: fixed;
    z-index: 12;
    left: 12px;
    right: 12px;
    bottom: calc(var(--safe-bottom) + 118px);
    margin: 0 auto;
    max-width: 520px;
    background: #fff;
    border-radius: 18px;
    box-shadow: var(--shadow);
    padding: 10px 10px 10px 16px;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .tap-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .toast {
    position: fixed;
    z-index: 50;
    left: 50%;
    top: calc(env(safe-area-inset-top, 0px) + 72px);
    transform: translateX(-50%);
    max-width: min(92vw, 520px);
    background: var(--ink);
    color: #fff;
    padding: 12px 18px;
    border-radius: 14px;
    box-shadow: var(--shadow);
    font-size: 15px;
  }
  .toast.error {
    background: var(--red-dark);
  }
  @media (max-width: 899px) {
    .nav.hide-phone {
      display: none;
    }
  }
  @media (min-width: 900px) {
    .bottom.hidden {
      display: flex;
      right: 452px;
    }
    .nav.raised {
      right: 444px;
    }
  }
</style>
