import https from 'https';
import crypto from 'crypto';
import { httpsAgent } from './dns-resolver.js';

function fetchJson(targetUrl) {
  return new Promise((resolve) => {
    https.get(targetUrl, {
      agent: httpsAgent,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        'Referer': 'https://netmirror.plus/'
      },
      timeout: 3000
    }, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        try { resolve(JSON.parse(d)); } catch { resolve(null); }
      });
    }).on('error', () => resolve(null));
  });
}

function fetchText(targetUrl) {
  return new Promise((resolve) => {
    https.get(targetUrl, {
      agent: httpsAgent,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        'Referer': 'https://netmirror.plus/'
      },
      timeout: 3000
    }, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => resolve({ status: res.statusCode, body: d }));
    }).on('error', () => resolve(null));
  });
}

function isValidPage(page) {
  if (!page || page.status !== 200 || !page.body || page.body.length < 200) return false;
  const b = page.body;
  if (
    b.includes('Server Busy') ||
    b.includes('Time not Found') ||
    b.includes('Not Found. or Come from listed Website.') ||
    b.includes('const qualities = [];') ||
    b.includes('qualities = [];') ||
    b.includes('Server 1 did not send WATCHBOX_READY') ||
    b.includes('Server 2 did not send WATCHBOX_READY')
  ) {
    return false;
  }
  return true;
}

