import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, access} from 'node:fs/promises';

const root = new URL('../', import.meta.url);
test('plugin manifest matches source directory and has no phantom components', async () => {
  const manifest = JSON.parse(await readFile(new URL('.qoder-plugin/plugin.json', root), 'utf8'));
  const pkg = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
  const lock = JSON.parse(await readFile(new URL('package-lock.json', root), 'utf8'));
  assert.equal(manifest.name, 'science-video-studio');
  // 版本号只在一个地方写死，其余三处必须跟随；避免发版时漏改 lock。
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.equal(pkg.version, manifest.version);
  assert.equal(lock.version, manifest.version);
  assert.equal(lock.packages[''].version, manifest.version);
  assert.ok(pkg.scripts.preview.startsWith('node engine/cli.mjs produce '));
  assert.ok(pkg.scripts.test.includes('tests/creative.test.mjs'));
  assert.ok(pkg.scripts.test.includes('tests/pipeline.test.mjs'));
  assert.ok(!manifest.mcpServers);
  for (const file of [
    'engine/cli.mjs', 'engine/review.mjs', 'engine/batch.mjs',
    'engine/production.mjs', 'engine/diagram.mjs', 'engine/local_speech.mjs', 'engine/setup_speech.mjs',
    'engine/narration_profiles.mjs', 'engine/speech_models.mjs', 'engine/measurement.mjs',
    'engine/styles.mjs', 'engine/modes.mjs', 'engine/grammar.mjs', 'engine/beats.mjs',
    'engine/deliver.mjs', 'engine/genvideo.mjs', 'engine/reference.mjs', 'engine/variants.mjs',
    'engine/executors.mjs', 'engine/illustration.mjs', 'engine/allocation.mjs', 'engine/music.mjs', 'engine/promptcard.mjs', 'engine/art-cyberpunk.mjs', 'engine/art-ink.mjs', 'engine/art-pixel.mjs', 'engine/art-print.mjs', 'engine/art-anime.mjs', 'engine/art-scenes.mjs', 'engine/gallery.mjs', 'engine/motion_vocab.mjs', 'engine/sfx.mjs', 'engine/setup_env.mjs', 'engine/make.mjs', 'engine/catalog.mjs', 'engine/safe_area.mjs',
    'styles/packs.mjs',
    'video/kit/index.ts', 'video/kit/theme.ts', 'video/kit/layout.ts', 'video/kit/caption.tsx',
    'video/kit/chrome.tsx', 'video/kit/text.tsx', 'video/kit/texture.tsx', 'video/kit/entrance.ts',
    'video/illustration.tsx', 'video/allocation.tsx', 'video/fx.tsx', 'video/layouts/vertical.tsx', 'video/layouts/poster.tsx', 'video/layouts/cinematic.tsx', 'examples/bgm/atelier-bed.wav',
    'gallery/index.html', 'gallery/README.md', 'motion/index.html', 'motion/README.md', 'motion3d/index.html', 'motion3d/README.md', 'blender/plates.py',
    'skills/create-science-video/references/style-cards.md',
    'video/measurement.tsx', 'examples/standard-measure.json', 'examples/standard-measure-production.json',
    'video/index.tsx', 'video/diagram.tsx', 'video/scenes.tsx', 'blender/render_scene.py',
    'examples/moon.json', 'examples/cannon.json', 'examples/web-request.json',
    'examples/cannon-production.json', 'examples/web-request-production.json',
    'examples/cannon-documentary-production.json', 'examples/web-request-kokoro-production.json',
    'examples/douyin-sky.json', 'examples/douyin-axes.json',
    'examples/pirates.json', 'examples/pirates-production.json', 'examples/jingyesi.json', 'examples/jingyesi-production.json',
    'examples/executor-command.json',
  ]) await access(new URL(file, root));
});
test('skill metadata, linked reference, and size are valid', async () => {
  const skill = await readFile(new URL('skills/create-science-video/SKILL.md', root), 'utf8');
  assert.ok(skill.startsWith('---\n'));
  const frontmatter = skill.split('---')[1];
  assert.match(frontmatter, /^name: create-science-video$/m);
  const description = frontmatter.match(/^description: (.+)$/m)?.[1];
  assert.ok(description && description.length <= 1024);
  assert.ok(skill.split('\n').length < 500);
  assert.ok(!skill.includes('TODO:'));
  await access(new URL('skills/create-science-video/references/configuration.md', root));
});
