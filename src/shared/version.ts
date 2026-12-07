/** "1.10.0" é mais recente do que "1.9.3"? (aceita "v" à frente) */
export function isNewer(latest: string, current: string): boolean {
  const a = latest.replace(/^v/, '').split(/[.-]/).map((n) => parseInt(n, 10) || 0)
  const b = current.replace(/^v/, '').split(/[.-]/).map((n) => parseInt(n, 10) || 0)
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0)
  }
  return false
}
