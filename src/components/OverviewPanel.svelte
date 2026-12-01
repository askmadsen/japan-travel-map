<script lang="ts">
  import { app, areaStats, saveSetting } from '../lib/state.svelte';
  import { OV, redFor, fitArea } from '../lib/map';
  import { flyToPlace, mapRef } from '../lib/mapRef';
  import Sheet from './Sheet.svelte';
  import ModeSwitch from './ModeSwitch.svelte';
  import type { Place } from '../lib/db';

  const idx = $derived(app.geo!.index);
  const stats = $derived(areaStats(app.places));
  const totalPrefs = 47;
  const totalMunis = $derived(idx.muniByCode.size);
  const level = $derived(app.overviewLevel);

  const prefList = $derived(
    [...idx.prefNames.entries()]
      .map(([code, name]) => ({ code, name, n: stats.prefVisited.get(code) ?? 0, want: stats.prefWant.has(code) }))
      .sort((a, b) => b.n - a.n || a.code.localeCompare(b.code)),
  );
  const muniVisitedList = $derived(
    [...stats.muniVisited.entries()]
      .map(([code, n]) => ({ code, n, m: idx.muniByCode.get(code) }))
      .sort((a, b) => b.n - a.n || a.code.localeCompare(b.code)),
  );
  let showMissing = $state(false);

  const area = $derived.by(() => {
    const a = app.selectedArea;
    if (!a) return null;
    if (a.level === 'pref') {
      return {
        name: idx.prefNames.get(a.code) ?? a.code,
        ja: app.geo!.prefectures.features.find((f) => f.properties.p === a.code)?.properties.ja ?? '',
        places: app.places.filter((p) => p.prefCode === a.code),
      };
    }
    const m = idx.muniByCode.get(a.code);
    return {
      name: m ? `${m.en}, ${idx.prefNames.get(m.p)}` : a.code,
      ja: m?.ja ?? '',
      places: app.places.filter((p) => p.muniCode === a.code),
    };
  });

  /** A place from the list: back to Pins mode, fly there and open its card. */
  function open(p: Place) {
    app.mode = 'map';
    app.selectedArea = null;
    app.selectedId = p.id;
    flyToPlace(p.lat, p.lng, Math.max(mapRef.map?.getZoom() ?? 0, 12));
  }
  function togglePins() {
    app.showPinsInOverview = !app.showPinsInOverview;
    saveSetting('showPinsInOverview');
  }
  function selectArea(level: 'pref' | 'muni', code: string) {
    app.selectedArea = { level, code };
    if (mapRef.map) fitArea(mapRef.map, app.geo!, level, code);
  }
  function setLevel(l: 'pref' | 'muni') {
    app.overviewLevel = l;
    app.selectedArea = null;
  }
  const pct = (a: number, b: number) => `${Math.round((a / Math.max(b, 1)) * 100)}%`;
</script>

