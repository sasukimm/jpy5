import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile, readdir } from 'node:fs/promises';
import { createInterface } from 'node:readline';

const recording = 'assets/audio/reading/' + (await readdir('assets/audio/reading')).find(file => file.endsWith('.mp3'));
const fixtures = await Promise.all([
  ['index.html', 'text/html'],
  ['chapter-15-reading.html', 'text/html'],
  ['manifest.webmanifest', 'application/manifest+json'],
  ['assets/app-icon.png', 'image/png'],
  ['sw.js', 'text/javascript'],
  [recording, 'audio/mpeg']
].map(async ([path, type]) => ({ path, type, bytes: await readFile(path) })));

async function verify(mounted) {
  const env = { ...process.env, PORT: '0' };
  if (mounted) env.JPY5_PREVIEW_SCOPE = '1';
  else delete env.JPY5_PREVIEW_SCOPE;
  const child = spawn(process.execPath, ['scripts/serve-public.mjs'], {
    env, stdio:['ignore','pipe','inherit'], windowsHide:true
  });
  const stopped = once(child,'exit');
  const lines = createInterface({input:child.stdout});
  try {
    let loggedUrl;
    for await (const line of lines) {
      loggedUrl = line.match(/^Public-only preview: (http:\/\/127\.0\.0\.1:\d+(?:\/jpy5\/)?)$/)?.[1];
      if (loggedUrl) break;
    }
    assert(loggedUrl, 'The preview announces its loopback URL');
    assert.equal(loggedUrl.endsWith('/jpy5/'), mounted, 'The printed URL reflects the preview mode');
    const origin = new URL(loggedUrl).origin;
    const prefix = mounted ? '/jpy5/' : '/';
    const fetchPath = (path, options) => fetch(origin + path, {redirect:'manual', ...options});

    const landing = await fetchPath(prefix + '?preview=1');
    assert.equal(landing.status, 200);
    assert.deepEqual(Buffer.from(await landing.arrayBuffer()), fixtures[0].bytes);
    for (const { path, type, bytes } of fixtures) {
      const result = await fetchPath(prefix + path);
      assert.equal(result.status, 200, path);
      assert.equal(result.headers.get('content-type'), type, path);
      assert.deepEqual(Buffer.from(await result.arrayBuffer()), bytes, path);
    }
    const png = fixtures.find(({path}) => path.endsWith('/app-icon.png')).bytes;
    assert.equal(png.subarray(0,8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16),512);
    assert.equal(png.readUInt32BE(20),512);
    const mp3 = fixtures.at(-1).bytes;
    for (const [header, start, end] of [['bytes=10-39',10,39], ['bytes=-20',mp3.length-20,mp3.length-1]]) {
      const part = await fetchPath(prefix + recording, { headers: { Range: header } });
      assert.equal(part.status,206);
      assert.equal(part.headers.get('accept-ranges'),'bytes');
      assert.equal(part.headers.get('content-range'),'bytes ' + start + '-' + end + '/' + mp3.length);
      assert.deepEqual(Buffer.from(await part.arrayBuffer()), mp3.subarray(start,end+1));
    }
    const invalid = await fetchPath(prefix + recording, { headers: { Range: 'bytes=' + mp3.length + '-' } });
    assert.equal(invalid.status,416);
    assert.equal(invalid.headers.get('content-range'),'bytes */' + mp3.length);
    const head = await fetchPath(prefix + recording, {method:'HEAD'});
    assert.equal(head.status,200);
    assert.equal(head.headers.get('content-length'),String(mp3.length));
    assert.equal((await head.arrayBuffer()).byteLength,0);

    const denied = ['test-results/icon20-origin.png', 'package.json', 'scripts/serve-public.mjs',
      '.git/config', 'private-migration/example.mp3', 'assets/audio/lesson13-quiz1-dictation.mp3'];
    for (const path of denied) assert.equal((await fetchPath(prefix + path)).status,404,path);
    assert.equal((await fetchPath(prefix + 'index.html', {method:'POST'})).status,404);
    if (mounted) {
      const query = '?source=preview%2Ficon&x=1&x=2';
      for (const entry of ['/', '/jpy5']) {
        const redirect = await fetchPath(entry + query);
        assert.equal(redirect.status,307);
        assert.equal(redirect.headers.get('location'),'/jpy5/' + query);
      }
      for (const path of ['index.html','manifest.webmanifest','sw.js','assets/app-icon.png',recording]) {
        assert.equal((await fetchPath('/' + path)).status,404);
      }
      assert.equal((await fetchPath('/jpy50/index.html')).status,404);
      const start = JSON.parse(fixtures[2].bytes.toString()).start_url;
      assert.equal((await fetchPath(start)).status,200);
      assert.equal((await fetchPath('/jpy5/%2e%2e/assets/app-icon.png')).status,404);
    } else {
      assert.equal((await fetchPath('/jpy5/')).status,404);
      assert.equal((await fetchPath('/jpy5/assets/app-icon.png')).status,404);
    }
    console.log('PASS ' + prefix + ': pages, manifest, service worker, 512px PNG, MP3 ranges and allowlist exclusions');
  } finally {
    lines.close();
    child.kill();
    await stopped;
  }
}
await verify(false);
await verify(true);

