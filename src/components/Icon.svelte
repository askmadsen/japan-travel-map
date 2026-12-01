<script lang="ts">
  let { name, size = 22 }: { name: string; size?: number } = $props();

  const paths: Record<string, string> = {
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4.3-4.3',
    menu: 'M4 7h16M4 12h16M4 17h16',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    close: 'M6 6l12 12M18 6 6 18',
    compass: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm3.5 5.5-2 5-5 2 2-5z',
    locate: 'M12 2v3M12 19v3M2 12h3M19 12h3M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 3.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z',
    japan: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
    pin: 'M12 22s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12zm0-15a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    layers: 'M12 3 2 8l10 5 10-5-10-5zM2 13l10 5 10-5M2 17.5l10 5 10-5',
    download: 'M12 3v12m-5-5 5 5 5-5M4 20h16',
    sync: 'M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5',
    info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 8v6m0-9.5v.5',
    edit: 'M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
    camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
    star: 'M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.2L12 17.4l-5.5 2.9 1-6.2L3 9.7l6.2-.9z',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
    directions: 'M12 2l10 10-10 10L2 12zM9 14v-3h5m-2-2 2 2-2 2',
    calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
    map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15',
    chevron: 'M9 6l6 6-6 6',
    upload: 'M12 21V9m-5 5 5-5 5 5M4 4h16',
    image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9a1.5 1.5 0 1 0 0-.01',
    nearby: 'M12 20s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10zM12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM4 22h16',
    route: 'M6 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 17v-6a3 3 0 0 1 3-3h3M8 19h7a3 3 0 0 0 3-3V7',
    clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v5l3 2',
    chart: 'M4 20V11M10 20V5M16 20v-6M2 20h20',
    stamp: 'M9 3h6l-1 7h4l2 5H4l2-5h4zM5 19h14',
    list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
    flag: 'M5 21V4h12l-2.5 4.5L17 13H5',
    up: 'M6 15l6-6 6 6',
    down: 'M6 9l6 6 6-6',
    help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17v.01',
    here: 'M12 2v4M12 18v4M2 12h4M18 12h4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    graph: 'M5 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM10 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6.8 5.6l10.4 1.2M5.8 6.8l3.4 10.4M17.6 8.6l-6.2 9',
    walk: 'M13 4a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM9 22l2.5-7 2.5 2.5V22M8 11l2-4 3 1 2 3 3 1M10 7l-1.5 5 3 3',
    sort: 'M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4',
    play: 'M7 4l13 8-13 8z',
    pause: 'M8 4v16M16 4v16',
    tap: 'M9 11V5a2 2 0 1 1 4 0v6M13 10a2 2 0 1 1 4 0v2M17 11a2 2 0 1 1 3 1.7V16a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L5 15a1.8 1.8 0 0 1 3-2l1 1.5',
    undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  };
  const filled = new Set(['star', 'play']);
</script>

<svg
  viewBox="0 0 24 24"
  width={size}
  height={size}
  fill={filled.has(name) ? 'currentColor' : 'none'}
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d={paths[name] ?? ''} />
</svg>
