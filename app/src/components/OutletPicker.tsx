import { View, Text, TouchableOpacity, StyleSheet } from 'react-native'
import { ZODAIC_SIGNS } from '@/constants/signs'
import { PERSONA_BY_SIGN_ID } from '@/constants/personas'

interface Props {
  selectedId: number | null
  onSelect: (signId: number) => void
}

// The 12 outlets as a list to choose a "home outlet" from: outlet, columnist,
// and beat. The choice is stored as profiles.primary_zodaic_sign_id, which ranks
// the News feed and picks the default columnist. Used by first-run setup and
// Profile; replaces the birth date that used to set it.
export default function OutletPicker({ selectedId, onSelect }: Props) {
  return (
    <View style={styles.list}>
      {ZODAIC_SIGNS.map((s) => {
        const p = PERSONA_BY_SIGN_ID[s.id]
        const selected = s.id === selectedId
        return (
          <TouchableOpacity
            key={s.id}
            style={[styles.row, selected && { borderColor: s.color, backgroundColor: s.color + '1a' }]}
            onPress={() => onSelect(s.id)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
          >
            <Text style={styles.symbol}>{s.symbol}</Text>
            <View style={styles.text}>
              <Text style={[styles.outlet, selected && { color: s.color }]}>{s.name}</Text>
              {p ? <Text style={styles.columnist}>{p.avatar} {p.fullName} · {p.column}</Text> : null}
              <Text style={styles.beat} numberOfLines={1}>{s.characteristics.slice(0, 3).join(' · ')}</Text>
            </View>
            {selected ? <Text style={[styles.check, { color: s.color }]}>✓</Text> : null}
          </TouchableOpacity>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#2a2a3e', backgroundColor: '#0d0d1a',
  },
  symbol: { fontSize: 24 },
  text: { flex: 1 },
  outlet: { color: '#fff', fontSize: 15, fontWeight: '700' },
  columnist: { color: '#aaa', fontSize: 12, marginTop: 2 },
  beat: { color: '#666', fontSize: 12, marginTop: 2 },
  check: { fontSize: 18, fontWeight: '800' },
})
