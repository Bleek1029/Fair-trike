// ── Frontend API: thin typed endpoints over the shared fetch wrapper ──
import { rawRequest } from './api/http.js';
import { API_BASE } from './config.js';

const request = (method, path, opts = {}) =>
  rawRequest(method, `${API_BASE}${path}`, { ...opts, token: opts.token ?? null });

// ── Geo ──
export const apiGeoIp = () => request('GET', '/geo/ip');

// ── AI Assistant ──
export const apiAiAssistant = (message, conversation = []) =>
  request('POST', '/ai/assistant', { body: { message, conversation } });

export const apiAiParseBooking = (text) =>
  request('POST', '/ai/parse-booking', { body: { text } });
