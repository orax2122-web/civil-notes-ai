import { describe, expect, it } from 'vitest'
import { isText, media, textPages, MAX_TEXT } from '../src/anyfile'

describe('tous les fichiers', () => {
  it('replie et pagine un texte sans rien perdre', () => {
    const words = Array.from({ length: 2000 }, (_, i) => `mot${i}`).join(' ')
    const pages = textPages(words)
    expect(pages.length).toBeGreaterThan(2)
    for (const line of pages.join('\n').split('\n')) expect(line.length).toBeLessThanOrEqual(80)
    expect(pages.join(' ').split(/\s+/).join(' ')).toBe(words)
    expect(textPages('x'.repeat(200)).join('').replace(/\n/g, '')).toBe('x'.repeat(200))
    expect(textPages('')).toEqual([''])
  })
  it('reconnaît le texte, le son et la vidéo', () => {
    expect(isText({ name: 'notes.TXT', size: 10 })).toBe(true)
    expect(isText({ name: 'enorme.txt', size: MAX_TEXT + 1 })).toBe(false)
    expect(isText({ name: 'plan.dwg', size: 10 })).toBe(false)
    expect(media('cours.mp3')).toBe('audio')
    expect(media('essai.mp4')).toBe('video')
    expect(media('sans-extension')).toBeNull()
  })
})
