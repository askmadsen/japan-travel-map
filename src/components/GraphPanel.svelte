<script lang="ts">
  import { app, saveSetting } from '../lib/state.svelte';
  import { mapRef, flyToPlace } from '../lib/mapRef';
  import { fitPoints } from '../lib/map';
  import { formatDate } from '../lib/messages';
  import { selectCities, cityStops } from '../lib/graph';
  import Sheet from './Sheet.svelte';
  import ModeSwitch from './ModeSwitch.svelte';
  import Icon from './Icon.svelte';

  const trips = $derived([...app.trips].sort((a, b) => a.from.localeCompare(b.from)));
  const ticked = (id: string) => app.highlightedTripIds.includes(id);
  const shown = $derived(trips.filter((t) => ticked(t.id)).length ? trips.filter((t) => ticked(t.id)) : trips);
  const cities = $derived(selectCities(shown, app.visits, app.places, app.graphUpTo));
  const prefCount = $derived(new Set(cities.map((c) => c.codes[0].slice(0, 2))).size);
  const name = (code: string) => app.geo?.index.muniByCode.get(code)?.en ?? code;

  // ---- year slider: from the first to the last trip year; the far right means "all"
  const years = $derived([...new Set(trips.flatMap((t) => [Number(t.from.slice(0, 4)), Number(t.to.slice(0, 4))]))].sort());
  const minYear = $derived(years[0] ?? new Date().getFullYear());
  const maxYear = $derived(years[years.length - 1] ?? minYear);
  const sliderYear = $derived(app.graphUpTo ? Number(app.graphUpTo.slice(0, 4)) : maxYear);
  let playing = $state<ReturnType<typeof setInterval> | null>(null);
  function setYear(y: number) {
    app.graphUpTo = y >= maxYear ? null : `${y}-12-31`;
  }
  function play() {
    if (playing) return stop();
    let y = minYear;
    setYear(y);
    // when starting from "all", jump to the first year first
    app.graphUpTo = `${y}-12-31`;
    playing = setInterval(() => {
      y++;
      if (y > maxYear) return stop();
      setYear(y);
    }, 1200);
  }
  function stop() {
    if (playing) clearInterval(playing);
    playing = null;
  }
  $effect(() => () => stop());

  function setHighlight(ids: string[]) {
    app.highlightedTripIds = ids;
    saveSetting('highlightedTripIds');
  }
  function toggle(id: string) {
    setHighlight(ticked(id) ? app.highlightedTripIds.filter((x) => x !== id) : [...app.highlightedTripIds, id]);
  }
  function toggleMerging() {
    app.cityMerging = !app.cityMerging;
    saveSetting('cityMerging');
  }

  // ---- a tapped node
  const node = $derived(app.graphNode);
  const nodeTrips = $derived(node ? trips.filter((t) => node.tripIds.includes(t.id)) : []);
  const nodeStops = $derived(node ? node.codes.flatMap((c) => cityStops(c, shown, app.visits, app.places, app.graphUpTo)) : []);
  const stopPlace = $derived(node?.stopId ? app.places.find((p) => p.id === node.stopId) : undefined);
  function zoomIn() {
    if (!node || !mapRef.map) return;
    const pts = app.places.filter((p) => node.codes.includes(p.muniCode));
    if (!pts.length) return;
    fitPoints(mapRef.map, pts);
    // make sure the city view (trees) shows up
    mapRef.map.once('moveend', () => {
      if (mapRef.map && mapRef.map.getZoom() < 11.2) mapRef.map.easeTo({ zoom: 11.5, duration: 400 });
    });
    app.graphNode = null;
  }
  function openPlace(id: string) {
    const p = app.places.find((x) => x.id === id);
    if (!p) return;
    app.graphNode = null;
    app.selectedId = p.id;
    flyToPlace(p.lat, p.lng);
  }
</script>

