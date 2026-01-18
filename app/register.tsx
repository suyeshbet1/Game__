import React, { useEffect, useMemo, useRef, useState } from 'react'
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Platform, Alert } from 'react-native'
import { useRouter } from 'expo-router'
import { auth, db } from '../firebaseConfig'
import type { ConfirmationResult } from '@react-native-firebase/auth'
import { useThemeColors } from '../theme/colors'

export default function Register() {
  const router = useRouter()
  const colors = useThemeColors()
  const styles = useMemo(() => makeStyles(colors), [colors])
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const validate = () => {
    if (!email || !/.+@.+\..+/.test(email)) { setMessage('Enter a valid email'); return false }
    if (!password || password.length < 6) { setMessage('Password must be at least 6 characters'); return false }
    if (!/^[0-9]{6}$/.test(code)) { setMessage('Enter a 6-digit code') ; return false }
    return true
  }

  const onRegister = async () => {
    if (loading) return
    setMessage(null)
    if (!validate()) return
    setLoading(true)
    try {
      // create auth user with email/password
      const userCred = await auth().createUserWithEmailAndPassword(email.trim(), password)
      const user = userCred.user
      // store admin metadata in admins collection
      try {
        const ts = db.FieldValue?.serverTimestamp ? db.FieldValue.serverTimestamp() : new Date()
        await db().collection('admins').doc(user.uid).set({
          uid: user.uid,
          email: user.email ?? null,
          code: code,
          createdAt: ts,
          updatedAt: ts,
          active: true,
        }, { merge: true })
      } catch (e) {
        console.warn('failed to write admin doc', e)
      }
      Alert.alert('Registered', 'Admin registered successfully. Proceed to login.')
      router.replace('/login')
    } catch (e: any) {
      console.error('register failed', e)
      setMessage(e?.message ?? 'Registration failed')
    }
    setLoading(false)
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Register Admin (Email)</Text>
      <TextInput style={styles.input} placeholder="Email" placeholderTextColor={colors.muted} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
      <TextInput style={styles.input} placeholder="Password" placeholderTextColor={colors.muted} value={password} onChangeText={setPassword} secureTextEntry />
      <TextInput style={styles.input} placeholder="6-digit code" placeholderTextColor={colors.muted} value={code} onChangeText={(t) => setCode(t.replace(/[^0-9]/g,'').slice(0,6))} keyboardType="number-pad" />
      <TouchableOpacity style={styles.button} onPress={onRegister} disabled={loading}>
        <Text style={styles.buttonText}>{loading ? 'Registering…' : 'Register'}</Text>
      </TouchableOpacity>
      {message ? <Text style={styles.message}>{message}</Text> : null}
      <TouchableOpacity onPress={() => router.back()}>
        <Text style={styles.link}>Back</Text>
      </TouchableOpacity>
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
    button: { backgroundColor: colors.accent, padding: 12, borderRadius: 8, alignItems: 'center', marginTop: 4 },
    buttonText: { color: '#ffffff', fontWeight: '600' },
    link: { color: colors.accent, marginTop: 12, textAlign: 'center' },
    message: { color: colors.muted, marginTop: 12, textAlign: 'center' },
  })
