// Rules for the three required profile fields (username, display name, home
// outlet), shared by the first-run setup screen and the Profile tab. Nothing is
// verified beyond format.

export function validateUsername(value: string): string {
  if (!value.trim()) return 'Username is required.'
  if (/\s/.test(value)) return 'Username cannot contain spaces.'
  if (!/^[a-zA-Z0-9_]+$/.test(value)) return 'Only letters, numbers, and underscores allowed.'
  if (value.length < 3) return 'Username must be at least 3 characters.'
  if (value.length > 30) return 'Username must be 30 characters or fewer.'
  return ''
}

export function validateDisplayName(value: string): string {
  const v = value.trim()
  if (!v) return 'Display name is required.'
  if (v.length > 50) return 'Display name must be 50 characters or fewer.'
  return ''
}

export function validateHomeOutlet(signId: number | null): string {
  return signId ? '' : 'Pick a home outlet.'
}

// Birth date is no longer asked for; older accounts may still have one stored.
export function isProfileComplete(p: { username?: string | null; display_name?: string | null; primary_zodaic_sign_id?: number | null } | null): boolean {
  return !!(p?.username && p.display_name && p.primary_zodaic_sign_id)
}

// Turns a Supabase error from saving a profile into a user-facing message.
export function profileSaveErrorMessage(error: { code?: string; message?: string }): string {
  if (error.code === '23505') return 'That username is taken. Try another.'
  return error.message ?? 'Could not save your profile. Try again.'
}
