// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

// Feeds added on the first run, based on the user's Feeder export.

export const SEED_FEEDS = [
  { title: 'IGN PC', url: 'https://fetchrss.com/feed/1w4GygFueDII1w4H3M4CWC6U.rss', siteUrl: 'https://www.ign.com/pc' },
  { title: 'Game Developer', url: 'https://www.gamedeveloper.com/rss.xml', siteUrl: 'https://www.gamedeveloper.com' },
  // VGC and Reddit refuse requests from Cloudflare, so VGC comes through Google News and Reddit is left out.
  { title: 'VGC News', url: 'https://news.google.com/rss/search?q=site:videogameschronicle.com&hl=en-US&gl=US&ceid=US:en', siteUrl: 'https://www.videogameschronicle.com' },
  { title: 'GDC', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UC0JB7TSe49lg56u6qH8y_MQ', siteUrl: 'https://www.youtube.com/channel/UC0JB7TSe49lg56u6qH8y_MQ' },
  { title: 'itch.io posts', url: 'https://fetchrss.com/feed/1w4GygFueDII1w51MB68hApX.rss', siteUrl: 'https://itch.io/featured-games-feed?filter=posts' },
  { title: 'Catlike Coding', url: 'https://catlikecoding.com/unity/tutorials/feed.atom', siteUrl: 'https://catlikecoding.com/unity/tutorials/' },
  { title: '80 Level', url: 'https://80.lv/feed', siteUrl: 'https://80.lv/' },
];
