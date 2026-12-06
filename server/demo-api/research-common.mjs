import {createHash, randomUUID} from 'node:crypto';
import {RequestError, record} from './shared.mjs';
export {record, RequestError};
export const MODES = ['live', 'recorded', 'simulation'];
export function canonical(value, depth=0) {
  requireInput(depth<=64,'body','JSON嵌套超过64层');
  return Array.isArray(value) ? value.map(item=>canonical(item,depth+1)) : record(value)
    ? Object.fromEntries(Object.keys(value).sort().filter(key=>value[key]!==undefined).map(key=>[key,canonical(value[key],depth+1)])) : value;
}
export const digest = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
export const newId = prefix => `${prefix}_${randomUUID()}`;
export function requireInput(ok, field, message = '字段值不符合研究接口要求') {
  if (!ok) { const error = new RequestError(400, 'INVALID_RESEARCH_INPUT', `${field}: ${message}`); error.field = field; throw error; }
}
export function fields(value, allowed, field = 'body') {
  requireInput(record(value), field, '须为对象');
  for (const key of Object.keys(value)) requireInput(allowed.includes(key), `${field}.${key}`, '不接受此字段');
}
export function textField(value, field, max = 120) {
  requireInput(typeof value === 'string' && value.trim().length > 0 && [...value.trim()].length <= max, field);
  return value.trim();
}
export function validId(value, field = 'id') {
  requireInput(typeof value === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(value), field); return value;
}
export function sanitize(value) {
  if (Array.isArray(value)) return value.map(sanitize);
  if (record(value)) return Object.fromEntries(Object.entries(value).map(([key, child]) => [key,
    /authorization|secret|password|access.?token|access.?key|api.?key|ali_1688_ak|cookie|x-csk-(?:sign|ak)/i.test(key) ? '[已脱敏]' : sanitize(child)]));
  return value;
}
export const publicError = (code, message, retryable = false) => ({code, message, retryable});
