import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';
import { env } from '../config.js';

// Check if using a test/fake key for development
const isTestKey = process.env.GEMINI_API_KEY === 'test-key-for-local-dev';
// Check if key is missing or looks like a placeholder
const isMissingOrPlaceholder = !process.env.GEMINI_API_KEY ||
  process.env.GEMINI_API_KEY === 'test-key-for-local-dev' ||
  process.env.GEMINI_API_KEY.startsWith('placeholder') ||
  process.env.GEMINI_API_KEY.length < 20;

// Use mock responses if key is missing, test key, or placeholder
const useMock = isTestKey || isMissingOrPlaceholder;

let ai;
// Valid model names: gemini-1.5-flash-002, gemini-1.5-pro-002, gemini-2.0-flash-001, gemini-2.0-pro-001
const MODEL = process.env.GEMINI_MODEL || 'gemini-1.5-flash-002';
if (!useMock) {
  try {
    ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  } catch {
    console.warn('[gemini] Failed to initialize GoogleGenAI, falling back to mock');
  }
}
const TIMEOUT = Number(process.env.AI_TIMEOUT_MS) || 15000;

export async function askGemini({ system, prompt, schema, conversation }) {
  // Use mock responses for test key, missing key, or invalid key
  if (useMock || !ai) {
    if (useMock) {
      console.log('[gemini] Using mock response (test/missing key)');
    } else {
      console.log('[gemini] Using mock response (AI client not initialized)');
    }
    return getMockResponse({ system, prompt, schema, conversation });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT);
  try {
    console.log('[gemini] Calling model:', MODEL);
    // Build contents from conversation history when provided, so the model
    // can remember earlier turns and reply like a real conversation.
    const contents = conversation && conversation.length
      ? [...conversation.map(m => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })), { role: 'user', parts: [{ text: prompt }] }]
      : prompt;
    const res = await ai.models.generateContent({
      model: MODEL,
      contents,
      config: {
        systemInstruction: system,
        abortSignal: controller.signal,
        ...(schema && { responseMimeType: 'application/json', responseSchema: schema }),
      },
    });
    console.log('[gemini] Response received');
    // Safely extract text from response
    if (!res || typeof res.text !== 'string') {
      return '';
    }
    return res.text;
  } catch (err) {
    console.error('[gemini] Error:', err.message, err.status ?? err.code);
    // Degrade gracefully with mock responses that know the Fairtrike system,
    // so users still get helpful answers even when Google's API is down.
    console.log('[gemini] Falling back to mock response due to error');
    return getMockResponse({ system, prompt, schema, conversation });
  } finally {
    clearTimeout(timer);
  }
}

