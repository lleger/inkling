export function safeLink(input: string) {
  const raw = input.trim();
  if (!/^(https?:\/\/|mailto:)[^\s]+$/i.test(raw)) return null;
  try {
    return new URL(raw).protocol ? raw : null;
  } catch {
    return null;
  }
}
