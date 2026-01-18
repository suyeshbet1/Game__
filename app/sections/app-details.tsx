import React, { useEffect, useMemo, useState } from 'react'
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useThemeColors } from '../../theme/colors'
import { db } from '../../firebaseConfig'

export default function AppDetails() {
	const colors = useThemeColors()
	const styles = useMemo(() => makeStyles(colors), [colors])
	const [loading, setLoading] = useState(false)
	const [totalUsers, setTotalUsers] = useState<number | null>(null)
	const [zeroUsers, setZeroUsers] = useState<number | null>(null)
	const [activeUsers, setActiveUsers] = useState<number | null>(null)
	const [totalBalance, setTotalBalance] = useState<number | null>(null)

	const loadStats = async () => {
		setLoading(true)
		try {
			const snap = await db().collection('users').get()
			const docs = snap.docs.map(d => d.data() as any)
			const total = snap.size
			let zero = 0
			let active = 0
			let sum = 0
			for (const u of docs) {
				const w = Number(u.wallet ?? 0)
				if (w > 0) active++
				else zero++
				sum += w
			}
			setTotalUsers(total)
			setZeroUsers(zero)
			setActiveUsers(active)
			setTotalBalance(sum)
		} catch (e) {
			console.error('failed to load app details', e)
			setTotalUsers(null)
			setZeroUsers(null)
			setActiveUsers(null)
			setTotalBalance(null)
		} finally {
			setLoading(false)
		}
	}

	useEffect(() => { loadStats() }, [])

	return (
		<SafeAreaView style={styles.container}>
			<Text style={styles.title}>APP DETAILS</Text>
			{loading ? <ActivityIndicator color={colors.accent} style={{ marginTop: 12 }} /> : (
				<View style={styles.card}>
					<Text style={styles.row}>Total users: {totalUsers ?? '-'}</Text>
					<Text style={styles.row}>Zero amount users: {zeroUsers ?? '-'}</Text>
					<Text style={styles.row}>Active users : {activeUsers ?? '-'}</Text>
					<Text style={styles.row}>Total balance: {totalBalance != null ? totalBalance : '-'}</Text>
					{/* <TouchableOpacity style={styles.refresh} onPress={loadStats}>
						<Text style={styles.refreshText}>Refresh</Text>
					</TouchableOpacity> */}
				</View>
			)}
		</SafeAreaView>
	)
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) => StyleSheet.create({
	container: { flex: 1, backgroundColor: colors.background, padding: 16 },
	title: { color: colors.text, fontSize: 20, fontWeight: '700', marginBottom: 12, textAlign: 'center' },
	card: { backgroundColor: colors.card, borderRadius: 10, padding: 16, borderWidth: 1, borderColor: colors.border },
	row: { color: colors.text, fontSize: 16, marginBottom: 10 },
	refresh: { marginTop: 8, alignSelf: 'flex-start', backgroundColor: colors.accent, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8 },
	refreshText: { color: '#fff', fontWeight: '700' },
})
