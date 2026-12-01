<script lang="ts" module>
  /** The open plan is remembered while a place card is shown on top of this panel. */
  let remembered: string | null = null;
</script>

<script lang="ts">
  import { db, uid, deleteOther, type DayPlan, type Place } from '../lib/db';
  import { app } from '../lib/state.svelte';
  import { mapRef, flyToPlace } from '../lib/mapRef';
  import { fitPoints } from '../lib/map';
  import { formatDate } from '../lib/messages';
  import { currentPosition, directionsUrl, formatDistance, orderRoute, routeLengthKm } from '../lib/travel';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';

  const COLOR = '#2563eb';

  let openId = $state<string | null>(remembered);
  $effect(() => {
    remembered = openId;
  });
  let newName = $state('');
  let newDate = $state('');
  let query = $state('');
  let mode = $state<'walking' | 'transit' | 'driving'>('transit');
  let confirmDelete = $state(false);
  let ordering = $state(false);

  const plans = $derived([...app.plans].sort((a, b) => (b.date || '').localeCompare(a.date || '')));
  const open = $derived(app.plans.find((p) => p.id === openId) ?? null);
  const placeById = $derived(new Map(app.places.map((p) => [p.id, p])));
  const stops = $derived(open ? open.placeIds.map((id) => placeById.get(id)).filter((p): p is Place => !!p) : []);
  const candidates = $derived(
    open
      ? app.places
          .filter((p) => !open.placeIds.includes(p.id) && (query.trim() ? p.title.toLowerCase().includes(query.trim().toLowerCase()) : p.status === 'want'))
          .slice(0, query.trim() ? 10 : 6)
      : [],
  );

  // keep the route on the map in sync with the open plan
  $effect(() => {
    app.route = open && stops.length ? { points: stops.map((p) => ({ lat: p.lat, lng: p.lng })), color: COLOR, dashed: true } : null;
  });

  async function create() {
    if (!newName.trim()) return app.notify('Give the day plan a name, e.g. "Kyoto day 1".', 'error');
    const p: DayPlan = { id: uid(), name: newName.trim(), date: newDate, placeIds: [], updatedAt: Date.now() };
    await db.plans.put(p);
    newName = '';
    newDate = '';
    openId = p.id;
  }
  async function setIds(ids: string[]) {
    if (open) await db.plans.update(open.id, { placeIds: ids, updatedAt: Date.now() });
  }
  function move(i: number, d: number) {
    if (!open) return;
    const ids = [...open.placeIds];
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setIds(ids);
  }
  async function optimise(fromHere: boolean) {
    if (stops.length < 2) return;
    ordering = true;
    let start;
    if (fromHere) {
      try {
        start = await currentPosition();
      } catch (e) {
        app.notify((e as Error).message, 'error');
      }
    }
    ordering = false;
    await setIds(orderRoute(stops, start).map((p) => p.id));
    app.notify('Stops put in a short route order');
  }
  function show() {
    if (mapRef.map && stops.length) fitPoints(mapRef.map, stops);
  }
  async function remove() {
    if (!open) return;
    await deleteOther('plan', open.id);
    openId = null;
    confirmDelete = false;
  }
  function close() {
    app.route = null;
    app.panel = 'none';
  }
</script>

