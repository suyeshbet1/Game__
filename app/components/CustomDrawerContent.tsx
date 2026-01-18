import React from 'react'
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native'
import { useRouter } from 'expo-router'
import { MaterialCommunityIcons, MaterialIcons, Feather } from '@expo/vector-icons'

export default function CustomDrawerContent(props: any) {
  const router = useRouter()

  const navBarColor = '#0b2747'
  const purple = '#6d28d9'

  const go = (path: string) => {
    props?.navigation?.closeDrawer?.()
    setTimeout(() => router.push(path), 80)
  }

  return (
    <View style={styles.container}>
      <View style={[styles.header, { backgroundColor: navBarColor }]}> 
        <View style={styles.avatarWrap}>
          <Text style={styles.avatarInitial}>A</Text>
        </View>
        <Text style={styles.name}>Admin</Text>
      </View>

      <ScrollView style={styles.menuWrap} contentContainerStyle={{ paddingBottom: 48 }}>
        <Text style={styles.sectionTitle}>Wallet & Transactions</Text>
        <View style={styles.menu}>
          <TouchableOpacity style={styles.item} onPress={() => go('/sections/add-money') }>
            <MaterialIcons name="add-circle-outline" size={20} color={purple} />
            <Text style={styles.itemText}>Add Money</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.item} onPress={() => go('/sections/today-withdrawn-money-by-admin') }>
            <MaterialCommunityIcons name="bank-transfer" size={20} color={purple} />
            <Text style={styles.itemText}>Withdraw Money</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.item} onPress={() => go('/sections/today-withdrawn-by-request') }>
            <MaterialCommunityIcons name="cash-refund" size={20} color={purple} />
            <Text style={styles.itemText}>Withdrawal Requests</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.item} onPress={() => go('/sections/today-withdrawn-money-by-admin') }>
            <MaterialCommunityIcons name="account-cog" size={20} color={purple} />
            <Text style={styles.itemText}>Withdrawal By Admin</Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.sectionTitle, { marginTop: 18 }]}>Results & Announcements</Text>
        <View style={styles.menu}>
          <TouchableOpacity style={styles.item} onPress={() => go('/sections/update-result') }>
            <MaterialIcons name="update" size={20} color={purple} />
            <Text style={styles.itemText}>Update Results</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.item} onPress={() => go('/sections/broadcast-notice') }>
            <MaterialIcons name="campaign" size={20} color={purple} />
            <Text style={styles.itemText}>Send Announcement</Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.sectionTitle, { marginTop: 18 }]}>User Management</Text>
        <View style={styles.menu}>
          <TouchableOpacity style={styles.item} onPress={() => go('/sections/all-users') }>
            <MaterialCommunityIcons name="account-box" size={20} color={purple} />
            <Text style={styles.itemText}>User Details</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.item} onPress={() => go('/sections/block-unblock-user') }>
            <MaterialIcons name="block" size={20} color={purple} />
            <Text style={styles.itemText}>Block And Unblock</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.item} onPress={() => go('/sections/todays-winner-list') }>
            <MaterialCommunityIcons name="trophy" size={20} color={purple} />
            <Text style={styles.itemText}>Winners History</Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.sectionTitle, { marginTop: 18 }]}>Games Management</Text>
        <View style={styles.menu}>
          <TouchableOpacity style={styles.item} onPress={() => go('/sections/add-new-game') }>
            <MaterialIcons name="add-box" size={20} color={purple} />
            <Text style={styles.itemText}>Add New Game</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.item} onPress={() => go('/sections/vpg') }>
            <MaterialCommunityIcons name="dice-6" size={20} color={purple} />
            <Text style={styles.itemText}>VPG Games</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.item} onPress={() => go('/sections/sangam-vpg') }>
            <MaterialCommunityIcons name="gamepad-variant" size={20} color={purple} />
            <Text style={styles.itemText}>Sagam Games</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.item} onPress={() => go('/sections/update-rates') }>
            <MaterialIcons name="tune" size={20} color={purple} />
            <Text style={styles.itemText}>Update Rate</Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.sectionTitle, { marginTop: 18 }]}>Search & Settings</Text>
        <View style={styles.menu}>
          <TouchableOpacity style={styles.item} onPress={() => go('/sections/search-transactions') }>
            <MaterialIcons name="search" size={20} color={purple} />
            <Text style={styles.itemText}>Search Transactions</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.item} onPress={() => go('/sections/search-bid-history') }>
            <MaterialCommunityIcons name="history" size={20} color={purple} />
            <Text style={styles.itemText}>Search Bid History</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.item} onPress={() => go('/sections/update-credentials') }>
            <MaterialIcons name="settings" size={20} color={purple} />
            <Text style={styles.itemText}>App Settings</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.item} onPress={() => go('/sections/clear-result') }>
            <MaterialIcons name="delete-sweep" size={20} color={purple} />
            <Text style={styles.itemText}>Clear History</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity style={styles.logout} onPress={() => { /* implement logout flow */ }}>
          <MaterialIcons name="logout" size={20} color="#ef4444" />
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  header: { padding: 22, paddingTop: 36, alignItems: 'center', justifyContent: 'center' },
  avatarWrap: { width: 88, height: 88, borderRadius: 44, backgroundColor: '#e5e7eb', alignItems: 'center', justifyContent: 'center', marginBottom: 10, borderWidth: 4, borderColor: '#fff' },
  avatarInitial: { fontSize: 34, fontWeight: '800', color: '#6b7280' },
  name: { fontSize: 20, fontWeight: '900', color: '#fff', marginTop: 6 },

  menuWrap: { paddingHorizontal: 18, paddingTop: 14, flex: 1 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#0b2747', marginBottom: 8 },
  menu: { paddingVertical: 6 },
  item: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 6, borderRadius: 8 },
  itemText: { marginLeft: 12, fontSize: 14, color: '#111827', fontWeight: '400' },

  footer: { marginTop: 'auto', padding: 18, borderTopWidth: 1, borderColor: '#f1f5f9' },
  logout: { flexDirection: 'row', alignItems: 'center' },
  logoutText: { marginLeft: 12, color: '#ef4444', fontWeight: '800', fontSize: 16 },
})
