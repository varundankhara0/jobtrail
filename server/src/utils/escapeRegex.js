// Escapes user input so it is matched literally inside a RegExp
// (e.g. a search for "C++" must not be treated as a regex quantifier).
export function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
