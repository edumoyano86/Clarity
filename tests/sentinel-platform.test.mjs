import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createSign, generateKeyPairSync } from 'node:crypto';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const SENTINEL_LIB = path.join(ROOT, 'src', 'lib', 'sentinel');

let tempDir;
let tokenAuth;
let recommendationEngine;
let urlImportHelper;

function compileModules(outDir) {
  const files = [
    'types.ts',
    'securityCore.ts',
    'tokenAuth.ts',
    'recommendationEngine.ts',
    'urlImportHelper.ts',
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
    fs.writeFileSync(path.join(outDir, file.replace(/\.ts$/, '.js')), result.outputText);
  }
}

function encodeBase64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function signTestJwt(header, payload, privateKeyPem) {
  const headerSeg = encodeBase64Url(JSON.stringify(header));
  const payloadSeg = encodeBase64Url(JSON.stringify(payload));
  const signer = createSign('RSA-SHA256');
  signer.update(`${headerSeg}.${payloadSeg}`);
  signer.end();
  const sig = signer.sign(privateKeyPem);
  return `${headerSeg}.${payloadSeg}.${encodeBase64Url(sig)}`;
}

before(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clarity-platform-test-'));
  compileModules(tempDir);

  tokenAuth = require(path.join(tempDir, 'tokenAuth.js'));
  recommendationEngine = require(path.join(tempDir, 'recommendationEngine.js'));
  urlImportHelper = require(path.join(tempDir, 'urlImportHelper.js'));
});

after(() => {
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

describe('Firebase RS256 Token Verifier & Rate Limiter', () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const projectId = 'clarity-d5e76';
  const kid = 'test-key-1';
  const nowSec = 1_800_000_000;

  it('verifies a valid Firebase RS256 ID token', async () => {
    const jwt = signTestJwt(
      { alg: 'RS256', kid },
      {
        aud: projectId,
        iss: `https://securetoken.google.com/${projectId}`,
        sub: 'user_abc_123',
        email: 'user@example.com',
        iat: nowSec - 60,
        exp: nowSec + 3600,
        auth_time: nowSec - 120,
      },
      privateKey
    );

    const verified = await tokenAuth.verifyFirebaseIdToken(jwt, {
      projectId,
      nowSec,
      certsByKid: { [kid]: publicKey },
    });

    assert.equal(verified.uid, 'user_abc_123');
    assert.equal(verified.email, 'user@example.com');
  });

  it('rejects tampered payloads, wrong audience, wrong alg, and expired tokens', async () => {
    const validJwt = signTestJwt(
      { alg: 'RS256', kid },
      {
        aud: projectId,
        iss: `https://securetoken.google.com/${projectId}`,
        sub: 'user_abc_123',
        iat: nowSec - 60,
        exp: nowSec + 3600,
      },
      privateKey
    );

    // Tamper payload
    const [h, , s] = validJwt.split('.');
    const tampered = `${h}.${encodeBase64Url(
      JSON.stringify({
        aud: projectId,
        iss: `https://securetoken.google.com/${projectId}`,
        sub: 'attacker_uid',
        iat: nowSec - 60,
        exp: nowSec + 3600,
      })
    )}.${s}`;

    await assert.rejects(
      () =>
        tokenAuth.verifyFirebaseIdToken(tampered, {
          projectId,
          nowSec,
          certsByKid: { [kid]: publicKey },
        }),
      /Firma criptográfica/i
    );

    // Expired token
    const expiredJwt = signTestJwt(
      { alg: 'RS256', kid },
      {
        aud: projectId,
        iss: `https://securetoken.google.com/${projectId}`,
        sub: 'user_abc_123',
        iat: nowSec - 4000,
        exp: nowSec - 120,
      },
      privateKey
    );
    await assert.rejects(
      () =>
        tokenAuth.verifyFirebaseIdToken(expiredJwt, {
          projectId,
          nowSec,
          certsByKid: { [kid]: publicKey },
        }),
      /expirado/i
    );

    // Wrong audience
    const wrongAudJwt = signTestJwt(
      { alg: 'RS256', kid },
      {
        aud: 'other-firebase-project',
        iss: `https://securetoken.google.com/${projectId}`,
        sub: 'user_abc_123',
        iat: nowSec - 60,
        exp: nowSec + 3600,
      },
      privateKey
    );
    await assert.rejects(
      () =>
        tokenAuth.verifyFirebaseIdToken(wrongAudJwt, {
          projectId,
          nowSec,
          certsByKid: { [kid]: publicKey },
        }),
      /otro proyecto/i
    );

    // Reject non-RS256 alg
    const algNoneJwt = signTestJwt(
      { alg: 'none', kid },
      {
        aud: projectId,
        iss: `https://securetoken.google.com/${projectId}`,
        sub: 'user_abc_123',
        iat: nowSec - 60,
        exp: nowSec + 3600,
      },
      privateKey
    );
    await assert.rejects(
      () =>
        tokenAuth.verifyFirebaseIdToken(algNoneJwt, {
          projectId,
          nowSec,
          certsByKid: { [kid]: publicKey },
        }),
      /Algoritmo/i
    );
  });

  it('enforces per-bucket rate limits and constant-time webhook secrets', () => {
    tokenAuth.clearRateLimitsForTests();
    const baseNow = 1_800_000_000_000;

    const r1 = tokenAuth.checkRateLimit('vault:u1', { maxRequests: 2, windowMs: 10000, nowMs: baseNow });
    const r2 = tokenAuth.checkRateLimit('vault:u1', { maxRequests: 2, windowMs: 10000, nowMs: baseNow + 100 });
    const r3 = tokenAuth.checkRateLimit('vault:u1', { maxRequests: 2, windowMs: 10000, nowMs: baseNow + 200 });
    const rReset = tokenAuth.checkRateLimit('vault:u1', {
      maxRequests: 2,
      windowMs: 10000,
      nowMs: baseNow + 11000,
    });

    assert.equal(r1.allowed, true);
    assert.equal(r2.allowed, true);
    assert.equal(r3.allowed, false);
    assert.equal(r3.retryAfterSec >= 9, true);
    assert.equal(rReset.allowed, true);

    assert.equal(tokenAuth.verifyWebhookSecret('my-secret-123', 'my-secret-123'), true);
    assert.equal(tokenAuth.verifyWebhookSecret('wrong-secret', 'my-secret-123'), false);
    assert.equal(tokenAuth.verifyWebhookSecret(null, 'my-secret-123'), false);
    assert.equal(tokenAuth.verifyWebhookSecret('any', undefined), false);
  });
});

