<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    onclose,
    children,
    header,
    footer,
    startFull = false,
    compact = false,
  }: {
    onclose: () => void;
    children: Snippet;
    header?: Snippet;
    footer?: Snippet;
    startFull?: boolean;
    compact?: boolean;
  } = $props();

  // Phone: bottom sheet with two heights. PC (wide screens): side panel.
  // svelte-ignore state_referenced_locally
  let full = $state(startFull);
  let dragY = $state(0);
  let dragging = $state(false);
  let startY = 0;

  function down(e: PointerEvent) {
    dragging = true;
    startY = e.clientY;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (dragging) dragY = e.clientY - startY;
  }
  function up() {
    if (!dragging) return;
    dragging = false;
    if (dragY < -40) full = true;
    else if (dragY > 60) {
      if (full) full = false;
      else onclose();
    } else if (Math.abs(dragY) < 6) full = !full;
    dragY = 0;
  }
</script>

<section
  class="sheet"
  class:full
  class:compact
  class:dragging
  style:--drag="{Math.max(dragY, full ? 0 : -200)}px"
>
  <div
    class="handle"
    role="button"
    tabindex="0"
    aria-label="Resize panel"
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    onkeydown={(e) => e.key === 'Enter' && (full = !full)}
  >
    <span></span>
  </div>
  <div class="top">
    <div class="header">{@render header?.()}</div>
    <button class="close" aria-label="Close" onclick={onclose}>
      <svg viewBox="0 0 24 24" width="20" height="20"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" /></svg>
    </button>
  </div>
  <div class="body">
    {@render children()}
  </div>
  {#if footer}
    <div class="footer">{@render footer()}</div>
  {/if}
</section>

<style>
  .sheet {
    position: fixed;
    z-index: 20;
    left: 0;
    right: 0;
    bottom: 0;
    height: min(56vh, 560px);
    background: var(--paper);
    border-radius: 22px 22px 0 0;
    box-shadow: 0 -8px 30px rgba(0, 0, 0, 0.18);
    display: flex;
    flex-direction: column;
    transform: translateY(var(--drag));
    transition: height 0.25s ease, transform 0.25s ease;
    padding-bottom: var(--safe-bottom);
  }
  .sheet.compact {
    height: auto;
    max-height: 46vh;
  }
  .sheet.full {
    height: calc(100dvh - 24px);
    max-height: none;
  }
  .sheet.dragging {
    transition: none;
  }
  .handle {
    flex: none;
    height: 22px;
    display: grid;
    place-items: center;
    touch-action: none;
    cursor: grab;
  }
  .handle span {
    width: 42px;
    height: 5px;
    border-radius: 3px;
    background: #d6d3d1;
  }
  .top {
    flex: none;
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 0 12px 0 20px;
  }
  .header {
    flex: 1;
    min-width: 0;
  }
  .close {
    flex: none;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--paper-2);
    color: var(--ink-2);
  }
  .body {
    flex: 1;
    overflow-y: auto;
    padding: 8px 20px 20px;
    overscroll-behavior: contain;
  }
  .footer {
    flex: none;
    padding: 12px 20px;
    border-top: 1px solid var(--line);
    display: flex;
    gap: 10px;
  }

  @media (min-width: 900px) {
    .sheet,
    .sheet.full,
    .sheet.compact {
      left: auto;
      top: 12px;
      right: 12px;
      bottom: 12px;
      width: 420px;
      height: auto;
      max-height: none;
      border-radius: 20px;
      transform: none;
      box-shadow: var(--shadow);
    }
    .sheet.compact {
      bottom: auto;
      max-height: calc(100vh - 24px);
    }
    .handle {
      display: none;
    }
    .top {
      padding-top: 14px;
    }
  }
</style>
