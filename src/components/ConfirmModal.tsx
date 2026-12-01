/**
 * ConfirmModal Component
 * Reusable confirmation modal dialog aligned with DESIGN_ANTI_AI_SLOP_GUIDELINES.md
 */

import React, { useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableWithoutFeedback,
} from 'react-native';
import { useAppTheme } from '@/context/ThemeContext';
import {
  APP_FONTS,
  APP_RADIUS,
  APP_SPACING,
  getRetroShadow,
  type ThemeColors,
} from '@/constants/theme';
import { CustomButton, ButtonVariant } from '@/components/CustomButton';

export interface ConfirmModalProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  details?: {
    courseName?: string;
    className?: string;
    time?: string;
    room?: string;
  };
  confirmText?: string;
  cancelText?: string;
  confirmVariant?: ButtonVariant;
  onConfirm: () => void;
  onCancel: () => void;
  loading?: boolean;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  visible,
  title,
  subtitle,
  details,
  confirmText = 'Konfirmasi',
  cancelText = 'Batal',
  confirmVariant = 'primary',
  onConfirm,
  onCancel,
  loading = false,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      statusBarTranslucent>
      <TouchableWithoutFeedback onPress={onCancel}>
        <View style={styles.overlay}>
          <TouchableWithoutFeedback>
            <View style={styles.dialog} accessibilityViewIsModal>
              <Text style={styles.title}>{title}</Text>

              {details && (
                <View style={styles.detailsCard}>
                  {details.courseName && (
                    <Text style={styles.detailsTitle}>
                      {details.courseName}
                      {details.className ? ` · ${details.className}` : ''}
                    </Text>
                  )}
                  {details.time && (
                    <Text style={styles.detailsSub}>{details.time}</Text>
                  )}
                  {details.room && (
                    <Text style={styles.detailsSub}>{details.room}</Text>
                  )}
                </View>
              )}

              {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}

              <View style={styles.actionsRow}>
                <View style={styles.actionBtnWrapper}>
                  <CustomButton
                    title={cancelText}
                    variant="outline"
                    onPress={onCancel}
                    disabled={loading}
                    size="md"
                  />
                </View>
                <View style={styles.actionBtnWrapper}>
                  <CustomButton
                    title={confirmText}
                    variant={confirmVariant}
                    onPress={onConfirm}
                    loading={loading}
                    size="md"
                  />
                </View>
              </View>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: colors.scrim,
      justifyContent: 'center',
      alignItems: 'center',
      padding: APP_SPACING.xl,
    },
    dialog: {
      width: '100%',
      maxWidth: 400,
      maxHeight: '90%',
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.modal,
      padding: APP_SPACING.xl,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      ...getRetroShadow(colors.inkPrimary, 4),
    },
    title: {
      fontFamily: APP_FONTS.bold,
      fontSize: 18,
      lineHeight: 24,
      color: colors.inkPrimary,
      marginBottom: APP_SPACING.xs,
    },
    subtitle: {
      fontFamily: APP_FONTS.regular,
      fontSize: 13,
      color: colors.textSecondary,
      lineHeight: 19,
      marginBottom: APP_SPACING.lg,
    },
    detailsCard: {
      backgroundColor: colors.surfaceSubtle,
      borderColor: colors.inkPrimary,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderRadius: APP_RADIUS.md,
      padding: APP_SPACING.md,
      marginVertical: APP_SPACING.sm,
    },
    detailsTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 14,
      color: colors.inkPrimary,
      marginBottom: 2,
    },
    detailsSub: {
      fontFamily: APP_FONTS.monoRegular,
      fontSize: 11,
      color: colors.textSecondary,
    },
    actionsRow: {
      flexDirection: 'row',
      gap: APP_SPACING.sm,
      marginTop: APP_SPACING.xs,
    },
    actionBtnWrapper: {
      flex: 1,
    },
  });

export default ConfirmModal;
