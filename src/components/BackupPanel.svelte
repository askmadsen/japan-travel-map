<script lang="ts">
  import { app } from '../lib/state.svelte';
  import { getSetting } from '../lib/db';
  import { exportBackup, importBackup, shareOrDownload, type ExportMode, type ImportSummary } from '../lib/backup';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';

  let mode = $state<ExportMode>('all');
  let busy = $state('');
  let lastExport = $state(0);
  let summary = $state<ImportSummary | null>(null);
  let fileInput: HTMLInputElement | undefined = $state();

  $effect(() => {
    getSetting<number>('lastExportAt', 0).then((v) => (lastExport = v));
  });

  async function doExport() {
    busy = 'Preparing backup…';
    try {
      const file = await exportBackup(mode, (d, t) => (busy = `Packing photos ${d} / ${t}…`));
      busy = '';
      const how = await shareOrDownload(file);
      lastExport = Date.now();
      if (how !== 'cancelled') app.notify(how === 'shared' ? 'Backup shared' : `Saved ${file.name}`);
    } catch (e) {
      app.notify('Export failed: ' + (e as Error).message, 'error');
    }
    busy = '';
  }

  async function doImport(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0];
    (e.target as HTMLInputElement).value = '';
    if (!file) return;
    busy = 'Reading backup…';
    summary = null;
    try {
      summary = await importBackup(file, (f) => (busy = `Reading backup… ${Math.round(f * 100)}%`));
      app.notify('Import finished');
    } catch (err) {
      app.notify((err as Error).message, 'error');
    }
    busy = '';
  }
</script>

<Sheet onclose={() => (app.panel = 'none')} startFull>
  {#snippet header()}<h2>Backup & transfer</h2>{/snippet}

  <p class="muted small">
    Everything is stored on this device only. To move it between your phone and PC (or keep a backup), export one file here and import it on
    the other device. Importing <strong>merges</strong>: nothing is wiped, and for anything edited on both devices the newest edit wins.
  </p>

  {#if app.places.length && Date.now() - lastExport > 30 * 86400000}
    <div class="remind">
      <strong>{lastExport ? `Your last backup is from ${new Date(lastExport).toLocaleDateString('en-GB')}.` : 'You have not made a backup yet.'}</strong>
      Export one now and keep it somewhere safe (Google Drive, your PC).
    </div>
  {/if}

  <h3>1. Export from this device</h3>
  <div class="modes">
    <label class:on={mode === 'all'}>
      <input type="radio" bind:group={mode} value="all" />
      <span><strong>Everything</strong><span class="muted small">All places, visits and photos. Use this the first time.</span></span>
    </label>
    <label class:on={mode === 'new'}>
      <input type="radio" bind:group={mode} value="new" />
      <span>
        <strong>Only new photos</strong>
        <span class="muted small">All places and visits, but only photos added or changed since the last export{lastExport ? ` (${new Date(lastExport).toLocaleDateString('en-GB')})` : ''}. Much smaller.</span>
      </span>
    </label>
    <label class:on={mode === 'none'}>
      <input type="radio" bind:group={mode} value="none" />
      <span><strong>Without photos</strong><span class="muted small">Just places, visits and notes. Tiny file.</span></span>
    </label>
  </div>
  <button class="btn primary block" onclick={doExport} disabled={!!busy}>
    <Icon name="upload" size={18} /> Export backup file
  </button>
  <p class="muted small">On your phone this opens the share menu – send it to Google Drive, Nearby Share, email or a chat with yourself. On a PC the file is downloaded.</p>

  <h3>2. Import on the other device</h3>
  <input bind:this={fileInput} type="file" accept=".zip,application/zip" hidden onchange={doImport} />
  <button class="btn block" onclick={() => fileInput?.click()} disabled={!!busy}>
    <Icon name="download" size={18} /> Import backup file
  </button>

  {#if busy}<p class="busy">{busy}</p>{/if}

  {#if summary}
    <div class="ok-box summary">
      <strong>Imported</strong>
      <span>{summary.placesAdded} new places, {summary.placesUpdated} updated</span>
      <span>{summary.visitsAdded} new visits, {summary.photosAdded} new photos</span>
      {#if summary.othersAdded}<span>{summary.othersAdded} new trips, lists or day plans</span>{/if}
      {#if summary.deleted}<span>{summary.deleted} items deleted (deleted on the other device)</span>{/if}
      {#if summary.photosMissing}<span class="muted">{summary.photosMissing} photos were not in this file (exported without them).</span>{/if}
    </div>
  {/if}
</Sheet>

<style>
  .modes {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 12px;
  }
  .modes label {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    padding: 12px;
    border-radius: 14px;
    border: 1px solid var(--line);
    cursor: pointer;
  }
  .modes label.on {
    border-color: var(--ink);
  }
  .modes input {
    margin-top: 4px;
    accent-color: var(--red);
  }
  .modes label > span {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .busy {
    font-weight: 600;
  }
  .remind {
    background: #fff7ed;
    border: 1px solid #fdba74;
    border-radius: 12px;
    padding: 10px 12px;
    font-size: 14px;
    margin: 8px 0;
  }
  .summary {
    flex-direction: column;
    display: flex;
    gap: 2px;
    margin-top: 12px;
  }
</style>
