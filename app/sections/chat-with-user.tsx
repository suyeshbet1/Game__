import React, { useEffect, useMemo, useRef, useState } from 'react'
import { View, Text, FlatList, TouchableOpacity, ActivityIndicator, StyleSheet, TextInput } from 'react-native'
import { MaterialIcons } from '@expo/vector-icons'
import { useRouter } from 'expo-router'
import { db } from '../../firebaseConfig'

type UserItem = {
  id: string
  name?: string
  phone?: string
  lastMessage?: { text: string; type: 'text' | 'image'; createdAt?: any }
  lastMessageTimeMs?: number
  unseenCount?: number
}

export default function ChatWithUser() {
  const router = useRouter()
  const [users, setUsers] = useState<UserItem[]>([])
  const [loading, setLoading] = useState(true)
  const lastMsgUnsubs = useRef<Record<string, () => void>>({})
  const [searchQ, setSearchQ] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)

  useEffect(() => {
    const unsubscribe = db()
      .collection('users')
      .onSnapshot(
        (snap) => {
          const list: UserItem[] = []
          snap.forEach((doc) => {
            const data = doc.data() as any
            list.push({ id: doc.id, name: data?.name, phone: data?.phone || data?.number })
          })
          // sort by name
          list.sort((a, b) => (a.name || '').localeCompare(b.name || ''))
          setUsers(list)
          setLoading(false)

          // attach last-message and unseen count listener per user
          const existing = lastMsgUnsubs.current
          // cleanup listeners for users no longer present
          Object.keys(existing).forEach((uid) => {
            if (!list.find((u) => u.id === uid)) {
              existing[uid]()
              delete existing[uid]
            }
          })

          list.forEach((u) => {
            if (existing[u.id]) return
            const unsub = db()
              .collection('users')
              .doc(u.id)
              .collection('help_admin')
              .orderBy('createdAt', 'desc')
              .limit(1)
              .onSnapshot((ms) => {
                const doc = ms.docs[0]
                const d = (doc?.data?.() as any) || (doc ? doc.data() : undefined)
                const lastMessage = d
                  ? {
                      text: d.type === 'image' ? '[Image]' : d.text || '',
                      type: d.type || 'text',
                      createdAt: d.createdAt,
                    }
                  : undefined
                const lastMessageTimeMs = (() => {
                  const ca = d?.createdAt
                  try {
                    if (ca?.toDate) return ca.toDate().getTime()
                    if (ca?.seconds) return ca.seconds * 1000
                    const t = new Date(ca).getTime()
                    return isNaN(t) ? 0 : t
                  } catch { return 0 }
                })()
                // compute unseen count of user messages (not from adminId and seen == false)
                db()
                  .collection('users')
                  .doc(u.id)
                  .collection('help_admin')
                  .where('senderId', '==', u.id)
                  .where('seen', '==', false)
                  .get()
                  .then((qs) => {
                    const unseenCount = qs.size
                    setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, lastMessage, lastMessageTimeMs, unseenCount } : x)))
                  })
              })
            existing[u.id] = unsub
          })
        },
        () => setLoading(false)
      )
    return () => unsubscribe()
  }, [])

  useEffect(() => {
    return () => {
      const existing = lastMsgUnsubs.current
      Object.keys(existing).forEach((k) => existing[k] && existing[k]())
      lastMsgUnsubs.current = {}
    }
  }, [])

  const renderItem = ({ item }: { item: UserItem }) => {
    const time = item.lastMessage?.createdAt ? formatTime(item.lastMessage.createdAt) : ''
    return (
      <TouchableOpacity
        onPress={() => router.push({ pathname: '/sections/chat/[id]', params: { id: item.id, name: item.name || '', phone: item.phone || '' } })}
        style={styles.row}
      >
        <View style={styles.leftPart}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{String(item.name || item.phone || 'U').slice(0,1).toUpperCase()}</Text>
            <View style={styles.statusDot} />
          </View>
          <View style={{ marginLeft: 12, flex: 1 }}>
            <Text style={styles.name}>{item.name || 'Unknown'}</Text>
            {item.lastMessage ? (
              <Text numberOfLines={1} style={styles.lastMsg}>{item.lastMessage.text}</Text>
            ) : item.phone ? (
              <Text style={styles.lastMsg}>{item.phone}</Text>
            ) : null}
          </View>
        </View>
        <View style={styles.rightPart}>
          {!!time && <Text style={styles.time}>{time}</Text>}
          {item.unseenCount ? (
            <View style={styles.unseenBadge}><Text style={styles.unseenText}>{item.unseenCount}</Text></View>
          ) : null}
        </View>
      </TouchableOpacity>
    )
  }

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    )
  }

  const normalizedQ = String(searchQ || '').trim().toLowerCase()
  const filtered = users.filter(u => {
    if (!normalizedQ) return true
    const digitQ = normalizedQ.replace(/\D/g,'')
    const phone = String(u.phone || '').replace(/\D/g,'')
    const name = String(u.name || '').toLowerCase()
    if (digitQ) return phone.includes(digitQ)
    return name.includes(normalizedQ)
  })

  return (
    <View style={{ flex: 1, backgroundColor: 'white' }}>
      <View style={styles.headerBar}>
        <TouchableOpacity style={{ padding: 10 }} onPress={() => {}}>
          <MaterialIcons name="menu" size={22} color="#fff" />
        </TouchableOpacity>
        {!searchOpen ? (
          <Text style={styles.headerTitle}>Chats</Text>
        ) : (
          <View style={styles.searchWrapper}>
            <TextInput
              value={searchQ}
              onChangeText={setSearchQ}
              placeholder="Search name or phone"
              placeholderTextColor="#dbeafe"
              style={styles.headerSearch}
            />
            {searchQ ? (
              <TouchableOpacity onPress={() => setSearchQ('')} style={styles.clearBtn}>
                <MaterialIcons name="close" size={18} color="#fff" />
              </TouchableOpacity>
            ) : null}
          </View>
        )}
        <TouchableOpacity style={styles.searchIconWrap} onPress={() => setSearchOpen(s => !s)}>
          <MaterialIcons name="search" size={20} color="#0ea5e9" />
        </TouchableOpacity>
      </View>

      <FlatList
        data={[...filtered].sort((a, b) => {
          const ua = a.unseenCount || 0
          const ub = b.unseenCount || 0
          if (ua !== ub) return ub - ua
          const ta = a.lastMessageTimeMs || 0
          const tb = b.lastMessageTimeMs || 0
          return tb - ta
        })}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListEmptyComponent={() => (
          <View style={{ padding: 24 }}>
            <Text>No users found.</Text>
          </View>
        )}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  headerBar: {paddingTop:26, height: 76, backgroundColor: '#690ee9ff', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  headerTitle: { color: '#fff', fontWeight: '700', fontSize: 18 },
  row: { paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderColor: '#f1f1f1', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  leftPart: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#fde68a', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#111827', fontWeight: '800' },
  statusDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#34d399', position: 'absolute', right: -2, bottom: -2, borderWidth: 2, borderColor: '#fff' },
  name: { fontSize: 16, fontWeight: '700' },
  lastMsg: { color: '#6b7280', marginTop: 4 },
  rightPart: { alignItems: 'flex-end' },
  time: { color: '#9ca3af', fontSize: 12 },
  unseenBadge: { marginTop: 6, backgroundColor: '#2363ecff', borderRadius: 10, minWidth: 22, paddingHorizontal: 6, paddingVertical: 2, alignItems: 'center' },
  unseenText: { color: '#fff', fontSize: 12, textAlign: 'center' },
  searchWrapper: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.12)', paddingHorizontal: 8, borderRadius: 8 },
  headerSearch: { color: '#fff', minWidth: 160, paddingVertical: 6 },
  clearBtn: { paddingHorizontal: 6 },
  searchIconWrap: { width: 36, height: 36, borderRadius: 8, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
})

function toDate(createdAt: any): Date | undefined {
  if (!createdAt) return undefined
  try {
    if (typeof createdAt?.toDate === 'function') return createdAt.toDate()
    if (typeof createdAt?.seconds === 'number') return new Date(createdAt.seconds * 1000)
    if (typeof createdAt === 'number') return new Date(createdAt)
    const d = new Date(createdAt)
    return isNaN(d.getTime()) ? undefined : d
  } catch {
    return undefined
  }
}

function formatTime(createdAt: any): string {
  const d = toDate(createdAt)
  if (!d) return ''
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}
