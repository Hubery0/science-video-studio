import assert from 'node:assert/strict';
import {writeFile, mkdir} from 'node:fs/promises';
import {openBrowser} from '@remotion/renderer';
import path from 'node:path';

const [url, browserExecutable, expectedCaption = '向前的运动，加上不断向内的下落', screenshot = '.cache/studio-check.png'] = process.argv.slice(2);
if (!url || !browserExecutable) throw new Error('Usage: node tests/browser-smoke.mjs <studio-url> <browser-executable>');
const errors = [];
const browser = await openBrowser('chrome', {browserExecutable, logLevel: 'error'});
try {
  const page = await browser.newPage({context: () => null, logLevel: 'error', indent: false, pageIndex: 0, onBrowserLog: log => {if (log.type === 'error') errors.push(log.text);}, onLog: () => {}});
  await page.setViewport({width: 1440, height: 1000, deviceScaleFactor: 1});
  await page.goto({url, timeout: 30000});
  await page.bringToFront();
  const result = await page.evaluate(async expectedCaption => {
    await new Promise((resolve, reject) => {
      if (document.querySelector('button[aria-label="Play"]')) return resolve();
      const timer = setTimeout(() => {observer.disconnect(); reject(new Error('Studio did not load: ' + document.body.innerText.slice(0, 1500) + ' | buttons: ' + [...document.querySelectorAll('button')].map(b => b.getAttribute('aria-label')).join(',')));}, 15000);
      const observer = new MutationObserver(() => {if (document.querySelector('button[aria-label="Play"]')) {clearTimeout(timer); observer.disconnect(); resolve();}});
      observer.observe(document.body, {childList: true, subtree: true});
    });
    document.querySelector('button[aria-label="Play"]').click();
    await new Promise((resolve, reject) => {
      const deadline = setTimeout(() => reject(new Error('Playback did not advance')), 8000);
      const check = () => {
        const audio = [...document.querySelectorAll('audio')].find(a => !a.paused && a.currentTime > 0.6);
        if (audio) {clearTimeout(deadline); resolve();} else requestAnimationFrame(check);
      };
      requestAnimationFrame(check);
    });
    const audio = [...document.querySelectorAll('audio')].find(a => !a.paused);
    const result = {visibility: document.visibilityState, audioTime: audio?.currentTime, audioReady: audio?.readyState, audioError: audio?.error?.message || null, captionVisible: document.body.innerText.includes(expectedCaption), title: document.querySelector('h1')?.innerText};
    const diagram = document.querySelector('[data-diagram-treatment]');
    const measurement = document.querySelector('[data-measurement-phase]');
    if (diagram || measurement || document.querySelector('svg[aria-label*="牛顿大炮"]')) {
      const source = audio.currentSrc;
      const nodePositions = () => [...document.querySelectorAll('[data-diagram-node]')].map(el => `${el.dataset.diagramNode}:${el.getAttribute('transform')}`).join('|');
      const initialNodes = nodePositions();
      const movingEdges = new Set();
      let nodeMoves = 0;
      const captions = new Set();
      const shotCounts = new Set();
      const orbitPositions = new Set();
      const measurementPhases = new Set();
      const measurementUnits = new Set();
      const objectBounds = () => {
        const object = document.querySelector('[data-measurement-object]');
        return object ? ['x', 'y', 'width', 'height'].map(key => object.getAttribute(key)).join(',') : null;
      };
      const initialObject = objectBounds();
      let objectChanges = 0;
      let previousTime = audio.currentTime;
      let resets = 0;
      await new Promise((resolve, reject) => {
        const deadline = setTimeout(() => reject(new Error('Continuous playback did not complete')), 45000);
        const check = () => {
          if (audio.currentSrc !== source || audio.currentTime + 0.1 < previousTime) resets++;
          if (nodePositions() !== initialNodes) nodeMoves++;
          for (const edge of document.querySelectorAll('[data-diagram-edge]')) {
            if (Number(edge.dataset.progress) > 0 && Number(edge.dataset.progress) < 1) movingEdges.add(edge.dataset.diagramEdge);
          }
          previousTime = audio.currentTime;
          const caption = document.querySelector('[data-caption]')?.textContent;
          if (caption) captions.add(caption);
          shotCounts.add(document.querySelectorAll('[data-shot]').length);
          const ball = document.querySelector('[data-shot="2"] circle');
          if (ball) orbitPositions.add(`${ball.getAttribute('cx')},${ball.getAttribute('cy')}`);
          if (measurement) {
            measurementPhases.add(measurement.dataset.measurementPhase);
            measurementUnits.add([...document.querySelectorAll('[data-measurement-ruler]')].map(el => el.dataset.unitLength).join(','));
            if (objectBounds() !== initialObject) objectChanges++;
          }
          if (audio.currentTime >= audio.duration - 0.2) {clearTimeout(deadline); resolve();}
          else requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      });
      result.continuous = {resets, captions: [...captions], shotCounts: [...shotCounts], orbitPositions: orbitPositions.size, landed: [...document.querySelectorAll('[data-shot]')].map(el => el.getAttribute('data-landed')), audioEnd: audio.currentTime, audioDuration: audio.duration};
      if (measurement) result.measurement = {
        phases: [...measurementPhases], unitStates: measurementUnits.size, objectChanges,
        finalProgress: Number(measurement.dataset.measurementProgress),
        rulers: [...document.querySelectorAll('[data-measurement-ruler]')].map(el => ({unitLength: Number(el.dataset.unitLength), reading: Number(el.dataset.reading)})),
      };
      if (diagram) result.diagram = {
        treatment: diagram.dataset.diagramTreatment, nodeMoves, movingEdges: [...movingEdges],
        nodes: [...document.querySelectorAll('[data-diagram-node]')].map(el => ({id: el.dataset.diagramNode, active: el.dataset.active})),
        edges: [...document.querySelectorAll('[data-diagram-edge]')].map(el => ({id: el.dataset.diagramEdge, progress: Number(el.dataset.progress)})),
      };
    }
    document.querySelector('button[aria-label="Pause"]')?.click();
    return result;
  }, expectedCaption);
  assert.equal(result.visibility, 'visible');
  assert.ok(result.audioTime > 0.6);
  assert.equal(result.captionVisible, true);
  assert.equal(result.audioError, null);
  assert.deepEqual(errors, []);
  if (result.continuous) {
    assert.equal(result.continuous.resets, 0);
    assert.ok(result.continuous.captions.length >= 5);
    if (result.measurement) {
      assert.equal(result.measurement.objectChanges, 0);
      assert.ok(result.measurement.unitStates > 10);
      for (const phase of ['compare', 'standardize', 'conclude']) assert.ok(result.measurement.phases.includes(phase));
      assert.equal(result.measurement.finalProgress, 1);
      assert.equal(result.measurement.rulers.length, 2);
      assert.equal(result.measurement.rulers[0].unitLength, result.measurement.rulers[1].unitLength);
      assert.equal(result.measurement.rulers[0].reading, result.measurement.rulers[1].reading);
    } else if (result.diagram) {
      assert.equal(result.diagram.nodeMoves, 0);
      assert.ok(result.diagram.nodes.every(node => node.active === 'true'));
      assert.ok(result.diagram.edges.every(edge => edge.progress === 1));
      assert.equal(result.diagram.movingEdges.length, result.diagram.edges.length);
    } else {
      assert.deepEqual(result.continuous.shotCounts, [0, 1, 2, 3]);
      assert.deepEqual(result.continuous.landed, ['true', 'true', 'false']);
      assert.ok(result.continuous.orbitPositions > 50);
    }
  }
  await mkdir(path.dirname(screenshot), {recursive: true});
  const shot = await page._client().send('Page.captureScreenshot', {format: 'png'});
  await writeFile(screenshot, Buffer.from(shot.value.data, 'base64'));
  console.log(JSON.stringify({ok: true, ...result, errors}));
} finally {
  await browser.close({silent: true});
}
