import { expect, test } from 'vitest'
import { entryLinkFromArgs, parseEntryAccount, parseEntryLink } from './app-link'

const code = 'a_-1'.repeat(20)
const link = `retrospetiva-video://entrar?projeto=abcd&codigo=${code}`

test('lê o clube e o código', () => {
  expect(parseEntryLink(link)).toEqual({ project: 'abcd', code })
  expect(parseEntryLink(link.replace('entrar?', 'entrar/?'))).toEqual({ project: 'abcd', code })
})

test('ignora o que não é um link de entrada', () => {
  for (const bad of [
    null, '', '--demo', 'C:\\app.exe', 'retrospetiva-video://abrir', link.replace('entrar', 'outra'),
    link.replace('retrospetiva-video', 'https'), link.replace('abcd', 'a.evil.com%2F'), `${link}%20x`,
    'retrospetiva-video://entrar?projeto=abcd', 'retrospetiva-video://entrar?projeto=abcd&codigo=curto', link + 'a'.repeat(5000),
  ]) expect(parseEntryLink(bad)).toBeNull()
})

test('encontra o link entre os argumentos', () => {
  expect(entryLinkFromArgs(['C:\\app.exe', '--', link])).toEqual({ project: 'abcd', code })
  expect(entryLinkFromArgs(['C:\\app.exe', '--demo'])).toBeNull()
})

test('resposta do site', () => {
  const ok = { userId: 'u', name: 'Ana', email: 'a@b.c', tokenHash: 't' }
  expect(parseEntryAccount({ ...ok, extra: 1 })).toEqual(ok)
  expect(parseEntryAccount({ ...ok, name: null })?.name).toBe('')
  for (const bad of [null, 'x', {}, { ...ok, tokenHash: '' }, { ...ok, email: 3 }]) expect(parseEntryAccount(bad)).toBeNull()
})
