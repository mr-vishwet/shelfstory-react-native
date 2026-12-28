import { THEMES } from './data'

export const COLORS = { cream: '#FFF6E9', ink: '#191410', brown: '#8B5E34', terra: '#E85D3D' }

export function themeFor(id) {
  return THEMES.find((t) => t.id === id) || THEMES[0]
}

// Solid background behind the theme photo. This must be set on the screen
// root (and the navigators) so a short theme photo can never leave a grey
// band at the bottom of a 390px phone screen — the midnight-green photo is
// landscape (1312x736) and the old root had no background at all.
export function bgFor(theme) {
  if (!theme) return '#191410'
  if (theme.id === 'midnight-green') return '#0e1f16'
  if (theme.id === 'academia') return '#141210'
  return theme.dark ? '#191410' : '#FFF6E9'
}

// Glass card colours per theme. Dark themes: dark translucent card, cream
// text. Light themes: cream translucent card, ink text. No real CSS
// backdrop blur in React Native, so a semi-transparent layer plus
// expo-blur (BlurView in components) does the glass effect.
// Opacities are deliberately high: text must pass WCAG AA over a busy
// theme photo, so cards/inputs/chips are near-solid, never a faint wash.
export function themeColors(theme) {
  if (theme.dark) {
    return {
      text: '#FFF6E9', muted: 'rgba(255,246,233,0.82)', card: 'rgba(25,20,16,0.72)',
      cardSolid: '#241c17', border: 'rgba(255,246,233,0.28)', chip: 'rgba(25,20,16,0.66)',
      inputBg: 'rgba(25,20,16,0.72)', barTrack: 'rgba(255,246,233,0.28)',
    }
  }
  return {
    text: '#191410', muted: 'rgba(25,20,16,0.72)', card: 'rgba(255,246,233,0.86)',
    cardSolid: '#FFF6E9', border: 'rgba(25,20,16,0.18)', chip: 'rgba(255,246,233,0.9)',
    inputBg: 'rgba(255,255,255,0.92)', barTrack: 'rgba(25,20,16,0.16)',
  }
}
