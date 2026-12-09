import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

let rulesText = '';

before(() => {
  rulesText = fs.readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf8');
});

describe('Firestore Security Rules Static Contract Suite', () => {
  it('mantiene default deny global y prohíbe wildcards permisivos', () => {
    assert.match(rulesText, /match \/\{document=\*\*\}[\s\S]*allow read, write: if false;/);
    assert.equal(/allow\s+read,\s*write:\s*if\s+true\s*;/.test(rulesText), false);
    assert.equal(/allow\s+(read|write):\s*if\s+true\s*;/.test(rulesText), false);
  });

  it('restringe marketPrices a solo lectura autenticada y bloquea sentinelCache para clientes', () => {
    assert.match(
      rulesText,
      /match \/marketPrices\/\{assetId\}[\s\S]*allow read: if isSignedIn\(\);[\s\S]*allow write: if false;/
    );
    assert.match(
      rulesText,
      /match \/sentinelCache\/\{cacheKey\}[\s\S]*allow read, write: if false;/
    );
  });

  it('impide enumeración en sharedSpaceInvites y exige membresía en sharedSpaces', () => {
    assert.match(
      rulesText,
      /match \/sharedSpaceInvites\/\{inviteCode\}[\s\S]*allow get: if isSignedIn\(\);[\s\S]*allow list: if false;/
    );
    assert.match(
      rulesText,
      /match \/sharedSpaces\/\{spaceId\}[\s\S]*allow read: if isSpaceMember\(resource\.data\);/
    );
  });

  it('valida transacciones estrictamente y aísla subcolecciones privadas por owner', () => {
    assert.match(rulesText, /function isValidTransaction\(data, userId\)/);
    assert.match(rulesText, /'currency', 'updatedAt', 'notes'/);
    assert.match(rulesText, /allow get, delete: if isOwner\(userId\);[\s\S]*allow list: if false;/);
    assert.match(rulesText, /match \/\{subcollection\}\/\{docId\}/);
    assert.match(rulesText, /request\.resource\.data\.keys\(\)\.size\(\) <= 50/);
  });
});
