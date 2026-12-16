import { useEffect, useState } from 'react'
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, Alert, KeyboardAvoidingView, Platform } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { supabase } from '@/lib/supabase'
import { deleteAccount } from '@/lib/api'
import OutletPicker from '@/components/OutletPicker'
import {
  validateUsername, validateDisplayName, validateHomeOutlet, profileSaveErrorMessage,
} from '@/lib/profileFields'
import { notifyProfileCompleted } from '@/lib/profileStatus'

// First-run setup: username, display name, and home outlet are required before
// using the app (the root layout routes incomplete profiles here). Nothing is
// verified beyond format. Sign out / delete account stay reachable because a
// user who never finishes setup can't get to the Profile tab.
export default function SetupScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [outletId, setOutletId] = useState<number | null>(null)
  const [errors, setErrors] = useState({ username: '', displayName: '', outlet: '' })
  const [saving, setSaving] = useState(false)

  // Prefill anything already saved (e.g. a username from an older build).
  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return
      const { data } = await supabase.from('profiles').select('username, display_name, primary_zodaic_sign_id').eq('id', user.id).single()
      if (!data) return
      setUsername(data.username ?? '')
      setDisplayName(data.display_name ?? '')
      setOutletId(data.primary_zodaic_sign_id ?? null)
    })
  }, [])

  async function save() {
    const next = {
      username: validateUsername(username),
      displayName: validateDisplayName(displayName),
      outlet: validateHomeOutlet(outletId),
    }
    setErrors(next)
    if (next.username || next.displayName || next.outlet) return

    setSaving(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setSaving(false); return }
    const { error } = await supabase.from('profiles').upsert({
      id: user.id,
      username,
      display_name: displayName.trim(),
      primary_zodaic_sign_id: outletId,
    })
    setSaving(false)
    if (error) {
      if (error.code === '23505') setErrors((e) => ({ ...e, username: profileSaveErrorMessage(error) }))
      else Alert.alert('Error', profileSaveErrorMessage(error))
      return
    }
    notifyProfileCompleted()
    router.replace('/(tabs)/home')
  }

  function confirmDelete() {
    Alert.alert(
      'Delete Account',
      'This permanently deletes your account. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete', style: 'destructive', onPress: async () => {
            try { await deleteAccount() } catch { Alert.alert('Error', 'Could not delete your account. Please try again.') }
          },
        },
      ]
    )
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 24 }]} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Set up your profile</Text>
        <Text style={styles.subtitle}>Three quick things: how friends find you, and which outlet's take leads your news.</Text>

        <View style={styles.card}>
          <Text style={styles.label}>Username</Text>
          <TextInput
            style={[styles.input, errors.username ? styles.inputError : {}]}
            value={username}
            onChangeText={(v) => { setUsername(v); if (errors.username) setErrors((e) => ({ ...e, username: validateUsername(v) })) }}
            placeholder="your_username"
            placeholderTextColor="#555"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={30}
          />
          {errors.username ? <Text style={styles.fieldError}>{errors.username}</Text> : <Text style={styles.hint}>Unique handle others use to find you.</Text>}

          <Text style={styles.label}>Display Name</Text>
          <TextInput
            style={[styles.input, errors.displayName ? styles.inputError : {}]}
            value={displayName}
            onChangeText={(v) => { setDisplayName(v); if (errors.displayName) setErrors((e) => ({ ...e, displayName: validateDisplayName(v) })) }}
            placeholder="Your Name"
            placeholderTextColor="#555"
            maxLength={50}
          />
          {errors.displayName ? <Text style={styles.fieldError}>{errors.displayName}</Text> : <Text style={styles.hint}>Shown on your shares and profile.</Text>}

          <Text style={styles.label}>Home Outlet</Text>
          <Text style={styles.outletIntro}>Which paper do you want on your doorstep? It ranks your News feed and picks your go-to columnist. You can change it anytime in Profile.</Text>
          <OutletPicker selectedId={outletId} onSelect={(id) => { setOutletId(id); setErrors((e) => ({ ...e, outlet: '' })) }} />
          {errors.outlet ? <Text style={[styles.fieldError, styles.outletError]}>{errors.outlet}</Text> : <View style={styles.outletSpacer} />}

          <TouchableOpacity style={[styles.saveButton, saving && styles.saveButtonDisabled]} onPress={save} disabled={saving}>
            <Text style={styles.saveButtonText}>{saving ? 'Saving…' : 'Continue'}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.footer}>
          <TouchableOpacity onPress={() => supabase.auth.signOut()}>
            <Text style={styles.footerLink}>Sign out</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={confirmDelete}>
            <Text style={[styles.footerLink, styles.deleteLink]}>Delete account</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0d0d1a' },
  content: { padding: 24, paddingBottom: 40 },
  title: { color: '#fff', fontSize: 26, fontWeight: '800', marginBottom: 8 },
  subtitle: { color: '#888', fontSize: 15, lineHeight: 22, marginBottom: 24 },
  card: { backgroundColor: '#1a1a2e', borderRadius: 20, padding: 20, marginBottom: 16 },
  label: { color: '#9b59b6', fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 },
  input: {
    backgroundColor: '#0d0d1a',
    color: '#fff',
    borderRadius: 10,
    padding: 12,
    fontSize: 15,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#2a2a3e',
  },
  inputError: { borderColor: '#e74c3c' },
  hint: { color: '#555', fontSize: 12, marginTop: -12, marginBottom: 16 },
  fieldError: { color: '#e74c3c', fontSize: 12, marginTop: -12, marginBottom: 16 },
  outletIntro: { color: '#888', fontSize: 13, lineHeight: 19, marginBottom: 12 },
  outletError: { marginTop: 8 },
  outletSpacer: { height: 16 },
  saveButton: { backgroundColor: '#9b59b6', borderRadius: 12, padding: 14, alignItems: 'center' },
  saveButtonDisabled: { opacity: 0.4 },
  saveButtonText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  footer: { flexDirection: 'row', justifyContent: 'center', gap: 32, marginTop: 8 },
  footerLink: { color: '#888', fontSize: 14, fontWeight: '600' },
  deleteLink: { color: '#e74c3c' },
})
