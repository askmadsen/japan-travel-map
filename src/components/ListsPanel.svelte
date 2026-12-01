<script lang="ts" module>
  /** The open list is remembered while a place card is shown on top of this panel. */
  let remembered: string | null = null;
</script>

<script lang="ts">
  import { db, uid, deleteOther, type PlaceList } from '../lib/db';
  import { app } from '../lib/state.svelte';
  import { mapRef, flyToPlace } from '../lib/mapRef';
  import { fitPoints } from '../lib/map';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';

  const EMOJIS = ['⭐', '🍜', '♨️', '⛩️', '🏯', '🌸', '🍁', '🗻', '🏖️', '🍣', '☕', '👨‍👩‍👧'];

  let openId = $state<string | null>(remembered);
  $effect(() => {
    remembered = openId;
  });
  let newName = $state('');
  let newEmoji = $state('⭐');
  let query = $state('');
  let confirmDelete = $state(false);

  const open = $derived(app.lists.find((l) => l.id === openId) ?? null);
  const placeById = $derived(new Map(app.places.map((p) => [p.id, p])));
  const items = $derived(open ? open.placeIds.map((id) => placeById.get(id)).filter((p) => !!p) : []);
  const candidates = $derived(
    open && query.trim()
      ? app.places.filter((p) => !open.placeIds.includes(p.id) && p.title.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8)
      : [],
  );

  async function create() {
    if (!newName.trim()) return app.notify('Give the list a name.', 'error');
    const l: PlaceList = { id: uid(), name: newName.trim(), emoji: newEmoji, placeIds: [], updatedAt: Date.now() };
    await db.lists.put(l);
    newName = '';
    openId = l.id;
  }
  async function setIds(ids: string[]) {
    if (open) await db.lists.update(open.id, { placeIds: ids, updatedAt: Date.now() });
  }
  function move(i: number, d: number) {
    if (!open) return;
    const ids = [...open.placeIds];
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setIds(ids);
  }
  function toggleFilter() {
    if (!open) return;
    app.listFilter = app.listFilter === open.id ? null : open.id;
    if (app.listFilter && mapRef.map && items.length) fitPoints(mapRef.map, items);
  }
  async function share() {
    if (!open) return;
    const text = `${open.emoji} ${open.name}\n` + items.map((p, i) => `${i + 1}. ${p.title} – https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`).join('\n');
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: open.name, text });
      else {
        await navigator.clipboard.writeText(text);
        app.notify('List copied – paste it anywhere');
      }
    } catch {
      /* share cancelled */
    }
  }
  async function remove() {
    if (!open) return;
    if (app.listFilter === open.id) app.listFilter = null;
    await deleteOther('list', open.id);
    openId = null;
    confirmDelete = false;
  }
</script>

<Sheet onclose={() => (app.panel = 'none')}>
  {#snippet header()}
    <div>
      <h2>{open ? `${open.emoji} ${open.name}` : 'Lists'}</h2>
      <div class="muted small">{open ? `${items.length} place${items.length === 1 ? '' : 's'} · the order is your ranking` : 'Your own collections across places, e.g. "Ramen to try".'}</div>
    </div>
  {/snippet}

  {#if open}
    <div class="row">
      <button class="btn small" onclick={() => { openId = null; query = ''; }}>‹ All lists</button>
      <button class="btn small" class:primary={app.listFilter === open.id} onclick={toggleFilter}>
        <Icon name="map" size={16} /> {app.listFilter === open.id ? 'Showing only this list' : 'Show only this list on the map'}
      </button>
      <button class="btn small" onclick={share} disabled={!items.length}><Icon name="upload" size={16} /> Share</button>
    </div>

    <ol class="items">
      {#each items as p, i (p.id)}
        <li>
          <span class="rank">{i + 1}</span>
          <button class="name" onclick={() => { app.selectedId = p.id; flyToPlace(p.lat, p.lng); }}>{p.title}</button>
          <button class="icon" aria-label="Move up" disabled={i === 0} onclick={() => move(i, -1)}><Icon name="up" size={16} /></button>
          <button class="icon" aria-label="Move down" disabled={i === items.length - 1} onclick={() => move(i, 1)}><Icon name="down" size={16} /></button>
          <button class="icon" aria-label="Remove from list" onclick={() => setIds(open.placeIds.filter((x) => x !== p.id))}><Icon name="close" size={16} /></button>
        </li>
      {/each}
    </ol>

    <button class="btn block" onclick={() => { app.selecting = { kind: 'list', id: open.id, ids: [...open.placeIds] }; app.mode = 'map'; }}>
      <Icon name="tap" size={18} /> Add from map: tap the pins
    </button>
    <label class="field"><span>Or add a place by name</span><input class="input" bind:value={query} placeholder="Type a place name…" /></label>
    {#each candidates as p (p.id)}
      <button class="cand" onclick={() => { setIds([...open.placeIds, p.id]); query = ''; }}><Icon name="plus" size={16} /> {p.title}</button>
    {/each}
    <p class="muted small">Tip: you can also add a place from its card ("On your lists").</p>

    <div class="row">
      {#if confirmDelete}
        <button class="btn small danger" onclick={remove}>Yes, delete the list</button>
        <button class="btn small" onclick={() => (confirmDelete = false)}>No</button>
      {:else}
        <button class="btn small danger" onclick={() => (confirmDelete = true)}><Icon name="trash" size={16} /> Delete list (places stay)</button>
      {/if}
    </div>
  {:else}
    <ul class="lists">
      {#each app.lists as l (l.id)}
        <li>
          <button onclick={() => (openId = l.id)}>
            <span class="emoji">{l.emoji}</span>
            <span class="txt"><strong>{l.name}</strong><span class="muted small">{l.placeIds.filter((id) => placeById.has(id)).length} places{app.listFilter === l.id ? ' · shown on the map' : ''}</span></span>
            <Icon name="chevron" size={16} />
          </button>
        </li>
      {/each}
    </ul>
    <h3>New list</h3>
    <div class="emojis">
      {#each EMOJIS as e (e)}<button class="chip" class:on={newEmoji === e} onclick={() => (newEmoji = e)}>{e}</button>{/each}
    </div>
    <div class="row">
      <input class="input" bind:value={newName} placeholder="e.g. Ramen to try" onkeydown={(e) => e.key === 'Enter' && create()} />
      <button class="btn primary" onclick={create}>Create</button>
    </div>
  {/if}
</Sheet>

<style>
  .row { display: flex; gap: 8px; margin: 8px 0; flex-wrap: wrap; align-items: center; }
  .row .input { flex: 1; min-width: 160px; }
  .items, .lists { list-style: none; margin: 0 0 10px; padding: 0; }
  .items li { display: flex; align-items: center; gap: 6px; padding: 8px 0; border-bottom: 1px solid var(--line); }
  .rank { width: 26px; height: 26px; border-radius: 50%; background: var(--ink); color: #fff; font-size: 13px; font-weight: 700; display: grid; place-items: center; flex: none; }
  .name { flex: 1; text-align: left; font-weight: 600; min-width: 0; }
  .icon { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: var(--paper-2); }
  .icon:disabled { opacity: 0.35; }
  .cand { display: flex; gap: 8px; align-items: center; width: 100%; padding: 8px 6px; text-align: left; }
  .lists li + li { border-top: 1px solid var(--line); }
  .lists button { width: 100%; display: flex; align-items: center; gap: 12px; padding: 12px 4px; text-align: left; }
  .emoji { font-size: 24px; }
  .txt { flex: 1; display: flex; flex-direction: column; }
  .emojis { display: flex; flex-wrap: wrap; gap: 6px; }
</style>
