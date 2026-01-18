import React, { useEffect, useMemo, useState } from 'react'
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, TextInput, Alert, ScrollView, Platform } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import { useLocalSearchParams } from 'expo-router'
import { useThemeColors } from '../../../theme/colors'
import { db } from '../../../firebaseConfig'
import {
  openRedeemSD,
  openRedeemSP,
  openRedeemDP,
  openRedeemTP,
  closeRedeemSD,
  closeRedeemJD,
  closeRedeemSP,
  closeRedeemDP,
  closeRedeemTP,
  RedeemCloseHS,
  RedeemOpenHS,
  RedeemFS,
} from '../../lib/redeemHandlers'

type Game = { id: string; name?: string }

export default function UpdateResultPlay() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const colors = useThemeColors()
  const styles = useMemo(() => makeStyles(colors), [colors])
  const [selected, setSelected] = useState<'open' | 'close'>('open')
  const [game, setGame] = useState<Game | null>(null)
  const [loading, setLoading] = useState(true)
  const [panel, setPanel] = useState('')
  const [ank, setAnk] = useState('')
  const [openHr, setOpenHr] = useState('')
  const [openMin, setOpenMin] = useState('')
  const [openAmpm, setOpenAmpm] = useState<'AM' | 'PM'>('AM')
  const [closeHr, setCloseHr] = useState('')
  const [closeMin, setCloseMin] = useState('')
  const [closeAmpm, setCloseAmpm] = useState<'AM' | 'PM'>('AM')
  const [showPickerFor, setShowPickerFor] = useState<'open' | 'close' | null>(null)
  const [redeemRunning, setRedeemRunning] = useState(false)
  const [redeemMessage, setRedeemMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    const unsub = db()
      .collection('games')
      .doc(String(id))
      .onSnapshot(
        (doc) => {
          if (doc.exists) {
            const data = doc.data() as any
            setGame({ id: doc.id, ...data })
            // initialize time fields if present
            if (data?.openTime) {
              const parsed = parseTime12h(String(data.openTime))
              if (parsed) {
                setOpenHr(parsed.hr)
                setOpenMin(parsed.min)
                setOpenAmpm(parsed.ampm)
              }
            }
            if (data?.closeTime) {
              const parsed = parseTime12h(String(data.closeTime))
              if (parsed) {
                setCloseHr(parsed.hr)
                setCloseMin(parsed.min)
                setCloseAmpm(parsed.ampm)
              }
            }
          }
          setLoading(false)
        },
        () => setLoading(false)
      )
    return () => unsub()
  }, [id])

  useEffect(() => {
    // whenever panel changes, recompute ank automatically
    if (panel.length === 3 && /^\d{3}$/.test(panel)) {
      const digits = panel.split('').map((d) => parseInt(d, 10))
      const sum = digits.reduce((a, b) => a + b, 0)
      setAnk(String(sum % 10))
    } else {
      setAnk('')
    }
  }, [panel])

  // When switching to close, do not carry over any existing open panel/ank
  useEffect(() => {
    if (selected === 'close') {
      setPanel('')
      setAnk('')
    }
  }, [selected])

  /** non-strict ascending check: d0 <= d1 <= d2 */
  const isNonStrictAscending = (value: string) => {
    if (!/^\d{3}$/.test(value)) return false
    const d = value.split('').map((n) => parseInt(n, 10))
    return d[0] <= d[1] && d[1] <= d[2]
  }

  /**
   * Final panel validator rules:
   * - Allow exactly '000'
   * - Otherwise require non-strict ascending AND no leading zero (first digit 1-9)
   * - Exception: if last digit is 0, accept when first two are ascending (d0 <= d1) and first digit is 1-9
   * - Disallow examples: 011, 001, 010, 321
   */
  const isValidPanel = (value: string) => {
    if (!/^\d{3}$/.test(value)) return false
    if (value === '000') return true
    const firstNonZero = /^[1-9]\d{2}$/.test(value)
    if (!firstNonZero) return false
    const d = value.split('').map((n) => parseInt(n, 10))
    if (d[2] === 0) {
      // allow last digit 0 cases: 300/600 (middle=0) and 400/500/580/680 (d0<=d1)
      return d[1] === 0 || d[0] <= d[1]
    }
    return isNonStrictAscending(value)
  }

  const buildResultString = (doc: any) => {
    const openPanel = doc.openPanel ?? '***'
    const openAnk = doc.openAnk ?? '*'
    const closeAnk = doc.closeAnk ?? '*'
    const closePanel = doc.closePanel ?? '***'
    return `${openPanel}-${String(openAnk)}${String(closeAnk)}-${closePanel}`
  }

  const onUpdate = async () => {
    if (!id) return
    if (!/^\d{3}$/.test(panel)) {
      Alert.alert('Invalid panel', 'Enter exactly three digits (0-9).')
      return
    }
    if (!isValidPanel(panel)) {
      Alert.alert('Invalid panel', 'Leading zeros not allowed except 000 (e.g., 011, 001 invalid).')
      return
    }
    if (!/^\d$/.test(ank)) {
      Alert.alert('Ank missing', 'Ank is auto-calculated from the panel.')
      return
    }

    const ref = db().collection('games').doc(String(id))
    const snap = await ref.get()
    const current = snap.exists ? snap.data() || {} : {}

    const patch: any = { updatedAt: db.FieldValue ? (db as any).FieldValue.serverTimestamp?.() : new Date() }
    if (selected === 'open') {
      // open: set open panel and ank; keep close unknown
      patch.openPanel = panel
      patch.openAnk = ank
    } else {
      // close: set close panel and ank
      patch.closePanel = panel
      patch.closeAnk = ank
      // ensure clear_result is false when close result is updated
      patch.clear_result = false
    }
    const merged = { ...(current as any), ...patch }
    patch.result = buildResultString(merged)
    // when saving close result, also extract and store the middle segment as JDAnk
    if (selected === 'close') {
      try {
        const parts = String(patch.result || '').split('-')
        if (parts.length === 3) {
          // middle segment e.g. '63' from '123-63-111'
          patch.JDAnk = parts[1]
        }
      } catch (e) {
        // ignore parsing errors
      }
    }

    await ref.set(patch, { merge: true })
    Alert.alert('Updated', 'Result updated successfully.')
  }

  const onClearResult = async () => {
    // show confirmation before clearing
    if (!id) return
    const doClear = async () => {
      try {
        const ref = db().collection('games').doc(String(id))
        const snap = await ref.get()
        const cur = snap.exists ? (snap.data() as any) : {}

        const newDoc: any = {
          clear_result: true,
          result: '***-**-***',
          updatedAt: db.FieldValue ? (db as any).FieldValue.serverTimestamp?.() : new Date(),
        }

        // preserve a limited set of fields if present
        if (cur?.createdAt !== undefined) newDoc.createdAt = cur.createdAt
        // prefer existing gameId field, fallback to doc id
        newDoc.gameId = cur?.gameId ?? String(id)
        if (cur?.name !== undefined) newDoc.name = cur.name
        if (cur?.openTime !== undefined) newDoc.openTime = cur.openTime
        if (cur?.closeTime !== undefined) newDoc.closeTime = cur.closeTime

        // overwrite the document with only these keys
        await ref.set(newDoc)

        setPanel('')
        setAnk('')
        Alert.alert('Cleared', 'Result cleared to **-** for this market.')
      } catch (e) {
        console.warn('onClearResult failed', e)
        Alert.alert('Error', 'Failed to clear result.')
      }
    }

    const ref = db().collection('games').doc(String(id))
    const snap = await ref.get()
    const g = snap.exists ? (snap.data() as any) : {}
    const resultStr = buildResultString(g)
    Alert.alert('Confirm Clear Result', `Result: ${resultStr}\n\nThis will remove all other fields from the game document. Continue?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Yes', onPress: doClear },
    ])
  }

  const formatTime12h = (hr: string, min: string, ampm: 'AM' | 'PM') => {
    const h = Math.max(1, Math.min(12, parseInt(hr || '0', 10) || 0))
    const m = Math.max(0, Math.min(59, parseInt(min || '0', 10) || 0))
    const h2 = String(h).padStart(2, '0')
    const m2 = String(m).padStart(2, '0')
    return `${h2}:${m2} ${ampm}`
  }

  const parseTime12h = (t: string): { hr: string; min: string; ampm: 'AM' | 'PM' } | null => {
    const m = t.match(/^(\d{1,2}):(\d{2})\s?(AM|PM)$/i)
    if (!m) return null
    let hr = m[1]
    const min = m[2]
    const ampm = (m[3].toUpperCase() as 'AM' | 'PM')
    hr = String(Math.max(1, Math.min(12, parseInt(hr, 10) || 1)))
    return { hr, min, ampm }
  }

  const getPickerValue = (which: 'open' | 'close') => {
    // build a Date from hr/min/ampm parts; fall back to now
    const hr = which === 'open' ? openHr : closeHr
    const min = which === 'open' ? openMin : closeMin
    const ampm = which === 'open' ? openAmpm : closeAmpm
    const h = Number(hr || '0')
    const m = Number(min || '0')
    if (!h && !m) return new Date()
    let hours = h % 12
    if (ampm === 'PM') hours += 12
    const d = new Date()
    d.setHours(hours, m, 0, 0)
    return d
  }

  const onChangePicker = (event: any, date?: Date | null) => {
    // handle both iOS and Android events
    const which = showPickerFor
    setShowPickerFor(null)
    if (!date) return
    const d = date
    let hr = d.getHours()
    const min = d.getMinutes()
    const ampm = hr >= 12 ? 'PM' : 'AM'
    hr = hr % 12
    if (hr === 0) hr = 12
    const hh = String(hr).padStart(2, '0')
    const mm = String(min).padStart(2, '0')
    if (which === 'open') {
      setOpenHr(hh)
      setOpenMin(mm)
      setOpenAmpm(ampm as 'AM' | 'PM')
    } else if (which === 'close') {
      setCloseHr(hh)
      setCloseMin(mm)
      setCloseAmpm(ampm as 'AM' | 'PM')
    }
  }

  const onUpdateTime = async () => {
    if (!id) return
    const h1 = parseInt(openHr || '0', 10)
    const m1 = parseInt(openMin || '0', 10)
    const h2 = parseInt(closeHr || '0', 10)
    const m2 = parseInt(closeMin || '0', 10)
    if (!(h1 >= 1 && h1 <= 12) || !(m1 >= 0 && m1 <= 59)) {
      Alert.alert('Open time', 'Please select a valid open time (1-12 hr, 0-59 min).')
      return
    }
    if (!(h2 >= 1 && h2 <= 12) || !(m2 >= 0 && m2 <= 59)) {
      Alert.alert('Close time', 'Please select a valid close time (1-12 hr, 0-59 min).')
      return
    }
    const ref = db().collection('games').doc(String(id))
    await ref.set(
      {
        openTime: formatTime12h(openHr, openMin, openAmpm),
        closeTime: formatTime12h(closeHr, closeMin, closeAmpm),
        updatedAt: db.FieldValue ? (db as any).FieldValue.serverTimestamp?.() : new Date(),
      },
      { merge: true }
    )
    Alert.alert('Updated', 'Times updated successfully.')
  }

  const onCloseGame = async () => {
    if (!id) return
    await db().collection('games').doc(String(id)).set(
      { clear_result: false, updatedAt: db.FieldValue ? (db as any).FieldValue.serverTimestamp?.() : new Date() },
      { merge: true }
    )
    Alert.alert('Closed', 'Game marked as closed.')
  }

  const onOpenRedeem = async () => {
    if (!id) return
    // executor used after confirmation
    if (redeemRunning) { Alert.alert('Please wait', 'Redeem already running'); return }
    setRedeemRunning(true)
    try {
      try {
        setRedeemMessage('openRedeemSD')
        await openRedeemSD(String(id))
      } catch (e) { console.error('openRedeemSD failed', e) }
      try {
        setRedeemMessage('openRedeemSP')
        await openRedeemSP(String(id))
      } catch (e) { console.error('openRedeemSP failed', e) }
      try {
        setRedeemMessage('openRedeemDP')
        await openRedeemDP(String(id))
      } catch (e) { console.error('openRedeemDP failed', e) }
      try {
        setRedeemMessage('openRedeemTP')
        await openRedeemTP(String(id))
      } catch (e) { console.error('openRedeemTP failed', e) }

      // mark as done on game doc
      try {
        const ref = db().collection('games').doc(String(id))
        await ref.set({ openredeem: true, updatedAt: db.FieldValue ? (db as any).FieldValue.serverTimestamp?.() : new Date() }, { merge: true })
      } catch (e) { console.warn('failed to mark openredeem flag', e) }
      Alert.alert('Redeem', 'Redeem opened.')
    } finally {
      setRedeemMessage(null)
      setRedeemRunning(false)
    }
  }

  const onCloseRedeem = async () => {
    if (!id) return
    if (redeemRunning) { Alert.alert('Please wait', 'Redeem already running'); return }
    setRedeemRunning(true)
    try {
      try { setRedeemMessage('closeRedeemSD'); await closeRedeemSD(String(id)) } catch (e) { console.error('closeRedeemSD failed', e) }
      try { setRedeemMessage('closeRedeemJD'); await closeRedeemJD(String(id)) } catch (e) { console.error('closeRedeemJD failed', e) }
      try { setRedeemMessage('closeRedeemSP'); await closeRedeemSP(String(id)) } catch (e) { console.error('closeRedeemSP failed', e) }
      try { setRedeemMessage('closeRedeemDP'); await closeRedeemDP(String(id)) } catch (e) { console.error('closeRedeemDP failed', e) }
      try { setRedeemMessage('closeRedeemTP'); await closeRedeemTP(String(id)) } catch (e) { console.error('closeRedeemTP failed', e) }
      try { setRedeemMessage('RedeemOpenHS'); await RedeemOpenHS(String(id)) } catch (e) { console.error('RedeemOpenHS failed', e) }
      try { setRedeemMessage('RedeemCloseHS'); await RedeemCloseHS(String(id)) } catch (e) { console.error('RedeemCloseHS failed', e) }
      try { setRedeemMessage('RedeemFS'); await RedeemFS(String(id)) } catch (e) { console.error('RedeemFS failed', e) }

      try {
        const ref = db().collection('games').doc(String(id))
        await ref.set({ closeredeem: true, updatedAt: db.FieldValue ? (db as any).FieldValue.serverTimestamp?.() : new Date() }, { merge: true })
      } catch (e) { console.warn('failed to mark closeredeem flag', e) }

      Alert.alert('Redeem', 'Redeem closed.')
    } finally {
      setRedeemMessage(null)
      setRedeemRunning(false)
    }
  }

  // Confirmation wrappers
  const handleOpenRedeem = async () => {
    if (!id) return
    // re-check game doc for flag to avoid race
    const ref = db().collection('games').doc(String(id))
    const snap = await ref.get()
    const g = snap.exists ? (snap.data() as any) : {}
    if (g?.openredeem) { Alert.alert('Already done', 'Open redeem already performed for this game.'); return }
    const resultStr = buildResultString(g)
    Alert.alert('Confirm Open Redeem', `Result: ${resultStr}\n\nAre you sure you want to run Open Redeem?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Yes', onPress: async () => { await onOpenRedeem() } },
    ])
  }

  const handleCloseRedeem = async () => {
    if (!id) return
    const ref = db().collection('games').doc(String(id))
    const snap = await ref.get()
    const g = snap.exists ? (snap.data() as any) : {}
    if (g?.closeredeem) { Alert.alert('Already done', 'Close redeem already performed for this game.'); return }
    const resultStr = buildResultString(g)
    Alert.alert('Confirm Close Redeem', `Result: ${resultStr}\n\nAre you sure you want to run Close Redeem?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Yes', onPress: async () => { await onCloseRedeem() } },
    ])
  }

  // --- Send Notification (calls Cloud Function) ---
  const [sendNotifLoading, setSendNotifLoading] = useState(false)

  const sendNotifications = async () => {
    const url = 'https://us-central1-mobileapp-1fd35.cloudfunctions.net/runGameNotifications'
    try {
      setSendNotifLoading(true)
      const resp = await fetch(url, { method: 'POST' })
      let bodyText = ''
      try { bodyText = await resp.text() } catch (e) { bodyText = String(e) }
      if (resp.ok) {
        Alert.alert('Success', `Notifications triggered.\n${bodyText}`)
      } else {
        Alert.alert('Failed', `Cloud function returned ${resp.status}: ${bodyText}`)
      }
    } catch (e) {
      console.warn('sendNotifications failed', e)
      Alert.alert('Error', 'Failed to call Cloud Function.')
    } finally {
      setSendNotifLoading(false)
    }
  }

  const handleSendNotifications = () => {
    Alert.alert('Confirm', 'Send notifications for game results now?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Yes', onPress: sendNotifications },
    ])
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>UPDATE RESULT</Text>
      {loading ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <Text style={styles.subtitle}>{game?.name ?? id}</Text>
          <Text style={styles.result}>{(game?.result && String(game.result).trim()) || buildResultString(game ?? {})}</Text>

          <View style={styles.radioRow}>
            <Radio
              label="Open"
              checked={selected === 'open'}
              onPress={() => setSelected('open')}
              colors={colors}
            />
            <View style={{ width: 16 }} />
            <Radio
              label="Close"
              checked={selected === 'close'}
              onPress={() => setSelected('close')}
              colors={colors}
            />
          </View>

          <View style={styles.formCard}>
            {selected === 'close' && (
              <>
                <Text style={styles.label}>Ank (auto)</Text>
                <TextInput
                  value={ank}
                  editable={false}
                  selectTextOnFocus={false}
                  style={[styles.input, { opacity: 0.7 }]}
                  placeholder="Calculated"
                  placeholderTextColor={colors.muted}
                />
              </>
            )}

            <Text style={styles.label}>Panel</Text>
            <TextInput
              value={panel}
              onChangeText={(t) => {
                const clean = t.replace(/[^0-9]/g, '').slice(0, 3)
                // if reaches 3 and invalid, auto-clear
                if (clean.length === 3 && !isValidPanel(clean)) {
                  setPanel('')
                  setAnk('')
                } else {
                  setPanel(clean)
                }
              }}
              keyboardType="number-pad"
              placeholder="e.g. 123"
              placeholderTextColor={colors.muted}
              style={styles.input}
              maxLength={3}
            />

            {selected === 'open' && (
              <>
                <Text style={styles.label}>Ank (auto)</Text>
                <TextInput
                  value={ank}
                  editable={false}
                  selectTextOnFocus={false}
                  style={[styles.input, { opacity: 0.7 }]}
                  placeholder="Calculated"
                  placeholderTextColor={colors.muted}
                />
              </>
            )}

            <TouchableOpacity style={styles.primaryBtn} onPress={onUpdate}>
              <Text style={styles.primaryBtnText}>{selected==='open' ? 'Update Open' : 'Update Close'}</Text>
            </TouchableOpacity>
          </View>

          <TimeSection
            colors={colors}
            openHr={openHr}
            openMin={openMin}
            openAmpm={openAmpm}
            onPickOpen={() => setShowPickerFor('open')}
            closeHr={closeHr}
            closeMin={closeMin}
            closeAmpm={closeAmpm}
            onPickClose={() => setShowPickerFor('close')}
            onSave={onUpdateTime}
          />

          {showPickerFor && (
            <DateTimePicker
              value={getPickerValue(showPickerFor)}
              mode="time"
              display={Platform.OS === 'android' ? 'clock' : 'spinner'}
              onChange={(event, date) => onChangePicker(event, date)}
            />
          )}

          <View style={styles.actionsCol}>
            {redeemRunning && (
              <View style={{ marginBottom: 12, padding: 10, backgroundColor: colors.card, borderRadius: 8, borderWidth: 1, borderColor: colors.border }}>
                <ActivityIndicator color={colors.accent} />
                <Text style={{ color: colors.muted, marginTop: 8 }}>{redeemMessage ?? 'Processing...'}</Text>
              </View>
            )}
            <ActionBtn label="Close Game" onPress={onCloseGame} colors={colors} />
            <View style={{ height: 10 }} />
            <ActionBtn label="Open Redeem" onPress={handleOpenRedeem} colors={colors} />
            <View style={{ height: 10 }} />
            <ActionBtn label="Close Redeem" onPress={handleCloseRedeem} colors={colors} />
          </View>

          <TouchableOpacity style={[styles.primaryBtn, { marginTop: 12 }]} onPress={handleSendNotifications}>
            {sendNotifLoading ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <Text style={styles.primaryBtnText}>Send Notification</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity style={styles.clearBtn} onPress={onClearResult}>
            <Text style={styles.clearBtnText}>Clear Result</Text>
          </TouchableOpacity>
        </ScrollView>
      )}
    </View>
  )
}

function Radio({
  label,
  checked,
  onPress,
  colors,
}: {
  label: string
  checked: boolean
  onPress: () => void
  colors: ReturnType<typeof useThemeColors>
}) {
  return (
    <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center' }} onPress={onPress}>
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 10,
          borderWidth: 2,
          borderColor: colors.accent,
          alignItems: 'center',
          justifyContent: 'center',
          marginRight: 8,
        }}
      >
        {checked ? (
          <View
            style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent }}
          />
        ) : null}
      </View>
      <Text style={{ color: colors.text, fontWeight: '600' }}>{label}</Text>
    </TouchableOpacity>
  )
}

type TimeSectionProps = {
  colors: ReturnType<typeof useThemeColors>
  openHr: string
  openMin: string
  openAmpm: 'AM' | 'PM'
  onPickOpen: () => void
  closeHr: string
  closeMin: string
  closeAmpm: 'AM' | 'PM'
  onPickClose: () => void
  onSave: () => void
}

function TimeSection(props: TimeSectionProps) {
  const { colors, openHr, openMin, openAmpm, onPickOpen, closeHr, closeMin, closeAmpm, onPickClose, onSave } = props
  const styles = useMemo(() => makeStyles(colors), [colors])
  return (
    <View style={styles.timeCard}>
      <Text style={styles.label}>
        Select Time (Open and Close)
      </Text>
      <View style={styles.timeRow}>
        <View style={styles.timeCol}>
          <Text style={styles.timeHeading}>Open Time</Text>
          <TouchableOpacity style={styles.timePickBtn} onPress={props.onPickOpen}>
            <Text style={styles.timePickText}>{openHr && openMin ? `${openHr}:${openMin} ${openAmpm}` : 'Pick Time'}</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.timeCol}>
          <Text style={styles.timeHeading}>Close Time</Text>
          <TouchableOpacity style={styles.timePickBtn} onPress={props.onPickClose}>
            <Text style={styles.timePickText}>{closeHr && closeMin ? `${closeHr}:${closeMin} ${closeAmpm}` : 'Pick Time'}</Text>
          </TouchableOpacity>
        </View>
      </View>
      <TouchableOpacity style={styles.primaryBtn} onPress={onSave}>
        <Text style={styles.primaryBtnText}>Update Time</Text>
      </TouchableOpacity>
    </View>
  )
}


function ActionBtn({ label, onPress, colors }: { label: string; onPress: () => void; colors: ReturnType<typeof useThemeColors> }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={{
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderWidth: 1,
        borderRadius: 8,
        backgroundColor: colors.card,
        borderColor: colors.border,
      }}
    >
      <Text style={{ color: colors.text, fontWeight: '600' }}>{label}</Text>
    </TouchableOpacity>
  )
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background, padding: 16 },
    title: { color: colors.text, fontSize: 20, fontWeight: '700', marginBottom: 12, textAlign: 'center' },
    scrollContent: { paddingBottom: 24 },
    subtitle: { color: colors.muted, textAlign: 'center', marginBottom: 20 },
    result: { color: '#080808ff', textAlign: 'center', fontWeight: '800', marginBottom: 12 },
    radioRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.card,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 16,
    },
    formCard: {
      marginTop: 16,
      backgroundColor: colors.card,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 16,
    },
    timeCard: {
      marginTop: 16,
      backgroundColor: colors.card,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 16,
    },
    label: { color: colors.muted, marginBottom: 6 },
    timeRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
    timeCol: { flex: 1 },
    timeHeading: { color: colors.text, fontWeight: '700', marginBottom: 8 },
    timeInputsRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
    timePickBtn: {
      backgroundColor: colors.background,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
      alignItems: 'center',
      marginBottom: 8,
    },
    timePickText: { color: colors.text, fontWeight: '700' },
    ampmRow: { flexDirection: 'row', alignItems: 'center' },
    input: {
      color: colors.text,
      backgroundColor: colors.background,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontWeight: '600',
      marginBottom: 12,
    },
    primaryBtn: { backgroundColor: '#9d29fdff', borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginTop: 4 },
    primaryBtnText: { color: '#fff', fontWeight: '700' },
    actionsCol: { flexDirection: 'column', justifyContent: 'flex-start', marginTop: 16 },
    clearBtn: { marginTop: 16, borderColor: colors.border, borderWidth: 1, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
    clearBtnText: { color: colors.text, fontWeight: '700' },
  })
