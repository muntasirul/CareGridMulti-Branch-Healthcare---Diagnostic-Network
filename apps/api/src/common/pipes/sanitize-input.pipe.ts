import { ArgumentMetadata, Injectable, PipeTransform } from '@nestjs/common';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeString(input: string): string {
  return (
    input
      // Strip null bytes and unsafe C0 control characters (keep tab, LF, CR)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      // Remove high-risk embedded active content blocks
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
      .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, '')
      .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, '')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
      // Strip remaining HTML tags (preserves clinical math like "LDL < 100" or "HDL > 40")
      .replace(/<\/?[a-zA-Z][^>]*>/g, '')
      // Neutralize dangerous URI schemes
      .replace(/\b(?:javascript|vbscript)\s*:/gi, '')
      .replace(/\bdata\s*:\s*text\/html/gi, '')
      .trim()
  );
}

function deepSanitize(value: unknown, keyName?: string): unknown {
  if (typeof value === 'string') {
    // Do not alter passwords or raw cryptographic tokens
    if (keyName && /(password|token|secret)/i.test(keyName)) {
      return value.replace(/\u0000/g, '');
    }
    return sanitizeString(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => deepSanitize(item));
  }

  if (value !== null && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      clean[k] = deepSanitize(v, k);
    }
    return clean;
  }

  return value;
}

@Injectable()
export class SanitizeInputPipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata) {
    if (metadata.type === 'body' || metadata.type === 'query' || metadata.type === 'param') {
      return deepSanitize(value, metadata.data);
    }
    return value;
  }
}
