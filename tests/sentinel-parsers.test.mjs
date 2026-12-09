import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const SENTINEL_LIB = path.join(ROOT, 'src', 'lib', 'sentinel');

let tempDir;
let security;
let serverCache;
let vaultParsers;
let rssParsers;
let textUtils;
let articleParsers;
let pastryMatcher;

function compileSentinelTsModules(outDir) {
  const files = [
    'types.ts',
    'textUtils.ts',
    'securityCore.ts',
    'security.ts',
    'serverCache.ts',
    'vaultParsers.ts',
    'rssParsers.ts',
    'articleParsers.ts',
    'pastryMatcher.ts',
  ];
  fs.writeFileSync(path.join(outDir, 'package.json'), JSON.stringify({ type: 'commonjs' }));

  for (const file of files) {
    const srcPath = path.join(SENTINEL_LIB, file);
    const source = fs.readFileSync(srcPath, 'utf8');
    const result = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
        strict: true,
      },
      fileName: srcPath,
    });
    const outPath = path.join(outDir, file.replace(/\.ts$/, '.js'));
    fs.writeFileSync(outPath, result.outputText);
  }
}

before(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clarity-sentinel-test-'));
  compileSentinelTsModules(tempDir);

  security = require(path.join(tempDir, 'security.js'));
  serverCache = require(path.join(tempDir, 'serverCache.js'));
  vaultParsers = require(path.join(tempDir, 'vaultParsers.js'));
  rssParsers = require(path.join(tempDir, 'rssParsers.js'));
  textUtils = require(path.join(tempDir, 'textUtils.js'));
  articleParsers = require(path.join(tempDir, 'articleParsers.js'));
  pastryMatcher = require(path.join(tempDir, 'pastryMatcher.js'));
});

