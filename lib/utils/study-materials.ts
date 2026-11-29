export type StudyMaterialInput = string | { url: string; title?: string; label?: string; name?: string };

export type ParsedStudyMaterial = {
  url: string;
  title?: string;
};

function unwrapMaterialValue(entry: unknown, depth = 0): unknown {
  if (typeof entry !== 'string' || depth > 2) return entry;
  const trimmed = entry.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('{') || trimmed.startsWith('"')) {
    try {
      const parsed = JSON.parse(trimmed);
      return unwrapMaterialValue(parsed, depth + 1);
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

export function normalizeStudyMaterialUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function parseSingleStudyMaterial(entry: unknown): ParsedStudyMaterial | null {
  const unwrapped = unwrapMaterialValue(entry);
  if (!unwrapped) return null;
  if (typeof unwrapped === 'string') {
    const url = unwrapped.trim();
    return url ? { url } : null;
  }
  if (typeof unwrapped === 'object') {
    const record = unwrapped as Record<string, unknown>;
    const rawUrl = typeof record.url === 'string' ? record.url.trim() : '';
    if (!rawUrl) return null;
    const rawTitle =
      typeof record.title === 'string'
        ? record.title.trim()
        : typeof record.label === 'string'
          ? record.label.trim()
          : typeof record.name === 'string'
            ? record.name.trim()
            : '';
    return rawTitle ? { url: rawUrl, title: rawTitle } : { url: rawUrl };
  }
  return null;
}

export function parseStudyMaterials(raw: unknown): ParsedStudyMaterial[] {
  let items = raw;
  if (typeof items === 'string') {
    const trimmed = items.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        items = JSON.parse(trimmed);
      } catch {
        items = [trimmed];
      }
    } else {
      items = [trimmed];
    }
  }
  if (!Array.isArray(items)) return [];
  return items
    .map((entry) => parseSingleStudyMaterial(entry))
    .filter((item): item is ParsedStudyMaterial => item !== null);
}

export function serializeStudyMaterials(raw: unknown): string[] {
  return parseStudyMaterials(raw)
    .map((item) => {
      const url = normalizeStudyMaterialUrl(item.url);
      if (!url) return null;
      const title = item.title?.trim();
      return JSON.stringify(title ? { url, title } : { url });
    })
    .filter((entry): entry is string => entry !== null);
}
