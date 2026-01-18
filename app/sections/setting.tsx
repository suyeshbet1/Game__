import React, { useMemo } from 'react'
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native'
import { useRouter } from 'expo-router'
import { useThemeColors } from '../../theme/colors'
import { MaterialIcons, MaterialCommunityIcons, Feather } from '@expo/vector-icons'

export default function SettingPage() {
  const colors = useThemeColors()
  const styles = useMemo(() => makeStyles(colors), [colors])
  const router = useRouter()

  const pillBg = '#f3e8ff'
  const pillText = '#6d28d9'

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}> 
      <View style={[styles.appBar, { backgroundColor: '#0b2747' }]}> 
        <TouchableOpacity style={styles.iconBtn} onPress={() => router.back()}>
          <Feather name="arrow-left" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={styles.appBarRight}>
          <TouchableOpacity style={styles.iconBtn} onPress={() => router.push('/')}>
            <MaterialIcons name="home" size={22} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16 }} style={styles.contentScroll}>
        <Text style={styles.pageTitle}>Setting</Text>

        <View style={styles.grid}>
          <TouchableOpacity style={styles.card} onPress={() => router.push('/sections/app-details')}>
            <View style={[styles.iconCircle, { backgroundColor: pillBg }]}> 
              <MaterialCommunityIcons name="information" size={26} color={pillText} />
            </View>
            <Text style={styles.cardLabel}>App Details</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.card} onPress={() => router.push('/sections/broadcast-notice')}>
            <View style={[styles.iconCircle, { backgroundColor: pillBg }]}> 
              <MaterialIcons name="notifications" size={26} color={pillText} />
            </View>
            <Text style={styles.cardLabel}>Broadcast Notification</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.card} onPress={() => router.push('/sections/chart')}>
            <View style={[styles.iconCircle, { backgroundColor: pillBg }]}> 
              <MaterialCommunityIcons name="chart-bar" size={26} color={pillText} />
            </View>
            <Text style={styles.cardLabel}>Chart</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.card} onPress={() => router.push('/sections/clear-result')}>
            <View style={[styles.iconCircle, { backgroundColor: pillBg }]}> 
              <MaterialCommunityIcons name="broom" size={26} color={pillText} />
            </View>
            <Text style={styles.cardLabel}>Clear Result</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.card} onPress={() => router.push('/sections/my-upi')}>
            <View style={[styles.iconCircle, { backgroundColor: pillBg }]}> 
              <MaterialCommunityIcons name="bank" size={26} color={pillText} />
            </View>
            <Text style={styles.cardLabel}>My UPI</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.card} onPress={() => router.push('/sections/set-admin-code')}>
            <View style={[styles.iconCircle, { backgroundColor: pillBg }]}> 
              <MaterialIcons name="vpn-key" size={26} color={pillText} />
            </View>
            <Text style={styles.cardLabel}>Set Admin Code</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.card} onPress={() => router.push('/sections/update-credentials')}>
            <View style={[styles.iconCircle, { backgroundColor: pillBg }]}> 
              <MaterialIcons name="edit" size={26} color={pillText} />
            </View>
            <Text style={styles.cardLabel}>Update Credential</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.card} onPress={() => router.push('/sections/update-rates')}>
            <View style={[styles.iconCircle, { backgroundColor: pillBg }]}> 
              <MaterialCommunityIcons name="currency-inr" size={26} color={pillText} />
            </View>
            <Text style={styles.cardLabel}>Update Rates</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.card} onPress={() => router.push('/sections/update-whatsapp-credentials')}>
            <View style={[styles.iconCircle, { backgroundColor: pillBg }]}> 
              <MaterialCommunityIcons name="whatsapp" size={26} color={pillText} />
            </View>
            <Text style={styles.cardLabel}>Update Whatsapp Credential</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.card} onPress={() => router.push('/sections/chat-with-user')}>
            <View style={[styles.iconCircle, { backgroundColor: pillBg }]}> 
              <MaterialCommunityIcons name="chat" size={26} color={pillText} />
            </View>
            <Text style={styles.cardLabel}>Chat with Users</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  )
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) => StyleSheet.create({
  container: { flex: 1 },
  appBar: { height: 88, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconBtn: { padding: 8 },
  appBarRight: { flexDirection: 'row', alignItems: 'center' },

  contentScroll: { flex: 1 },
  pageTitle: { paddingLeft: 3, fontSize: 18, fontWeight: '600', color: '#111827', marginTop: 12, marginBottom: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  card: { width: '48%', backgroundColor: '#fff', borderRadius: 12, paddingVertical: 16, alignItems: 'center', marginBottom: 10, shadowColor: '#000', shadowOpacity: 0.03, shadowRadius: 6, elevation: 2 },
  iconCircle: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  cardLabel: { fontSize: 14, fontWeight: '500', color: '#111827', textAlign: 'center' },
})