<script lang="ts">
  import PhotoSwipeLightbox from 'photoswipe/lightbox';
  import { onDestroy } from 'svelte';
  import type { Photo, Visit } from '../lib/db';
  import { blobUrl } from '../lib/photos';
  import { formatDate } from '../lib/messages';

  let { photos, visits }: { photos: Photo[]; visits: Visit[] } = $props();

  let track: HTMLDivElement | undefined = $state();
  let index = $state(0);
  const visitById = $derived(new Map(visits.map((v) => [v.id, v])));
  const current = $derived(photos[Math.min(index, photos.length - 1)]);

  function onScroll() {
    if (!track) return;
    index = Math.round(track.scrollLeft / track.clientWidth);
  }
  function go(d: number) {
    if (!track) return;
    track.scrollTo({ left: (index + d) * track.clientWidth, behavior: 'smooth' });
  }
  $effect(() => {
    // jump back to the first photo when the set of photos changes (e.g. another visit selected)
    void photos;
    index = 0;
    track?.scrollTo({ left: 0 });
  });

  let lightbox: PhotoSwipeLightbox | null = null;
  function open(i: number) {
    lightbox?.destroy();
    lightbox = new PhotoSwipeLightbox({
      dataSource: photos.map((p) => {
        const v = visitById.get(p.visitId);
        return {
          src: blobUrl(p.blob),
          msrc: blobUrl(p.thumb),
          width: p.width,
          height: p.height,
          alt: [p.caption, v ? formatDate(v.date) : ''].filter(Boolean).join(' · '),
        };
      }),
      pswpModule: () => import('photoswipe'),
      bgOpacity: 0.95,
      wheelToZoom: true,
    });
    lightbox.on('uiRegister', () => {
      lightbox!.pswp!.ui!.registerElement({
        name: 'caption',
        order: 9,
        isButton: false,
        appendTo: 'root',
        onInit: (el, pswp) => {
          const update = () => {
            const alt = (pswp.currSlide?.data as { alt?: string } | undefined)?.alt ?? '';
            el.textContent = alt;
            el.style.display = alt ? '' : 'none';
          };
          pswp.on('change', update);
          update();
        },
      });
    });
    lightbox.init();
    lightbox.loadAndOpen(i);
  }
  onDestroy(() => lightbox?.destroy());
</script>

{#if photos.length}
  <div class="carousel">
    <div class="track" bind:this={track} onscroll={onScroll}>
      {#each photos as p, i (p.id)}
        <button class="slide" onclick={() => open(i)} aria-label="Open photo {i + 1}">
          <img src={blobUrl(p.blob)} alt={p.caption || 'Photo'} loading={i < 2 ? 'eager' : 'lazy'} draggable="false" />
        </button>
      {/each}
    </div>
    {#if current}
      {@const v = visitById.get(current.visitId)}
      {#if v}<div class="date">{formatDate(v.date)}</div>{/if}
      {#if current.caption}<div class="caption">{current.caption}</div>{/if}
    {/if}
    <div class="count">{index + 1} / {photos.length}</div>
    {#if index > 0}<button class="arrow left" aria-label="Previous photo" onclick={() => go(-1)}>‹</button>{/if}
    {#if index < photos.length - 1}<button class="arrow right" aria-label="Next photo" onclick={() => go(1)}>›</button>{/if}
  </div>
{/if}

<style>
  .carousel {
    position: relative;
    border-radius: 16px;
    overflow: hidden;
    background: #e7e5e4;
    aspect-ratio: 3 / 2;
  }
  .track {
    display: flex;
    height: 100%;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
  }
  .track::-webkit-scrollbar {
    display: none;
  }
  .slide {
    flex: 0 0 100%;
    height: 100%;
    scroll-snap-align: center;
  }
  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    user-select: none;
  }
  .date,
  .count {
    position: absolute;
    top: 10px;
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.55);
    color: #fff;
    font-size: 13px;
    font-weight: 600;
    backdrop-filter: blur(6px);
    pointer-events: none;
  }
  .date {
    left: 10px;
  }
  .count {
    right: 10px;
  }
  .caption {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    padding: 24px 14px 10px;
    color: #fff;
    font-size: 14px;
    background: linear-gradient(transparent, rgba(0, 0, 0, 0.6));
    pointer-events: none;
  }
  .arrow {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.9);
    font-size: 24px;
    line-height: 1;
    display: grid;
    place-items: center;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
  }
  .arrow.left {
    left: 10px;
  }
  .arrow.right {
    right: 10px;
  }
  @media (pointer: coarse) {
    .arrow {
      display: none;
    }
  }
  :global(.pswp__caption) {
    position: absolute;
    left: 50%;
    bottom: 24px;
    transform: translateX(-50%);
    color: #fff;
    background: rgba(0, 0, 0, 0.55);
    padding: 6px 14px;
    border-radius: 999px;
    font-size: 14px;
  }
</style>
