// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

// Pulls article media out of an 80 Level page's embedded __NEXT_DATA__ JSON.

function originalUrl(url) {
  if (typeof url === 'string') return url;
  return url?.original ?? null;
}

function youtubeId(url) {
  return url.match(/youtube(?:-nocookie)?\.com\/embed\/([\w-]{6,})/)?.[1] ?? url.match(/youtu\.be\/([\w-]{6,})/)?.[1] ?? null;
}

/**
 * Returns full-size images (including GIFs), direct video files and YouTube ids from the article body blocks.
 * Blocks outside the article body (related articles, banners) are ignored.
 * @created Claude (claude-opus-5-5), 2026-12-17
 */
export function extractMedia(html) {
  const media = { images: [], videos: [], youtube: [] };
  const script = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!script) return media;
  let pages;
  try {
    pages = JSON.parse(script[1])?.props?.initialState?.articles?.pages ?? {};
  } catch {
    return media;
  }
  const add = (list, value) => value && !list.includes(value) && list.push(value);
  for (const page of Object.values(pages)) {
    for (const block of page?.content ?? []) {
      const content = block?.content ?? {};
      if (block.type === 'image-widget') add(media.images, originalUrl(content.image?.url));
      if (block.type === 'images') for (const image of content.images ?? []) add(media.images, originalUrl(image?.url));
      if (block.type === 'video' && typeof content.url === 'string') {
        if (/\.(mp4|webm)(\?|$)/i.test(content.url)) add(media.videos, content.url);
        else add(media.youtube, youtubeId(content.url));
      }
    }
  }
  return media;
}
