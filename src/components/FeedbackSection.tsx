/**
 * FeedbackSection Component
 * Form pesan & kesan praktikan setelah sesi selesai + hasil sentimen AI.
 */
import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Pressable,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/Card';
import { CustomButton } from '@/components/CustomButton';
import { SentimentBadge } from '@/components/SentimentBadge';
import { useAppTheme } from '@/context/ThemeContext';
import { useStudentFeedback } from '@/hooks/useRealtimeFeedback';
import { submitPracticumFeedback } from '@/services/feedbackSentimentService';
import {
  APP_FONTS,
  APP_RADIUS,
  APP_SHADOWS,
  APP_SPACING,
  type ThemeColors,
} from '@/constants/theme';

interface FeedbackSectionProps {
  scheduleId: string;
  isSessionFinished: boolean;
  studentId: string;
  studentName: string;
  /** Jika diisi, menampilkan tombol tutup dan menghapus margin bawah agar pas di dalam pop-up modal. */
  onClose?: () => void;
}

export const FeedbackSection: React.FC<FeedbackSectionProps> = ({
  scheduleId,
  isSessionFinished,
  studentId,
  studentName,
  onClose,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const { feedback, loading: feedbackLoading } = useStudentFeedback(
    scheduleId,
    studentId,
  );

  const [commentText, setCommentText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isPopup = Boolean(onClose);
  const cardStyle = isPopup
    ? [styles.card, styles.popupCard, APP_SHADOWS.modal]
    : styles.card;

  const renderCloseButton = () =>
    onClose ? (
      <Pressable
        onPress={onClose}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Tutup"
        style={({ pressed }) => [
          styles.closeBtn,
          pressed && styles.closeBtnPressed,
        ]}>
        <Ionicons name="close" size={18} color={colors.inkPrimary} />
      </Pressable>
    ) : null;

  const handleSubmit = async () => {
    const trimmed = commentText.trim();
    if (!trimmed) {
      Alert.alert('Validasi', 'Ketikkan pesan atau kesan terlebih dahulu.');
      return;
    }
    if (trimmed.length < 5) {
      Alert.alert('Validasi', 'Pesan & kesan minimal 5 karakter.');
      return;
    }
    if (trimmed.length > 500) {
      Alert.alert('Validasi', 'Pesan & kesan maksimal 500 karakter.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await submitPracticumFeedback({
        scheduleId,
        studentId,
        studentName,
        comment: trimmed,
      });
      setCommentText('');
      Alert.alert(
        'Ulasan Terkirim',
        `Tersimpan dengan sentimen: "${res.sentiment}".`,
      );
    } catch (err) {
      Alert.alert(
        'Gagal Mengirim',
        err instanceof Error
          ? err.message
          : 'Gagal mengirim pesan & kesan.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!isSessionFinished) {
    return (
      <Card style={cardStyle}>
        <View style={styles.headerRow}>
          <View style={styles.iconBox}>
            <Ionicons name="chatbubbles-outline" size={18} color={colors.textSecondary} />
          </View>
          <View style={styles.titleCol}>
            <Text style={styles.cardTitle}>Pesan & Kesan</Text>
            <Text style={styles.cardSubtitle}>
              Dibuka setelah sesi ditutup asisten.
            </Text>
          </View>
          {renderCloseButton()}
        </View>
      </Card>
    );
  }

  if (feedbackLoading) {
    return (
      <Card style={cardStyle}>
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.loadingText}>Memuat ulasan...</Text>
          <View style={styles.spacer} />
          {renderCloseButton()}
        </View>
      </Card>
    );
  }

  if (feedback) {
    return (
      <Card style={cardStyle}>
        <View style={styles.headerRow}>
          <View style={styles.iconBoxSuccess}>
            <Ionicons name="checkmark-done" size={18} color={colors.opened} />
          </View>
          <View style={styles.titleCol}>
            <Text style={styles.cardTitle}>Ulasan Anda</Text>
            <Text style={styles.cardSubtitle}>
              {feedback.createdAt || 'Terkirim'}
            </Text>
          </View>
          <SentimentBadge sentiment={feedback.sentiment} size="sm" />
          {renderCloseButton()}
        </View>

        <View style={styles.feedbackDisplayBox}>
          <Text style={styles.feedbackDisplayText}>“{feedback.comment}”</Text>
        </View>

        <View style={styles.infoRow}>
          <Ionicons name="sparkles" size={14} color={colors.primary} />
          <Text style={styles.sentimentInfoText}>
            Sentimen AI: <Text style={styles.boldText}>{feedback.sentiment}</Text>
          </Text>
        </View>
      </Card>
    );
  }

  return (
    <Card style={cardStyle}>
      <View style={styles.headerRow}>
        <View style={styles.iconBoxPrimary}>
          <Ionicons name="chatbubbles-outline" size={18} color={colors.primary} />
        </View>
        <View style={styles.titleCol}>
          <Text style={styles.cardTitle}>Pesan & Kesan</Text>
        </View>
        {renderCloseButton()}
      </View>

      <TextInput
        style={styles.textInput}
        placeholder="Tulis kesan atau saran..."
        placeholderTextColor={colors.neutral400}
        value={commentText}
        onChangeText={setCommentText}
        multiline
        numberOfLines={3}
        maxLength={500}
        editable={!submitting}
      />

      <View style={styles.footerRow}>
        <Text style={styles.charCountText}>
          {commentText.length}/500
        </Text>
        <CustomButton
          title={submitting ? 'Mengirim...' : 'Kirim'}
          variant="primary"
          size="sm"
          fullWidth={false}
          disabled={submitting || commentText.trim().length === 0}
          onPress={handleSubmit}
          leftIcon={
            submitting ? (
              <ActivityIndicator size="small" color={colors.white} />
            ) : (
              <Ionicons name="send" size={13} color={colors.white} />
            )
          }
        />
      </View>
    </Card>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      padding: APP_SPACING.lg,
      borderRadius: APP_RADIUS.card,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: APP_SPACING.md,
    },
    popupCard: {
      marginBottom: 0,
      borderRadius: APP_RADIUS.modal,
      width: '100%',
    },
    closeBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: colors.surfaceSubtle,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    closeBtnPressed: {
      opacity: 0.72,
    },
    spacer: {
      flex: 1,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: APP_SPACING.sm,
      marginBottom: APP_SPACING.sm,
    },
    iconBox: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: colors.neutral100,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconBoxSuccess: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: colors.openedSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconBoxPrimary: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: colors.softBlue,
      alignItems: 'center',
      justifyContent: 'center',
    },
    titleCol: {
      flex: 1,
    },
    cardTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 15,
      color: colors.inkPrimary,
    },
    cardSubtitle: {
      fontFamily: APP_FONTS.regular,
      fontSize: 12,
      color: colors.textSecondary,
      lineHeight: 16,
      marginTop: 1,
    },
    loadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: APP_SPACING.sm,
      paddingVertical: APP_SPACING.xs,
    },
    loadingText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 13,
      color: colors.textSecondary,
    },
    textInput: {
      fontFamily: APP_FONTS.regular,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: APP_RADIUS.md,
      padding: APP_SPACING.md,
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkPrimary,
      minHeight: 84,
      textAlignVertical: 'top',
      backgroundColor: colors.surfaceSubtle,
      marginTop: APP_SPACING.xs,
    },
    footerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: APP_SPACING.sm,
    },
    charCountText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 11,
      color: colors.textMuted,
    },
    feedbackDisplayBox: {
      backgroundColor: colors.surfaceSubtle,
      borderRadius: APP_RADIUS.md,
      padding: APP_SPACING.md,
      borderLeftWidth: 3,
      borderLeftColor: colors.primary,
      marginVertical: APP_SPACING.xs,
    },
    feedbackDisplayText: {
      fontFamily: APP_FONTS.regular,
      fontSize: 14,
      color: colors.inkPrimary,
      lineHeight: 20,
    },
    infoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: APP_SPACING.xs,
    },
    sentimentInfoText: {
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      color: colors.textSecondary,
    },
    boldText: {
      fontFamily: APP_FONTS.bold,
      color: colors.inkPrimary,
    },
  });

export default FeedbackSection;
