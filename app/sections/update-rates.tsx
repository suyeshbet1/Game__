import React, { useEffect, useMemo, useState } from 'react'
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, ScrollView } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useThemeColors } from '../../theme/colors'
import { db, auth } from '../../firebaseConfig'

type RateKey = 'SD' | 'JD' | 'SP' | 'DP' | 'TP' | 'HS' | 'FS'
type RateDoc = { value?: number; updatedAt?: any; updatedByUid?: string | null; updatedByEmail?: string | null }

const RATE_KEYS: RateKey[] = ['SD', 'JD', 'SP', 'DP', 'TP', 'HS', 'FS']

export default function UpdateRates() {
	const colors = useThemeColors()
	const styles = useMemo(() => makeStyles(colors), [colors])

	const [loading, setLoading] = useState(true)
	const [isAdmin, setIsAdmin] = useState<boolean | null>(null)
	const [values, setValues] = useState<Record<RateKey, string>>({ SD: '', JD: '', SP: '', DP: '', TP: '', HS: '', FS: '' })
	const [currentRates, setCurrentRates] = useState<Record<RateKey, number | undefined>>({ SD: undefined, JD: undefined, SP: undefined, DP: undefined, TP: undefined, HS: undefined, FS: undefined })
	const [savingKey, setSavingKey] = useState<RateKey | null>(null)
	const [feedback, setFeedback] = useState<string | null>(null)

	useEffect(() => {
		let mounted = true
		const init = async () => {
			try {
				// Check admin claim
				const u = auth().currentUser
				if (!u) {
					setIsAdmin(false)
				} else {
					const token = await u.getIdTokenResult(true)
					setIsAdmin(!!token.claims?.admin)
				}
			} catch {
				setIsAdmin(false)
			}
			// Load current rates
			try {
				const col = await db().collection('rates').get()
				if (!mounted) return
				const next: Record<RateKey, number | undefined> = { SD: undefined, JD: undefined, SP: undefined, DP: undefined, TP: undefined, HS: undefined, FS: undefined }
				col.docs.forEach(d => {
					const id = d.id.toUpperCase()
					const data = d.data() as RateDoc
					if (RATE_KEYS.includes(id as RateKey)) {
						next[id as RateKey] = typeof data.value === 'number' ? data.value : undefined
					}
				})
				setCurrentRates(next)
			} catch (e: any) {
				setFeedback(e?.message || 'Failed to load rates')
			} finally {
				setLoading(false)
			}
		}
		init()
		return () => { mounted = false }
	}, [])

	const handleChange = (k: RateKey, v: string) => {
		const clean = v.replace(/[^0-9.]/g, '')
		setValues(prev => ({ ...prev, [k]: clean }))
	}

	const saveRate = async (k: RateKey) => {
		setFeedback(null)
		if (!isAdmin) {
			Alert.alert('Not allowed', 'Only admin can update rates.')
			return
		}
		const raw = values[k]
		const num = Number(raw)
		if (!raw || isNaN(num) || num <= 0) {
			Alert.alert('Invalid rate', 'Enter a valid positive number.')
			return
		}
		const u = auth().currentUser
		setSavingKey(k)
		try {
			await db().collection('rates').doc(k).set({
				value: num,
				updatedAt: (db as any).FieldValue?.serverTimestamp?.() ?? new Date(),
				updatedByUid: u?.uid ?? null,
				updatedByEmail: u?.email ?? null,
			}, { merge: true })
			setCurrentRates(prev => ({ ...prev, [k]: num }))
			setValues(prev => ({ ...prev, [k]: '' }))
			setFeedback(`${k} updated`)
		} catch (e: any) {
			setFeedback(e?.message || `Failed to update ${k}`)
		} finally {
			setSavingKey(null)
		}
	}

	return (
		<SafeAreaView style={styles.container}>
			<Text style={styles.title}>UPDATE RATES</Text>
			{loading ? (
				<ActivityIndicator color={colors.accent} />
			) : (
				<ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
					<Text style={styles.subtitle}>Set payout rates for each category.</Text>
					{RATE_KEYS.map((k) => (
						<View key={k} style={styles.rowCard}>
							<View style={styles.leftCol}>
								<Text style={styles.rateLabel}>{k}</Text>
								<Text style={styles.currentRate}>Current: {currentRates[k] ?? '-'}</Text>
							</View>
							<View style={styles.inputCol}>
								<TextInput
									value={values[k]}
									onChangeText={(t) => handleChange(k, t)}
									keyboardType="numeric"
									placeholder="Enter rate"
									placeholderTextColor={colors.muted}
									style={styles.input}
								/>
								<TouchableOpacity disabled={savingKey === k || !isAdmin} style={[styles.addBtn, (!isAdmin || savingKey === k) && { opacity: 0.7 }]} onPress={() => saveRate(k)}>
									<Text style={styles.addBtnText}>{savingKey === k ? 'Saving…' : 'Add'}</Text>
								</TouchableOpacity>
							</View>
						</View>
					))}
					<View style={{ height: 12 }} />
				</ScrollView>
			)}
			{!!feedback && <Text style={styles.feedback}>{feedback}</Text>}
			{isAdmin === false && (
				<Text style={[styles.feedback, { color: colors.error }]}>You are not an admin. Updates are disabled.</Text>
			)}
		</SafeAreaView>
	)
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) =>
	StyleSheet.create({
		container: { flex: 1, backgroundColor: colors.background, padding: 16 },
		title: { color: colors.text, fontSize: 20, fontWeight: '700', marginBottom: 12, textAlign: 'center' },
		subtitle: { color: colors.muted, textAlign: 'center', marginBottom: 12 },
		scrollContent: { paddingBottom: 24 },
		rowCard: {
			flexDirection: 'row',
			alignItems: 'center',
			backgroundColor: colors.card,
			borderWidth: 1,
			borderColor: colors.border,
			borderRadius: 10,
			padding: 14,
			gap: 14,
			// subtle shadow
			...({
				shadowColor: '#000',
				shadowOpacity: 0.06,
				shadowRadius: 6,
				shadowOffset: { width: 0, height: 2 },
				elevation: 2,
			} as any),
		},
		leftCol: { flex: 1, paddingRight: 8 },
		rateLabel: { color: colors.text, fontSize: 18, fontWeight: '700' },
		currentRate: { color: colors.muted, marginTop: 2 },
		inputCol: { width: 200 },
		input: {
			color: colors.text,
			backgroundColor: colors.background,
			borderColor: colors.border,
			borderWidth: 1,
			borderRadius: 8,
			paddingHorizontal: 12,
			paddingVertical: 10,
			marginBottom: 8,
		},
		addBtn: { backgroundColor: '#9018f2ff', borderRadius: 8, paddingVertical: 10, alignItems: 'center' },
		addBtnText: { color: '#fff', fontWeight: '700' },
		feedback: { color: colors.text, textAlign: 'center', marginTop: 12 },
	})
