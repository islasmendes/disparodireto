/**
 * Normaliza telefone para dígitos com DDI (padrão BR 55 se 10/11 dígitos locais).
 */
export function normalizePhone(input) {
  if (!input) return '';
  let digits = String(input).replace(/\D/g, '');
  if (!digits) return '';

  // Remove zeros à esquerda de DDI incompleto
  digits = digits.replace(/^0+/, '') || digits;

  // Brasil local: 10 (fix) ou 11 (celular) dígitos → prefixa 55
  if (digits.length === 10 || digits.length === 11) {
    digits = `55${digits}`;
  }

  return digits;
}

export function toWhatsAppJid(phone) {
  const digits = normalizePhone(phone);
  if (!digits) {
    throw new Error('Número inválido');
  }
  return `${digits}@s.whatsapp.net`;
}

/**
 * Aceita lista separada por vírgula, ponto-e-vírgula ou quebra de linha.
 * Espaço dentro do mesmo número (ex: "11 99999-9999") é preservado.
 */
export function parseDestinationList(raw) {
  if (Array.isArray(raw)) {
    return [
      ...new Set(
        raw
          .map(normalizePhone)
          .filter((digits) => digits.length >= 10)
      ),
    ];
  }

  const text = String(raw ?? '');
  const parts = text
    .split(/[\n,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const flattened = parts.flatMap((part) => {
    const tokens = part.split(/\s+/).filter(Boolean);
    if (tokens.length > 1) {
      const digitCounts = tokens.map((t) => t.replace(/\D/g, '').length);
      // Só separa por espaço se cada token já parecer um número completo
      if (digitCounts.every((c) => c >= 8)) {
        return tokens;
      }
    }
    return [part];
  });

  return [
    ...new Set(
      flattened
        .map(normalizePhone)
        .filter((digits) => digits.length >= 10)
    ),
  ];
}
