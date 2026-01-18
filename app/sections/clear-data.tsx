import React from 'react'
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native'
import { useRouter } from 'expo-router'
import { MaterialIcons, MaterialCommunityIcons } from '@expo/vector-icons'
import { useThemeColors } from '../../theme/colors'

export default function ClearData() {
  const colors = useThemeColors()
  const router = useRouter()

  const cards = [
    { key: 'admin-added', title: 'Admin Added Money Clear', icon: 'currency-inr', route: '/sections/data-clear/admin-added-money' },
    { key: 'admin-withdraw', title: 'Admin Withdrawal Clear', icon: 'bank-transfer', route: '/sections/data-clear/admin-withdrawal' },
    { key: 'user-withdraw', title: 'User Withdrawal Clear', icon: 'account-cash', route: '/sections/data-clear/user-withdrawal' },
    { key: 'user-bets', title: 'User Bets Clear', icon: 'betamax', route: '/sections/data-clear/user-bets' },
    { key: 'chat-clear', title: 'Clear Chat History', icon: 'chat-remove', route: '/sections/data-clear/clear-chat' },
    { key: 'getway-data', title: 'Getway Data Clear', icon: 'database-remove', route: '/sections/data-clear/getway-data' },
  ]

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}> 
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={22} color="#111827" />
        </TouchableOpacity>
        <Text style={styles.title}>Clear Data</Text>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          {cards.map(c => (
            <TouchableOpacity key={c.key} style={styles.quickCard} onPress={() => router.push(c.route)}>
              <View style={styles.quickIconCircle}><MaterialCommunityIcons name={c.icon as any} size={26} color={'#6d28d9'} /></View>
              <Text style={styles.quickLabel}>{c.title}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { height: 72, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center' },
  backBtn: { padding: 8, marginRight: 8 },
  title: { fontSize: 18, fontWeight: '700', color: '#111827' },
  quickCard: { width: '48%', backgroundColor: '#fff', borderRadius: 12, paddingVertical: 18, alignItems: 'center', marginBottom: 12, shadowColor: '#000', shadowOpacity: 0.03, shadowRadius: 6, elevation: 2 },
  quickIconCircle: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#f3e8ff', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  quickLabel: { fontSize: 14, fontWeight: '500', color: '#111827', textAlign: 'center' },
})