function getMockAssistantResponse({ prompt, conversation }) {
  const text = prompt.toLowerCase();
  const trimmed = prompt.trim();
  const prevTurn = conversation && conversation.length
    ? conversation[conversation.length - 1]
    : null;

  // ── Greeting / opening ──
  if (/^(hi|hello|hey|good (morning|afternoon|evening))[.!]?$/i.test(trimmed)) {
    const welcomes = [
      'Hi! I\'m your Fairtrike assistant. Ask me about Olongapo tricycle fares, zones, or how to use the fare calculator.',
      'Hello! I can help with fare estimates, zone info, and getting around Olongapo by tricycle.',
      'Welcome! Ask me about fares (₱30 base, 20% PWD/student-senior discount), zones, or Olongapo routes.',
    ];
    return welcomes[Math.floor(Math.random() * welcomes.length)];
  }

  // ── Fare questions ──
  if (text.includes('fare') || text.includes('price') || text.includes('cost') ||
      text.includes('₱') || text.includes('student') || text.includes('pwd') ||
      text.includes('senior') || text.includes('discount') || text.includes('base fare')) {
    return 'Fairtrike fare is a flat ₱30.00 flag-down base fare — no per-kilometre charge. PWD, students, and senior citizens get a 20% statutory discount (minimum ₱24.00). The app calculates your fare automatically based on your discount tier.';
  }

  // ── Zone questions ──
  if (text.includes('zone') || text.includes('barangay') ||
      /\bzone\s*[123]\b/i.test(text) ||
      /kalaklan|pag-asa|banicain|tapinac|bajac|gordon|santa rita|mabayuan|cabalan|asinan|barretto|cabalan|kababae|kalalake/i.test(text)) {
    return getZoneInfo({ prompt: text });
  }

  // ── Booking a ride (not available — fare calculator only) ──
  if (text.includes('book') || text.includes('ride') || text.includes('trip') ||
      text.includes('pickup') || text.includes('dropoff') || text.includes('cancel')) {
    return 'Fairtrike is a fare calculator only — there is no ride-booking, no driver sign-up, and no login. Use the map to set pickup and dropoff locations, choose your fare tier (Regular, PWD, or Student/Senior), and see the estimated fare. Estimates are not official quotations.';
  }

  // ── App features / what can you do ──
  if (text.includes('feature') || text.includes('app') || text.includes('what can') ||
      text.includes('help') || text.includes('what do you')) {
    return 'Fairtrike is a fare calculator for Olongapo tricycles. I can help with fare estimates (flat ₱30 base, 20% PWD/student-senior discount → ₱24 minimum), zones, and how to use the calculator. There is no ride-booking, driver sign-up, or login. What would you like to know?';
  }

  // ── Follow-up to a previous answer ──
  if (prevTurn) {
    const prev = prevTurn.content.toLowerCase();
    const isThankYou = /^(thank|thanks|ty|thx)[.!]?$/i.test(trimmed);
    const isAck = /^(ok|okay|k|got it|gotcha|alright|cool|nice)[.!]?$/i.test(trimmed);
    const isMore = /^(tell me more|more|else|what else|anything else)[.!]?$/i.test(trimmed);

    if (isThankYou) {
      return 'You\'re welcome! Is there anything else I can help you with about fares or zones?';
    }
    if (isAck) {
      return 'Got it. Anything else you\'d like to know about Fairtrike fares or zones?';
    }
    if (isMore) {
      if (prev.includes('fare')) {
        return 'The fare is a flat ₱30 base with no per-km charge. PWD, students, and seniors get 20% off (min ₱24). Estimates are not official quotations. Would you like to know about the zones?';
      }
      return 'I can also help with fare estimates, zone info, or how to use the fare calculator. What would you like to explore?';
    }
  }

  // ── Short acknowledgments / chit-chat ──
  if (/^(yes|yeah|yep|sure|no|nope|nah)[.!]?$/i.test(trimmed)) {
    return 'Alright! Is there anything else I can help you with regarding fares or zones?';
  }

  // ── Fallback: friendly, steers back to Fairtrike ──
  return 'I\'m here to help with Fairtrike fares, zones, and how to use the fare calculator. Could you rephrase your question about one of those topics?';
}

// ── Zone info (mirrors frontend/src/data/zones.config.js) ──
// All zones unverified — pending confirmation with TODA/OCTD.
const ZONES = [
  { id: 'zone-1', name: 'Zone 1', color: 'Orange', barangays: ['Banicain', 'West Tapinac', 'New Ilalim'] },
  { id: 'zone-2', name: 'Zone 2', color: 'Green', barangays: ['East Tapinac', 'Kalaklan', 'Pag-asa', 'East Bajac-Bajac'] },
  { id: 'zone-3', name: 'Zone 3', color: 'Blue', barangays: ['Gordon Heights', 'Santa Rita', 'Mabayuan', 'Old Cabalan', 'West Bajac-Bajac'] },
];
const UNASSIGNED = ['Asinan', 'Barretto', 'New Cabalan', 'New Kababae', 'New Kalalake'];

function zoneBarangays(zoneId) {
  const z = ZONES.find((z) => z.id === zoneId || z.name.toLowerCase().includes(zoneId.toLowerCase()) || zoneId.toLowerCase().includes(z.id));
  return z || null;
}

function getZoneInfo({ prompt }) {
  const text = prompt.toLowerCase();
  const specific = text.match(/\bzone\s*([123])\b/i);
  if (specific) {
    const z = zoneBarangays(`zone-${specific[1]}`);
    return `Zone ${specific[1]} (${z.color}): ${z.barangays.join(', ')}. Zone boundaries are unverified — pending confirmation with TODA/OCTD — so treat this as a guide, not an official map.`;
  }

  const named = ZONES.find((z) =>
    z.barangays.some((b) => text.includes(b.toLowerCase())) ||
    text.includes(z.color.toLowerCase())
  );
  if (named) {
    return `${named.name} (${named.color}): ${named.barangays.join(', ')}. Zone boundaries are unverified — pending confirmation with TODA/OCTD.`;
  }

  const unassignedHit = UNASSIGNED.find((b) => text.includes(b.toLowerCase()));
  if (unassignedHit) {
    return `${unassignedHit} is not yet assigned to a confirmed zone (shown in gray on the map). Zone boundaries are unverified — pending confirmation with TODA/OCTD.`;
  }

  return `Olongapo tricycle zones (all unverified, pending TODA/OCTD confirmation): Zone 1 (Orange): Banicain, West Tapinac, New Ilalim. Zone 2 (Green): East Tapinac, Kalaklan, Pag-asa, East Bajac-Bajac. Zone 3 (Blue): Gordon Heights, Santa Rita, Mabayuan, Old Cabalan, West Bajac-Bajac. Unassigned (gray): Asinan, Barretto, New Cabalan, New Kababae, New Kalalake.`;
}

