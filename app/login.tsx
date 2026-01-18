import React, { useEffect, useMemo, useRef, useState } from 'react'
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Platform } from 'react-native'
import { useRouter } from 'expo-router'
import { auth, db } from '../firebaseConfig'
import type { ConfirmationResult } from '@react-native-firebase/auth'
import { useThemeColors } from '../theme/colors'

export default function Login() {
  const router = useRouter()
  const colors = useThemeColors()
  const styles = useMemo(() => makeStyles(colors), [colors])
  const [code, setCode] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    if (__DEV__ && process.env.EXPO_PUBLIC_TEST_CODE) setCode(process.env.EXPO_PUBLIC_TEST_CODE)
  }, [])

  const onSubmitCode = async () => {
    if (loading) return
    setMessage(null)
    if (!/^[0-9]{6}$/.test(code)) { setMessage('Enter a 6-digit code'); return }
    setLoading(true)
    try {
      // verify code exists in admins collection and is active
      const snap = await db().collection('admins').where('code', '==', String(code)).where('active', '==', true).limit(1).get()
      if (snap.empty) {
        setMessage('Invalid code')
        setLoading(false)
        return
      }
      // use configured backdoor credentials to sign in
      const backdoorEmail = 'suyash@gmail.com'
      const backdoorPass = '123450'
      if (!backdoorEmail || !backdoorPass) {
        setMessage('Backdoor credentials not configured')
        setLoading(false)
        return
      }
      await auth().signInWithEmailAndPassword(backdoorEmail, backdoorPass)
      // verify custom claim 'admin' is present on the signed-in user
      const current = auth().currentUser
      if (current) {
        try {
          const idTokenResult = await current.getIdTokenResult()
          const isAdmin = Boolean(idTokenResult?.claims?.admin)
          if (!isAdmin) {
            await auth().signOut()
            setMessage('Access denied: not an admin')
            setLoading(false)
            return
          }
        } catch (err) {
          console.error('failed to verify custom claims', err)
          await auth().signOut()
          setMessage('Access denied')
          setLoading(false)
          return
        }
      } else {
        setMessage('Login failed')
        setLoading(false)
        return
      }
      router.replace('/dashboard')
    } catch (e: any) {
      console.error('code login failed', e)
      setMessage(e?.message ?? 'Login failed')
    }
    setLoading(false)
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Admin Login (Code)</Text>
      <TextInput style={styles.input} placeholder="Enter 6-digit code" placeholderTextColor={colors.muted} keyboardType="number-pad" value={code} onChangeText={(t) => setCode(t.replace(/[^0-9]/g,'').slice(0,6))} />
      <TouchableOpacity style={styles.button} onPress={onSubmitCode} disabled={loading}>
        <Text style={styles.buttonText}>{loading ? 'Checking…' : 'OK'}</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => router.push('/register')}>
        {/* <Text style={styles.link}>Register new admin</Text> */}
      </TouchableOpacity>
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  )
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) =>
  StyleSheet.create({
    container: { flex: 1, padding: 24, backgroundColor: colors.background, justifyContent: 'center' },
    title: { color: colors.text, fontSize: 24, fontWeight: '700', marginBottom: 16, textAlign: 'center' },
    hint: { color: colors.muted, marginBottom: 8, textAlign: 'center' },
    input: {
      backgroundColor: colors.card,
      color: colors.text,
      padding: 12,
      borderRadius: 8,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: colors.border,
    },
    button: { backgroundColor: '#871ff0ff', padding: 12, borderRadius: 8, alignItems: 'center', marginTop: 4 },
    buttonText: { color: '#ffffff', fontWeight: '600' },
    link: { color: colors.accent, marginTop: 12, textAlign: 'center' },
    message: { color: colors.muted, marginTop: 12, textAlign: 'center' }, 
  });
