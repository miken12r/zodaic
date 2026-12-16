import { useState, useCallback, useRef } from 'react'
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, TouchableOpacity } from 'react-native'
import { supabase } from '@/lib/supabase'
import { fetchWebstrologyReading, PortAilsResult, ReadingTopic } from '@/lib/api'
import { SIGN_BY_ID, ZODAIC_SIGNS, dropThe, toOutletNames } from '@/constants/signs'
import { useFocusEffect, useRouter } from 'expo-router'
import SignDetailModal from '@/components/SignDetailModal'

function formatUpdated(generatedAt: string): string {
  const d = new Date(generatedAt)
  const date = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  return `Updated ${date} · ${time}`
}

const LABEL_COLORS: Record<string, string> = {
  Excellent: '#2ecc71',
  Good: '#9b59b6',
  Neutral: '#888',
  Challenging: '#e67e22',
  Avoid: '#e74c3c',
}

export default function PortAilsScreen() {
  const [loading, setLoading] = useState(true)
  const [primarySignId, setPrimarySignId] = useState<number | null>(null)
  const [portails, setPortails] = useState<PortAilsResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selectedSignId, setSelectedSignId] = useState<number | null>(null)
  const router = useRouter()
  const hasReading = useRef(false)

  useFocusEffect(useCallback(() => {
    // The reading is a quick table read now, so only the first load shows the
    // full-screen spinner; later visits refresh in place.
    if (!hasReading.current) setLoading(true)
    setError(null)

    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return

      const { data: profile } = await supabase
        .from('profiles')
        .select('primary_zodaic_sign_id')
        .eq('id', user.id)
        .single()

      if (!profile?.primary_zodaic_sign_id) {
        setError('Complete your profile to unlock Webstrology.')
        setLoading(false)
        return
      }

      setPrimarySignId(profile.primary_zodaic_sign_id)

      try {
        const reading = await fetchWebstrologyReading(profile.primary_zodaic_sign_id)
        if (reading) {
          setPortails(reading)
          hasReading.current = true
        }
        else setError('Could not load your Webstrology reading. Try again later.')
      } catch (e) {
        console.warn('[Webstrology] reading failed to load', e)
        setError('Could not load your Webstrology reading. Try again later.')
      }

      setLoading(false)
    })
  }, []))

  // Seek/Avoid open Sites → Ask a columnist with the reading's voice and search terms.
  // Older readings have no topic: use the sign the advice names (or the reader's
  // own) and leave the search for them to type.
  function handleAdviceTap(advice: string, topic: ReadingTopic | null) {
    const signId = topic?.sign_id
      ?? ZODAIC_SIGNS.find((s) => advice.includes(s.legacy_name) || advice.includes(dropThe(s.legacy_name)))?.id
      ?? primarySignId
    if (!signId) return
    router.push({ pathname: '/(tabs)/sites', params: { askSignId: String(signId), askQuery: topic?.query ?? '' } })
  }

  function handleSignTap(signId: number) {
    router.push({ pathname: '/(tabs)/discover', params: { signId: String(signId) } })
  }

  const primarySign = primarySignId ? SIGN_BY_ID[primarySignId] : null

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#9b59b6" size="large" />
        <Text style={styles.loadingText}>Reading the digital cosmos...</Text>
      </View>
    )
  }

  if (error || !portails) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>{error ?? 'Something went wrong.'}</Text>
      </View>
    )
  }

  const best = portails.compatibility.slice(0, 3)
  const worst = portails.compatibility.slice(-3).reverse()
  const all = portails.compatibility

  return (
    <>
    <View style={styles.screen}>
      <View style={styles.fixedHeader}>
        <Text style={styles.title}>Webstrology</Text>
        {primarySign && (
          <Text style={styles.subtitle}>
            <Text style={{ color: primarySign.color }}>{primarySign.symbol} {primarySign.name}</Text>
            {' '}· Today's internet guidance
          </Text>
        )}
      </View>
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {portails.generated_at && (
        <Text style={styles.updatedText}>{formatUpdated(portails.generated_at)}</Text>
      )}
      <View style={styles.adviceCard}>
        <TouchableOpacity onPress={() => handleAdviceTap(portails.best_advice, portails.best_topic)}>
          <Text style={styles.adviceLabel}>✦ Seek</Text>
          <Text style={styles.adviceText}>{toOutletNames(portails.best_advice)}</Text>
          <Text style={styles.adviceHint}>Ask a columnist ›</Text>
        </TouchableOpacity>
        <View style={styles.adviseDivider} />
        <TouchableOpacity onPress={() => handleAdviceTap(portails.avoid_advice, portails.avoid_topic)}>
          <Text style={styles.adviceLabel}>✕ Avoid</Text>
          <Text style={styles.adviceText}>{toOutletNames(portails.avoid_advice)}</Text>
          <Text style={styles.adviceHint}>Ask a columnist ›</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.sectionTitle}>Best Matches Today</Text>
      {best.map((c) => {
        const sign = SIGN_BY_ID[c.sign_id]
        if (!sign) return null
        return (
          <TouchableOpacity key={c.sign_id} style={[styles.matchCard, { borderColor: sign.color }]} onPress={() => handleSignTap(c.sign_id)} onLongPress={() => setSelectedSignId(c.sign_id)}>
            <View style={styles.matchHeader}>
              <Text style={styles.matchSymbol}>{sign.symbol}</Text>
              <View style={styles.matchInfo}>
                <Text style={[styles.matchName, { color: sign.color }]}>{sign.name}</Text>
                <Text style={styles.matchAnalog}>Digital {sign.traditional_analog}</Text>
              </View>
              <View style={[styles.scoreBadge, { backgroundColor: LABEL_COLORS[c.label] ?? '#888' }]}>
                <Text style={styles.scoreText}>{c.score}</Text>
              </View>
            </View>
            <Text style={styles.reasoning}>{toOutletNames(c.reasoning)}</Text>
            {c.example && (
              <Text style={styles.exampleSite} numberOfLines={1}>e.g. {c.example.title}</Text>
            )}
          </TouchableOpacity>
        )
      })}

      <Text style={styles.sectionTitle}>Approach with Caution</Text>
      {worst.map((c) => {
        const sign = SIGN_BY_ID[c.sign_id]
        if (!sign) return null
        return (
          <TouchableOpacity key={c.sign_id} style={[styles.matchCard, { borderColor: '#2a2a3e' }]} onPress={() => handleSignTap(c.sign_id)} onLongPress={() => setSelectedSignId(c.sign_id)}>
            <View style={styles.matchHeader}>
              <Text style={styles.matchSymbol}>{sign.symbol}</Text>
              <View style={styles.matchInfo}>
                <Text style={styles.matchNameMuted}>{sign.name}</Text>
                <Text style={styles.matchAnalog}>Digital {sign.traditional_analog}</Text>
              </View>
              <View style={[styles.scoreBadge, { backgroundColor: LABEL_COLORS[c.label] ?? '#888' }]}>
                <Text style={styles.scoreText}>{c.score}</Text>
              </View>
            </View>
            <Text style={styles.reasoning}>{toOutletNames(c.reasoning)}</Text>
          </TouchableOpacity>
        )
      })}

      <Text style={styles.sectionTitle}>Full Compatibility Chart</Text>
      <View style={styles.chartCard}>
        {/* Your own sign, pinned and unscored — the reading rates the other 11. */}
        {primarySign && (
          <TouchableOpacity style={[styles.chartRow, styles.chartOwnRow]} onPress={() => handleSignTap(primarySign.id)} onLongPress={() => setSelectedSignId(primarySign.id)}>
            <Text style={styles.chartRank}>✦</Text>
            <Text style={styles.chartSymbol}>{primarySign.symbol}</Text>
            <Text style={[styles.chartName, { color: primarySign.color }]}>{primarySign.name}</Text>
            <Text style={styles.chartOwnLabel}>your sign</Text>
          </TouchableOpacity>
        )}
        {all.map((c, i) => {
          const sign = SIGN_BY_ID[c.sign_id]
          if (!sign) return null
          return (
            <TouchableOpacity key={c.sign_id} style={styles.chartRow} onPress={() => handleSignTap(c.sign_id)} onLongPress={() => setSelectedSignId(c.sign_id)}>
              <Text style={styles.chartRank}>{i + 1}</Text>
              <Text style={styles.chartSymbol}>{sign.symbol}</Text>
              <Text style={styles.chartName}>{sign.name}</Text>
              <View style={styles.chartBarContainer}>
                <View style={[styles.chartBar, { width: `${c.score}%` as any, backgroundColor: LABEL_COLORS[c.label] ?? '#888' }]} />
              </View>
              <Text style={[styles.chartScore, { color: LABEL_COLORS[c.label] ?? '#888' }]}>{c.score}</Text>
            </TouchableOpacity>
          )
        })}
      </View>
    </ScrollView>
    </View>
    <SignDetailModal signId={selectedSignId} onClose={() => setSelectedSignId(null)} />
    </>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0d0d1a' },
  fixedHeader: { paddingHorizontal: 24, paddingTop: 60, backgroundColor: '#0d0d1a' },
  container: { flex: 1, backgroundColor: '#0d0d1a' },
  content: { padding: 24, paddingTop: 12, paddingBottom: 40 },
  center: { flex: 1, backgroundColor: '#0d0d1a', justifyContent: 'center', alignItems: 'center', padding: 32, gap: 16 },
  loadingText: { color: '#9b59b6', fontSize: 15 },
  errorText: { color: '#666', fontSize: 15, textAlign: 'center' },
  title: { fontSize: 28, fontWeight: '800', color: '#fff', marginBottom: 4 },
  subtitle: { fontSize: 14, color: '#888', marginBottom: 20 },
  updatedText: { color: '#666', fontSize: 12, marginBottom: 10 },
  adviceCard: { backgroundColor: '#1a1a2e', borderRadius: 16, padding: 18, marginBottom: 24, borderWidth: 1, borderColor: '#2a2a3e' },
  adviceLabel: { color: '#9b59b6', fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 },
  adviceText: { color: '#ddd', fontSize: 14, lineHeight: 20 },
  adviceHint: { color: '#9b59b6', fontSize: 12, marginTop: 6, textAlign: 'right' },
  adviseDivider: { height: 1, backgroundColor: '#2a2a3e', marginVertical: 12 },
  sectionTitle: { color: '#9b59b6', fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 12, marginTop: 8 },
  matchCard: { backgroundColor: '#1a1a2e', borderRadius: 16, padding: 16, marginBottom: 10, borderWidth: 1 },
  matchHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  matchSymbol: { fontSize: 28, marginRight: 12 },
  matchInfo: { flex: 1 },
  matchName: { fontSize: 16, fontWeight: '700' },
  matchNameMuted: { fontSize: 16, fontWeight: '700', color: '#aaa' },
  matchAnalog: { color: '#555', fontSize: 12 },
  scoreBadge: { borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4, minWidth: 40, alignItems: 'center' },
  scoreText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  reasoning: { color: '#bbb', fontSize: 13, lineHeight: 19 },
  exampleSite: { color: '#555', fontSize: 11, marginTop: 6 },
  chartCard: { backgroundColor: '#1a1a2e', borderRadius: 16, padding: 16 },
  chartRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12, gap: 8 },
  chartOwnRow: { paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: '#2a2a3e' },
  chartOwnLabel: { flex: 1, color: '#888', fontSize: 12, fontStyle: 'italic' },
  chartRank: { color: '#555', fontSize: 12, width: 18, textAlign: 'right' },
  chartSymbol: { fontSize: 16, width: 24 },
  chartName: { color: '#ccc', fontSize: 12, width: 90 },
  chartBarContainer: { flex: 1, height: 6, backgroundColor: '#2a2a3e', borderRadius: 3, overflow: 'hidden' },
  chartBar: { height: 6, borderRadius: 3 },
  chartScore: { fontSize: 12, fontWeight: '700', width: 28, textAlign: 'right' },
})