describe('Sentinel Personalization Engine (Para Ti)', () => {
  it('learns taste signals per category without leaking Vault keywords into Pastry/News', () => {
    const saved = [
      {
        id: 'v1',
        title: 'Rubias fitness entrenando en casa 25 min',
        url: 'https://www.youjizz.com/videos/fitness-workout-12345.html',
        image_url: '',
        category: 'Bóveda Oscura',
        source_name: 'YouJizz',
        tags: ['Fitness', 'Brunette'],
        duration_sec: 1500,
        created_at: new Date().toISOString(),
      },
      {
        id: 'p1',
        title: 'Tarta de pistacho y frambuesa sin gluten',
        url: 'https://www.directoalpaladar.com/postres/pistacho',
        image_url: '',
        category: 'Laboratorio (Pastelería)',
        source_name: 'Directo al Paladar',
        tags: ['Pistacho', 'Sin gluten'],
        created_at: new Date().toISOString(),
      },
    ];

    const followed = [
      {
        id: 'pastry:paulinas',
        name: 'Paulina Cocina',
        category: 'Laboratorio (Pastelería)',
        queryTerm: 'Paulina Cocina',
        created_at: new Date().toISOString(),
      },
    ];

    const profile = recommendationEngine.buildUserTasteProfile(saved, followed);
    const vaultTerms = recommendationEngine.selectAffinityDiscoveryTerms(profile, 'Bóveda Oscura', 3);
    const vaultGayTerms = recommendationEngine.selectAffinityDiscoveryTerms(
      profile,
      'Bóveda Oscura',
      3,
      'Gay'
    );
    const pastryTerms = recommendationEngine.selectAffinityDiscoveryTerms(profile, 'Laboratorio (Pastelería)', 3);

    assert.ok(vaultTerms.includes('fitness') || vaultTerms.includes('rubias'));
    assert.equal(vaultGayTerms.includes('rubias'), false);
    assert.equal(vaultGayTerms.includes('brunette'), false);
    assert.equal(vaultGayTerms.includes('youjizz'), false);
    assert.equal(vaultTerms.includes('pistacho'), false);
    assert.equal(pastryTerms.includes('fitness'), false);

    const feed = [
      {
        id: 'r1',
        title: 'Sopa de calabaza clásica',
        url: 'https://example.com/1',
        image_url: '',
        category: 'Laboratorio (Pastelería)',
        source_name: 'Blog X',
        tags: ['Salado'],
        created_at: new Date().toISOString(),
      },
      {
        id: 'r2',
        title: 'Budín de pistacho fácil',
        url: 'https://example.com/2',
        image_url: '',
        category: 'Laboratorio (Pastelería)',
        source_name: 'Paulina Cocina',
        tags: ['Pistacho'],
        created_at: new Date().toISOString(),
      },
    ];

    const ranked = recommendationEngine.scoreFeedItemsByTaste(
      feed,
      profile,
      'Laboratorio (Pastelería)'
    );
    assert.equal(ranked[0].id, 'r2');
    assert.ok((ranked[0]._affinityScore || 0) >= 34);
    assert.ok(ranked[0]._affinityReasons?.some((r) => r.includes('Paulina Cocina')));
  });
});

describe('Sentinel URL Importer Helper', () => {
  it('blocks unsafe protocols/local URLs and resolves embed URLs on allowed video hosts', () => {
    const badProto = urlImportHelper.parseImportUrlCandidate('javascript:alert(1)');
    assert.equal(badProto.ok, false);

    const localUrl = urlImportHelper.parseImportUrlCandidate('http://127.0.0.1:8080/secret');
    assert.equal(localUrl.ok, false);

    const ph = urlImportHelper.parseImportUrlCandidate(
      'https://es.pornhub.com/view_video.php?viewkey=ph654321abc'
    );
    assert.equal(ph.ok, true);
    assert.equal(ph.suggestedCategory, 'Bóveda Oscura');
    assert.equal(ph.embedUrl, 'https://www.pornhub.com/embed/ph654321abc');

    const yj = urlImportHelper.parseImportUrlCandidate(
      'https://www.youjizz.com/videos/sample-video-998877.html'
    );
    assert.equal(yj.ok, true);
    assert.equal(yj.suggestedCategory, 'Bóveda Oscura');
    assert.equal(yj.embedUrl, 'https://www.youjizz.com/videos/embed/998877');

    const recipe = urlImportHelper.parseImportUrlCandidate(
      'https://www.paulinacocina.net/chocotorta-original/12345'
    );
    assert.equal(recipe.ok, true);
    assert.equal(recipe.suggestedCategory, 'Laboratorio (Pastelería)');
    assert.equal(recipe.canProxyExtract, true);
  });
});
