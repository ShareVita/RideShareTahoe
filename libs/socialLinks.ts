export type SocialKind = 'facebook' | 'instagram' | 'linkedin' | 'airbnb';

// Where a bare handle points. Airbnb profiles have numeric IDs, so only links work there.
const HANDLE_BASE: Partial<Record<SocialKind, string>> = {
  facebook: 'https://www.facebook.com/',
  instagram: 'https://www.instagram.com/',
  linkedin: 'https://www.linkedin.com/in/',
};

/**
 * Turns what a member typed into a social field into a link: a full link stays
 * as it is, a link without https:// gets it, and an @handle becomes a profile
 * link. Returns null for anything else, such as a name or an email address.
 */
export function socialHref(kind: SocialKind, value: string | null | undefined): string | null {
  const text = value?.trim();
  if (!text) return null;
  if (/^https?:\/\/[^\s/]+\.[^\s/]+\S*$/i.test(text)) return text;
  if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}\/\S+$/i.test(text)) return `https://${text}`;

  const base = HANDLE_BASE[kind];
  const handle = text
    .replace(/^@/, '')
    .replace(kind === 'linkedin' ? /^in\//i : /^$/, '')
    .replace(/\/$/, '');
  // A bare site such as "facebook.com" is not a handle.
  const isHandle = /^[a-z0-9._-]+$/i.test(handle) && !/\.(com|net|org|co|me|io)$/i.test(handle);
  return base && isHandle ? base + handle : null;
}
