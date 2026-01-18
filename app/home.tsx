import React, { useMemo } from 'react'
import { View, Text, StyleSheet, FlatList, TouchableOpacity } from 'react-native'
import { useRouter } from 'expo-router'
import { useThemeColors } from '../theme/colors'

const items = [
  'DASHBOARD',
  'MONEY DETAILS',
  'ADD MONEY',
  'UPDATE RESULT',
  'SEARCH TRANSACTIONS',
  'SEARCH BID HISTORY',
  "TODAY ADDED BY GWAY API",
  'WITHDRAWAL REQUEST',
  'UPDATE CREDENTIALS',
  'VPG',
  'SANGAM VPG',
  "TODAYS WINNER LIST",
  "TODAYS BET HISTORY",
  'MANUAL WITHDRAWAL BY DATE',
  'TODAY ADDED MONEY',
  'BLOCK/UNBLOCK USER',
  'TODAY WITHDRAWN MONEY BY ADMIN',
  'TODAY WITHDRAWN BY REQUEST',
  'UPDATE WHATSAPP CREDENTIALS',
  'ADD NEW GAME',
  'BROADCAST NOTICE',
  'APP DETAILS',
  'UPDATE RATES',
  'ALL TWL',
  'SET ADMIN CODE',
  // repeated lines from request consolidated
  'CLEAR RESULT',
  'ALL USERS',
  'MY UPI',
  'CHAT WITH USER',
  'CHART'
]

const toSlug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$|--+/g, '-').replace(/^-|-$/g, '')

export default function Home() {
  const colors = useThemeColors()
  const styles = useMemo(() => makeStyles(colors), [colors])
  const router = useRouter()

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Dashboard</Text>
      <FlatList
        contentContainerStyle={styles.listContent}
        data={items}
        keyExtractor={(t) => t}
        numColumns={1}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.card}
            activeOpacity={0.8}
            onPress={() => item === 'DASHBOARD' ? router.push('dashboard') : router.push(`/sections/${toSlug(item)}`)}
          >
            <Text style={styles.cardText}>{item}</Text>
          </TouchableOpacity>
        )}
      />
    </View>
  )
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background, paddingHorizontal: 16, paddingVertical: 12 },
    title: { color: colors.text, fontSize: 22, fontWeight: '700', marginBottom: 12, textAlign: 'center' },
    listContent: { paddingBottom: 24 },
    card: {
      flex: 1,
      margin: 8,
      padding: 16,
      minHeight: 88,
      borderRadius: 12,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      justifyContent: 'center',
      alignItems: 'center',
    },
    cardText: { color: colors.text, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  })
