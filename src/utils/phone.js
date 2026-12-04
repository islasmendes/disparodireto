/**
 * Normaliza telefone BR-first.
 * - Já com DDI (≥12 dígitos começando com código de país) → mantém
 * - Local BR 10/11 dígitos → prefixa 55
 * - Não força 55 em números internacionais explícitos
 */
export function normalizePhone(input) {
  if (!input) return '';
  const raw = String(input).trim();
  let digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  digits = digits.replace(/^0+/, '') || digits;

  // Já tem DDI (ex: 55…, 1…, 44…) — 12+ dígitos, ou começou com +
  const hadPlus = raw.startsWith('+');
  if (hadPlus || digits.length >= 12) {
    return digits;
  }

  // Brasil local: 10 (fix) ou 11 (celular com 9) → 55
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }

  return digits;
}

export function toWhatsAppJid(phone) {
  const digits = normalizePhone(phone);
  if (!digits || digits.length < 10) {
    throw new Error('Número inválido');
  }
  return `${digits}@s.whatsapp.net`;
}

/**
 * Lista: quebra de linha, vírgula ou ponto-e-vírgula.
 * Espaço dentro do mesmo número (ex: "31 99860-0203") é preservado.
 */
export function parseDestinationList(raw) {
  if (Array.isArray(raw)) {
    return [
      ...new Set(
        raw.map(normalizePhone).filter((digits) => digits.length >= 10)
      ),
    ];
  }

  const parts = String(raw ?? '')
    .split(/[\n,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const flattened = parts.flatMap((part) => {
    const tokens = part.split(/\s+/).filter(Boolean);
    if (tokens.length > 1) {
      const digitCounts = tokens.map((t) => t.replace(/\D/g, '').length);
      if (digitCounts.every((c) => c >= 8)) return tokens;
    }
    return [part];
  });

  return [
    ...new Set(
      flattened.map(normalizePhone).filter((digits) => digits.length >= 10)
    ),
  ];
}

export function safeInstanceName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}
