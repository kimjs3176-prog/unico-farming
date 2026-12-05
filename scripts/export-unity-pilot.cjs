// 유니티 시범판(unity-pilot/)에 넣을 모델 만들기
//  1) 캐릭터: 개발 서버(npm run dev, 5174)의 unico_preview.html?export 에서 GLTFExporter 로 GLB (뼈대·정점 색·얼굴 포함)
//  2) 환경: public/models/*.glb 의 meshopt 압축을 풀어 사본 (유니티 glTFast 가 따로 패키지 없이 읽게)
// 사용: npx vite --port 5174 & node scripts/export-unity-pilot.cjs
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const OUT = path.resolve(__dirname, '../unity-pilot/Assets/UnicoPilot/Models');
const CHARS = [['hero', 'species=none&unicorn', 0], ...['fox', 'raccoon', 'puppy', 'bear', 'cat', 'rabbit'].map((s) => [s, `species=${s}`, 0])];
const ENV = ['q_farm', 'q_nature', 'crops', 'plot', 'fence', 'tree', 'lamp', 'barrel', 'crate', 'hay_bale', 'scarecrow', 'well', 'flowers', 'bush', 'rock', 'grass_tuft', 'market'];

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 600, height: 500 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  for (const [name, q, i] of CHARS) {
    await p.goto(`http://localhost:5174/unico_preview.html?${q}&nolabel&export`);
    await p.waitForFunction(() => window.__ready && window.__exportGLB, null, { timeout: 120000 });
    const b64 = await p.evaluate((i) => window.__exportGLB(i), i);
    const file = path.join(OUT, 'Characters', `${name}.glb`);
    fs.writeFileSync(file, Buffer.from(b64, 'base64'));
    console.log('character', name, fs.statSync(file).size);
  }
  await b.close();
  if (errs.length) console.log('page errors:', errs.join(' | '));
  // 환경: meshopt 풀기
  const { NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
  const { MeshoptDecoder } = await import('meshoptimizer');
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  for (const n of ENV) {
    const src = path.resolve(__dirname, `../public/models/${n}.glb`);
    if (!fs.existsSync(src)) { console.log('skip', n); continue; }
    const doc = await io.read(src);
    for (const e of doc.getRoot().listExtensionsUsed()) if (e.extensionName === 'EXT_meshopt_compression') e.dispose();
    const dst = path.join(OUT, 'Environment', `${n}.glb`);
    await io.write(dst, doc);
    console.log('environment', n, fs.statSync(dst).size);
  }
})();