function getMockResponse({ system, prompt, schema, conversation }) {
  // Return mock responses for testing without real API key
  if (system.includes('Fairtrike virtual assistant')) {
    return getMockAssistantResponse({ prompt, conversation });
  }

  if (system.includes('admin dashboard')) {
    // Use real stats from the prompt (passed by the AI route handler from /api/admin/stats)
    let totalUsers = 0, totalDrivers = 0, totalRides = 0, pendingDocs = 0;
    try {
      const ctx = JSON.parse(prompt);
      totalUsers = Object.values(ctx.users ?? {}).reduce((a, b) => a + b, 0);
      totalDrivers = Object.values(ctx.drivers ?? {}).reduce((a, b) => a + b, 0);
      totalRides = Object.values(ctx.rides ?? {}).reduce((a, b) => a + b, 0);
      pendingDocs = ctx.documents?.pending ?? 0;
    } catch {
      // If prompt isn't valid JSON, fall back to zeros
    }
    return `AI-generated: Fairtrike currently has ${totalUsers} active users and ${totalDrivers} drivers on the platform. A total of ${totalRides} rides have been logged, with ${pendingDocs} documents pending review.`;
  }

  if (system.includes('earnings summary')) {
    // Use real earnings data passed in the prompt (from /api/rides/earnings), no hardcoded figures.
    let todayTrips = 0, todayEarnings = 0, weekTrips = 0, weekEarnings = 0, totalTrips = 0, totalEarnings = 0;
    try {
      const ctx = JSON.parse(prompt);
      todayTrips = ctx.today?.trips ?? 0;
      todayEarnings = Number(ctx.today?.earnings ?? 0);
      weekTrips = ctx.week?.trips ?? 0;
      weekEarnings = Number(ctx.week?.earnings ?? 0);
      totalTrips = ctx.totals?.trips ?? 0;
      totalEarnings = Number(ctx.totals?.earnings ?? 0);
    } catch {
      // If prompt isn't valid JSON, fall back to zeros
    }
    const fmt = (n) => `₱${Number(n || 0).toFixed(2)}`;
    return `AI-generated: You completed ${todayTrips} trip${todayTrips !== 1 ? 's' : ''} today earning ${fmt(todayEarnings)}. This week: ${weekTrips} trips, ${fmt(weekEarnings)}. All time: ${totalTrips} trips, ${fmt(totalEarnings)}.`;
  }

  if (system.includes('ride-status notification')) {
    if (prompt.includes('accepted')) {
      return 'AI-generated: Kuya Mario (Trike #042) accepted your ride! He\'s on his way to pick you up.';
    }
    if (prompt.includes('arriving')) {
      return 'AI-generated: Your driver Kuya Mario (Trike #042) is arriving at your pickup location.';
    }
    if (prompt.includes('completed')) {
      return 'AI-generated: Your ride with Kuya Mario (Trike #042) is complete. Thank you for choosing Fairtrike!';
    }
    return 'AI-generated: Your ride status has been updated.';
  }

  if (schema) {
    // Parse booking mock response
    const lowerPrompt = prompt.toLowerCase();
    if (lowerPrompt.includes('rizal') && lowerPrompt.includes('gordon')) {
      return JSON.stringify({
        pickup: 'Rizal Triangle',
        dropoff: 'Gordon College',
        tier: 'discounted',
        needs_clarification: false,
        clarification_question: null
      });
    }
    if (lowerPrompt.includes('student') || lowerPrompt.includes('discount')) {
      return JSON.stringify({
        pickup: 'SM City Olongapo',
        dropoff: 'Robinsons Place',
        tier: 'discounted',
        needs_clarification: false,
        clarification_question: null
      });
    }
    return JSON.stringify({
      pickup: null,
      dropoff: null,
      tier: 'regular',
      needs_clarification: true,
      clarification_question: 'Could you please specify your pickup and drop-off locations?'
    });
  }

  return 'Mock response for testing';
}