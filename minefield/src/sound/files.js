const found = import.meta.glob('../assets/sound/*.mp3', { eager: true, query: '?url', import: 'default' });

export const FILES = Object.entries(found).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -4), url]);
