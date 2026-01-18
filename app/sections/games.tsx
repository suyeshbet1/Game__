import React, { useMemo } from 'react'
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native'
import { useRouter } from 'expo-router'
import { useThemeColors } from '../../theme/colors'
import { MaterialIcons, MaterialCommunityIcons, Feather } from '@expo/vector-icons'

export default function GamesPage() {
  const colors = useThemeColors()
  const styles = useMemo(() => makeStyles(colors), [colors])
  const router = useRouter()

  const pillBg = '#f3e8ff'
  const pillText = '#6d28d9'

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}> 
      {/* Fixed App Bar */}
      <View style={[styles.appBar, { backgroundColor: '#0b2747' }]}> 
        <TouchableOpacity style={styles.iconBtn} onPress={() => router.back()}>
          {/* <Feather name="arrow-left" size={22} color="#fff" /> */}
        </TouchableOpacity>
        <View style={styles.appBarRight}>
          <View style={styles.iconWithBadge}>
            <MaterialCommunityIcons name="bell-outline" size={22} color="#fff" />
            <View style={styles.badge}><Text style={styles.badgeText}>0</Text></View>
          </View>
          <TouchableOpacity style={styles.iconBtn} onPress={() => router.push('/')}>
            <MaterialIcons name="home" size={22} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16 }} style={styles.contentScroll}>
        <Text style={styles.pageTitle}>Game Management</Text>

        <View style={styles.grid}>
          <TouchableOpacity style={styles.card} onPress={() => router.push('/sections/add-new-game')}>
            <View style={[styles.iconCircle, { backgroundColor: pillBg }]}>
              <MaterialIcons name="add-box" size={26} color={pillText} />
            </View>
            <Text style={styles.cardLabel}>Add New Game</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.card} onPress={() => router.push('/sections/vpg')}>
            <View style={[styles.iconCircle, { backgroundColor: pillBg }]}>
              <MaterialCommunityIcons name="gamepad-variant" size={26} color={pillText} />
            </View>
            <Text style={styles.cardLabel}>VPG Games</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.card} onPress={() => router.push('/sections/sangam-vpg')}>
            <View style={[styles.iconCircle, { backgroundColor: pillBg }]}>
              <MaterialCommunityIcons name="dice-6" size={26} color={pillText} />
            </View>
            <Text style={styles.cardLabel}>Sangam Games</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.card} onPress={() => router.push('/sections/todays-winner-list')}>
            <View style={[styles.iconCircle, { backgroundColor: pillBg }] }>
              <MaterialCommunityIcons name="trophy" size={26} color={pillText} />
            </View>
            <Text style={styles.cardLabel}>Todays Winners</Text>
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
  iconWithBadge: { marginRight: 12 },
  badge: { position: 'absolute', right: -6, top: -6, backgroundColor: '#ef4444', borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '600' },

  contentScroll: { flex: 1 },
  pageTitle: { paddingLeft: 3, fontSize: 18, fontWeight: '600', color: '#111827', marginTop: 12, marginBottom: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  card: { width: '48%', backgroundColor: '#fff', borderRadius: 12, paddingVertical: 16, alignItems: 'center', marginBottom: 10, shadowColor: '#000', shadowOpacity: 0.03, shadowRadius: 6, elevation: 2 },
  iconCircle: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  cardLabel: { fontSize: 14, fontWeight: '500', color: '#111827', textAlign: 'center' },
})
