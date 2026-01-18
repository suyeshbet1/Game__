import React, { useEffect, useMemo, useState } from 'react'
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, Platform } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useThemeColors } from '../../theme/colors'
import { db, auth } from '../../firebaseConfig'

export default function UpdateCredentials() {
	const colors = useThemeColors()
	const styles = useMemo(() => makeStyles(colors), [colors])

	const [loading, setLoading] = useState(true)
	const [isAdmin, setIsAdmin] = useState<boolean | null>(null)

	const [openTime, setOpenTime] = useState<Date | null>(null)
	const [closeTime, setCloseTime] = useState<Date | null>(null)
	const [limit, setLimit] = useState<string>('')

	const [showPickerFor, setShowPickerFor] = useState<'open' | 'close' | null>(null)
	const [savingTimes, setSavingTimes] = useState(false)
	const [savingLimit, setSavingLimit] = useState(false)
	const [feedback, setFeedback] = useState<string | null>(null)

	useEffect(() => {
		let mounted = true
		const init = async () => {
			try {
				const u = auth().currentUser
				if (!u) setIsAdmin(false)
				else {
					const token = await u.getIdTokenResult(true)
					setIsAdmin(!!token.claims?.admin)
				}
			} catch {
				setIsAdmin(false)
			}

			try {
				const doc = await db().collection('withdrawal').doc('settings').get()
				if (!mounted) return
				if (doc.exists) {
						const data: any = doc.data()
						if (data?.openTime) setOpenTime(parseTimeStringToDate(String(data.openTime)))
						if (data?.closeTime) setCloseTime(parseTimeStringToDate(String(data.closeTime)))
					if (typeof data?.limit !== 'undefined') setLimit(String(data.limit ?? ''))
				}
			} catch (e: any) {
				setFeedback(e?.message || 'Failed to load withdrawal settings')
			} finally {
				setLoading(false)
			}
		}
		init()
		return () => { mounted = false }
	}, [])

	const formatTime = (d: Date | null) => {
		if (!d) return '-'
		// show local hh:mm AM/PM like `09:37 PM`
		try {
			return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase()
		} catch {
			return '-'
		}
	}

	const parseTimeStringToDate = (t: string | undefined | null) => {
		if (!t) return null
		// Accept ISO string or hh:mm AM/PM string
		const isoLike = /T/
		if (isoLike.test(t)) {
			const d = new Date(t)
			return isNaN(d.getTime()) ? null : d
		}
		// hh:mm AM/PM
		const m = t.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i)
		if (!m) return null
		const hh = Number(m[1])
		const mm = Number(m[2])
		const ampm = m[3].toUpperCase()
		let hours = hh % 12
		if (ampm === 'PM') hours += 12
		const d = new Date()
		d.setHours(hours, mm, 0, 0)
		return d
	}

	const onChangePicker = (event: any, selected?: Date) => {
		// On Android the event may be 'dismissed' and selected undefined
		setShowPickerFor(null)
		if (!selected) return
		if (showPickerFor === 'open') setOpenTime(selected)
		if (showPickerFor === 'close') setCloseTime(selected)
	}

	const saveTimes = async () => {
		setFeedback(null)
		if (!isAdmin) { Alert.alert('Not allowed', 'Only admin can update withdrawal settings.'); return }
		setSavingTimes(true)
		try {
			const u = auth().currentUser
			await db().collection('withdrawal').doc('settings').set({
				// store times in `hh:mm AM/PM` format as requested
				openTime: openTime ? formatTime(openTime) : null,
				closeTime: closeTime ? formatTime(closeTime) : null,
				updatedAt: (db as any).FieldValue?.serverTimestamp?.() ?? new Date(),
				updatedByUid: u?.uid ?? null,
				updatedByEmail: u?.email ?? null,
			}, { merge: true })
			setFeedback('Withdrawal times updated')
		} catch (e: any) {
			setFeedback(e?.message || 'Failed to update times')
		} finally { setSavingTimes(false) }
	}

	const saveLimit = async () => {
		setFeedback(null)
		if (!isAdmin) { Alert.alert('Not allowed', 'Only admin can update withdrawal limit.'); return }
		const num = Number(limit)
		if (!limit || isNaN(num) || num < 0) { Alert.alert('Invalid limit', 'Enter a valid non-negative number'); return }
		setSavingLimit(true)
		try {
			const u = auth().currentUser
			await db().collection('withdrawal').doc('settings').set({
				limit: num,
				updatedAt: (db as any).FieldValue?.serverTimestamp?.() ?? new Date(),
				updatedByUid: u?.uid ?? null,
				updatedByEmail: u?.email ?? null,
			}, { merge: true })
			setFeedback('Withdrawal limit updated')
		} catch (e: any) {
			setFeedback(e?.message || 'Failed to update limit')
		} finally { setSavingLimit(false) }
	}

	return (
		<SafeAreaView style={styles.container}>
			<Text style={styles.title}>WITHDRAWAL SETTINGS</Text>
			{loading ? (
				<ActivityIndicator color={colors.accent} />
			) : (
				<View style={{ gap: 12 }}>
					<View style={styles.card}>
						<Text style={styles.cardTitle}>Withdrawal Time</Text>
						<View style={styles.row}>
							<View style={styles.col}>
								<Text style={styles.label}>Open time</Text>
								<TouchableOpacity style={styles.timeBtn} onPress={() => setShowPickerFor('open')}>
									<Text style={styles.timeText}>{formatTime(openTime)}</Text>
								</TouchableOpacity>
							</View>
							<View style={styles.col}>
								<Text style={styles.label}>Close time</Text>
								<TouchableOpacity style={styles.timeBtn} onPress={() => setShowPickerFor('close')}>
									<Text style={styles.timeText}>{formatTime(closeTime)}</Text>
								</TouchableOpacity>
							</View>
						</View>
						<TouchableOpacity disabled={!isAdmin || savingTimes} style={[styles.updateBtn, (!isAdmin || savingTimes) && { opacity: 0.7 }]} onPress={saveTimes}>
							<Text style={styles.updateBtnText}>{savingTimes ? 'Saving…' : 'Update Times'}</Text>
						</TouchableOpacity>
					</View>

					<View style={styles.card}>
						<Text style={styles.cardTitle}>Withdraw limit</Text>
						<TextInput
							value={limit}
							onChangeText={(t) => setLimit(t.replace(/[^0-9]/g, ''))}
							keyboardType="numeric"
							placeholder="Enter limit"
							placeholderTextColor={colors.muted}
							style={styles.input}
						/>
						<TouchableOpacity disabled={!isAdmin || savingLimit} style={[styles.updateBtn, (!isAdmin || savingLimit) && { opacity: 0.7 }]} onPress={saveLimit}>
							<Text style={styles.updateBtnText}>{savingLimit ? 'Saving…' : 'Update Limit'}</Text>
						</TouchableOpacity>
					</View>
				</View>
			)}

			{!!feedback && <Text style={styles.feedback}>{feedback}</Text>}
			{isAdmin === false && (
				<Text style={[styles.feedback, { color: colors.error }]}>You are not an admin. Updates are disabled.</Text>
			)}

			{showPickerFor && (
				<DateTimePicker
					value={showPickerFor === 'open' ? (openTime ?? new Date()) : (closeTime ?? new Date())}
					mode="time"
					display={Platform.OS === 'android' ? 'clock' : 'spinner'}
					onChange={onChangePicker}
				/>
			)}
		</SafeAreaView>
	)
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) => StyleSheet.create({
	container: { flex: 1, backgroundColor: colors.background, padding: 16 },
	title: { color: colors.text, fontSize: 20, fontWeight: '700', marginBottom: 12, textAlign: 'center' },
	card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 14, gap: 8 },
	cardTitle: { color: colors.text, fontWeight: '700', fontSize: 16, marginBottom: 8 },
	row: { flexDirection: 'row', gap: 12 },
	col: { flex: 1 },
	label: { color: colors.muted, marginBottom: 6 },
	timeBtn: { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 12, alignItems: 'center' },
	timeText: { color: colors.text },
	input: { color: colors.text, backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10 },
	updateBtn: { backgroundColor: '#7f1fecff', borderRadius: 8, paddingVertical: 10, alignItems: 'center', marginTop: 10 },
	updateBtnText: { color: '#fff', fontWeight: '700' },
	feedback: { color: colors.text, textAlign: 'center', marginTop: 12 },
})
