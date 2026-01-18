import React, { useState } from 'react'
import { View, Text, StyleSheet, TouchableOpacity, Platform, Alert, ActivityIndicator } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import { useRouter } from 'expo-router'
import { MaterialIcons } from '@expo/vector-icons'
import { useThemeColors } from '../../../theme/colors'
import { db } from '../../../firebaseConfig'

export default function AdminAddedMoneyClear() {
  const colors = useThemeColors()
  const router = useRouter()

  const [startDate, setStartDate] = useState<Date | null>(null)
  const [endDate, setEndDate] = useState<Date | null>(null)
  const [pickerVisible, setPickerVisible] = useState<'start' | 'end' | null>(null)
  const [loading, setLoading] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [fetchedCount, setFetchedCount] = useState<number>(0)
  const [fetchedDocs, setFetchedDocs] = useState<Array<{ userId: string, docId: string }>>([])

  const computeIstBounds = (d: Date) => {
    const istOffset = 5.5 * 60 * 60 * 1000
    const year = d.getFullYear()
    const month = d.getMonth()
    const day = d.getDate()
    const midnightUtcMs = Date.UTC(year, month, day, 0, 0, 0)
    const startUtcMs = midnightUtcMs - istOffset
    const endUtcMs = startUtcMs + 24 * 60 * 60 * 1000
    return { start: new Date(startUtcMs), end: new Date(endUtcMs) }
  }

  const onChangePicker = (event: any, selected?: Date) => {
    setPickerVisible(null)
    if (!selected) return
    if (pickerVisible === 'start') setStartDate(selected)
    else if (pickerVisible === 'end') setEndDate(selected)
  }

  const fetchData = async () => {
    if (!startDate || !endDate) {
      Alert.alert('Select dates', 'Please select both start and end dates')
      return
    }
    setLoading(true)
    setFetchedDocs([])
    setFetchedCount(0)
    try {
      const { start } = computeIstBounds(startDate)
      const { end } = computeIstBounds(endDate)
      // end is end of endDate day (exclusive)
      const usersSnap = await db().collection('users').get()
      const found: Array<{ userId: string, docId: string }> = []
      for (const udoc of usersSnap.docs) {
        try {
          const snaps = await db().collection('users').doc(udoc.id).collection('manualdeposite')
            .where('createdAt', '>=', start)
            .where('createdAt', '<', end)
            .get()
          for (const ddoc of snaps.docs) {
            found.push({ userId: udoc.id, docId: ddoc.id })
          }
        } catch (e) {
          // fallback: fetch all and filter client-side
          try {
            const snaps = await db().collection('users').doc(udoc.id).collection('manualdeposite').get()
            for (const ddoc of snaps.docs) {
              const data = ddoc.data() as any
              let dt: Date | null = null
              if (data?.createdAt && typeof data.createdAt.toDate === 'function') dt = data.createdAt.toDate()
              if (dt && dt >= start && dt < end) found.push({ userId: udoc.id, docId: ddoc.id })
            }
          } catch (ee) {
            // ignore per-user errors
          }
        }
      }
      setFetchedDocs(found)
      setFetchedCount(found.length)
    } catch (e) {
      console.warn('fetchData error', e)
      Alert.alert('Error', 'Failed to fetch data')
    } finally {
      setLoading(false)
    }
  }

  const clearFetched = async () => {
    if (fetchedDocs.length === 0) {
      Alert.alert('No documents', 'No documents fetched to delete')
      return
    }
    const s = startDate ? startDate.toDateString() : ''
    const e = endDate ? endDate.toDateString() : ''
    Alert.alert('Confirm', `Delete ${fetchedDocs.length} documents from ${s} to ${e}? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        setDeleting(true)
        try {
          const batches: any[] = []
          let batch = db().batch()
          let opCount = 0
          for (let i = 0; i < fetchedDocs.length; i++) {
            const d = fetchedDocs[i]
            const ref = db().collection('users').doc(d.userId).collection('manualdeposite').doc(d.docId)
            batch.delete(ref)
            opCount++
            if (opCount >= 450) { // keep under 500
              batches.push(batch.commit())
              batch = db().batch()
              opCount = 0
            }
          }
          if (opCount > 0) batches.push(batch.commit())
          await Promise.all(batches)
          Alert.alert('Done', 'Selected documents deleted')
          // clear local state
          setFetchedDocs([])
          setFetchedCount(0)
        } catch (e) {
          console.warn('clearFetched error', e)
          Alert.alert('Error', 'Failed to delete some documents')
        } finally {
          setDeleting(false)
        }
      } }
    ])
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}> 
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={22} color="#111827" />
        </TouchableOpacity>
        <Text style={styles.title}>Admin Added Money Clear</Text>
      </View>

      <View style={styles.content}>
        <Text style={styles.desc}>Select date range (IST) to find `manualdeposite` documents created between the dates.</Text>

        <View style={{ flexDirection: 'row', marginTop: 12 }}>
          <TouchableOpacity style={[styles.dateBtn, { marginRight: 8 }]} onPress={() => setPickerVisible('start')}>
            <Text style={styles.dateBtnText}>{startDate ? startDate.toDateString() : 'Start Date'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.dateBtn} onPress={() => setPickerVisible('end')}>
            <Text style={styles.dateBtnText}>{endDate ? endDate.toDateString() : 'End Date'}</Text>
          </TouchableOpacity>
        </View>

        <View style={{ height: 12 }} />
        <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#60a5fa' }]} onPress={fetchData} disabled={loading}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={[styles.actionText, { color: '#fff' }]}>Fetch</Text>}
        </TouchableOpacity>

        <View style={{ height: 18 }} />
        <Text style={styles.cardDesc}>Found documents: {fetchedCount}</Text>

        <View style={{ height: 18 }} />
        <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#ef4444' }]} onPress={clearFetched} disabled={deleting || fetchedCount === 0}>
          {deleting ? <ActivityIndicator color="#fff" /> : <Text style={[styles.actionText, { color: '#fff' }]}>Clear Fetched Data</Text>}
        </TouchableOpacity>

        {(pickerVisible === 'start' || pickerVisible === 'end') && (
          <DateTimePicker value={pickerVisible === 'start' ? (startDate || new Date()) : (endDate || new Date())} mode="date" display={Platform.OS === 'ios' ? 'spinner' : 'calendar'} onChange={onChangePicker} />
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { height: 72, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center' },
  backBtn: { padding: 8, marginRight: 8 },
  title: { fontSize: 18, fontWeight: '700', color: '#111827' },
  content: { padding: 16 },
  desc: { color: '#6b7280', marginBottom: 12 },
  cardDesc: { color: '#111827', fontWeight: '700' },
  dateBtn: { backgroundColor: '#fff', paddingVertical: 12, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: '#eef2ff' },
  dateBtnText: { color: '#111827' },
  actionBtn: { paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  actionText: { color: '#fff', fontWeight: '700' },
})