after(() => {
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

describe('Sentinel Security & SSRF Protection', () => {
  it('bloquea direcciones loopback, privadas y metadata cloud', () => {
    assert.equal(security.isPrivateOrReservedIp('127.0.0.1'), true);
    assert.equal(security.isPrivateOrReservedIp('localhost'), true);
    assert.equal(security.isPrivateOrReservedIp('169.254.169.254'), true);
    assert.equal(security.isPrivateOrReservedIp('10.0.0.5'), true);
    assert.equal(security.isPrivateOrReservedIp('192.168.1.10'), true);
    assert.equal(security.isPrivateOrReservedIp('172.16.0.1'), true);
    assert.equal(security.isPrivateOrReservedIp('::1'), true);
    assert.equal(security.isPrivateOrReservedIp('8.8.8.8'), false);
  });

  it('rechaza URLs SSRF, puertos no estándar y dominios fuera de allowlist', () => {
    const loopback = security.validateSentinelProxyUrl('http://127.0.0.1:80/secret');
    assert.equal(loopback.ok, false);
    assert.equal(loopback.status, 403);

    const metadata = security.validateSentinelProxyUrl('http://169.254.169.254/latest/meta-data');
    assert.equal(metadata.ok, false);
    assert.equal(metadata.status, 403);

    const unallowed = security.validateSentinelProxyUrl('https://evil.example.com/feed.xml');
    assert.equal(unallowed.ok, false);
    assert.equal(unallowed.status, 403);

    const badProto = security.validateSentinelProxyUrl('file:///etc/passwd');
    assert.equal(badProto.ok, false);
    assert.equal(badProto.status, 400);

    const badPort = security.validateSentinelProxyUrl('https://www.xataka.com:8443/rss');
    assert.equal(badPort.ok, false);
    assert.equal(badPort.status, 403);
  });

  it('permite dominios y subdominios en la allowlist de Sentinel', () => {
    const direct = security.validateSentinelProxyUrl('https://www.xataka.com/feedburner.xml');
    assert.equal(direct.ok, true);

    const subdomain = security.validateSentinelProxyUrl('https://www.youjizz.com/categories/gay-1.html');
    assert.equal(subdomain.ok, true);

    const removedEporner = security.validateSentinelProxyUrl('https://www.eporner.com/api/v2/video/search/');
    assert.equal(removedEporner.ok, false);
  });
});

describe('Sentinel Text & Duration Helpers', () => {
  it('decodifica entidades HTML y limpia tags XML/HTML', () => {
    assert.equal(textUtils.decodeHtmlEntities('Cafe &amp; Pan &#039;Masa&#039; &quot;OK&quot;'), "Cafe & Pan 'Masa' \"OK\"");
    assert.equal(textUtils.stripHtmlTags('<p>Hola <strong>Mundo</strong> &amp; Sol</p>'), 'Hola Mundo & Sol');
  });

  it('parsea formatos de duración y valida rangos short/medium/long', () => {
    assert.equal(vaultParsers.parseDurationToSeconds('8 min'), 480);
    assert.equal(vaultParsers.parseDurationToSeconds('15:30'), 930);
    assert.equal(vaultParsers.parseDurationToSeconds('1 h 5 min'), 3900);

    assert.equal(vaultParsers.matchesVaultDuration(15, 'short'), false); // <25s preview filtered
    assert.equal(vaultParsers.matchesVaultDuration(300, 'short'), true);
    assert.equal(vaultParsers.matchesVaultDuration(900, 'short'), false);
    assert.equal(vaultParsers.matchesVaultDuration(900, 'medium'), true);
    assert.equal(vaultParsers.matchesVaultDuration(1500, 'medium'), false);
    assert.equal(vaultParsers.matchesVaultDuration(1500, 'long'), true);
  });
});

describe('Sentinel Vault Pure Parsers (Sterile Fixtures)', () => {
  it('parsea HTML de catálogo Tipo A filtrando promos y aplicando rango de duración', () => {
    const fixtureHtml = `
      <div id="video_101" class="thumb-block">
        <a href="/video.abc101/sample_short_clip"><img data-src="https://cdn.example.com/101.jpg" /></a>
        <p class="title"><a href="/video.abc101/sample_short_clip" title="Sample Clip Short">Sample Clip Short</a></p>
        <span class="duration">6 min</span>
      </div>
      <div id="video_102" class="thumb-block">
        <span class="badge">PREMIUM ONLY</span>
        <a href="/video.abc102/promo_clip"><img src="https://cdn.example.com/102.jpg" /></a>
        <p class="title"><a href="/video.abc102/promo_clip" title="Promo VIP Pass">Promo VIP Pass</a></p>
        <span class="duration">12 min</span>
      </div>
      <div id="video_103" class="thumb-block">
        <a href="/video.abc103/sample_long_clip"><img data-src="https://cdn.example.com/103.jpg" /></a>
        <p class="title"><a href="/video.abc103/sample_long_clip" title="Sample Clip Long">Sample Clip Long</a></p>
        <span class="duration">25 min</span>
      </div>
    `;

    const allItems = vaultParsers.parseXVideosHtml(fixtureHtml, { duration: 'all' });
    assert.equal(allItems.length, 2);
    assert.equal(allItems[0].id, 'xv-abc101');
    assert.equal(allItems[0].embed_url, 'https://www.xvideos.com/embedframe/abc101');

    const longOnly = vaultParsers.parseXVideosHtml(fixtureHtml, { duration: 'long' });
    assert.equal(longOnly.length, 1);
    assert.equal(longOnly[0].title, 'Sample Clip Long');
  });

  it('parsea JSON hidratado window.initials de Tipo B ignorando creadores de pago', () => {
    const payload = {
      searchResult: {
        videoThumbProps: [
          {
            videoType: 'video',
            pageURL: 'https://xhamster.com/videos/sample-video-991a',
            title: 'Sample Stream Item A',
            duration: 780,
            thumbURL: 'https://img.example.com/a.jpg',
          },
          {
            videoType: 'video',
            pageURL: 'https://xhamster.com/creators/sample-creator-992b',
            title: 'Subscribe Onlyfans Creator',
            duration: 900,
            thumbURL: 'https://img.example.com/b.jpg',
          },
        ],
      },
    };
    const html = `<html><script>window.initials=${JSON.stringify(payload)};</script></html>`;

    const items = vaultParsers.parseXHamsterHtml(html, { duration: 'medium' });
    assert.equal(items.length, 1);
    assert.equal(items[0].id, 'xh-991a');
    assert.equal(items[0].duration_sec, 780);
  });

  it('parsea respuestas JSON y HTML normalizadas para RedTube, YouJizz y Pornhub', () => {
    const rtItems = vaultParsers.parseRedTubeApiVideos(
      [
        {
          video: {
            video_id: '554433',
            url: 'https://www.redtube.com/554433',
            title: 'Sample Archive Video',
            duration: '14:20',
            views: 1200,
            thumb: 'https://cdn.example.com/rt.jpg',
          },
        },
      ],
      { duration: 'medium' }
    );
    assert.equal(rtItems.length, 1);
    assert.equal(rtItems[0].embed_url, 'https://embed.redtube.com/?id=554433');

    const yjHtml = `
      <div class="video-thumb">
        <a class="frame" href="/videos/sample-hd-clip-987654.html">
          <img src="/images/spacer.gif" data-original="//cdne-pics.youjizz.com/thumb.jpg" />
        </a>
        <div class="video-title">
          <a href="/videos/sample-hd-clip-987654.html" class="agego-content-title">Sample&amp;#&#039;s HD Clip</a>
        </div>
        <span class="time"><i></i> 25:00</span>
        <span class="format-views">120K</span>
      </div>
    `;
    const yjItems = vaultParsers.parseYouJizzHtml(yjHtml, { duration: 'long' });
    assert.equal(yjItems.length, 1);
    assert.equal(yjItems[0].id, 'yj-987654');
    assert.equal(yjItems[0].title, "Sample's HD Clip");
    assert.equal(yjItems[0].duration_sec, 1500);
    assert.equal(yjItems[0].embed_url, 'https://www.youjizz.com/videos/embed/987654');
    assert.equal(yjItems[0].image_url, 'https://cdne-pics.youjizz.com/thumb.jpg');

    const phItems = vaultParsers.parsePornhubApiVideos(
      [
        {
          video_id: 'ph111',
          url: 'https://www.pornhub.com/view_video.php?viewkey=ph111',
          title: 'Sample Free Entry',
          duration: '7:30',
          thumb: 'https://cdn.example.com/ph1.jpg',
          categories: [{ category: 'amateur' }],
        },
        {
          video_id: 'ph222',
          url: 'https://www.pornhub.com/view_video.php?viewkey=ph222',
          title: 'Sample Premium Entry',
          duration: '8:00',
          thumb: 'https://cdn.example.com/ph2.jpg',
          categories: [{ category: 'premium' }],
        },
      ],
      { duration: 'short' }
    );
    assert.equal(phItems.length, 1);
    assert.equal(phItems[0].id, 'ph-ph111');
  });

  it('filtra estrictamente fugas heterosexuales y clickbait en modo Gay en todos los proveedores', () => {
    const rtGay = vaultParsers.parseRedTubeApiVideos(
      [
        {
          video: {
            video_id: '1001',
            url: 'https://www.redtube.com/1001',
            title: 'Amateur straight men double penetrated cute brunette babe',
            duration: '12:00',
            tags: [{ tag_name: 'gay' }],
          },
        },
        {
          video: {
            video_id: '1002',
            url: 'https://www.redtube.com/1002',
            title: 'I seduce my gay friend, his dick gets hard and he fucks my little pussy',
            duration: '11:00',
            tags: [{ tag_name: 'gay' }],
          },
        },
        {
          video: {
            video_id: '1003',
            url: 'https://www.redtube.com/1003',
            title: 'Relaxing deep massage session',
            duration: '15:00',
            tags: [{ tag_name: 'massage' }],
          },
        },
        {
          video: {
            video_id: '1004',
            url: 'https://www.redtube.com/1004',
            title: 'Bareback gay massage with muscle hunk',
            duration: '14:00',
            tags: [{ tag_name: 'gay' }],
          },
        },
      ],
      { isGay: true }
    );
    assert.deepEqual(
      rtGay.map((i) => i.id),
      ['rt-1004']
    );

    const phGay = vaultParsers.parsePornhubApiVideos(
      [
        {
          video_id: 'ph-str',
          url: 'https://www.pornhub.com/view_video.php?viewkey=ph-str',
          title: 'Amateur guys & girls party',
          duration: '12:00',
          segment: 'straight',
          categories: [{ category: 'gay' }],
        },
        {
          video_id: 'ph-bait',
          url: 'https://www.pornhub.com/view_video.php?viewkey=ph-bait',
          title: 'Step mom caught watching gay video',
          duration: '12:00',
          segment: 'gay',
          categories: [{ category: 'gay' }],
        },
        {
          video_id: 'ph-ok',
          url: 'https://www.pornhub.com/view_video.php?viewkey=ph-ok',
          title: 'Latino daddy & twink amateur massage',
          duration: '12:00',
          segment: 'gay',
          categories: [{ category: 'gay' }],
        },
      ],
      { isGay: true }
    );
    assert.deepEqual(
      phGay.map((i) => i.id),
      ['ph-ph-ok']
    );

    assert.equal(
      vaultParsers.isCleanOrientationMatch('Coño_jugoso_de_BBC_amateur', { isGay: true }),
      false
    );
    assert.equal(
      vaultParsers.isCleanOrientationMatch('HE ALMOST FINISHED WITH MY PUSSY', { isGay: true }),
      false
    );
    assert.equal(
      vaultParsers.isCleanOrientationMatch('Latino bareback twink and daddy', {
        isGay: true,
        requireExplicitGaySignal: true,
      }),
      true
    );

    const yjGay = vaultParsers.parseYouJizzHtml(
      `
      <div class="video-thumb">
        <a href="/videos/stepmom-caught-boy-111111.html"></a>
        <div class="video-title"><a class="agego-content-title">Stepmom caught gay buddy</a></div>
        <span class="time"><i></i> 10:00</span>
      </div>
      <div class="video-thumb">
        <a href="/videos/thai-oil-massage-222222.html"></a>
        <div class="video-title"><a class="agego-content-title">Oil massage room</a></div>
        <span class="time"><i></i> 10:00</span>
      </div>
      <div class="video-thumb">
        <a href="/videos/gay-twink-oil-massage-333333.html"></a>
        <div class="video-title"><a class="agego-content-title">Gay Twink Oil Massage</a></div>
        <span class="time"><i></i> 10:00</span>
      </div>
      `,
      { isGay: true, requireExplicitGaySignal: true }
    );
    assert.deepEqual(
      yjGay.map((i) => i.id),
      ['yj-333333']
    );
  });
});

describe('Sentinel RSS/Atom Parser & Server Cache', () => {
  it('extrae entradas RSS 2.0 y Atom sin DOM del navegador', () => {
    const sampleRss = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0" xmlns:pepper="https://example.com/ns">
        <channel>
          <item>
            <guid>art-1</guid>
            <title><![CDATA[Nueva arquitectura <b>Web</b> &amp; Cloud]]></title>
            <link>https://www.xataka.com/cloud/art-1</link>
            <description><![CDATA[<p>Resumen de prueba con imagen.</p><img src="https://cdn.example.com/news1.jpg" />]]></description>
            <pubDate>Thu, 12 Nov 2026 10:00:00 GMT</pubDate>
            <comments>42</comments>
            <pepper:merchant price="199€" name="TiendaTest" />
          </item>
          <entry>
            <id>atom-2</id>
            <title>Atom Tech Briefing</title>
            <link href="https://techcrunch.com/briefing-2" />
            <summary>Summary text</summary>
            <enclosure url="https://cdn.example.com/atom2.png" />
          </entry>
        </channel>
      </rss>`;

    const entries = rssParsers.parseRssOrAtomXml(sampleRss, 10);
    assert.equal(entries.length, 2);
    assert.equal(entries[0].title, 'Nueva arquitectura Web & Cloud');
    assert.equal(entries[0].imageUrl, 'https://cdn.example.com/news1.jpg');
    assert.equal(entries[0].commentsCount, 42);
    assert.equal(entries[0].merchantPrice, '199€');
    assert.equal(entries[0].merchantName, 'TiendaTest');

    assert.equal(entries[1].title, 'Atom Tech Briefing');
    assert.equal(entries[1].link, 'https://techcrunch.com/briefing-2');
    assert.equal(entries[1].imageUrl, 'https://cdn.example.com/atom2.png');
  });

  it('cachea respuestas no vacías y respeta shouldCache & forceRefresh', async () => {
    serverCache.clearSentinelServerCache();
    let calls = 0;

    const r1 = await serverCache.getOrSetServerCache(
      'k1',
      60_000,
      async () => {
        calls++;
        return { items: [1, 2] };
      },
      { shouldCache: (v) => v.items.length > 0 }
    );
    assert.equal(r1.cached, false);
    assert.equal(calls, 1);

    const r2 = await serverCache.getOrSetServerCache('k1', 60_000, async () => {
      calls++;
      return { items: [99] };
    });
    assert.equal(r2.cached, true);
    assert.deepEqual(r2.value, { items: [1, 2] });
    assert.equal(calls, 1);

    // Force refresh bypasses cache
    const r3 = await serverCache.getOrSetServerCache(
      'k1',
      60_000,
      async () => {
        calls++;
        return { items: [3, 4] };
      },
      { forceRefresh: true }
    );
    assert.equal(r3.cached, false);
    assert.deepEqual(r3.value, { items: [3, 4] });
    assert.equal(calls, 2);

    // Empty result with shouldCache false should not be cached
    await serverCache.getOrSetServerCache(
      'empty-key',
      60_000,
      async () => ({ items: [] }),
      { shouldCache: (v) => v.items.length > 0 }
    );
    const rEmpty2 = await serverCache.getOrSetServerCache(
      'empty-key',
      60_000,
      async () => ({ items: ['filled'] }),
      { shouldCache: (v) => v.items.length > 0 }
    );
    assert.equal(rEmpty2.cached, false);
    assert.deepEqual(rEmpty2.value, { items: ['filled'] });
  });
});

describe('Sentinel Smart Reader JSON-LD & Fragment Parsers', () => {
  it('extrae recetas Schema.org con HowToSection, HowToStep, ISO PT y entidades', () => {
    const html = `
      <html><head>
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@graph": [
              { "@type": "WebSite", "name": "Pastelería Demo" },
              {
                "@type": ["Recipe"],
                "name": "Tiramis&uacute; Cl&aacute;sico",
                "image": [{ "@type": "ImageObject", "url": "https://cdn.example.com/tiramisu.jpg" }],
                "totalTime": "PT1H15M",
                "recipeYield": ["8 porciones"],
                "recipeIngredient": [
                  "500 g de queso mascarpone",
                  "4 huevos frescos",
                  "120 g de az&uacute;car"
                ],
                "recipeInstructions": [
                  {
                    "@type": "HowToSection",
                    "name": "Crema",
                    "itemListElement": [
                      { "@type": "HowToStep", "text": "Batir las yemas con el az&uacute;car hasta blanquear." },
                      { "@type": "HowToStep", "text": "Incorporar el queso mascarpone con movimientos envolventes." }
                    ]
                  },
                  { "@type": "HowToStep", "text": "Remojar las vainillas en caf&eacute; fr&iacute;o y armar capas." }
                ]
              }
            ]
          }
        </script>
      </head><body></body></html>
    `;

    const res = articleParsers.extractJsonLdFromHtml(html);
    assert.equal(res.type, 'recipe');
    assert.equal(res.title, 'Tiramisú Clásico');
    assert.equal(res.image, 'https://cdn.example.com/tiramisu.jpg');
    assert.equal(res.time, '1 h 15 min');
    assert.equal(res.servings, '8 porciones');
    assert.equal(res.baseServings, 8);
    assert.deepEqual(res.ingredients, [
      '500 g de queso mascarpone',
      '4 huevos frescos',
      '120 g de azúcar',
    ]);
    assert.equal(res.steps.length, 3);
    assert.equal(res.steps[0], 'Crema: Batir las yemas con el azúcar hasta blanquear.');
    assert.equal(res.steps[2], 'Remojar las vainillas en café frío y armar capas.');
  });

  it('extrae noticias NewsArticle desde @graph divididas en párrafos legibles', () => {
    const html = `
      <html><head>
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@graph": [
              { "@type": "BreadcrumbList", "itemListElement": [] },
              {
                "@type": "ReportageNewsArticle",
                "headline": "Avances en energ&iacute;a solar comunitaria",
                "image": "https://cdn.example.com/solar.jpg",
                "articleBody": "El proyecto piloto inaugurado esta semana logra abastecer a m&aacute;s de tres mil hogares locales con almacenamiento en bater&iacute;as.\\nAceptar cookies\\nLos t&eacute;cnicos destacaron una reducci&oacute;n del 35% en los picos de demanda nocturna durante todo el trimestre."
              }
            ]
          }
        </script>
      </head><body></body></html>
    `;

    const res = articleParsers.extractJsonLdFromHtml(html);
    assert.equal(res.type, 'article');
    assert.equal(res.title, 'Avances en energía solar comunitaria');
    assert.equal(res.image, 'https://cdn.example.com/solar.jpg');
    assert.equal(res.steps.length, 2);
    assert.ok(res.steps[0].includes('tres mil hogares locales'));
    assert.ok(res.steps[1].includes('reducción del 35%'));
  });

  it('extrae párrafos limpios de content:encoded descartando ruido HTML y cookies', () => {
    const fragment = `
      <script>alert("noise")</script>
      <nav><a>Inicio</a></nav>
      <p>Primera cr&oacute;nica detallada sobre el impacto del nuevo reglamento europeo en plataformas digitales.</p>
      <p>Aceptar cookies y privacidad</p>
      <p>Lee tambi&eacute;n: otra nota relacionada</p>
      <p>Adem&aacute;s, los desarrolladores deber&aacute;n documentar los mecanismos de transparencia antes de fin de a&ntilde;o.</p>
    `;

    const paragraphs = articleParsers.extractParagraphsFromHtmlFragment(fragment, 10, 25);
    assert.equal(paragraphs.length, 2);
    assert.equal(
      paragraphs[0],
      'Primera crónica detallada sobre el impacto del nuevo reglamento europeo en plataformas digitales.'
    );
    assert.equal(
      paragraphs[1],
      'Además, los desarrolladores deberán documentar los mecanismos de transparencia antes de fin de año.'
    );
  });
});

describe('Sentinel Pastry Search Ranking & Ingredient Matcher', () => {
  it('limpia puntuación en búsquedas por ingredientes y excluye recetas no relacionadas', () => {
    assert.equal(
      pastryMatcher.buildPastrySearchQueryString('manzanas, harina, canela', 'ingredients'),
      'manzanas harina canela'
    );

    const mockItems = [
      {
        id: 'unrelated-1',
        title: 'Sobada riojana tradicional',
        description: 'Un bizcocho de mantequilla típico.',
        url: 'https://www.directoalpaladar.com/receta-1',
        image_url: 'https://cdn.example.com/real.jpg',
        category: 'Laboratorio (Pastelería)',
        source_name: 'Directo al Paladar',
        tags: ['Pastelería', 'alfajores'],
        comments_count: 25,
        rating: '4.9',
        created_at: '2026-11-12T10:00:00Z',
      },
      {
        id: 'match-1',
        title: 'Alfajores de maicena argentinos rellenos',
        description: 'Receta clásica con dulce de leche.',
        url: 'https://www.pequerecetas.com/alfajores',
        image_url: 'https://cdn.example.com/alfajor.jpg',
        category: 'Laboratorio (Pastelería)',
        source_name: 'PequeRecetas',
        tags: ['Pastelería', 'alfajores'],
        comments_count: 10,
        rating: '4.8',
        created_at: '2026-11-12T10:00:00Z',
      },
    ];

    const results = pastryMatcher.rankAndFilterPastryRecipes(mockItems, {
      searchTerm: 'alfajores',
      mode: 'name',
    });
    assert.equal(results.length, 1);
    assert.equal(results[0].id, 'match-1');
  });

  it('ranquea recetas por cantidad de ingredientes coincidentes en plural/singular y descarta salado', () => {
    const mockItems = [
      {
        id: 'savory-noise',
        title: 'Menús de Navidad caseros',
        description: 'Incluye solomillo, canela y manzana asada para carne.',
        url: 'https://www.pequerecetas.com/navidad',
        image_url: 'https://cdn.example.com/navidad.jpg',
        category: 'Laboratorio (Pastelería)',
        source_name: 'PequeRecetas',
        tags: ['Pastelería'],
        comments_count: 30,
        rating: '4.9',
        created_at: '2026-11-12T10:00:00Z',
      },
      {
        id: 'partial-match',
        title: 'Bizcocho de yogur con canela',
        description: 'Esponjoso con harina de trigo.',
        url: 'https://www.pequerecetas.com/bizcocho',
        image_url: 'https://cdn.example.com/biz.jpg',
        category: 'Laboratorio (Pastelería)',
        source_name: 'PequeRecetas',
        tags: ['Pastelería'],
        comments_count: 15,
        rating: '4.8',
        created_at: '2026-11-12T10:00:00Z',
      },
      {
        id: 'full-match',
        title: 'Tarta tibia de manzana casera',
        description: 'Preparada con harina, mantequilla y un toque aromático.',
        content_paragraphs: ['Espolvorear canela molida sobre las láminas de manzana antes de hornear.'],
        url: 'https://www.paulinacocina.net/tarta-manzana',
        image_url: 'https://cdn.example.com/tarta.jpg',
        category: 'Laboratorio (Pastelería)',
        source_name: 'Paulina Cocina',
        tags: ['Pastelería'],
        comments_count: 12,
        rating: '4.9',
        created_at: '2026-11-12T10:00:00Z',
      },
    ];

    const ranked = pastryMatcher.rankAndFilterPastryRecipes(mockItems, {
      searchTerm: 'manzanas, harina, canela',
      mode: 'ingredients',
    });

    assert.equal(ranked[0].id, 'full-match');
    assert.ok(ranked[0].badge?.includes('3/3 ingr.'));
    assert.equal(ranked[1].id, 'partial-match');
    assert.ok(ranked[1].badge?.includes('2/3 ingr.'));
    assert.equal(ranked.some((r) => r.id === 'savory-noise'), false);
  });
});
