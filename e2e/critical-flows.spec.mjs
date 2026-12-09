/**
 * Playwright E2E Critical Flows Spec for Clarity + Sentinel.
 * Run with: npx playwright test (requires @playwright/test in runner/CI environment).
 */
import { test, expect } from '@playwright/test';

test.describe('Clarity + Sentinel Critical Production Flows', () => {
  test('redirecciona usuarios anónimos a /login con formulario visible', async ({ page }) => {
    await page.goto('/');
    await page.waitForURL(/\/login/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('aplica headers de seguridad HTTP en respuestas HTML', async ({ request }) => {
    const res = await request.get('/login');
    expect(res.ok()).toBeTruthy();
    const headers = res.headers();
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(headers['content-security-policy']).toContain("default-src 'self'");
  });

  test('rechaza con 401 endpoints BFF y Open Banking sin autenticación', async ({ request }) => {
    for (const endpoint of [
      { path: '/api/copilot', method: 'POST', data: { messages: [{ role: 'user', content: 'hola' }] } },
      { path: '/api/sentinel/feed?category=Noticias', method: 'GET' },
      { path: '/api/bot/webhook', method: 'POST', data: { message: 'gasté 100', userId: 'u1' } },
      { path: '/api/open-banking/statement-import', method: 'POST', data: { mode: 'email_alert', rawText: 'x' } },
    ]) {
      const res =
        endpoint.method === 'POST'
          ? await request.post(endpoint.path, { data: endpoint.data })
          : await request.get(endpoint.path);
      expect(res.status(), `${endpoint.method} ${endpoint.path}`).toBe(401);
    }
  });

  test('expone manifest PWA y Service Worker válidos', async ({ request }) => {
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.ok()).toBeTruthy();
    const manifest = await manifestRes.json();
    expect(manifest.short_name).toBe('Clarity');
    expect(Array.isArray(manifest.shortcuts)).toBeTruthy();

    const swRes = await request.get('/sw.js');
    expect(swRes.ok()).toBeTruthy();
    const swText = await swRes.text();
    expect(swText).toContain('clarity-app-shell-v2');
  });
});