<Sheet onclose={close}>
  {#snippet header()}
    <div>
      <h2>{open ? open.name : 'Day plans'}</h2>
      <div class="muted small">
        {#if open}{open.date ? formatDate(open.date) + ' · ' : ''}{stops.length} stop{stops.length === 1 ? '' : 's'}{stops.length > 1 ? ' · ' + formatDistance(routeLengthKm(stops)) + ' in a straight line' : ''}{:else}Pick places for a day; the app puts them in a sensible order.{/if}
      </div>
    </div>
  {/snippet}

  {#if open}
    <div class="row">
      <button class="btn small" onclick={() => { openId = null; query = ''; }}>‹ All plans</button>
      <button class="btn small" onclick={show} disabled={!stops.length}><Icon name="map" size={16} /> Show on map</button>
    </div>

    <ol class="items">
      {#each stops as p, i (p.id)}
        <li>
          <span class="rank">{i + 1}</span>
          <button class="name" onclick={() => { app.selectedId = p.id; flyToPlace(p.lat, p.lng); }}>{p.title}</button>
          <button class="icon" aria-label="Move up" disabled={i === 0} onclick={() => move(i, -1)}><Icon name="up" size={16} /></button>
          <button class="icon" aria-label="Move down" disabled={i === stops.length - 1} onclick={() => move(i, 1)}><Icon name="down" size={16} /></button>
          <button class="icon" aria-label="Remove stop" onclick={() => open && setIds(open.placeIds.filter((x) => x !== p.id))}><Icon name="close" size={16} /></button>
        </li>
      {/each}
    </ol>

    {#if stops.length > 1}
      <div class="row">
        <button class="btn small" onclick={() => optimise(false)} disabled={ordering}><Icon name="route" size={16} /> Best order</button>
        <button class="btn small" onclick={() => optimise(true)} disabled={ordering}><Icon name="locate" size={16} /> Best order from where I am</button>
      </div>
      <div class="row">
        <select class="input mode" bind:value={mode} aria-label="Travel mode">
          <option value="transit">Train & bus</option>
          <option value="walking">Walking</option>
          <option value="driving">Car</option>
        </select>
        <a class="btn primary" href={directionsUrl(stops, mode)} target="_blank" rel="noopener"><Icon name="directions" size={16} /> Open route in Google Maps</a>
      </div>
      {#if stops.length > 11}<p class="muted small">Google Maps takes at most 11 stops in one link; the rest are left out of the link.</p>{/if}
    {/if}

    <button class="btn block" onclick={() => { if (open) { app.selecting = { kind: 'plan', id: open.id, ids: [...open.placeIds] }; app.mode = 'map'; } }}>
      <Icon name="tap" size={18} /> Add from map: tap the pins
    </button>
    <label class="field"><span>Or add a stop by name</span><input class="input" bind:value={query} placeholder="Type a place name (empty: your want-to-go places)" /></label>
    {#each candidates as p (p.id)}
      <button class="cand" onclick={() => { open && setIds([...open.placeIds, p.id]); query = ''; }}>
        <Icon name="plus" size={16} /> {p.title} <span class="muted small">{app.geo?.index.muniByCode.get(p.muniCode)?.en ?? ''}</span>
      </button>
    {/each}

    <div class="row">
      {#if confirmDelete}
        <button class="btn small danger" onclick={remove}>Yes, delete the plan</button>
        <button class="btn small" onclick={() => (confirmDelete = false)}>No</button>
      {:else}
        <button class="btn small danger" onclick={() => (confirmDelete = true)}><Icon name="trash" size={16} /> Delete plan</button>
      {/if}
    </div>
  {:else}
    <ul class="plans">
      {#each plans as p (p.id)}
        <li>
          <button onclick={() => (openId = p.id)}>
            <Icon name="flag" size={20} />
            <span class="txt"><strong>{p.name}</strong><span class="muted small">{p.date ? formatDate(p.date) + ' · ' : ''}{p.placeIds.length} stops</span></span>
            <Icon name="chevron" size={16} />
          </button>
        </li>
      {/each}
    </ul>
    <h3>New day plan</h3>
    <div class="row">
      <input class="input" bind:value={newName} placeholder="e.g. Kyoto day 1" />
      <input class="input date" type="date" bind:value={newDate} aria-label="Date (optional)" />
      <button class="btn primary" onclick={create}>Create</button>
    </div>
  {/if}
</Sheet>

<style>
  .row { display: flex; gap: 8px; margin: 8px 0; flex-wrap: wrap; align-items: center; }
  .row .input { flex: 1; min-width: 140px; }
  .row .date { flex: 0 1 160px; min-width: 130px; }
  .row .mode { flex: 0 1 150px; }
  a.btn { text-decoration: none; }
  .items, .plans { list-style: none; margin: 0 0 10px; padding: 0; }
  .items li { display: flex; align-items: center; gap: 6px; padding: 8px 0; border-bottom: 1px solid var(--line); }
  .rank { width: 26px; height: 26px; border-radius: 50%; background: #2563eb; color: #fff; font-size: 13px; font-weight: 700; display: grid; place-items: center; flex: none; }
  .name { flex: 1; text-align: left; font-weight: 600; min-width: 0; }
  .icon { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: var(--paper-2); }
  .icon:disabled { opacity: 0.35; }
  .cand { display: flex; gap: 8px; align-items: center; width: 100%; padding: 8px 6px; text-align: left; }
  .plans li + li { border-top: 1px solid var(--line); }
  .plans button { width: 100%; display: flex; align-items: center; gap: 12px; padding: 12px 4px; text-align: left; }
  .txt { flex: 1; display: flex; flex-direction: column; }
</style>
