import React, { useEffect, useMemo, useState } from 'react'
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ActivityIndicator, FlatList } from 'react-native'
import { useThemeColors } from '../../theme/colors'
import { db } from '../../firebaseConfig'

interface UpiDoc {
  id: string
  upi: string
  isActive: boolean
}

export default function MyUpi() {
  const colors = useThemeColors()
  const styles = useMemo(() => makeStyles(colors), [colors])

  const [newUpi, setNewUpi] = useState('')
  const [saving, setSaving] = useState(false)
  const [upis, setUpis] = useState<UpiDoc[]>([])
  const [loading, setLoading] = useState(true)
  const [selectOpen, setSelectOpen] = useState(false)
  const [updatingActive, setUpdatingActive] = useState(false)

  useEffect(() => {
    const unsubscribe = db()
      .collection('upi_ids')
      .orderBy('createdAt', 'desc')
      .onSnapshot(
        (snap) => {
          const list: UpiDoc[] = snap.docs.map((d) => ({
            id: d.id,
            upi: d.get('upi') ?? '',
            isActive: !!d.get('isActive'),
          }))
          setUpis(list)
          setLoading(false)
        },
        () => setLoading(false)
      )
    return unsubscribe
  }, [])

  const handleAdd = async () => {
    const value = newUpi.trim()
    if (!value) return
    // Basic UPI format check: must include '@'
    if (!value.includes('@')) return

    try {
      setSaving(true)
      await db().collection('upi_ids').add({
        upi: value,
        isActive: false,
        createdAt: db.FieldValue.serverTimestamp(),
        updatedAt: db.FieldValue.serverTimestamp(),
      })
      setNewUpi('')
    } catch (e) {
      // no-op UI errors
    } finally {
      setSaving(false)
    }
  }

  const activeId = upis.find((u) => u.isActive)?.id

  const setActive = async (id: string) => {
    if (!id) return
    try {
      setUpdatingActive(true)
      const batch = db().batch()
      const colRef = db().collection('upi_ids')

      // Update based on current state to reduce reads
      upis.forEach((u) => {
        const ref = colRef.doc(u.id)
        batch.update(ref, {
          isActive: u.id === id,
          updatedAt: db.FieldValue.serverTimestamp(),
        })
      })
      await batch.commit()
      setSelectOpen(false)
    } catch (e) {
      // swallow
    } finally {
      setUpdatingActive(false)
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>My UPI</Text>

      {/* Add new UPI */}
      <View style={styles.card}>
        <Text style={styles.label}>Add UPI ID</Text>
        <TextInput
          placeholder="e.g. username@bank"
          placeholderTextColor={colors.muted}
          value={newUpi}
          onChangeText={setNewUpi}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />
        <TouchableOpacity style={[styles.button, saving && { opacity: 0.6 }]} onPress={handleAdd} disabled={saving}>
          {saving ? <ActivityIndicator color={'#ffffff'} /> : <Text style={styles.buttonText}>Save</Text>}
        </TouchableOpacity>
      </View>

      {/* Select active UPI */}
      <View style={styles.card}>
        <Text style={styles.label}>Active UPI ID</Text>
        <TouchableOpacity style={styles.select} onPress={() => setSelectOpen((s) => !s)}>
          <Text style={styles.selectText}>
            {loading
              ? 'Loading...'
              : activeId
              ? upis.find((u) => u.id === activeId)?.upi
              : 'None selected'}
          </Text>
          <Text style={styles.selectIcon}>{selectOpen ? '▲' : '▼'}</Text>
        </TouchableOpacity>

        {selectOpen && (
          <View style={styles.dropdown}>
            {loading ? (
              <ActivityIndicator color={colors.text} />
            ) : upis.length === 0 ? (
              <Text style={styles.empty}>No UPI IDs found</Text>
            ) : (
              <FlatList
                data={upis}
                keyExtractor={(item) => item.id}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={styles.option}
                    onPress={() => !updatingActive && setActive(item.id)}
                    disabled={updatingActive}
                  >
                    <View style={styles.radioOuter}>
                      {item.isActive ? <View style={styles.radioInner} /> : null}
                    </View>
                    <Text style={styles.optionText}>{item.upi}</Text>
                  </TouchableOpacity>
                )}
              />
            )}
          </View>
        )}

        {updatingActive ? (
          <View style={styles.row}>
            <ActivityIndicator color={colors.muted} />
            <Text style={styles.savingNote}>Updating active UPI…</Text>
          </View>
        ) : null}
      </View>
    </View>
  )
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background, padding: 16 },
    title: { color: colors.text, fontSize: 22, fontWeight: '700', marginBottom: 12, textAlign: 'center' },

    card: {
      marginBottom: 16,
      padding: 16,
      borderRadius: 12,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
    },

    label: { color: colors.muted, fontSize: 12, marginBottom: 8 },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      color: colors.text,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },

    button: {
      marginTop: 10,
      backgroundColor: '#831ce4ff',
      borderRadius: 8,
      alignItems: 'center',
      paddingVertical: 12,
    },
    buttonText: { color: '#ffffff', fontWeight: '700' },

    select: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 12,
    },
    selectText: { color: colors.text },
    selectIcon: { color: colors.muted },

    dropdown: {
      marginTop: 8,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      borderRadius: 8,
      maxHeight: 220,
      overflow: 'hidden',
    },
    option: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10 },
    optionText: { color: colors.text, marginLeft: 10 },

    radioOuter: {
      width: 18,
      height: 18,
      borderRadius: 9,
      borderWidth: 2,
      borderColor: colors.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    radioInner: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.accent,
    },

    empty: { color: colors.muted, padding: 12 },
    row: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
    savingNote: { color: colors.muted, marginLeft: 8 },
  })
