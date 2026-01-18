import React, { useMemo, useState } from 'react'
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert } from 'react-native'
import { useThemeColors } from '../../theme/colors'
import { db } from '../../firebaseConfig'

export default function ClearResult() {
	const colors = useThemeColors()
	const styles = useMemo(() => makeStyles(colors), [colors])
	const [loading, setLoading] = useState(false)

	const onClearAll = async () => {
		try {
			setLoading(true)
			const col = db().collection('games')
			const snap = await col.get()

			const batch = db().batch ? (db() as any).batch() : null

			// Fallback to sequential writes if batch not available
			const doSet = async (ref: any, payload: any) => {
				if (batch) {
					batch.set(ref, payload, { merge: false })
				} else {
					await ref.set(payload, { merge: false })
				}
			}

			for (const doc of snap.docs) {
				const data = (doc.data() as any) || {}
				const ref = col.doc(doc.id)
				const payload = {
					// keep only these fields
					chartLink: data.chartLink ?? null,
					createdAt: data.createdAt ?? null,
					gameId: doc.id,
					name: data.name ?? doc.id,
					result: '***-**-***',
					updatedAt: (db as any).FieldValue?.serverTimestamp?.() ?? new Date(),
					clear_result: true,
					// preserve times (do not clear)
					openTime: data.openTime ?? null,
					closeTime: data.closeTime ?? null,
				}
				await doSet(ref, payload)
			}

			if (batch) await (batch as any).commit()

			Alert.alert('Cleared', 'All games reset to ***-**-*** and minimal fields kept.')
		} catch (e: any) {
			Alert.alert('Error', e?.message || 'Failed to clear results for all games.')
		} finally {
			setLoading(false)
		}
	}

	return (
		<View style={styles.container}>
			<Text style={styles.title}>CLEAR RESULT</Text>
			{loading ? (
				<ActivityIndicator color='#913ef6ff' />
			) : (
				<TouchableOpacity style={styles.primaryBtn} onPress={onClearAll}>
					<Text style={styles.primaryBtnText}>Clear Result For All Games</Text>
				</TouchableOpacity>
			)}
			<Text style={styles.hint}>
				This will clear all extra fields and keep only createdAt, gameId, name, result, updatedAt.
			</Text>
		</View>
	)
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) =>
	StyleSheet.create({
		container: { flex: 1, backgroundColor: colors.background, padding: 16 },
		title: { color: colors.text, fontSize: 20, fontWeight: '700', marginBottom: 12, textAlign: 'center' },
		primaryBtn: { backgroundColor: '#842ffaff', borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
		primaryBtnText: { color: '#ffffffff', fontWeight: '700' },
		hint: { color: colors.muted, marginTop: 12, textAlign: 'center' },
	})
