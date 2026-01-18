import React, { useEffect, useMemo, useRef, useState } from 'react'
import { SafeAreaView } from 'react-native-safe-area-context'
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Image,
  Modal,
  StyleSheet,
} from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { db } from '../../../firebaseConfig'
import Constants from 'expo-constants'
import * as ImagePicker from 'expo-image-picker'
// Use legacy API to keep downloadAsync behavior compatible
import * as FileSystem from 'expo-file-system/legacy'
import * as MediaLibrary from 'expo-media-library'

type Message = {
  id: string
  type: 'text' | 'image'
  text?: string
  imageUrl?: string
  senderId: string
  seen?: boolean
  createdAt: any
}

type ListItem =
  | ({ kind: 'message' } & Message)
  | { kind: 'date'; id: string; label: string }

const ADMIN_SENDER_ID = 'adminId'

export default function ChatScreen() {
  const { id, name, phone } = useLocalSearchParams<{ id: string; name?: string; phone?: string }>()
  const [messages, setMessages] = useState<Message[]>([])
  const [loading, setLoading] = useState(true)
  const [input, setInput] = useState('')
  const listRef = useRef<FlatList<Message>>(null)
  const [previewImage, setPreviewImage] = useState<string | null>(null)
  const [downloading, setDownloading] = useState(false)

  useEffect(() => {
    if (!id) return
    const ref = db()
      .collection('users')
      .doc(String(id))
      .collection('help_admin')
      .orderBy('createdAt', 'asc')

    const unsub = ref.onSnapshot(
      (snap) => {
        const m: Message[] = []
        snap.forEach((doc) => {
          const d = doc.data() as any
          m.push({ id: doc.id, type: d?.type, text: d?.text, imageUrl: d?.imageUrl, senderId: d?.senderId, seen: d?.seen, createdAt: d?.createdAt })
        })
        setMessages(m)
        setLoading(false)
        // Mark user's unseen messages as seen when admin opens this chat
        markUserMessagesSeen(String(id)).catch(() => {})
        setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50)
      },
      () => setLoading(false)
    )
    return () => unsub()
  }, [id])

  const sendText = async () => {
    const trimmed = input.trim()
    if (!trimmed || !id) return
    setInput('')
    await db()
      .collection('users')
      .doc(String(id))
      .collection('help_admin')
      .add({ type: 'text', text: trimmed, senderId: ADMIN_SENDER_ID, seen: false, createdAt: db.FieldValue.serverTimestamp() })
  }

  // Cloudinary upload using unsigned preset from env
  const uploadImageAndSend = async (localUri: string, mime?: string) => {
    try {
      const cloudName = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME || (Constants?.expoConfig as any)?.extra?.cloudinaryCloudName
      const uploadPreset = process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET || (Constants?.expoConfig as any)?.extra?.cloudinaryUploadPreset
      if (!cloudName || !uploadPreset) {
        alert('Cloudinary not configured')
        return
      }
      const form = new FormData()
      const contentType = mime || (localUri.endsWith('.png') ? 'image/png' : 'image/jpeg')
      form.append('file', { uri: localUri, name: 'upload', type: contentType } as any)
      form.append('upload_preset', uploadPreset)

      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
        method: 'POST',
        body: form,
      })
      const json = await res.json()
      const imageUrl = json.secure_url || json.url
      if (!imageUrl) throw new Error('Upload failed')
      await db()
        .collection('users')
        .doc(String(id))
        .collection('help_admin')
        .add({ type: 'image', imageUrl, senderId: ADMIN_SENDER_ID, seen: false, createdAt: db.FieldValue.serverTimestamp() })
    } catch (e) {
      alert('Image upload failed')
    }
  }

  const pickImage = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (perm.status !== 'granted') {
        alert('Permission required to pick images')
        return
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.8,
      })
      if (!result.canceled && result.assets?.length) {
        const asset = result.assets[0]
        uploadImageAndSend(asset.uri, asset.mimeType)
      }
    } catch (e) {
      alert('Image picker not available')
    }
  }

  const renderMessage = ({ item }: { item: Message }) => {
    const isAdmin = item.senderId === ADMIN_SENDER_ID
    return (
      <View style={[styles.messageRow, isAdmin ? styles.rowRight : styles.rowLeft]}>
        <View style={[styles.bubble, isAdmin ? styles.bubbleRight : styles.bubbleLeft]}>
          {item.type === 'image' && item.imageUrl ? (
            <TouchableOpacity onPress={() => downloadImageToGallery(item.imageUrl!, setDownloading)}>
              <Image source={{ uri: item.imageUrl }} style={styles.image} />
            </TouchableOpacity>
          ) : (
            <Text style={[styles.messageText, isAdmin ? styles.messageTextRight : styles.messageTextLeft]}>{item.text}</Text>
          )}
          <View style={[styles.metaRow, isAdmin ? { justifyContent: 'flex-end' } : { justifyContent: 'flex-start' }]}>
            <Text style={styles.timeText}>{formatTime(item.createdAt)}</Text>
            {isAdmin ? (
              <Text style={[styles.timeText, { marginLeft: 6, color: item.seen ? '#e9edf1ff' : '#ece6e6ff' }]}>
                {item.seen ? '✔✔' : '✔'}
              </Text>
            ) : null}
          </View>
        </View>
      </View>
    )
  }

  const items: ListItem[] = useMemo(() => {
    const out: ListItem[] = []
    let lastKey = ''
    for (const m of messages) {
      const dt = toDate(m.createdAt)
      const key = dt ? dt.toDateString() : 'unknown'
      if (key !== lastKey) {
        lastKey = key
        out.push({ kind: 'date', id: `date-${key}`, label: formatDateHeader(dt) })
      }
      out.push({ kind: 'message', ...m })
    }
    return out
  }, [messages])

  const renderItem = ({ item }: { item: ListItem }) => {
    if (item.kind === 'date') {
      return (
        <View style={{ paddingVertical: 8, alignItems: 'center' }}>
          <View style={{ backgroundColor: '#E6E6E6', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 }}>
            <Text style={{ fontSize: 12, color: '#333' }}>{item.label}</Text>
          </View>
        </View>
      )
    }
    return renderMessage({ item })
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: 'white' }}>
      {/* Header */}
      <View style={{ paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderColor: '#eee' }}>
        <Text style={{ fontSize: 18, fontWeight: '700' }}>{name || 'User'}</Text>
        {phone ? <Text style={{ color: '#666', marginTop: 4 }}>{String(phone)}</Text> : null}
      </View>

      {/* Messages */}
      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator />
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={items}
          keyExtractor={(item) => item.kind === 'date' ? item.id : item.id}
          renderItem={renderItem}
          contentContainerStyle={{ paddingVertical: 12 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        />
      )}

      {/* Composer */}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View
          style={styles.composer}
        >
          <TouchableOpacity onPress={pickImage} style={styles.imageBtn}>
            <Text style={styles.imageBtnText}>Image</Text>
          </TouchableOpacity>
          <TextInput value={input} onChangeText={setInput} placeholder="Type a message" style={styles.input} />
          <TouchableOpacity onPress={sendText} style={styles.sendBtn}>
            <Text style={styles.sendText}>Send</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      {/* Image tap downloads directly; modal removed per request */}
    </SafeAreaView>
  )
}

