export const num = (v) => Math.max(0, parseFloat(v) || 0);
export const sum = (list, key = 'amount') => list.reduce((a, r) => a + num(r[key]), 0);
export const milestones = (total) => { const t = num(total), advance = Math.round(t * 50) / 100, demo = Math.round(t * 30) / 100; return { advance, demo, final: Math.round((t - advance - demo) * 100) / 100 }; };
export const pendingFor = (client, payments) => Math.max(0, Math.round((num(client.total) - sum(payments.filter((p) => p.clientId === client.id))) * 100) / 100);
export const monthKey = (d) => (d || '').slice(0, 7) || 'unknown';
export const docId = (prefix, counter, year) => `MBU-${prefix}-${year}-${String(counter).padStart(3, '0')}`;
export const csvCell = (v) => { v = String(v ?? ''); const f = /^[=+\-@]/.test(v); return f || /[",\n\r]/.test(v) ? '"' + (f ? "'" : '') + v.replace(/"/g, '""') + '"' : v; };
export const toCSV = (head, rows) => '\ufeff' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
export const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : 'id' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