<Sheet onclose={() => (node ? (app.graphNode = null) : (app.minimisedMode = 'graph'))} compact>
  {#snippet header()}
    <div>
      {#if node}
        <h2>{stopPlace ? stopPlace.title : node.codes.length > 1 ? `${name(node.codes[0])} area` : name(node.codes[0])}</h2>
        <div class="muted small">{node.codes.length > 1 ? node.codes.map(name).join(' · ') : `${nodeTrips.length} trip${nodeTrips.length === 1 ? '' : 's'}`}</div>
      {:else}
        <h2>Trip graph</h2>
        <div class="muted small">{shown.length} trip{shown.length === 1 ? '' : 's'} · {cities.length} cit{cities.length === 1 ? 'y' : 'ies'} · {prefCount} prefecture{prefCount === 1 ? '' : 's'}</div>
      {/if}
    </div>
  {/snippet}

  {#if node}
    <ul class="trips">
      {#each nodeTrips as t (t.id)}
        <li><i style:background={t.color}></i><strong>{t.name}</strong><span class="muted small">{formatDate(t.from)} – {formatDate(t.to)}</span></li>
      {/each}
    </ul>
    {#if stopPlace}
      <button class="btn primary block" onclick={() => openPlace(stopPlace.id)}>Open {stopPlace.title}</button>
    {:else}
      <h3>Places visited here</h3>
      <ul class="stops">
        {#each nodeStops as s (s.id)}
          <li>
            <button onclick={() => openPlace(s.id)}>
              <span class="pie">{#each s.tripIds as id (id)}<i style:background={trips.find((t) => t.id === id)?.color}></i>{/each}</span>
              {s.title}{#if s.visits > 1}<span class="muted small"> · {s.visits} visits</span>{/if}
            </button>
          </li>
        {/each}
      </ul>
      <button class="btn block" onclick={zoomIn}><Icon name="plus" size={16} /> Zoom into the city</button>
    {/if}
  {:else}
    <ModeSwitch inSheet />
    {#if !trips.length}
      <p class="muted">No trips yet. Make one under ☰ → Trips; its cities appear here as a network.</p>
    {:else}
      <div class="year">
        <button class="round" aria-label={playing ? 'Pause' : 'Play the years'} onclick={play}><Icon name={playing ? 'pause' : 'play'} size={16} /></button>
        <input type="range" min={minYear} max={maxYear} step="1" value={sliderYear} oninput={(e) => { stop(); setYear(Number((e.target as HTMLInputElement).value)); }} aria-label="Show trips up to this year" disabled={minYear === maxYear} />
        <span class="yl">{app.graphUpTo ? `up to ${sliderYear}` : 'all years'}</span>
      </div>
      <p class="muted small">{app.highlightedTripIds.length ? 'Showing the ticked trips.' : 'No trip ticked: showing all trips.'} A city split into colours belongs to several trips; lines only join cities on the same trip. Zoom in for the stops inside each city.</p>
      <ul class="ticks">
        {#each trips as t (t.id)}
          <li>
            <label>
              <input type="checkbox" checked={ticked(t.id)} onchange={() => toggle(t.id)} style:accent-color={t.color} />
              <i style:background={t.color}></i>
              <span><strong>{t.name}</strong> <span class="muted small">{formatDate(t.from)}</span></span>
            </label>
          </li>
        {/each}
      </ul>
      <div class="row">
        {#if app.highlightedTripIds.length}<button class="btn small" onclick={() => setHighlight([])}>Untick all</button>{/if}
        <label class="tick small"><input type="checkbox" checked={app.cityMerging} onchange={toggleMerging} /> Merge cities that would overlap</label>
      </div>
    {/if}
  {/if}
</Sheet>

<style>
  .year { display: flex; align-items: center; gap: 10px; margin: 6px 0; }
  .year input { flex: 1; accent-color: var(--red); }
  .yl { font-size: 13px; font-weight: 600; min-width: 76px; text-align: right; }
  .round { width: 36px; height: 36px; border-radius: 50%; background: var(--ink); color: #fff; display: grid; place-items: center; flex: none; }
  .ticks, .trips, .stops { list-style: none; padding: 0; margin: 6px 0; }
  .ticks label { display: flex; align-items: center; gap: 8px; padding: 6px 0; cursor: pointer; }
  .ticks input { width: 20px; height: 20px; }
  i { display: inline-block; width: 12px; height: 12px; border-radius: 50%; flex: none; }
  .trips li { display: flex; align-items: center; gap: 8px; padding: 6px 0; }
  .stops button { display: flex; align-items: center; gap: 8px; width: 100%; padding: 8px 0; text-align: left; }
  .stops li + li { border-top: 1px solid var(--line); }
  .pie { display: inline-flex; }
  .pie i + i { margin-left: -4px; }
  .row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-top: 6px; }
  .tick { display: inline-flex; gap: 6px; align-items: center; cursor: pointer; }
</style>
