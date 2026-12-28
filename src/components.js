import React, { useState } from 'react'
import { View, Text, Image, TouchableOpacity, StyleSheet } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path, Circle, G } from 'react-native-svg'
import { BlurView } from 'expo-blur'
import { COLORS, themeFor, themeColors } from './theme'
import { COVERS } from './data'
import { pct, useStore } from './store'

// Smooth area chart: Catmull-Rom points converted to cubic beziers, with a
// translucent fill under the line. Pure SVG — no bar columns.
export function AreaChart({ c, data, height = 140 }) {
  const W = 326
  const H = height
  const padL = 6
  const padR = 6
  const padT = 14
  const padB = 22
  const max = Math.max(...data.map((d) => d.n), 1)
  const xs = data.map((_, i) => padL + (i * (W - padL - padR)) / (data.length - 1))
  const ys = data.map((d) => padT + (1 - d.n / max) * (H - padT - padB))
  let line = `M ${xs[0]} ${ys[0]}`
  for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[Math.max(0, i - 1)], y0 = ys[Math.max(0, i - 1)]
    const x1 = xs[i], y1 = ys[i]
    const x2 = xs[i + 1], y2 = ys[i + 1]
    const x3 = xs[Math.min(xs.length - 1, i + 2)], y3 = ys[Math.min(ys.length - 1, i + 2)]
    const c1x = x1 + (x2 - x0) / 6, c1y = y1 + (y2 - y0) / 6
    const c2x = x2 - (x3 - x1) / 6, c2y = y2 - (y3 - y1) / 6
    line += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${x2} ${y2}`
  }
  const area = `${line} L ${xs[xs.length - 1]} ${H - padB} L ${xs[0]} ${H - padB} Z`
  return (
    <View>
      <Svg width={W} height={H}>
        <Path d={area} fill={COLORS.terra} opacity={0.22} />
        <Path d={line} fill="none" stroke={COLORS.terra} strokeWidth={2.5} strokeLinecap="round" />
        {data.map((d, i) => (
          <G key={d.m}>
            <Circle cx={xs[i]} cy={ys[i]} r={d.n === max ? 5 : 3.5} fill={COLORS.terra} stroke="#FFF6E9" strokeWidth={1.5} />
          </G>
        ))}
      </Svg>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 2 }}>
        {data.map((d) => (
          <Text key={d.m} style={{ fontFamily: 'Inter', fontSize: 9, color: c.muted, width: 26, textAlign: 'center' }}>{d.m}</Text>
        ))}
      </View>
    </View>
  )
}

// Donut: one SVG circle per segment, drawn with strokeDasharray so the
// segments join into a ring. Centre label sits on top in RN text.
export function Donut({ segments, size = 150, thickness = 22, centerTop, centerBottom, centerColor = '#FFF6E9', centerMuted = 'rgba(255,246,233,0.75)' }) {
  const r = (size - thickness) / 2
  const circ = 2 * Math.PI * r
  const total = segments.reduce((s, g) => s + g.pct, 0) || 100
  let offset = 0
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(128,128,128,0.25)" strokeWidth={thickness} />
        {segments.map((g) => {
          const frac = g.pct / total
          const dash = frac * circ
          const el = (
            <Circle key={g.name} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={g.color} strokeWidth={thickness}
              strokeDasharray={`${Math.max(0, dash - 2)} ${circ - dash + 2}`} strokeDashoffset={-offset} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
          )
          offset += dash
          return el
        })}
      </Svg>
      <Text style={{ fontFamily: 'Fraunces', fontSize: 24, fontWeight: '700', color: centerColor }}>{centerTop}</Text>
      <Text style={{ fontFamily: 'Inter', fontSize: 12, color: centerMuted }}>{centerBottom}</Text>
    </View>
  )
}

// Circular progress ring (0-100). Centre text is RN text over the SVG.
export function ProgressRing({ c, value, size = 84, stroke = 8, centerColor }) {
  const r = (size - stroke) / 2
  const circ = 2 * Math.PI * r
  const frac = Math.min(100, Math.max(0, value)) / 100
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={c.barTrack} strokeWidth={stroke} />
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={COLORS.terra} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={`${frac * circ} ${circ}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </Svg>
      <Text style={{ fontFamily: 'Fraunces', fontSize: 19, fontWeight: '700', color: centerColor || c.text }}>{value}%</Text>
    </View>
  )
}

