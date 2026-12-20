import { test, describe, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { checkServerRunning, printServerNotRunningMessage, startVibiumWithTimeout, VibiumBrowser, VibiumPage } from '../helpers';

/**
 * A tour of what's new in Vibium 26.x, run against this app.
 * Each test shows one feature the 0.1.x tests could not use.
 */
describe('Latest Vibium features (Vibium 26.x)', () => {
  const baseURL = 'http://localhost:3000';
  const uploadsDir = path.join(__dirname, '../../uploads');
  const resultsDir = path.join(__dirname, '../../test-results/vibium');
  let bro: VibiumBrowser;
  let vibe: VibiumPage;

  before(async () => {
    if (!(await checkServerRunning())) {
      printServerNotRunningMessage();
      throw new Error('Server is not running. Please start it with: npm start');
    }
    fs.mkdirSync(resultsDir, { recursive: true });
    ({ bro, vibe } = await startVibiumWithTimeout({ timeoutMs: 60000 }));
  });

  after(async () => {
    if (bro) await bro.stop();
  });

  test('semantic locators find elements by role and accessible name', async () => {
    await vibe.go(`${baseURL}/pictures`);

    // No CSS needed: find elements the way a person reads them
    const heading = await vibe.find({ role: 'heading', name: 'Upload Pictures' });
    assert.strictEqual(await heading.role(), 'heading');

    const uploadButton = await vibe.find({ role: 'button', name: 'Upload Picture' });
    assert(await uploadButton.isVisible(), 'Upload button should be visible');
    assert(await uploadButton.isEnabled(), 'Upload button should be enabled');

    const homeLink = await vibe.find({ role: 'link', name: 'Home' });
    assert.strictEqual(await homeLink.attr('href'), '/');
  });

  test('findAll returns a snapshot of every nav link in one call', async () => {
    await vibe.go(baseURL);

    const links = await vibe.findAll({ css: 'nav a' });
    const labels = links.map((link) => link.info.text.trim());
    assert(labels.includes('Home'), `Nav should include Home, got: ${labels.join(', ')}`);
    assert(labels.includes('Pictures'), `Nav should include Pictures, got: ${labels.join(', ')}`);
  });

  test('setFiles uploads a real image and it appears in the gallery', async () => {
    // The 0.1.x suite could only check that the form existed. Now we can upload.
    const imagePath = path.join(resultsDir, 'vibium-upload.png');
    const onePixelPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    fs.writeFileSync(imagePath, Buffer.from(onePixelPng, 'base64'));
    const before = new Set(fs.existsSync(uploadsDir) ? fs.readdirSync(uploadsDir) : []);

    try {
      await vibe.go(`${baseURL}/pictures`);
      const galleryBefore = await vibe.findAll({ css: '.gallery img' }, { timeout: 0 });

      await vibe.find({ css: 'input[type="file"]' }).then((input) => input.setFiles([imagePath]));
      await vibe.find({ role: 'button', name: 'Upload Picture' }).click();

      // The server redirects back to /pictures with the new image in the gallery.
      // Right after the click the old page is still showing, so wait for the count to go up.
      let galleryAfter = galleryBefore;
      for (let waited = 0; waited < 10000 && galleryAfter.length <= galleryBefore.length; waited += 250) {
        await vibe.wait(250);
        galleryAfter = await vibe.findAll({ css: '.gallery img' }, { timeout: 0 });
      }
      assert.strictEqual(galleryAfter.length, galleryBefore.length + 1, 'Gallery should have one more image');
      const srcs = await Promise.all(galleryAfter.map((img) => img.attr('src')));
      const savedFile = fs.readdirSync(uploadsDir).find((file) => !before.has(file));
      assert(savedFile, 'The server should have saved the uploaded file');
      assert(srcs.includes(`/uploads/${savedFile}`), `Gallery should show /uploads/${savedFile}, got: ${srcs.join(', ')}`);
    } finally {
      // Tidy up: remove the test image and whatever the server saved
      fs.rmSync(imagePath, { force: true });
      if (fs.existsSync(uploadsDir)) {
        for (const file of fs.readdirSync(uploadsDir)) {
          if (!before.has(file)) fs.rmSync(path.join(uploadsDir, file), { force: true });
        }
      }
    }
  });

  test('route() mocks the network: show a fake failing health check', async () => {
    // Intercept /health and pretend the server is down, without touching the server
    await vibe.route('**/health', (route) => {
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'down', reason: 'mocked by Vibium' }),
      });
    });

    try {
      await vibe.go(`${baseURL}/health`);
      const body = await vibe.find({ css: 'body' }).then((el) => el.text());
      assert(body.includes('mocked by Vibium'), `Expected the mocked body, got: ${body}`);
    } finally {
      await vibe.unroute('**/health');
    }

    // With the route removed, the real endpoint answers again
    await vibe.go(`${baseURL}/health`);
    const realBody = await vibe.find({ css: 'body' }).then((el) => el.text());
    assert(realBody.includes('"status":"ok"'), `Expected the real health check, got: ${realBody}`);
  });

  test('onResponse lets a test assert on real network traffic', async () => {
    const statuses: Record<string, number> = {};
    vibe.onResponse((response) => {
      statuses[new URL(response.url()).pathname] = response.status();
    });

    try {
      await vibe.go(`${baseURL}/pictures`);
      await vibe.wait(500);
      // 304 means the browser reused its cached copy of the page, which is also a successful load
      assert(
        [200, 304].includes(statuses['/pictures']),
        `The pictures page should load with HTTP 200 or 304 (cached), got: ${statuses['/pictures']}`
      );
    } finally {
      vibe.removeAllListeners('response');
    }
  });

  test('console and page errors are collected, and the home page has none', async () => {
    vibe.onConsole('collect');
    vibe.onError('collect');

    await vibe.go(baseURL);
    await vibe.find({ role: 'heading', name: 'Welcome to AI SDLC MCP' });

    const errors = vibe.errors();
    const consoleErrors = vibe.consoleMessages().filter((m) => m.type === 'error');
    assert.deepStrictEqual(errors, [], `Uncaught page errors: ${JSON.stringify(errors)}`);
    assert.deepStrictEqual(consoleErrors, [], `Console errors: ${JSON.stringify(consoleErrors)}`);
  });

  test('full-page screenshot and PDF are saved as test artifacts', async () => {
    await vibe.go(`${baseURL}/pictures`);

    const screenshot = await vibe.screenshot({ fullPage: true });
    const pdf = await vibe.pdf();
    fs.writeFileSync(path.join(resultsDir, 'pictures-full-page.png'), screenshot);
    fs.writeFileSync(path.join(resultsDir, 'pictures.pdf'), pdf);

    assert(screenshot.subarray(1, 4).toString() === 'PNG', 'Screenshot should be a PNG');
    assert(pdf.subarray(0, 4).toString() === '%PDF', 'Export should be a PDF');
  });

  // AI features need a model. Set VIBIUM_AI_PROVIDER (and that provider's API key)
  // or run `npx vibium setup` to try them; otherwise these tests are skipped.
  const aiConfigured = Boolean(process.env.VIBIUM_AI_PROVIDER);

  test('find() with plain English locates an element (AI)', { skip: !aiConfigured && 'AI not configured' }, async () => {
    await vibe.go(`${baseURL}/pictures`);
    const button = await vibe.find('the button that uploads a picture');
    assert((await button.text()).includes('Upload Picture'));
  });

  test('check() verifies a claim about the page with a model (AI)', { skip: !aiConfigured && 'AI not configured' }, async () => {
    await vibe.go(`${baseURL}/pictures`);
    const result = await vibe.check('The page has a form for uploading an image file');
    assert.strictEqual(result.status, 'passed', result.summary);
  });
});
