import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import LaboratoryOSMMap from '@/components/laboratory-map/LaboratoryOSMMap';

import { useApp } from '@/context/AppContext';
import { useAppTheme } from '@/context/ThemeContext';
import { useFirestoreSchedules } from '@/hooks/useFirestoreSchedules';
import { useLaboratories } from '@/hooks/useLaboratories';
import type { LaboratoryLocation } from '@/services/laboratoryMapService';
import {
  DEFAULT_LABORATORY_RADIUS_METERS,
  MIN_LABORATORY_RADIUS_METERS,
  updateLaboratory,
} from '@/services/laboratoryService';
import { showMessage } from '@/services/dialogService';
import type { PickedCoordinate } from '@/components/laboratory-map/LaboratoryOSMMap.types';
import {
  getCurrentMapLocation,
  watchMapLocation,
} from '@/services/mapLocationAdapter';
import type { DeviceCoordinates } from '@/services/mapLocationAdapter';
import {
  calculateDistanceMeters,
  formatDistanceMeters,
  openDeviceLocationSettings,
} from '@/services/locationService';
import type { LocationServiceError } from '@/types/location';
import type { PracticumSchedule } from '@/services/practicumScheduleService';
import { BottomNavigation } from '@/components/BottomNavigation';
import { StatusBadge } from '@/components/StatusBadge';
import type { NavigationProp } from '@/navigation/navigationTypes';
import {
  APP_FONTS,
  APP_RADIUS,
  APP_SPACING,
  type ThemeColors,
} from '@/constants/theme';

interface LaboratoryMapScreenProps {
  navigation: NavigationProp;
}

type MapSchedule = PracticumSchedule & { laboratoryId?: string };

const INDONESIA_CENTER: [number, number] = [-2.5, 118];

