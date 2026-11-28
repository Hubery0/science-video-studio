// Immutable inference-only manifests; importing this module never performs I/O.
const meloRevision = 'a0d5c6a264c0ef92d70d8661d8cc502d79627cd6';
const meloBaseUrl = `https://huggingface.co/csukuangfj/vits-melo-tts-zh_en/resolve/${meloRevision}/`;
const meloWeights = Object.freeze([
  Object.freeze({name: 'model.onnx', size: 170429550, sha256: 'bf30582eb1b012250a35b1a4a80e7dfbcf8485e7bb9de0d95efbbeef0e4ad86d', url: `${meloBaseUrl}model.onnx`}),
]);
// Pin inference assets and LICENSE to immutable Git blob IDs, not remote code.
const meloAssets = Object.freeze([
  ['LICENSE', 1053, '7c49476032fa4cd6c8faa8eda042f38a31c4ea88'],
  ['tokens.txt', 655, '78ed7abf73cfa7955577a2894388dcd8f5a317c3'],
  ['lexicon.txt', 6837671, '1a1119efceca0c2dae243f84061e70e4e3d99710'],
  ['date.fst', 59154, '20ec7f4c077f9ec85ca9d01c4b4f4581f6e552ee'],
  ['new_heteronym.fst', 21974, '478a809252067229211f7f414414f34f98314d9d'],
  ['number.fst', 64482, '66c0bd468903fc98d212cd6c3c5b2793ce8eb2c3'],
  ['phone.fst', 88630, '2eba908c27ec0767281cad25d322008b16869c5b'],
  ['dict/hmm_model.utf8', 519739, '2e1f807a0f31eeee3abe4cd1e0a0419d143af96a'],
  ['dict/idf.utf8', 5998717, '4ca9cecfc1d4108d639f06b83d42ab930a79fa92'],
  ['dict/jieba.dict.utf8', 5071204, '0015948de30f38fa97dd20adef231c1909bd8efd'],
  ['dict/pos_dict/char_state_tab.utf8', 327139, 'e1e4d8d815b2938d199f14c922398714286eef95'],
  ['dict/pos_dict/prob_emit.utf8', 1687686, 'cc207d11dc958a46f8f91d142bdb330f2b5d28a0'],
  ['dict/pos_dict/prob_start.utf8', 4347, '433750d56bed6affb5b1b2989044403bcef4448e'],
  ['dict/pos_dict/prob_trans.utf8', 124159, '87e5ac5ca772a625f0a0f67352e9b31d6872461c'],
  ['dict/stop_words.utf8', 8974, '32ac9e67dc44222534de99cc298dccd4b8de9907'],
  ['dict/user.dict.utf8', 49, '6a42ee4e06fb197d968d2bb39becad65e01b2e57'],
].map(([name, size, oid]) => Object.freeze({name, size, oid, url: `${meloBaseUrl}${name}`})));

const kokoroRevision = '423bfb9ccd6a66115a76602a9630ffea265ae176';
const kokoroBaseUrl = `https://huggingface.co/csukuangfj/kokoro-multi-lang-v1_1/resolve/${kokoroRevision}/`;
const kokoroWeights = Object.freeze([
  {name: 'model.onnx', size: 325561476, sha256: '99db0bc8fd0c5033d249fe922db16768b71b4a6b26cfd93d206fbf66c76efb5f'},
  {name: 'voices.bin', size: 53790720, sha256: 'e64a5a581d8c2a350d848f51c3121657cd83aa07ed6109172177345874a7244c'},
].map(spec => Object.freeze({...spec, url: `${kokoroBaseUrl}${spec.name}`})));
// sherpa-onnx-node 2.0.2 uses these lexicons, not a dataDir/espeak tree.
const kokoroAssets = Object.freeze([
  {name: 'LICENSE', size: 11358, oid: 'd645695673349e3947e8e5ae42332d0ac3164cd7'},
  {name: 'tokens.txt', size: 1111, oid: '615ded432c9d405350bbbce619ee3548147f9713'},
  {name: 'lexicon-zh.txt', size: 2120131, sha256: 'fea060803db3e59193987f1a3436f56917bda09f3b3595b6588e46ae60cebf93'},
  {name: 'lexicon-us-en.txt', size: 5956885, sha256: '7daaab53a181be9885b853a8582bf1838186317e5dadacbcef9c426d6fa0da14'},
].map(spec => Object.freeze({...spec, url: `${kokoroBaseUrl}${spec.name}`})));

export const SPEECH_MODELS = Object.freeze({
  melo: Object.freeze({id: 'melo', directory: 'vits-melo-tts-zh_en', family: 'vits', label: 'Melo Chinese/English', revision: meloRevision, license: 'MIT', weights: meloWeights, assets: meloAssets}),
  kokoro: Object.freeze({id: 'kokoro', directory: 'kokoro-multi-lang-v1_1', family: 'kokoro', label: 'Kokoro multilingual (multi-speaker)', revision: kokoroRevision, license: 'Apache-2.0', weights: kokoroWeights, assets: kokoroAssets}),
});

export function getSpeechModel(id = 'melo') {
  if (typeof id !== 'string' || !Object.hasOwn(SPEECH_MODELS, id)) throw new Error(`未知语音模型：${String(id)}；请选择 melo 或 kokoro`);
  return SPEECH_MODELS[id];
}
