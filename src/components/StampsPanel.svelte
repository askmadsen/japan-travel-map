<script lang="ts">
  import { app } from '../lib/state.svelte';
  import { mapRef } from '../lib/mapRef';
  import { fitArea } from '../lib/map';
  import { REGIONS, prefFirstVisit } from '../lib/travel';
  import Sheet from './Sheet.svelte';

  const first = $derived(prefFirstVisit(app.places, app.visits));
  const names = $derived(new Map((app.geo?.prefectures.features ?? []).map((f) => [f.properties.p, f.properties])));
  const total = $derived(first.size);

  /** Small rotation per prefecture so the stamps look hand-pressed, but stay the same every time. */
  const tilt = (code: string) => ((Number(code) * 37) % 13) - 6;

  function show(code: string) {
    if (!mapRef.map || !app.geo) return;
    app.panel = 'none';
    app.mode = 'map';
    fitArea(mapRef.map, app.geo, 'pref', code, true);
  }
</script>

<Sheet onclose={() => (app.panel = 'none')} startFull>
  {#snippet header()}
    <div>
      <h2>Stamp book</h2>
      <div class="muted small">{total} of 47 prefectures collected · a stamp appears with your first visit</div>
    </div>
  {/snippet}

  <div class="progress"><span style:width="{(total / 47) * 100}%"></span></div>

  {#each REGIONS as r (r.name)}
    {@const got = r.codes.filter((c) => first.has(c)).length}
    <h3>{r.name} <span class="muted small">{got}/{r.codes.length}{got === r.codes.length ? ' · complete!' : ''}</span></h3>
    <div class="grid">
      {#each r.codes as code (code)}
        {@const n = names.get(code)}
        {@const date = first.get(code)}
        <button class="stamp" class:got={first.has(code)} onclick={() => show(code)} title={n?.en}>
          <svg viewBox="0 0 100 100" style:transform="rotate({first.has(code) ? tilt(code) : 0}deg)" aria-hidden="true">
            <circle cx="50" cy="50" r="44" fill="none" stroke-width="4" />
            <circle cx="50" cy="50" r="37" fill="none" stroke-width="1.5" />
            <text x="50" y={date ? 52 : 57} text-anchor="middle" font-size={(n?.ja.length ?? 3) > 3 ? 17 : 21} font-weight="700">{n?.ja ?? ''}</text>
            {#if date}<text x="50" y="72" text-anchor="middle" font-size="10" font-weight="600">{date.slice(0, 7).replace('-', '.')}</text>{/if}
          </svg>
          <span class="en">{n?.en ?? code}</span>
        </button>
      {/each}
    </div>
  {/each}
</Sheet>

<style>
  .progress { height: 10px; border-radius: 5px; background: var(--paper-2); overflow: hidden; margin: 4px 0 6px; }
  .progress span { display: block; height: 100%; background: var(--red); border-radius: 5px; }
  h3 { margin: 16px 0 8px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(78px, 1fr)); gap: 8px; }
  .stamp { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 4px; }
  .stamp svg { width: 64px; height: 64px; stroke: #d6d3d1; fill: #d6d3d1; }
  .stamp svg circle { stroke-dasharray: 5 4; }
  .stamp.got svg { stroke: #b91c1c; fill: #b91c1c; filter: drop-shadow(0 1px 0 rgba(185, 28, 28, 0.25)); opacity: 0.92; }
  .stamp.got svg circle { stroke-dasharray: none; }
  .en { font-size: 11px; color: var(--ink-2); text-align: center; line-height: 1.2; }
  .stamp.got .en { color: var(--ink); font-weight: 600; }
</style>