export function Stars({ rating, size = 13 }) {
  if (!rating) return null
  const full = Math.round(rating)
  return <Text style={{ fontFamily: 'Inter', fontSize: size, color: COLORS.terra }}>{'★'.repeat(full)}{'☆'.repeat(5 - full)} {rating}</Text>
}

// Glass card: semi-transparent layer + expo-blur (no real CSS backdrop
// blur exists in React Native, this is the standard substitute).
export function Glass({ c, style, children }) {
  return (
    <View style={[{ borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: c.border }, style]}>
      <BlurView intensity={60} tint={c.text === '#FFF6E9' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      <View style={{ backgroundColor: c.card, padding: 16 }}>{children}</View>
    </View>
  )
}

export function H({ c, children, style }) {
  return <Text style={[{ fontFamily: 'Fraunces', fontSize: 26, color: c.text, fontWeight: '700' }, style]}>{children}</Text>
}
export function Sub({ c, children, style }) {
  return <Text style={[{ fontFamily: 'Inter', fontSize: 14, color: c.muted, lineHeight: 20 }, style]}>{children}</Text>
}
// Buttons are always solid, never ghost: primary is terracotta with white
// text, secondary is a solid theme panel with theme text and a terracotta
// border — readable over any theme photo. Min height 44px (tap target).
// `disabled` dims the button and blocks the press: a button with nothing
// selected must show as disabled, never silently do nothing.
export function Btn({ label, onPress, primary, style, disabled }) {
  const { state } = useStore()
  const c = themeColors(themeFor(state.theme))
  return (
    <TouchableOpacity disabled={disabled} onPress={onPress} style={[{ backgroundColor: primary ? COLORS.terra : c.cardSolid, borderWidth: 1, borderColor: primary ? COLORS.terra : COLORS.terra, borderRadius: 999, paddingVertical: 12, paddingHorizontal: 18, minHeight: 44, justifyContent: 'center', alignItems: 'center', opacity: disabled ? 0.45 : 1 }, style]}>
      <Text style={{ fontFamily: 'Inter', fontWeight: '700', fontSize: 14, color: primary ? '#fff' : c.text }}>{label}</Text>
    </TouchableOpacity>
  )
}
// Chips are solid too (near-solid theme panel), with a 44px tap target.
export function Chip({ c, label, active, onPress }) {
  return (
    <TouchableOpacity onPress={onPress} style={{ backgroundColor: active ? COLORS.terra : c.chip, borderWidth: 1, borderColor: active ? COLORS.terra : c.border, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center', marginRight: 8, marginBottom: 8 }}>
      <Text style={{ fontFamily: 'Inter', fontSize: 13, color: active ? '#fff' : c.text }}>{label}</Text>
    </TouchableOpacity>
  )
}
export function Bar({ c, value, style }) {
  return (
    <View style={[{ height: 8, borderRadius: 4, backgroundColor: c.barTrack, overflow: 'hidden' }, style]}>
      <View style={{ width: `${Math.min(100, Math.max(0, value))}%`, height: '100%', backgroundColor: COLORS.terra, borderRadius: 4 }} />
    </View>
  )
}

export function coverSource(book) {
  if (book.coverUri) return { uri: book.coverUri }
  if (book.coverUrl) return { uri: book.coverUrl }
  if (book.cover && COVERS[book.cover]) return COVERS[book.cover]
  return null
}

// Real cover if there is one, otherwise a plain title/author placeholder
// in the app colours, never a fake book cover. The title tile sits BEHIND
// the remote image: while the image is still loading the tile shows (no
// blank box), and on any load error the image is dropped and the tile
// stays — a dead Open Library cover never leaves a broken-image box.
export function Cover({ book, w = 72, h = 108, style }) {
  const src = coverSource(book)
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const tile = (
    <View style={[{ width: w, height: h, borderRadius: 8, backgroundColor: book.color || COLORS.brown, padding: 6, justifyContent: 'center' }, style]}>
      <Text style={{ fontFamily: 'Fraunces', color: '#FFF6E9', fontSize: 12, fontWeight: '700' }} numberOfLines={3}>{book.title}</Text>
      <Text style={{ fontFamily: 'Inter', color: 'rgba(255,246,233,0.8)', fontSize: 9, marginTop: 4 }} numberOfLines={2}>{book.author}</Text>
    </View>
  )
  if (!src || failed) return tile
  return (
    <View style={[{ width: w, height: h, borderRadius: 8, overflow: 'hidden' }, style]}>
      {tile}
      <Image source={src} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} style={[StyleSheet.absoluteFill, { opacity: loaded ? 1 : 0 }]} resizeMode="cover" />
    </View>
  )
}

export function SourceBadge({ c, source }) {
  const label = source === 'ebook' ? 'Free Ebook · Read Now' : 'Paperback · Manual Log'
  return (
    <View style={{ backgroundColor: COLORS.terra, borderRadius: 999, paddingVertical: 3, paddingHorizontal: 8, alignSelf: 'flex-start' }}>
      <Text style={{ fontFamily: 'Inter', fontSize: 10, fontWeight: '700', color: '#fff' }}>{label}</Text>
    </View>
  )
}

// In-app confirm modal. react-native-web's Alert.alert() is a literal
// no-op (static alert() {}), so confirmations built on it silently do
// nothing on web — Remove never removed, and "Added" never showed. This
// modal is real UI on every platform.
export function ConfirmModal({ c, title, message, confirmLabel, onConfirm, onCancel }) {
  const insets = useSafeAreaInsets()
  return (
    <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(8,6,4,0.72)', alignItems: 'center', justifyContent: 'center', padding: 24, paddingTop: 24 + insets.top, paddingBottom: 24 + insets.bottom, zIndex: 50 }}>
      <View style={{ width: '100%', maxWidth: 340, backgroundColor: c.cardSolid, borderWidth: 1, borderColor: c.border, borderRadius: 18, padding: 20 }}>
        <Text style={{ fontFamily: 'Fraunces', fontSize: 22, color: c.text, fontWeight: '700' }}>{title}</Text>
        <Text style={{ fontFamily: 'Inter', fontSize: 14, color: c.muted, lineHeight: 20, marginTop: 8 }}>{message}</Text>
        <View style={{ flexDirection: 'row', marginTop: 16 }}>
          <TouchableOpacity onPress={onCancel} style={{ flex: 1, marginRight: 6, borderWidth: 1, borderColor: c.border, backgroundColor: c.cardSolid, borderRadius: 999, paddingVertical: 12, minHeight: 44, justifyContent: 'center', alignItems: 'center' }}>
            <Text style={{ fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: c.text }}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onConfirm} style={{ flex: 1, marginLeft: 6, backgroundColor: COLORS.terra, borderRadius: 999, paddingVertical: 12, minHeight: 44, justifyContent: 'center', alignItems: 'center' }}>
            <Text style={{ fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: '#fff' }}>{confirmLabel}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  )
}

export function BookRow({ c, book, onPress }) {
  return (
    <TouchableOpacity onPress={onPress} style={{ flexDirection: 'row', marginBottom: 14 }}>
      <Cover book={book} />
      <View style={{ flex: 1, marginLeft: 12, justifyContent: 'center' }}>
        <Text style={{ fontFamily: 'Fraunces', fontSize: 16, color: c.text, fontWeight: '700' }} numberOfLines={2}>{book.title}</Text>
        <Text style={{ fontFamily: 'Inter', fontSize: 13, color: c.muted, marginTop: 2 }}>{book.author}{book.rating ? ` · ${book.rating} ★` : ''}</Text>
        <Bar c={c} value={pct(book)} style={{ marginTop: 8 }} />
        <Text style={{ fontFamily: 'Inter', fontSize: 12, color: c.muted, marginTop: 4 }}>{pct(book)}% · {book.pagesRead || 0} of {book.pages} pages</Text>
        <View style={{ marginTop: 6 }}><SourceBadge c={c} source={book.source} /></View>
      </View>
    </TouchableOpacity>
  )
}
