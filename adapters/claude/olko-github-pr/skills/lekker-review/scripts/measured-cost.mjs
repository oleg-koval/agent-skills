const fields = ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens'];
const count = value => Number.isSafeInteger(value) && value >= 0;
const unavailable = reason => ({ status: 'unavailable', tokens: null, usd: null, reason });

function sessionCost(result) {
  const values = fields.map(field => result?.usage?.[field]);
  if (result?.type !== 'result' || result.subtype !== 'success' || result.is_error !== false
      || typeof result.session_id !== 'string' || !result.session_id.trim()
      || !values.every(count) || !Number.isFinite(result.total_cost_usd) || result.total_cost_usd < 0) return null;
  return { id: result.session_id, tokens: values.reduce((sum, value) => sum + value, 0), usd: result.total_cost_usd };
}

export function measuredCost(manifest) {
  if (manifest?.coverage !== 'complete-disjoint' || !Array.isArray(manifest.external)) {
    return unavailable('complete, non-overlapping headless usage was not supplied');
  }
  const sessions = [manifest.main, ...manifest.external].map(sessionCost);
  if (sessions.some(session => !session)) return unavailable('a session has missing or invalid final usage');
  if (new Set(sessions.map(session => session.id)).size !== sessions.length) {
    return unavailable('a session appears more than once');
  }
  const tokens = sessions.reduce((sum, session) => sum + session.tokens, 0);
  const usd = sessions.reduce((sum, session) => sum + session.usd, 0);
  if (!count(tokens) || !Number.isFinite(usd)) return unavailable('aggregate usage exceeds numeric range');
  return { status: 'measured', source: 'claude-headless-result', tokens, usd, sessions: sessions.length };
}