<Sheet onclose={() => (app.minimisedMode = 'overview')} compact>
  {#snippet header()}
    <div class="head">
      <h2>Visited Japan</h2>
      <div class="seg">
        <button class:on={level === 'pref'} onclick={() => setLevel('pref')}>Prefectures</button>
        <button class:on={level === 'muni'} onclick={() => setLevel('muni')}>Cities</button>
      </div>
    </div>
  {/snippet}

  <ModeSwitch inSheet />
  <div class="stats">
    <div class="stat" class:active={level === 'pref'}>
      <strong>{stats.prefVisited.size}<span> / {totalPrefs}</span></strong>
      <span class="muted small">prefectures · {pct(stats.prefVisited.size, totalPrefs)}</span>
      <div class="bar"><div style:width={pct(stats.prefVisited.size, totalPrefs)}></div></div>
    </div>
    <div class="stat" class:active={level === 'muni'}>
      <strong>{stats.muniVisited.size}<span> / {totalMunis.toLocaleString('en')}</span></strong>
      <span class="muted small">cities, towns & villages · {pct(stats.muniVisited.size, totalMunis)}</span>
      <div class="bar"><div style:width={pct(stats.muniVisited.size, totalMunis)}></div></div>
    </div>
  </div>

  <div class="legend small">
    <span><i style:background={OV.red[0]}></i>1 place</span>
    <span><i style:background={OV.red[1]}></i>2–3</span>
    <span><i style:background={OV.red[2]}></i>4–9</span>
    <span><i style:background={OV.red[3]}></i>10+</span>
    <span><i style:background={OV.want}></i>Want to go</span>
    <span><i style:background={OV.none}></i>Not yet</span>
  </div>
  <label class="pinsetting small"><input type="checkbox" checked={app.showPinsInOverview} onchange={togglePins} /> Show pins on top of the colours</label>

  {#if area}
    <div class="area">
      <div class="area-head">
        <div>
          <strong>{area.name}</strong>
          <span class="muted small" lang="ja">{area.ja}</span>
        </div>
        <button class="btn small" onclick={() => (app.selectedArea = null)}>Back</button>
      </div>
      {#if area.places.length}
        <ul>
          {#each area.places as p (p.id)}
            <li>
              <button onclick={() => open(p)}>
                <span class="badge {p.status}">{p.status === 'visited' ? 'Visited' : 'Want'}</span>
                {p.title}
              </button>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="muted small">No places here yet.</p>
      {/if}
    </div>
  {:else if level === 'pref'}
    <p class="muted small hint">Tap an area on the map to see your places there.</p>
    <ul class="list">
      {#each prefList.filter((p) => p.n > 0) as p (p.code)}
        <li>
          <button onclick={() => selectArea('pref', p.code)}>
            <i style:background={redFor(p.n)}></i>{p.name}<span class="muted">{p.n} place{p.n === 1 ? '' : 's'}</span>
          </button>
        </li>
      {/each}
    </ul>
    {@const missing = prefList.filter((p) => p.n === 0)}
    {#if missing.length}
      <button class="btn small" onclick={() => (showMissing = !showMissing)}>
        {showMissing ? 'Hide' : 'Show'} the {missing.length} prefectures not visited yet
      </button>
      {#if showMissing}
        <div class="missing">
          {#each missing as p (p.code)}
            <button class="chip" onclick={() => selectArea('pref', p.code)}>
              {#if p.want}<i style:background={OV.want}></i>{/if}{p.name}
            </button>
          {/each}
        </div>
      {/if}
    {/if}
  {:else}
    <p class="muted small hint">Tap an area on the map to see your places there.</p>
    <ul class="list">
      {#each muniVisitedList as m (m.code)}
        <li>
          <button onclick={() => selectArea('muni', m.code)}>
            <i style:background={redFor(m.n)}></i>{m.m?.en ?? m.code}
            <span class="muted">{idx.prefNames.get(m.m?.p ?? '')} · {m.n}</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</Sheet>

<style>
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    padding-bottom: 6px;
  }
  .head .seg {
    box-shadow: none;
    background: var(--paper-2);
  }
  .stats {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .stat {
    border: 1px solid var(--line);
    border-radius: 14px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .stat.active {
    border-color: var(--red);
    background: #fff7f7;
  }
  .stat strong {
    font-size: 26px;
    color: var(--red);
  }
  .stat strong span {
    font-size: 15px;
    color: var(--ink-2);
    font-weight: 500;
  }
  .bar {
    height: 6px;
    border-radius: 3px;
    background: var(--line);
    overflow: hidden;
    margin-top: 6px;
  }
  .bar div {
    height: 100%;
    background: var(--red);
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 12px;
    margin: 12px 0 4px;
    color: var(--ink-2);
  }
  .legend span {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  i {
    display: inline-block;
    width: 12px;
    height: 12px;
    border-radius: 3px;
    flex: none;
  }
  .pinsetting {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--ink-2);
    margin: 4px 0;
    cursor: pointer;
  }
  .hint {
    margin: 10px 0 4px;
  }
  .list,
  .area ul {
    list-style: none;
    padding: 0;
    margin: 0 0 12px;
  }
  .list button,
  .area li button {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 0;
    text-align: left;
    font-size: 15px;
  }
  .list button .muted {
    margin-left: auto;
    font-size: 13px;
  }
  .list li + li,
  .area li + li {
    border-top: 1px solid var(--line);
  }
  .missing {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 10px;
  }
  .area {
    margin-top: 12px;
  }
  .area-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    margin-bottom: 8px;
  }
  .area-head div {
    display: flex;
    flex-direction: column;
  }
</style>
