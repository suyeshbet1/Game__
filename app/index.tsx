import React, { useMemo, useRef, useState } from 'react'
import { View, Text, StyleSheet, Pressable, Platform } from 'react-native'
import * as LocalAuthentication from 'expo-local-authentication'
import { useRouter } from 'expo-router'
import { useThemeColors } from '../theme/colors'
import { MaterialCommunityIcons } from '@expo/vector-icons'

export default function Index() {
  const router = useRouter()
  const colors = useThemeColors()
  const styles = useMemo(() => makeStyles(colors), [colors])
  const [authorized, setAuthorized] = useState<boolean | null>(null)
  const [error, setError] = useState<string | null>(null)

  // last tap timestamp to detect double-tap
  const lastTap = useRef<number | null>(null)

  const handleAuth = async () => {
    setError(null)
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync()
      const isEnrolled = await LocalAuthentication.isEnrolledAsync()
      if (!hasHardware || !isEnrolled) {
        setError('Biometric authentication not available on this device.')
        return
      }
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Authenticate to continue',
        fallbackLabel: Platform.OS === 'ios' ? 'Use device passcode' : 'Use device PIN',
      })
      if (result.success) {
        setAuthorized(true)
        router.replace('/login')
      } else {
        setAuthorized(false)
        setError('Authentication failed. Please try again.')
      }
    } catch (e: any) {
      setError(e?.message ?? 'Unexpected error during authentication')
    }
  }

  // Detect double-tap (two taps within 300ms)
  const handlePress = () => {
    const now = Date.now()
    if (lastTap.current && now - lastTap.current < 300) {
      // double-tap detected
      handleAuth()
      lastTap.current = null
    } else {
      lastTap.current = now
    }
  }

  // Render an error-style UI similar to the uploaded image.
  return (
    <Pressable style={styles.container} onPress={handlePress}>
      <View style={styles.inner}>
        <View style={styles.iconWrap}>
          <View style={styles.iconCircle}>
            <MaterialCommunityIcons name="alert" size={72} color="#ff3b30" />
          </View>
        </View>

        <Text style={styles.errorTitle}>ERROR</Text>

        <Text style={styles.mainText}>Failed to load script</Text>
        <Text style={styles.subText}>close and re open the app..</Text>

        {error ? <Text style={styles.authError}>{error}</Text> : null}

        <View style={styles.footer}>
          <Text style={styles.footerText}>Error Code:screen/lgin file not found</Text>
        </View>
      </View>
    </Pressable>
  )
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) =>
  StyleSheet.create({
    container: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'flex-start',
      backgroundColor: '#2f2f2f',
      paddingHorizontal: 24,
      paddingTop: 120,
    },
    inner: {
      width: '100%',
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconWrap: {
      marginBottom: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconCircle: {
      width: 130,
      height: 130,
      borderRadius: 65,
      backgroundColor: '#4b2b2b',
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 90,
    },
    errorTitle: {
      marginTop: 16,
      fontSize: 42,
      fontWeight: '800',
      color: '#ff3b30',
      letterSpacing: 2,
    },
    mainText: {
      marginTop: 14,
      fontSize: 22,
      color: '#ffffff',
      fontWeight: '800',
    },
    subText: {
      marginTop: 20,
      fontSize: 14,
      color: '#bfbfbf',
    },
    authError: {
      marginTop: 12,
      color: colors.error,
      textAlign: 'center',
    },
    footer: {
      position: 'absolute',
      bottom: 22,
      left: 0,
      right: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    footerText: {
      fontSize: 12,
      color: '#e6e6e6',
    },
  })