import React, { useEffect, useMemo, useState } from 'react'
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert } from 'react-native'
import { useRouter } from 'expo-router'
import { useThemeColors } from '../../theme/colors'
import { db } from '../../firebaseConfig'

export default function SetAdminCode() {
  const colors = useThemeColors()
  const styles = useMemo(() => makeStyles(colors), [colors])
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [code, setCode] = useState('')
  const [existing, setExisting] = useState<any | null>(null)

  // Use configured backdoor email if present, otherwise fall back to literal
  const backdoorEmail = process.env.EXPO_PUBLIC_BACKDOOR_EMAIL || 'suyash@gmail.com'

  useEffect(() => {
    let mounted = true
    async function fetchAdmin() {
      try {
        const snap = await db().collection('admins').where('email', '==', backdoorEmail).limit(1).get()
        if (!mounted) return
        if (!snap.empty) {
          const doc = snap.docs[0]
          setExisting({ id: doc.id, ...doc.data() })
          setCode(String(doc.data()?.code ?? ''))
        }
      } catch (e) {
        console.warn('failed to fetch admin doc', e)
      }
    }
    fetchAdmin()
    return () => { mounted = false }
  }, [backdoorEmail])

  const validate = () => /^[0-9]{6}$/.test(code)

  const onSave = async () => {
    if (loading) return
    if (!validate()) { Alert.alert('Invalid', 'Enter a 6-digit code'); return }
    setLoading(true)
    try {
      const ts = db.FieldValue?.serverTimestamp ? db.FieldValue.serverTimestamp() : new Date()
      if (existing?.id) {
        await db().collection('admins').doc(existing.id).set({ code: String(code), updatedAt: ts, active: true }, { merge: true })
      } else {
        await db().collection('admins').add({ uid: null, email: backdoorEmail, code: String(code), createdAt: ts, updatedAt: ts, active: true })
      }
      Alert.alert('Saved', 'Admin code saved successfully')
      router.back()
    } catch (e) {
      console.error('failed to save admin code', e)
      Alert.alert('Error', 'Failed to save admin code')
    }
    setLoading(false)
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Set Admin Code</Text>
      {/* <Text style={styles.hint}>Backdoor admin email: {backdoorEmail}</Text> */}
      <TextInput
        style={styles.input}
        placeholder="6-digit code"
        placeholderTextColor={colors.muted}
        value={code}
        keyboardType="number-pad"
        onChangeText={(t) => setCode(t.replace(/[^0-9]/g, '').slice(0,6))}
      />
      <TouchableOpacity style={styles.button} onPress={onSave} disabled={loading}>
        <Text style={styles.buttonText}>{loading ? 'Saving…' : 'Save Code'}</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => router.back()}>
        <Text style={styles.link}>Back</Text>
      </TouchableOpacity>
    </View>
  )
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) =>
  StyleSheet.create({
    container: { flex: 1, padding: 24, backgroundColor: colors.background, justifyContent: 'center' },
    title: { color: colors.text, fontSize: 22, fontWeight: '700', marginBottom: 8, textAlign: 'center' },
    hint: { color: colors.muted, marginBottom: 12, textAlign: 'center' },
    input: {
      backgroundColor: colors.card,
      color: colors.text,
      padding: 12,
      borderRadius: 8,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: colors.border,
    },
    button: { backgroundColor: '#8e2fe6ff', padding: 12, borderRadius: 8, alignItems: 'center', marginTop: 4 },
    buttonText: { color: '#fff', fontWeight: '600' },
    link: { color: colors.accent, marginTop: 12, textAlign: 'center' },
  })
