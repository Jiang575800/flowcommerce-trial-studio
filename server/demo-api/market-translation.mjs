import {homedir} from 'node:os';
import {join} from 'node:path';

const model = 'Xenova/opus-mt-zh-en';
const revision = '39d480d52a9ea3065a1f117adfe4dbc55de10e6f';
const cacheDir = join(homedir(), '.cache', 'flowcommerce', 'translation');
const translations = new Map();
let pipelinePromise;

async function loadTranslator() {
  const {pipeline} = await import('@huggingface/transformers');
  return pipeline('translation', model, {
    revision, dtype: 'q8', cache_dir: cacheDir,
    session_options: {intraOpNumThreads: 2, interOpNumThreads: 1},
  });
}

async function translate(query) {
  pipelinePromise ??= loadTranslator().catch(error => {
    pipelinePromise = undefined;
    throw error;
  });
  const translator = await pipelinePromise;
  const [result] = await translator(query, {max_new_tokens: 48, num_beams: 2});
  return result.translation_text;
}

export function translateMarketQuery(query) {
  const cached = translations.get(query);
  if (cached) return cached;
  if (translations.size >= 256) translations.delete(translations.keys().next().value);
  const pending = translate(query).catch(error => {
    if (translations.get(query) === pending) translations.delete(query);
    throw error;
  });
  translations.set(query, pending);
  return pending;
}
