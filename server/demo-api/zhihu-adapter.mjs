import {spawn} from 'node:child_process';
import {homedir} from 'node:os';
import {isAbsolute, join} from 'node:path';
import {record, sanitize, publicError} from './research-common.mjs';

const outputLimit = 4 * 1024 * 1024;
const defaultPath = join(homedir(), 'Library', 'Application Support', 'zhihu-cli', 'current', 'zhihu-cli');
const generated = stage => stage === 'claim_extract' || stage === 'explain';

export function zhihuArguments(stage, request, timeoutMs) {
  let args;
  switch (stage) {
    case 'zhihu_search':
    case 'global_search':
      args = ['search', stage === 'zhihu_search' ? 'zhihu' : 'global', '--query', request.query, '--count', String(request.count)];
      break;
    case 'question_recommend':
      args = ['question', 'recommend', '--query', request.query, '--count', String(request.count)];
      break;
    case 'question_answers':
      args = ['question', 'answers', '--question-url', request.questionUrl, '--limit', String(request.limit)];
      break;
    case 'knowledge_search':
      args = ['knowledge', 'search', '--query', request.query, '--limit', String(request.limit)];
      if (request.knowledgeScope.kind === 'public') args.push('--scope', 'public');
      else for (const id of request.knowledgeScope.ids) args.push('--base-id', id);
      break;
    case 'claim_extract':
    case 'explain':
      args = ['answer', '--query', request.prompt, '--model', 'zhida-fast-1p5', '--output', 'json'];
      break;
    default:
      throw new Error('未登记的知乎能力');
  }
  return [...args, '--timeout', `${timeoutMs}ms`];
}

const errors = {
  authorization_required: ['ZHIHU_AUTHORIZATION_REQUIRED', '知乎授权缺失、无效或当前凭证无法读取。'],
  rate_limited: ['ZHIHU_RATE_LIMITED', '知乎频率、并发或配额受限。'],
  timeout: ['ZHIHU_TIMEOUT', '知乎调用超时或已到研究截止时间。', true],
  needs_review: ['ZHIHU_OUTPUT_INVALID', '知乎直答输出结构或原文引文需要核查。'],
  upstream_error: ['ZHIHU_UPSTREAM_ERROR', '知乎服务或 CLI 返回错误。', true],
};

export function zhihuFailure(status, response = null, code) {
  const [fallback, message, retryable] = errors[status];
  return {status, response, error: publicError(code ?? fallback, message, retryable)};
}

// CLI 在 stdout 保留上游服务的大小写和响应结构。失败仍保留可回读的脱敏结果。
export function parseZhihuResult(stage, exitCode, stdout) {
  let raw;
  try { raw = JSON.parse(stdout); }
  catch {
    raw = {unparsed: stdout.replace(/((?:authorization|access[ _-]*secret|access[ _-]*token|api[ _-]*key|password|cookie)["']?\s*[:=]\s*)(?:bearer\s+)?(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s,}]+)/gi, '$1[已脱敏]')};
  }
  const response = sanitize(raw);
  const code = raw?.Code ?? raw?.error?.code;
  if (exitCode === 3 || exitCode === 7 || [20001, 'AUTH_REQUIRED', 'AUTH_INVALID', 'KEYCHAIN_UNAVAILABLE', 'ENV_SHADOWS_KEYCHAIN'].includes(code)) {
    return zhihuFailure('authorization_required', response);
  }
  if (exitCode === 4 || [30001, 30002].includes(code)) return zhihuFailure('rate_limited', response);
  if (code === 'TIMEOUT') return zhihuFailure('timeout', response);
  if (stage === 'knowledge_search' && code === 40004) return {
    status: 'upstream_error', response, error: publicError('ZHIHU_KNOWLEDGE_BASE_UNAVAILABLE', '指定知识库不存在或当前授权无法访问。'),
  };
  if (code === 'NETWORK_ERROR') return zhihuFailure('upstream_error', response, 'ZHIHU_NETWORK_ERROR');
  if (exitCode !== 0 || raw?.ok === false || (code !== undefined && code !== 0)) return zhihuFailure('upstream_error', response);
  if (generated(stage)) {
    const completion = response?.choices?.[0];
    if (completion?.finish_reason !== 'stop' || typeof completion.message?.content !== 'string') return zhihuFailure('needs_review', response);
    return {status: 'ready', response};
  }
  const items = zhihuItems(stage, response);
  if (raw?.Code !== 0 || !items?.every(record)) return zhihuFailure('upstream_error', response, 'ZHIHU_RESPONSE_INVALID');
  return {status: items.length ? 'ready' : 'empty', response};
}

export function zhihuItems(stage, response) {
  const data = response?.Data;
  if (Array.isArray(data?.Items)) return data.Items;
  if (stage === 'knowledge_search') {
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.Content)) return [data];
  }
}

export function createZhihuAdapter({binaryPath = process.env.ZHIHU_CLI_PATH || defaultPath} = {}) {
  const adapter = (stage, request, {signal, timeoutMs} = {}) => new Promise(resolve => {
    if (signal?.aborted) { resolve(zhihuFailure('timeout')); return; }
    if (!isAbsolute(binaryPath)) { resolve(zhihuFailure('upstream_error', null, 'ZHIHU_CLI_PATH_INVALID')); return; }

    const args = zhihuArguments(stage, request, timeoutMs);
    const child = spawn(binaryPath, args, {shell: false, stdio: ['ignore', 'pipe', 'ignore']});
    let settled = false;
    let length = 0;
    const chunks = [];
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      resolve(result);
    };
    const terminate = result => { child.kill('SIGKILL'); finish(result); };
    const abort = () => terminate(zhihuFailure('timeout'));
    const timer = setTimeout(abort, timeoutMs);
    signal?.addEventListener('abort', abort, {once: true});
    child.stdout.on('data', chunk => {
      if (settled) return;
      length += chunk.length;
      if (length > outputLimit) terminate(zhihuFailure('upstream_error', null, 'UPSTREAM_PAYLOAD_TOO_LARGE'));
      else chunks.push(chunk);
    });
    child.once('error', () => finish(zhihuFailure('upstream_error', null, 'ZHIHU_CLI_UNAVAILABLE')));
    child.once('close', exitCode => {
      if (!settled) finish(parseZhihuResult(stage, exitCode, Buffer.concat(chunks).toString('utf8')));
    });
  });
  adapter.version = 'zhihu-cli-adapter-v1';
  return adapter;
}