async function markUserMessagesSeen(userId: string) {
  try {
    const qs = await db()
      .collection('users')
      .doc(userId)
      .collection('help_admin')
      .where('senderId', '==', userId)
      .where('seen', '==', false)
      .get()
    if (qs.empty) return
    const batch = db().batch()
    qs.forEach((doc) => {
      batch.update(doc.ref, { seen: true })
    })
    await batch.commit()
  } catch (e) {
    // noop
  }
}

async function downloadImageToGallery(uri: string, setDownloading: (b: boolean) => void) {
  try {
    setDownloading(true)
    const perm = await MediaLibrary.requestPermissionsAsync()
    if (perm.status !== 'granted') {
      alert('Storage permission required to save images')
      return
    }
    const fileName = `chat_${Date.now()}.jpg`
    const fileUri = FileSystem.cacheDirectory + fileName
    const res = await FileSystem.downloadAsync(uri, fileUri)
    if (res.status !== 200) throw new Error('Download failed')
    await MediaLibrary.saveToLibraryAsync(res.uri)
    alert('Image saved to gallery')
  } catch (e) {
    alert('Failed to download image')
  } finally {
    setDownloading(false)
  }
}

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

function formatDateHeader(d?: Date): string {
  if (!d) return ''
  const today = new Date()
  const yday = new Date()
  yday.setDate(today.getDate() - 1)

  const isSameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

  if (isSameDay(d, today)) return 'Today'
  if (isSameDay(d, yday)) return 'Yesterday'
  return d.toLocaleDateString()
}

// Image preview modal with download action
export function ImagePreviewModal({ uri, visible, onClose, onDownload, downloading }: { uri: string | null; visible: boolean; onClose: () => void; onDownload: () => void; downloading: boolean }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center' }}>
        <TouchableOpacity style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }} onPress={onClose} />
        {uri ? <Image source={{ uri }} style={{ width: '85%', height: '60%', borderRadius: 12 }} /> : null}
        <View style={{ flexDirection: 'row', marginTop: 16 }}>
          <TouchableOpacity onPress={onDownload} style={{ backgroundColor: '#007AFF', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8, marginHorizontal: 8 }}>
            <Text style={{ color: 'white', fontWeight: '700' }}>{downloading ? 'Downloading...' : 'Download'}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onClose} style={{ backgroundColor: '#444', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8, marginHorizontal: 8 }}>
            <Text style={{ color: 'white', fontWeight: '700' }}>Close</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  messageRow: { paddingHorizontal: 12, marginTop: 8, flexDirection: 'row' },
  rowRight: { justifyContent: 'flex-end' },
  rowLeft: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '75%', padding: 10, borderRadius: 14 },
  bubbleRight: { backgroundColor: '#0ea5e9', borderTopRightRadius: 2 },
  bubbleLeft: { backgroundColor: '#f0f0f0', borderTopLeftRadius: 2 },
  messageText: { fontSize: 16 },
  messageTextRight: { color: '#fff' },
  messageTextLeft: { color: '#111' },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  timeText: { fontSize: 11, color: '#666' },
  image: { width: 180, height: 180, borderRadius: 10 },
  composer: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 8, borderTopWidth: 1, borderColor: '#eee', backgroundColor: 'white' },
  imageBtn: { paddingHorizontal: 12, paddingVertical: 8 },
  imageBtnText: { color: '#0ea5e9', fontWeight: '600' },
  input: { flex: 1, borderWidth: 1, borderColor: '#eee', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, marginHorizontal: 8, backgroundColor: '#fafafa' },
  sendBtn: { backgroundColor: '#0ea5e9', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20 },
  sendText: { color: 'white', fontWeight: '700' },
})