function normalize(value: string): string {
  return value
    .toLocaleLowerCase('id-ID')
    .replace(/laboratorium|lab\.?/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function scheduleBelongsToLaboratory(
  schedule: MapSchedule,
  laboratory: LaboratoryLocation,
): boolean {
  if (schedule.laboratoryId) {
    return schedule.laboratoryId === laboratory.id;
  }

  // Backward-compatible matching for Sprint 2 schedules, whose shared
  // contract stores the room as text and does not yet have laboratoryId.
  const room = normalize(schedule.room);
  const candidates = [
    laboratory.name,
    laboratory.building,
    `${laboratory.building}${laboratory.floor}`,
  ]
    .filter(Boolean)
    .map(normalize);

  return candidates.some(
    candidate => candidate.length > 0 && (room === candidate || room.includes(candidate)),
  );
}

function parseScheduleStart(schedule: PracticumSchedule): Date | null {
  const dateMatch = schedule.date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const timeMatch = schedule.time.match(/^([01]\d|2[0-3]):([0-5]\d)/);
  if (!dateMatch || !timeMatch) return null;

  const [, year, month, day] = dateMatch;
  const [, hour, minute] = timeMatch;
  const parsed = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
  );
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatLocation(laboratory: LaboratoryLocation): string {
  return [laboratory.building, laboratory.floor ? `Lantai ${laboratory.floor}` : '']
    .filter(Boolean)
    .join(' · ');
}

export const LaboratoryMapScreen: React.FC<LaboratoryMapScreenProps> = ({
  navigation,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const { activeUser, activeRole } = useApp();
  const { schedules, loading: schedulesLoading, error: schedulesError } =
    useFirestoreSchedules(activeUser.id, activeRole);
  const {
    laboratories,
    loading: laboratoriesLoading,
    error: laboratoriesError,
  } = useLaboratories();

  const [selectedLaboratory, setSelectedLaboratory] =
    useState<LaboratoryLocation | null>(null);
  const [deviceLocation, setDeviceLocation] =
    useState<DeviceCoordinates | null>(null);
  const [locationError, setLocationError] =
    useState<LocationServiceError | null>(null);
  const [locationLoading, setLocationLoading] = useState(true);
  const [deviceFocusToken, setDeviceFocusToken] = useState(0);
  const [watchKey, setWatchKey] = useState(0);
  const [fitAllToken, setFitAllToken] = useState(0);
  const [pickMode, setPickMode] = useState(false);
  const [pickedLocation, setPickedLocation] = useState<PickedCoordinate | null>(null);
  const [savingPosition, setSavingPosition] = useState(false);

  // Pemantauan lokasi berkelanjutan; dibersihkan otomatis saat layar ditutup.
  useEffect(() => {
    setLocationLoading(true);
    const stop = watchMapLocation(
      coordinates => {
        setDeviceLocation(coordinates);
        setLocationError(null);
        setLocationLoading(false);
      },
      error => {
        setLocationError(error);
        setLocationLoading(false);
      },
    );
    return stop;
  }, [watchKey]);

  const refreshLocation = useCallback(async () => {
    setLocationLoading(true);
    const result = await getCurrentMapLocation();
    if (result.ok) {
      setDeviceLocation(result.data);
      setLocationError(null);
      setDeviceFocusToken(value => value + 1);
      // Mulai ulang pemantauan jika sebelumnya gagal (mis. izin baru diberikan).
      if (locationError) setWatchKey(value => value + 1);
    } else {
      setLocationError(result.error);
    }
    setLocationLoading(false);
  }, [locationError]);

  useEffect(() => {
    if (!selectedLaboratory && laboratories.length > 0) {
      setSelectedLaboratory(laboratories[0]);
    }
    if (
      selectedLaboratory &&
      !laboratories.some(item => item.id === selectedLaboratory.id)
    ) {
      setSelectedLaboratory(laboratories[0] ?? null);
    }
  }, [laboratories, selectedLaboratory]);

  const selectedSchedules = useMemo(() => {
    if (!selectedLaboratory) return [];

    const now = new Date();
    return (schedules as MapSchedule[])
      .filter(schedule => scheduleBelongsToLaboratory(schedule, selectedLaboratory))
      .map(schedule => ({
        schedule,
        start: parseScheduleStart(schedule),
      }))
      .sort((a, b) => {
        if (!a.start) return 1;
        if (!b.start) return -1;
        return a.start.getTime() - b.start.getTime();
      })
      .filter(item => item.start && item.start.getTime() >= now.getTime() - 3 * 60 * 60 * 1000);
  }, [schedules, selectedLaboratory]);

  const currentActivity = selectedSchedules.find(
    item => item.schedule.status === 'DIBUKA',
  );
  const nextActivity = selectedSchedules.find(
    item =>
      item.schedule.status === 'BELUM_DIBUKA' &&
      Boolean(item.start && item.start.getTime() >= Date.now()) &&
      (!currentActivity || item.schedule.id !== currentActivity.schedule.id),
  );

  const handleSelectLaboratory = (laboratory: LaboratoryLocation) => {
    setSelectedLaboratory(laboratory);
  };

  const renderActivity = (
    label: string,
    schedule: PracticumSchedule | undefined,
    icon: keyof typeof Ionicons.glyphMap,
    emptyMessage: string,
  ) => (
    <View style={styles.activityRow}>
      <View style={styles.activityIcon}>
        <Ionicons name={icon} size={18} color={colors.primary} />
      </View>
      <View style={styles.activityContent}>
        <Text style={styles.activityLabel}>{label}</Text>
        {schedule ? (
          <>
            <Text style={styles.activityTitle}>{schedule.courseName}</Text>
            <Text style={styles.activityMeta}>
              {schedule.className} · {schedule.date} · {schedule.time}
            </Text>
            <View style={styles.activityBadgeWrap}>
              <StatusBadge status={schedule.status} size="sm" />
            </View>
          </>
        ) : (
          <Text style={styles.emptyActivity}>{emptyMessage}</Text>
        )}
      </View>
    </View>
  );

  const mapCenter = useMemo<[number, number]>(() => {
    if (deviceLocation) {
      return [deviceLocation.latitude, deviceLocation.longitude];
    }
    if (laboratories[0]) {
      return [laboratories[0].latitude, laboratories[0].longitude];
    }
    return INDONESIA_CENTER;
  }, [deviceLocation, laboratories]);

  const distanceToSelected = useMemo(() => {
    if (!deviceLocation || !selectedLaboratory) return null;
    try {
      return calculateDistanceMeters(deviceLocation, selectedLaboratory);
    } catch {
      return null;
    }
  }, [deviceLocation, selectedLaboratory]);

  const isAssistant = activeRole === 'assistant';

  const distanceByLab = useMemo(() => {
    const result: Record<string, number> = {};
    if (!deviceLocation) return result;
    for (const lab of laboratories) {
      try {
        result[lab.id] = calculateDistanceMeters(deviceLocation, lab);
      } catch {
        // koordinat tidak valid: lewati
      }
    }
    return result;
  }, [deviceLocation, laboratories]);

  const startPickMode = () => {
    setPickedLocation(null);
    setPickMode(true);
  };

  const cancelPickMode = () => {
    setPickMode(false);
    setPickedLocation(null);
  };

  const savePickedPosition = async () => {
    if (!selectedLaboratory || !pickedLocation) return;
    setSavingPosition(true);
    try {
      await updateLaboratory(
        selectedLaboratory.id,
        {
          name: selectedLaboratory.name,
          building: selectedLaboratory.building || '-',
          floor: selectedLaboratory.floor || '-',
          latitude: Number(pickedLocation.latitude.toFixed(6)),
          longitude: Number(pickedLocation.longitude.toFixed(6)),
          radius:
            selectedLaboratory.radius >= MIN_LABORATORY_RADIUS_METERS
              ? selectedLaboratory.radius
              : DEFAULT_LABORATORY_RADIUS_METERS,
        },
        { uid: activeUser.id, role: activeRole },
      );
      cancelPickMode();
      showMessage('Berhasil', `Posisi "${selectedLaboratory.name}" diperbarui.`);
    } catch (error) {
      showMessage(
        'Gagal menyimpan',
        error instanceof Error ? error.message : 'Posisi laboratorium gagal disimpan.',
      );
    } finally {
      setSavingPosition(false);
    }
  };

  const locationHintText = locationError
    ? locationError.message
    : deviceLocation
      ? `Lokasi Anda: ${deviceLocation.latitude.toFixed(5)}, ${deviceLocation.longitude.toFixed(5)}` +
        (distanceToSelected !== null && selectedLaboratory
          ? ` (±${formatDistanceMeters(distanceToSelected)}) dari ${selectedLaboratory.name}`
          : deviceLocation.accuracy !== null
            ? ` (±${Math.round(deviceLocation.accuracy)} m)`
            : '')
      : locationLoading
        ? 'Mengambil lokasi perangkat...'
        : 'Lokasi perangkat belum tersedia.';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <View style={styles.headerTitleCol}>
          <Text style={styles.title} numberOfLines={1}>
            Peta Laboratorium
          </Text>
          <Text style={styles.subtitle} numberOfLines={2}>
            Lokasi dan aktivitas praktikum secara real-time
          </Text>
        </View>
        <View style={styles.headerButtons}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tampilkan semua laboratorium"
            onPress={() => setFitAllToken(value => value + 1)}
            style={styles.locationButton}>
            <Ionicons name="albums-outline" size={20} color={colors.primary} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Perbarui lokasi"
            onPress={() => {
              void refreshLocation();
            }}
            style={styles.locationButton}>
            {locationLoading ? (
              <ActivityIndicator color={colors.primary} size="small" />
            ) : (
              <Ionicons name="locate-outline" size={21} color={colors.primary} />
            )}
          </Pressable>
        </View>
      </View>

      {laboratories.length > 0 ? (
        <View style={styles.chipBarWrapper}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.chipScroll}
            contentContainerStyle={styles.chipRow}>
            {laboratories.map(lab => {
              const active = lab.id === selectedLaboratory?.id;
              const distance = distanceByLab[lab.id];
              return (
                <Pressable
                  key={lab.id}
                  accessibilityRole="button"
                  disabled={pickMode}
                  onPress={() => handleSelectLaboratory(lab)}
                  style={[styles.chip, active && styles.chipActive]}>
                  <View style={[styles.chipDot, active && styles.chipDotActive]} />
                  <Text
                    style={[styles.chipText, active && styles.chipTextActive]}
                    numberOfLines={1}>
                    {lab.name}
                    {distance !== undefined ? ` · ${formatDistanceMeters(distance)}` : ''}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      <View style={styles.mapContainer}>
        <LaboratoryOSMMap
          laboratories={laboratories}
          selectedLaboratoryId={selectedLaboratory?.id ?? null}
          deviceLocation={deviceLocation}
          initialCenter={mapCenter}
          deviceFocusToken={deviceFocusToken}
          fitAllToken={fitAllToken}
          pickMode={pickMode}
          pickedLocation={pickedLocation}
          onPickLocation={setPickedLocation}
          onSelectLaboratory={handleSelectLaboratory}
        />
        <View style={styles.mapLegend}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, styles.legendDotLab]} />
            <Text style={styles.legendText}>Laboratorium</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, styles.legendDotSelected]} />
            <Text style={styles.legendText}>Lab terpilih</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, styles.legendDotUser]} />
            <Text style={styles.legendText}>Lokasi Anda</Text>
          </View>
        </View>
        {pickMode ? (
          <View style={styles.pickBanner}>
            <Text style={styles.pickBannerText}>
              Ketuk peta tepat di lokasi {selectedLaboratory?.name ?? 'laboratorium'}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.infoPanel}>
        <View style={styles.sheetHandle} />
        <View style={styles.panelHeading}>
          <View style={styles.panelHeadingText}>
            <Text style={styles.panelTitle}>
              {selectedLaboratory?.name ?? 'Informasi Laboratorium'}
            </Text>
            <Text style={styles.panelSubtitle}>
              {selectedLaboratory
                ? formatLocation(selectedLaboratory) || 'Lokasi laboratorium'
                : 'Pilih marker laboratorium pada peta'}
            </Text>
          </View>
          {selectedLaboratory ? (
            <View style={styles.radiusBadge}>
              <Text style={styles.radiusText}>
                {selectedLaboratory.radius > 0
                  ? `Radius ${selectedLaboratory.radius} m`
                  : 'Radius belum diatur'}
              </Text>
            </View>
          ) : null}
        </View>

        {laboratoriesLoading || schedulesLoading ? (
          <View style={styles.inlineLoading}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.emptyActivity}>Memuat informasi laboratorium...</Text>
          </View>
        ) : laboratoriesError || schedulesError ? (
          <Text style={styles.errorText}>
            {laboratoriesError || schedulesError}
          </Text>
        ) : !selectedLaboratory ? (
          <Text style={styles.emptyActivity}>
            Belum ada data laboratorium. Data akan tampil setelah koleksi laboratories diisi.
          </Text>
        ) : (
          <ScrollView
            style={styles.activityList}
            contentContainerStyle={styles.activityListContent}
            showsVerticalScrollIndicator={false}>
            {renderActivity(
              'SEDANG BERLANGSUNG',
              currentActivity?.schedule,
              'radio-button-on-outline',
              'Tidak ada praktikum yang sedang berlangsung.',
            )}
            <View style={styles.separator} />
            {renderActivity(
              'PRAKTIKUM BERIKUTNYA',
              nextActivity?.schedule,
              'calendar-outline',
              'Belum ada praktikum berikutnya.',
            )}
          </ScrollView>
        )}
        {selectedLaboratory ? (
          <Text style={styles.locationHint}>
            Koordinat lab: {selectedLaboratory.latitude.toFixed(6)}, {selectedLaboratory.longitude.toFixed(6)}
          </Text>
        ) : null}
        {isAssistant && selectedLaboratory ? (
          pickMode ? (
            <View style={styles.pickActions}>
              <Pressable
                accessibilityRole="button"
                disabled={!deviceLocation}
                onPress={() => {
                  if (deviceLocation) {
                    setPickedLocation({
                      latitude: deviceLocation.latitude,
                      longitude: deviceLocation.longitude,
                    });
                  }
                }}
                style={[styles.settingsButton, !deviceLocation && styles.buttonDisabled]}>
                <Text style={styles.settingsButtonText}>Pakai lokasi saya</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={!pickedLocation || savingPosition}
                onPress={() => {
                  void savePickedPosition();
                }}
                style={[styles.saveButton, (!pickedLocation || savingPosition) && styles.buttonDisabled]}>
                <Text style={styles.saveButtonText}>
                  {savingPosition ? 'Menyimpan...' : 'Simpan posisi'}
                </Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={cancelPickMode} style={styles.settingsButton}>
                <Text style={styles.settingsButtonText}>Batal</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable accessibilityRole="button" onPress={startPickMode} style={styles.settingsButton}>
              <Text style={styles.settingsButtonText}>Atur posisi lab ini di peta</Text>
            </Pressable>
          )
        ) : null}
        <Text style={[styles.locationHint, locationError && styles.locationHintError]}>
          <Ionicons
            name="location-outline"
            size={12}
            color={locationError ? colors.dangerText : colors.textSecondary}
          />{' '}
          {locationHintText}
        </Text>
        {locationError?.canOpenSettings ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void openDeviceLocationSettings();
            }}
            style={styles.settingsButton}>
            <Text style={styles.settingsButtonText}>Buka Pengaturan</Text>
          </Pressable>
        ) : null}
      </View>

      <BottomNavigation
        role={activeRole}
        activeTab="LaboratoryMap"
        onTabChange={tabKey => navigation.navigate(tabKey)}
      />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      width: '100%',
      flexShrink: 0,
      paddingHorizontal: APP_SPACING.lg,
      paddingTop: APP_SPACING.md,
      paddingBottom: APP_SPACING.sm,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: APP_SPACING.sm,
    },
    headerTitleCol: {
      flex: 1,
      minWidth: 0,
    },
    eyebrow: {
      color: colors.primary,
      fontFamily: APP_FONTS.bold,
      fontSize: 10,
      letterSpacing: 1.2,
    },
    title: {
      color: colors.inkPrimary,
      fontFamily: APP_FONTS.bold,
      fontSize: 20,
      lineHeight: 26,
      letterSpacing: -0.3,
    },
    subtitle: {
      color: colors.textSecondary,
      fontFamily: APP_FONTS.medium,
      fontSize: 12,
      lineHeight: 17,
      marginTop: 2,
    },
    locationButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.white,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.border,
    },
    headerButtons: {
      flexDirection: 'row',
      flexShrink: 0,
      gap: 8,
    },
    chipBarWrapper: {
      width: '100%',
      flexShrink: 0,
      minHeight: 46,
      justifyContent: 'center',
      marginBottom: APP_SPACING.sm,
    },
    chipScroll: {
      flexGrow: 0,
      flexShrink: 0,
    },
    chipRow: {
      paddingHorizontal: APP_SPACING.lg,
      paddingVertical: 2,
      alignItems: 'center',
      gap: 8,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 38,
      gap: 6,
      borderRadius: APP_RADIUS.pill,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 14,
      paddingVertical: 7,
    },
    chipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    chipDot: {
      width: 9,
      height: 9,
      borderRadius: 5,
      backgroundColor: colors.mapLabPin,
    },
    chipDotActive: {
      borderWidth: 2,
      borderColor: colors.white,
    },
    chipText: {
      fontFamily: APP_FONTS.semiBold,
      color: colors.inkPrimary,
      fontSize: 12,
    },
    chipTextActive: {
      color: colors.white,
    },
    legendDotLab: {
      backgroundColor: colors.mapLabPin,
    },
    legendDotUser: {
      backgroundColor: colors.mapUserPin,
    },
    legendDotSelected: {
      backgroundColor: colors.mapLabSelected,
      borderWidth: 2,
      borderColor: colors.tetsuKon,
    },
    pickBanner: {
      position: 'absolute',
      bottom: 12,
      left: 12,
      right: 12,
      backgroundColor: colors.danger,
      borderRadius: APP_RADIUS.md,
      paddingVertical: 10,
      paddingHorizontal: 14,
    },
    pickBannerText: {
      color: colors.white,
      fontFamily: APP_FONTS.semiBold,
      fontSize: 12,
      textAlign: 'center',
    },
    pickActions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 8,
    },
    saveButton: {
      alignSelf: 'flex-start',
      minHeight: 40,
      justifyContent: 'center',
      borderRadius: APP_RADIUS.pill,
      backgroundColor: colors.primary,
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    saveButtonText: {
      fontFamily: APP_FONTS.semiBold,
      color: colors.white,
      fontSize: 12,
    },
    buttonDisabled: {
      opacity: 0.45,
    },
    mapContainer: {
      flex: 1,
      minHeight: 170,
      marginHorizontal: APP_SPACING.lg,
      borderRadius: APP_RADIUS.hero,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: colors.border,
    },
    mapLegend: {
      position: 'absolute',
      top: 12,
      left: 12,
      backgroundColor: colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: APP_RADIUS.md,
      gap: 6,
    },
    legendItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    legendDot: {
      width: 9,
      height: 9,
      borderRadius: 5,
    },
    legendText: {
      color: colors.inkPrimary,
      fontFamily: APP_FONTS.medium,
      fontSize: 11,
    },
    infoPanel: {
      flexShrink: 1,
      backgroundColor: colors.white,
      borderTopLeftRadius: APP_RADIUS.modal,
      borderTopRightRadius: APP_RADIUS.modal,
      borderTopWidth: 1,
      borderColor: colors.border,
      marginTop: APP_SPACING.sm,
      paddingHorizontal: APP_SPACING.lg,
      paddingTop: APP_SPACING.sm,
      paddingBottom: APP_SPACING.md,
      maxHeight: 290,
      minHeight: 160,
    },
    sheetHandle: {
      alignSelf: 'center',
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.neutral300,
      marginBottom: APP_SPACING.sm,
    },
    panelHeading: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      marginBottom: APP_SPACING.sm,
    },
    panelHeadingText: {
      flex: 1,
    },
    panelTitle: {
      fontFamily: APP_FONTS.bold,
      color: colors.inkPrimary,
      fontSize: 16,
    },
    panelSubtitle: {
      fontFamily: APP_FONTS.medium,
      color: colors.textSecondary,
      fontSize: 12,
      marginTop: 2,
    },
    radiusBadge: {
      borderRadius: APP_RADIUS.pill,
      backgroundColor: colors.nordicBreeze,
      paddingHorizontal: 11,
      paddingVertical: 5,
    },
    radiusText: {
      fontFamily: APP_FONTS.bold,
      color: colors.tetsuKon,
      fontSize: 11,
    },
    activityList: {
      flexGrow: 0,
    },
    activityListContent: {
      paddingBottom: 4,
    },
    activityRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      paddingVertical: 6,
    },
    activityIcon: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: colors.softBlue,
      alignItems: 'center',
      justifyContent: 'center',
    },
    activityContent: {
      flex: 1,
    },
    activityLabel: {
      fontFamily: APP_FONTS.bold,
      color: colors.textSecondary,
      fontSize: 11,
      letterSpacing: 0.3,
    },
    activityTitle: {
      fontFamily: APP_FONTS.semiBold,
      color: colors.inkPrimary,
      fontSize: 14,
      marginTop: 2,
    },
    activityMeta: {
      fontFamily: APP_FONTS.regular,
      color: colors.textSecondary,
      fontSize: 12,
      marginTop: 2,
    },
    activityBadgeWrap: {
      marginTop: 4,
    },
    emptyActivity: {
      fontFamily: APP_FONTS.regular,
      color: colors.textSecondary,
      fontSize: 12,
      lineHeight: 18,
    },
    separator: {
      height: 1,
      backgroundColor: colors.divider,
      marginVertical: 4,
    },
    inlineLoading: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 10,
    },
    errorText: {
      fontFamily: APP_FONTS.medium,
      color: colors.dangerText,
      fontSize: 12,
    },
    locationHint: {
      fontFamily: APP_FONTS.medium,
      color: colors.textSecondary,
      fontSize: 11,
      lineHeight: 16,
      marginTop: 6,
    },
    locationHintError: {
      color: colors.dangerText,
    },
    settingsButton: {
      alignSelf: 'flex-start',
      minHeight: 40,
      justifyContent: 'center',
      marginTop: 8,
      borderRadius: APP_RADIUS.pill,
      backgroundColor: colors.nordicBreeze,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    settingsButtonText: {
      fontFamily: APP_FONTS.semiBold,
      color: colors.tetsuKon,
      fontSize: 12,
    },
  });

export default LaboratoryMapScreen;
