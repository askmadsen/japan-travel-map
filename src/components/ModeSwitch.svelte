<script lang="ts">
  import { app, type Mode } from '../lib/state.svelte';
  import { mapRef } from '../lib/mapRef';
  import { fitJapan } from '../lib/map';
  import Icon from './Icon.svelte';

  let { inSheet = false }: { inSheet?: boolean } = $props();

  const MODES: { id: Mode; icon: string; label: string }[] = [
    { id: 'map', icon: 'pin', label: 'Pins' },
    { id: 'overview', icon: 'layers', label: 'Visited' },
    { id: 'graph', icon: 'graph', label: 'Trip graph' },
    { id: 'routes', icon: 'walk', label: 'Routes' },
  ];
  // the Routes mode only appears once a route exists
  const modes = $derived(MODES.filter((m) => m.id !== 'routes' || app.routes.length || app.mode === 'routes'));

  function setMode(m: Mode) {
    app.minimisedMode = null;
    if (m === app.mode) return;
    app.closeSheets();
    app.routeDraft = null;
    app.mapTap = null;
    app.mode = m;
    if ((m === 'overview' || m === 'graph') && mapRef.map) fitJapan(mapRef.map, Math.round(window.innerHeight * 0.46));
  }
</script>

<div class="seg mode" class:in-sheet={inSheet} role="tablist" aria-label="Map mode">
  {#each modes as m (m.id)}
    <button role="tab" aria-selected={app.mode === m.id} class:on={app.mode === m.id} onclick={() => setMode(m.id)}>
      <Icon name={m.icon} size={18} /><span>{m.label}</span>
    </button>
  {/each}
</div>

<style>
  .mode button {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
    padding: 5px 10px;
    font-size: 11px;
    font-weight: 600;
    min-width: 58px;
  }
  .in-sheet {
    box-shadow: none;
    background: var(--paper-2);
    margin-bottom: 10px;
    display: flex;
  }
  .in-sheet button {
    flex: 1;
  }
</style>
