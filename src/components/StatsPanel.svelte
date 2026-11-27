<script lang="ts">
  import { liveQuery } from 'dexie';
  import { db } from '../lib/db';
  import { app } from '../lib/state.svelte';
  import { flyToPlace } from '../lib/mapRef';
  import { tagIcon, tagLabel } from '../lib/tags';
  import { shareOrDownload } from '../lib/backup';
  import { yearStats } from '../lib/travel';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';

  let photoVisits = $state<{ visitId: string }[]>([]);
  $effect(() => {
    const sub = liveQuery(() => db.photos.toArray()).subscribe((p) => (photoVisits = p.map((x) => ({ visitId: x.visitId }))));
    return () => sub.unsubscribe();
  });

  const years = $derived([...new Set(app.visits.map((v) => Number(v.date.slice(0, 4))))].filter(Boolean).sort((a, b) => b - a));
  let year = $state<number | null>(null);
  $effect(() => {
    if (year === null && years.length && years[0] === new Date().getFullYear()) year = years[0];
  });

  const s = $derived(yearStats(year, app.places, app.visits, photoVisits));
  const perYear = $derived(years.map((y) => ({ y, n: yearStats(y, app.places, app.visits, []).places })).reverse());
  const maxN = $derived(Math.max(1, ...perYear.map((r) => r.n)));
  const extremes = $derived(
    ([['North', s.extremes.north], ['South', s.extremes.south], ['East', s.extremes.east], ['West', s.extremes.west]] as const).map(
      ([d, p]) => [d, p] as [string, typeof p],
    ),
  );
  const prefName = (code: string) => app.geo?.index.prefNames.get(code) ?? code;
  const month = (key: string) => new Date(key + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

  function go(id?: string) {
    const p = app.places.find((x) => x.id === id);
    if (!p) return;
    app.selectedId = p.id;
    flyToPlace(p.lat, p.lng);
  }

  /** Draws a shareable summary card (1080 × 1350, Instagram portrait). */
  async function shareCard() {
    const W = 1080, H = 1350;
    const c = new OffscreenCanvas(W, H);
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#fff7ed');
    grad.addColorStop(1, '#fee2e2');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#b91c1c';
    g.beginPath();
    g.arc(W - 170, 190, 110, 0, Math.PI * 2);
    g.fill();
    const font = (w: number, px: number) => `${w} ${px}px system-ui,-apple-system,"Segoe UI",sans-serif`;
    g.fillStyle = '#1c1917';
    g.font = font(800, 76);
    g.fillText(year ? `My ${year}` : 'My Japan', 80, 200);
    g.font = font(600, 46);
    g.fillStyle = '#57534e';
    g.fillText('in Japan', 80, 265);
    const stats: [string, string][] = [
      [String(s.places), 'places'],
      [`${s.prefectures}/47`, 'prefectures'],
      [String(s.visits), 'visits'],
      [String(s.photos), 'photos'],
    ];
    stats.forEach(([n, label], i) => {
      const x = 80 + (i % 2) * 480, y = 430 + Math.floor(i / 2) * 230;
      g.fillStyle = '#b91c1c';
      g.font = font(800, 110);
      g.fillText(n, x, y);
      g.fillStyle = '#57534e';
      g.font = font(600, 40);
      g.fillText(label, x, y + 56);
    });
    g.fillStyle = '#1c1917';
    g.font = font(700, 40);
    let y = 960;
    if (s.newPrefectures.length) {
      g.fillText(`New: ${s.newPrefectures.map(prefName).slice(0, 5).join(', ')}${s.newPrefectures.length > 5 ? '…' : ''}`, 80, y);
      y += 70;
    }
    for (const [label, p] of [['Furthest north', s.extremes.north], ['Furthest south', s.extremes.south]] as const) {
      if (!p) continue;
      g.fillText(`${label}: ${p.title}`, 80, y);
      y += 70;
    }
    g.fillStyle = '#a8a29e';
    g.font = font(500, 30);
    g.fillText('Japan Travel Map', 80, H - 70);
    const blob = await c.convertToBlob({ type: 'image/png' });
    await shareOrDownload(new File([blob], `japan-${year ?? 'all'}.png`, { type: 'image/png' }));
  }
</script>

<Sheet onclose={() => (app.panel = 'none')} startFull>
  {#snippet header()}
    <div>
      <h2>{year ? `${year} in review` : 'All your travels'}</h2>
      <div class="muted small">Counted from your visits{year ? ` in ${year}` : ''}.</div>
    </div>
  {/snippet}

  <div class="years">
    <button class="chip" class:on={year === null} onclick={() => (year = null)}>All time</button>
    {#each years as y (y)}<button class="chip" class:on={year === y} onclick={() => (year = y)}>{y}</button>{/each}
  </div>

  <div class="cards">
    <div class="card"><b>{s.places}</b><span>places</span></div>
    <div class="card"><b>{s.prefectures}<small>/47</small></b><span>prefectures</span></div>
    <div class="card"><b>{s.visits}</b><span>visits</span></div>
    <div class="card"><b>{s.photos}</b><span>photos</span></div>
  </div>

  {#if year && s.newPrefectures.length}
    <h3>New prefectures in {year}</h3>
    <p>{s.newPrefectures.map(prefName).join(', ')}</p>
  {/if}

  {#if s.extremes.north}
    <h3>Your furthest points</h3>
    <div class="ext">
      {#each extremes as [dir, p] (dir)}
        <button onclick={() => go(p?.id)}><span class="muted small">{dir}</span><strong>{p?.title}</strong></button>
      {/each}
    </div>
  {/if}

  {#if s.topTags.length}
    <h3>What you did most</h3>
    <div class="tags">
      {#each s.topTags as [t, n] (t)}<span class="chip">{tagIcon(t)} {tagLabel(t)} · {n}</span>{/each}
    </div>
  {/if}

  {#if s.busiestMonth}
    <p class="muted small">Busiest month: {month(s.busiestMonth)}</p>
  {/if}

  {#if perYear.length > 1}
    <h3>Places per year</h3>
    <div class="bars">
      {#each perYear as r (r.y)}
        <button class="barrow" onclick={() => (year = r.y)}>
          <span class="yl">{r.y}</span>
          <span class="b" style:width="{(r.n / maxN) * 100}%"></span>
          <span class="n">{r.n}</span>
        </button>
      {/each}
    </div>
  {/if}

  <button class="btn primary block share" onclick={shareCard} disabled={!s.visits}><Icon name="upload" size={18} /> Share a summary card</button>
</Sheet>

<style>
  .years { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 8px; scrollbar-width: none; }
  .cards { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 6px 0 4px; }
  .card { background: var(--paper-2); border-radius: 14px; padding: 12px 14px; display: flex; flex-direction: column; }
  .card b { font-size: 30px; color: var(--red); line-height: 1.1; }
  .card small { font-size: 16px; color: var(--ink-2); }
  .card span { color: var(--ink-2); font-size: 14px; }
  h3 { margin: 18px 0 6px; }
  .ext { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .ext button { display: flex; flex-direction: column; align-items: flex-start; padding: 8px 10px; border: 1px solid var(--line); border-radius: 12px; text-align: left; }
  .tags { display: flex; flex-wrap: wrap; gap: 6px; }
  .bars { display: flex; flex-direction: column; gap: 4px; }
  .barrow { display: flex; align-items: center; gap: 8px; width: 100%; }
  .yl { width: 44px; text-align: left; font-variant-numeric: tabular-nums; color: var(--ink-2); font-size: 14px; }
  .b { height: 14px; border-radius: 7px; background: var(--red); min-width: 4px; }
  .n { font-size: 13px; color: var(--ink-2); }
  .share { margin-top: 20px; }
</style>
