import React, { useMemo, useState } from 'react'
import { SafeAreaView, Text, TextInput, TouchableOpacity, ActivityIndicator, Alert, StyleSheet } from 'react-native'
import { useThemeColors } from '../../theme/colors'

export default function BroadcastNotice() {
	const colors = useThemeColors()
	const styles = useMemo(() => makeStyles(colors), [colors])
	const [title, setTitle] = useState('')
	const [body, setBody] = useState('')
	const [loading, setLoading] = useState(false)

	const sendNotification = async () => {
		if (!title.trim() || !body.trim()) {
			Alert.alert('Validation', 'Please enter title and body')
			return
		}
		setLoading(true)
		try {
			const url = 'https://us-central1-mobileapp-1fd35.cloudfunctions.net/sendNotificationToAllUsers'
			const res = await fetch(url, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ title: title.trim(), body: body.trim() }),
			})
			if (!res.ok) {
				let msg = `Status ${res.status}`
				try { const j = await res.json(); if (j && j.error) msg = j.error } catch (e) {}
				throw new Error(msg)
			}
			Alert.alert('Success', 'Notification sent')
			setTitle('')
			setBody('')
		} catch (e: any) {
			Alert.alert('Error', String(e?.message || e))
            console.error('failed to send notification', e)
		} finally {
			setLoading(false)
		}
	}

	return (
		<SafeAreaView style={styles.container}>
			<Text style={styles.heading}>Broadcast Notice</Text>
			<TextInput
				value={title}
				onChangeText={setTitle}
				placeholder="Title"
				placeholderTextColor={colors.muted}
				style={styles.input}
			/>
			<TextInput
				value={body}
				onChangeText={setBody}
				placeholder="Message body"
				placeholderTextColor={colors.muted}
				style={[styles.input, styles.textArea]}
				multiline
				numberOfLines={4}
			/>

			<TouchableOpacity style={styles.sendBtn} onPress={sendNotification} disabled={loading}>
				{loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.sendText}>Send</Text>}
			</TouchableOpacity>
		</SafeAreaView>
	)
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) =>
	StyleSheet.create({
		container: { flex: 1, padding: 16, backgroundColor: colors.background },
		heading: { fontSize: 18, fontWeight: '700', color: colors.text, marginBottom: 12 },
		input: { backgroundColor: colors.card, color: colors.text, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8, marginBottom: 12, borderWidth: 1, borderColor: '#e6e6e6' },
		textArea: { minHeight: 100, textAlignVertical: 'top' },
		sendBtn: { backgroundColor: '#6d28d9', paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
		sendText: { color: '#fff', fontWeight: '700' },
	})