export default async function handler(req, res) {
  try {
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const id = urlObj.searchParams.get('id');
    const se = urlObj.searchParams.get('se') || '1';
    const ep = urlObj.searchParams.get('ep') || '1';
    const type = urlObj.searchParams.get('type') || 'tv';
    const tmdbIdParam = urlObj.searchParams.get('tmdb_id');
    const titleParam = urlObj.searchParams.get('title') || '';
    const langParam = urlObj.searchParams.get('lang') || '';
    const serverPref = urlObj.searchParams.get('server') || '1';
    const extenParam = urlObj.searchParams.get('exten') || '';

    let netIdToUse = String(id || '').replace(/^dub_/, '').trim();
    let item = null;
    const cleanTmdbId = String(tmdbIdParam || '').replace(/^dub_/, '').trim();
    const shouldResolveNetmirror = extenParam === '1' || Boolean(netIdToUse) || (langParam && langParam !== 'default') || !cleanTmdbId;

    // Resolve NetMirror catalog item when extension is active, dubbed language is selected, or TMDB ID is missing
    if (shouldResolveNetmirror) {
      if (netIdToUse && !isNaN(Number(netIdToUse))) {
        let details = await fetchJson(`https://api2.imdb3.shop/api/${type}/${netIdToUse}`);
        if (!details || !details.results || details.results.length === 0) {
          const altType = type === 'tv' ? 'movie' : 'tv';
          const altDetails = await fetchJson(`https://api2.imdb3.shop/api/${altType}/${netIdToUse}`);
          if (altDetails && altDetails.results && altDetails.results.length > 0) {
            details = altDetails;
          }
        }
        if (details && details.results && details.results.length > 0) {
          item = details.results[0];
        }
      }

      // If ID was not passed or details not found, resolve directly from NetMirror catalog using title
      if (!item && titleParam) {
        const cleanTitle = titleParam
          .replace(/\[.*?\]|\(.*?\)/g, '')
          .replace(/\bS\d+(-S\d+)?\b/gi, '')
          .trim();
        const relatedData = await fetchJson(`https://api2.imdb4.shop/api/related/${encodeURIComponent(cleanTitle)}?page=0`);
        if (relatedData && relatedData.results && relatedData.results.length > 0) {
          let matched = null;
          if (langParam && langParam !== 'default') {
            matched = relatedData.results.find(r => r.title && r.title.toLowerCase().includes(langParam.toLowerCase()));
          }
          if (!matched) {
            matched = relatedData.results.find(r => r.title && !r.title.includes('[')) ||
                      relatedData.results.find(r => r.title && r.title.toLowerCase().includes('original')) ||
                      relatedData.results[0];
          }
          if (matched && matched.id) {
            netIdToUse = String(matched.id).replace(/^dub_/, '').trim();
            const targetType = matched.media_type || type;
            let details = await fetchJson(`https://api2.imdb3.shop/api/${targetType}/${matched.id}`);
            if (!details || !details.results || details.results.length === 0) {
              const altType = targetType === 'tv' ? 'movie' : 'tv';
              const altDetails = await fetchJson(`https://api2.imdb3.shop/api/${altType}/${matched.id}`);
              if (altDetails && altDetails.results && altDetails.results.length > 0) {
                details = altDetails;
              }
            }
            if (details && details.results && details.results.length > 0) {
              item = details.results[0];
            }
          }
        }
      }
    }

    const resolvedType = (item && item.media_type) || type;
    const isTvMedia = resolvedType === 'tv';
    const effectiveTmdbId = (item && item.tm_id) || cleanTmdbId || (netIdToUse ? '' : '127529');

    if (serverPref !== '6' && shouldResolveNetmirror) {
      let orderedDomains = ['webvp.watch21.shop', 'bet.watch22.shop', 'dv.watch22.shop', 'limit.watch22.shop'];
      if (serverPref === '2') {
        orderedDomains = ['bet.watch22.shop', 'webvp.watch21.shop', 'dv.watch22.shop', 'limit.watch22.shop'];
      } else if (serverPref === '3') {
        orderedDomains = ['dv.watch22.shop', 'bet.watch22.shop', 'webvp.watch21.shop', 'limit.watch22.shop'];
      } else if (serverPref === '4') {
        orderedDomains = ['limit.watch22.shop', 'bet.watch22.shop', 'webvp.watch21.shop', 'dv.watch22.shop'];
      }

      const timestamp = Math.floor(Date.now() / 1000);
      const secret = process.env.NETMIRROR_SECRET || 'net###@@sss';
      const extenVal = encodeURIComponent(extenParam);

      if (item && item.dp) {
        const signTarget = `${item.tm_id || effectiveTmdbId}:${timestamp}`;
        const sig = crypto.createHmac('sha256', secret).update(signTarget).digest('hex');
        const na = Buffer.from(item.title || 'Video').toString('base64');

        for (const domain of orderedDomains) {
          const watchboxUrl = `https://${domain}/play/watchbox.php?id=${item.id}&se=${se}&ep=${ep}&dp=${encodeURIComponent(item.dp || '')}&na=${encodeURIComponent(na)}&year=${encodeURIComponent(item.release_date || '2023')}&tm_id=${item.tm_id || effectiveTmdbId}&ts=${timestamp}&sig=${sig}&nid=&exten=${extenVal}&tv=${isTvMedia ? '1' : ''}&token=&warp=`;
          const candidate = await fetchText(watchboxUrl);
          if (isValidPage(candidate)) {
            res.statusCode = 302;
            res.setHeader('Location', watchboxUrl);
            return res.end();
          }
        }
      }

      if (effectiveTmdbId) {
        const signTarget = `${effectiveTmdbId}:${timestamp}`;
        const sig = crypto.createHmac('sha256', secret).update(signTarget).digest('hex');

        for (const domain of orderedDomains) {
          const externalUrl = `https://${domain}/play/external.php?tm_id=${effectiveTmdbId}&se=${se}&ep=${ep}&tm_type=${resolvedType}&ts=${timestamp}&sig=${sig}&exten=${extenVal}`;
          const candidate = await fetchText(externalUrl);
          if (isValidPage(candidate)) {
            res.statusCode = 302;
            res.setHeader('Location', externalUrl);
            return res.end();
          }
        }
      }
    }

    // Fast, resilient iframe provider cluster without cross-origin read blocking
    function getIframeSource(pref, tmdb, sNum, epNum, isTv) {
      if (pref === '3') {
        // Server 3 (Exact working cluster, completely untouched)
        return isTv
          ? `https://vidlink.pro/tv/${tmdb}/${sNum}/${epNum}?primaryColor=e50914&autoplay=true&fallback=true`
          : `https://vidlink.pro/movie/${tmdb}?primaryColor=e50914&autoplay=true&fallback=true`;
      } else if (pref === '2') {
        // Server 2 (2Embed High Speed Cluster)
        return isTv
          ? `https://www.2embed.cc/embedtv/${tmdb}&s=${sNum}&e=${epNum}`
          : `https://www.2embed.cc/embed/${tmdb}`;
      } else if (pref === '5') {
        // Server 5 (SmashyStream Cluster)
        return isTv
          ? `https://embed.smashystream.com/playere.php?tmdb=${tmdb}&season=${sNum}&episode=${epNum}`
          : `https://embed.smashystream.com/playere.php?tmdb=${tmdb}`;
      } else if (pref === '4') {
        // Server 4 (VidLink Mirror 4)
        return isTv
          ? `https://vidlink.pro/tv/${tmdb}/${sNum}/${epNum}?primaryColor=e50914&autoplay=true&server=4`
          : `https://vidlink.pro/movie/${tmdb}?primaryColor=e50914&autoplay=true&server=4`;
      } else if (pref === '6') {
        // Server 6 (VidLink Global High Speed)
        return isTv
          ? `https://vidlink.pro/tv/${tmdb}/${sNum}/${epNum}?primaryColor=e50914&autoplay=true&global=true`
          : `https://vidlink.pro/movie/${tmdb}?primaryColor=e50914&autoplay=true&global=true`;
      } else {
        // Server 1 (VidLink Mirror 1)
        return isTv
          ? `https://vidlink.pro/tv/${tmdb}/${sNum}/${epNum}?primaryColor=e50914&autoplay=true`
          : `https://vidlink.pro/movie/${tmdb}?primaryColor=e50914&autoplay=true`;
      }
    }

    const playerIframeUrl = getIframeSource(serverPref, effectiveTmdbId, se, ep, isTvMedia);

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.statusCode = 200;
    return res.end(`
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
        <meta name="referrer" content="no-referrer">
        <title>Stream Player</title>
        <style>
          html, body {
            margin: 0;
            padding: 0;
            width: 100%;
            height: 100%;
            overflow: hidden;
            background: #000;
          }
          iframe {
            width: 100%;
            height: 100%;
            border: 0;
            display: block;
            background: #000;
          }
        </style>
      </head>
      <body>
        <iframe
          src="${playerIframeUrl}"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
          referrerpolicy="no-referrer"
        ></iframe>
      </body>
      </html>
    `);
  } catch (err) {
    console.error('[DubbedPlayer Error]', err);
    res.statusCode = 500;
    return res.end('Stream temporarily unavailable: ' + err.message);
  }
}
