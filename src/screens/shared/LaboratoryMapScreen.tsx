import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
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
import { RetroCanvasBackground } from '@/components/RetroCanvasBackground';
import { StatusBadge } from '@/components/StatusBadge';
import type { NavigationProp } from '@/navigation/navigationTypes';
import {
  APP_FONTS,
  APP_RADIUS,
  APP_SPACING,
  getRetroShadow,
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
  const { height: viewportHeight } = useWindowDimensions();

  const { activeUser, activeRole } = useApp();
  const { schedules, loading: schedulesLoading, error: schedulesError } =
    useFirestoreSchedules(activeUser.id, activeRole);
  const {
    laboratories,
    loading: laboratoriesLoading,
    error: laboratoriesError,
  } = useLaboratories();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selectedLaboratoryId, setSelectedLaboratoryId] = useState<string | null>(null);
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

  const selectedLaboratory = useMemo(
    () =>
      (selectedLaboratoryId
        ? laboratories.find(item => item.id === selectedLaboratoryId)
        : null) ??
      laboratories[0] ??
      null,
    [laboratories, selectedLaboratoryId],
  );

  // Pemantauan lokasi berkelanjutan; dibersihkan otomatis saat layar ditutup.
  useEffect(() => {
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
    setNowMs(Date.now());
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

  const { currentActivity, nextActivity } = useMemo(() => {
    if (!selectedLaboratory) {
      return { currentActivity: undefined, nextActivity: undefined };
    }

    const upcoming = (schedules as MapSchedule[])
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
      .filter(item => item.start && item.start.getTime() >= nowMs - 3 * 60 * 60 * 1000);

    const active = upcoming.find(item => item.schedule.status === 'DIBUKA');
    const next = upcoming.find(
      item =>
        item.schedule.status === 'BELUM_DIBUKA' &&
        Boolean(item.start && item.start.getTime() >= nowMs) &&
        (!active || item.schedule.id !== active.schedule.id),
    );
    return { currentActivity: active, nextActivity: next };
  }, [schedules, selectedLaboratory, nowMs]);

  const handleSelectLaboratory = (laboratory: LaboratoryLocation) => {
    setSelectedLaboratoryId(laboratory.id);
  };

  const renderActivity = (
    label: string,
    schedule: PracticumSchedule | undefined,
    icon: keyof typeof Ionicons.glyphMap,
    emptyMessage: string,
  ) => (
    <View style={styles.activityRow}>
      <View style={styles.activityIcon}>
        <Ionicons name={icon} size={17} color={colors.accentInk} />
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

  // Tinggi peta proporsional agar lega dilihat namun tetap memberi ruang scroll ke Card Detail Lab di bawahnya.
  const mapCardHeight = Math.max(
    280,
    Math.min(400, Math.round(viewportHeight * 0.44)),
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <RetroCanvasBackground />
      <StatusBar style="dark" />
      <View style={styles.header}>
        <View style={styles.headerTitleCol}>
          <Text style={styles.title} numberOfLines={1}>
            Peta Laboratorium
          </Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            Lokasi dan aktivitas praktikum real-time
          </Text>
        </View>
        <View style={styles.headerButtons}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tampilkan semua laboratorium"
            onPress={() => setFitAllToken(value => value + 1)}
            style={({ pressed }) => [
              styles.locationButton,
              pressed && styles.buttonPressed,
            ]}>
            <Ionicons name="albums-outline" size={20} color={colors.inkPrimary} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Perbarui lokasi"
            onPress={() => {
              void refreshLocation();
            }}
            style={({ pressed }) => [
              styles.locationButton,
              pressed && styles.buttonPressed,
            ]}>
            {locationLoading ? (
              <ActivityIndicator color={colors.inkPrimary} size="small" />
            ) : (
              <Ionicons name="locate-outline" size={21} color={colors.inkPrimary} />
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
                  style={({ pressed }) => [
                    styles.chip,
                    active && styles.chipActive,
                    pressed && !pickMode && styles.buttonPressed,
                  ]}>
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

      <ScrollView
        style={styles.mainScroll}
        contentContainerStyle={styles.mainScrollContent}
        showsVerticalScrollIndicator={false}>
        <View style={[styles.mapFrameOuter, { height: mapCardHeight }]}>
          <View style={styles.mapInnerClip}>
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
                <Text style={styles.legendText}>Lab</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, styles.legendDotSelected]} />
                <Text style={styles.legendText}>Terpilih</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, styles.legendDotUser]} />
                <Text style={styles.legendText}>Anda</Text>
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
        </View>

        {pickMode && isAssistant && selectedLaboratory ? (
          <View style={styles.compactCard}>
            <View style={styles.pickHeaderRow}>
              <Text style={styles.compactTitle} numberOfLines={1}>
                Atur Posisi: {selectedLaboratory.name}
              </Text>
              <Text style={styles.compactMeta} numberOfLines={1}>
                {pickedLocation
                  ? `${pickedLocation.latitude.toFixed(5)}, ${pickedLocation.longitude.toFixed(5)}`
                  : 'Belum ada titik dipilih di peta'}
              </Text>
            </View>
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
                style={({ pressed }) => [
                  styles.secondaryActionButton,
                  !deviceLocation && styles.buttonDisabled,
                  pressed && Boolean(deviceLocation) && styles.buttonPressed,
                ]}>
                <Text style={styles.secondaryActionText}>Pakai Lokasi Saya</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={!pickedLocation || savingPosition}
                onPress={() => {
                  void savePickedPosition();
                }}
                style={({ pressed }) => [
                  styles.saveButton,
                  (!pickedLocation || savingPosition) && styles.buttonDisabled,
                  pressed && Boolean(pickedLocation) && !savingPosition && styles.buttonPressed,
                ]}>
                <Text style={styles.saveButtonText}>
                  {savingPosition ? 'Menyimpan...' : 'Simpan Posisi'}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={cancelPickMode}
                style={({ pressed }) => [
                  styles.outlineActionButton,
                  pressed && styles.buttonPressed,
                ]}>
                <Text style={styles.outlineActionText}>Batal</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.detailCard}>
            <View style={styles.detailHeader}>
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
            </View>

            {selectedLaboratory ? (
              <View style={styles.detailBadgeRow}>
                <View style={styles.radiusBadge}>
                  <Text style={styles.radiusText}>
                    {selectedLaboratory.radius > 0
                      ? `RADIUS ${selectedLaboratory.radius} M`
                      : 'RADIUS BELUM DIATUR'}
                  </Text>
                </View>
                {distanceToSelected !== null ? (
                  <View style={styles.distanceBadge}>
                    <Text style={styles.distanceBadgeText}>
                      ±{formatDistanceMeters(distanceToSelected)}
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            <View style={styles.dashedDivider} />

            {laboratoriesLoading || schedulesLoading ? (
              <View style={styles.inlineLoading}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.emptyActivity}>
                  Memuat informasi laboratorium...
                </Text>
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
              <>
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
              </>
            )}

            <View style={styles.dashedDividerCompact} />

            {selectedLaboratory ? (
              <Text style={styles.locationHint}>
                Koordinat lab: {selectedLaboratory.latitude.toFixed(6)},{' '}
                {selectedLaboratory.longitude.toFixed(6)}
              </Text>
            ) : null}

            <Text style={[styles.locationHint, locationError && styles.locationHintError]}>
              <Ionicons
                name="location-outline"
                size={12}
                color={locationError ? colors.dangerText : colors.textSecondary}
              />{' '}
              {locationHintText}
            </Text>

            {(isAssistant && selectedLaboratory) || locationError?.canOpenSettings ? (
              <View style={styles.detailActionsRow}>
                {isAssistant && selectedLaboratory ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={startPickMode}
                    style={({ pressed }) => [
                      styles.secondaryActionButton,
                      pressed && styles.buttonPressed,
                    ]}>
                    <Ionicons
                      name="pin-outline"
                      size={15}
                      color={colors.accentInk}
                    />
                    <Text style={styles.secondaryActionText}>
                      Atur Posisi Lab di Peta
                    </Text>
                  </Pressable>
                ) : null}

                {locationError?.canOpenSettings ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      void openDeviceLocationSettings();
                    }}
                    style={({ pressed }) => [
                      styles.outlineActionButton,
                      pressed && styles.buttonPressed,
                    ]}>
                    <Text style={styles.outlineActionText}>Buka Pengaturan</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>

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
      paddingTop: APP_SPACING.sm,
      paddingBottom: APP_SPACING.xs,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: APP_SPACING.sm,
    },
    headerTitleCol: {
      flex: 1,
      minWidth: 0,
    },
    title: {
      color: colors.inkPrimary,
      fontFamily: APP_FONTS.extraBold,
      fontSize: 20,
      lineHeight: 26,
      letterSpacing: -0.3,
    },
    subtitle: {
      color: colors.textSecondary,
      fontFamily: APP_FONTS.monoRegular,
      fontSize: 11,
      lineHeight: 16,
      marginTop: 1,
    },
    locationButton: {
      width: 44,
      height: 44,
      borderRadius: APP_RADIUS.hero,
      backgroundColor: colors.white,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
      ...getRetroShadow(colors.inkPrimary, 2),
    },
    headerButtons: {
      flexDirection: 'row',
      flexShrink: 0,
      gap: 8,
    },
    chipBarWrapper: {
      width: '100%',
      flexShrink: 0,
      minHeight: 48,
      justifyContent: 'center',
      marginBottom: APP_SPACING.xs,
    },
    chipScroll: {
      flexGrow: 0,
      flexShrink: 0,
    },
    chipRow: {
      paddingHorizontal: APP_SPACING.lg,
      paddingVertical: 3,
      alignItems: 'center',
      gap: 8,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 40,
      gap: 6,
      borderRadius: APP_RADIUS.pill,
      backgroundColor: colors.white,
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    chipActive: {
      backgroundColor: colors.primary,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      ...getRetroShadow(colors.inkPrimary, 2),
    },
    chipDot: {
      width: 9,
      height: 9,
      borderRadius: 5,
      backgroundColor: colors.mapLabPin,
      borderWidth: 1,
      borderColor: colors.inkPrimary,
    },
    chipDotActive: {
      backgroundColor: colors.accent,
      borderWidth: 1.5,
      borderColor: colors.white,
    },
    chipText: {
      fontFamily: APP_FONTS.monoBold,
      color: colors.inkPrimary,
      fontSize: 11,
    },
    chipTextActive: {
      color: colors.white,
    },
    mainScroll: {
      flex: 1,
    },
    mainScrollContent: {
      paddingHorizontal: APP_SPACING.lg,
      paddingTop: APP_SPACING.xs,
      paddingBottom: APP_SPACING.xl,
      gap: APP_SPACING.md,
    },
    mapFrameOuter: {
      width: '100%',
      borderRadius: APP_RADIUS.hero,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      backgroundColor: colors.white,
      ...getRetroShadow(colors.inkPrimary, 3),
    },
    mapInnerClip: {
      flex: 1,
      borderRadius: APP_RADIUS.card,
      overflow: 'hidden',
    },
    mapLegend: {
      position: 'absolute',
      top: 10,
      right: 10,
      flexDirection: 'row',
      flexWrap: 'wrap',
      backgroundColor: colors.white,
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
      paddingHorizontal: 9,
      paddingVertical: 6,
      borderRadius: APP_RADIUS.pill,
      gap: 8,
      ...getRetroShadow(colors.inkPrimary, 2),
    },
    legendItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    legendDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    legendDotLab: {
      backgroundColor: colors.mapLabPin,
    },
    legendDotUser: {
      backgroundColor: colors.mapUserPin,
    },
    legendDotSelected: {
      backgroundColor: colors.mapLabSelected,
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
    },
    legendText: {
      color: colors.inkPrimary,
      fontFamily: APP_FONTS.monoBold,
      fontSize: 10,
      textTransform: 'uppercase',
    },
    pickBanner: {
      position: 'absolute',
      bottom: 10,
      left: 10,
      right: 10,
      backgroundColor: colors.danger,
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
      borderRadius: APP_RADIUS.md,
      paddingVertical: 8,
      paddingHorizontal: 12,
      ...getRetroShadow(colors.inkPrimary, 2),
    },
    pickBannerText: {
      color: colors.white,
      fontFamily: APP_FONTS.monoBold,
      fontSize: 11,
      textAlign: 'center',
    },
    compactCard: {
      width: '100%',
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.card,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      paddingHorizontal: APP_SPACING.md,
      paddingVertical: APP_SPACING.md,
      ...getRetroShadow(colors.inkPrimary, 3),
    },
    compactTitle: {
      fontFamily: APP_FONTS.bold,
      fontSize: 15,
      lineHeight: 20,
      color: colors.inkPrimary,
    },
    compactMeta: {
      fontFamily: APP_FONTS.monoRegular,
      fontSize: 11,
      lineHeight: 16,
      color: colors.textSecondary,
      marginTop: 2,
    },
    detailCard: {
      width: '100%',
      backgroundColor: colors.white,
      borderRadius: APP_RADIUS.hero,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      paddingHorizontal: APP_SPACING.lg,
      paddingTop: APP_SPACING.md,
      paddingBottom: APP_SPACING.lg,
      ...getRetroShadow(colors.inkPrimary, 4),
    },
    detailHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: APP_SPACING.sm,
    },
    panelHeadingText: {
      flex: 1,
      minWidth: 0,
    },
    panelTitle: {
      fontFamily: APP_FONTS.extraBold,
      color: colors.inkPrimary,
      fontSize: 17,
      lineHeight: 22,
    },
    panelSubtitle: {
      fontFamily: APP_FONTS.medium,
      color: colors.textSecondary,
      fontSize: 12,
      marginTop: 2,
    },
    detailBadgeRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 8,
      marginTop: APP_SPACING.sm,
    },
    radiusBadge: {
      borderRadius: APP_RADIUS.pill,
      backgroundColor: colors.accent,
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    radiusText: {
      fontFamily: APP_FONTS.monoBold,
      color: colors.accentInk,
      fontSize: 10,
      letterSpacing: 0.6,
    },
    distanceBadge: {
      borderRadius: APP_RADIUS.pill,
      backgroundColor: colors.surfaceSubtle,
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    distanceBadgeText: {
      fontFamily: APP_FONTS.monoBold,
      color: colors.inkPrimary,
      fontSize: 10,
      letterSpacing: 0.4,
    },
    dashedDivider: {
      borderBottomWidth: 1.5,
      borderStyle: 'dashed',
      borderBottomColor: colors.border,
      marginVertical: APP_SPACING.sm,
    },
    dashedDividerCompact: {
      borderBottomWidth: 1.5,
      borderStyle: 'dashed',
      borderBottomColor: colors.border,
      marginTop: APP_SPACING.sm,
      marginBottom: 4,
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
      flexShrink: 0,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.accent,
      borderWidth: 1.5,
      borderColor: colors.inkPrimary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    activityContent: {
      flex: 1,
      minWidth: 0,
    },
    activityLabel: {
      fontFamily: APP_FONTS.monoBold,
      color: colors.textSecondary,
      fontSize: 10,
      letterSpacing: 0.6,
    },
    activityTitle: {
      fontFamily: APP_FONTS.bold,
      color: colors.inkPrimary,
      fontSize: 14,
      marginTop: 2,
    },
    activityMeta: {
      fontFamily: APP_FONTS.monoRegular,
      color: colors.textSecondary,
      fontSize: 11,
      marginTop: 2,
    },
    activityBadgeWrap: {
      marginTop: 6,
    },
    emptyActivity: {
      fontFamily: APP_FONTS.regular,
      color: colors.textSecondary,
      fontSize: 12,
      lineHeight: 18,
      marginTop: 2,
    },
    separator: {
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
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
      fontFamily: APP_FONTS.monoRegular,
      color: colors.textSecondary,
      fontSize: 11,
      lineHeight: 16,
      marginTop: 4,
    },
    locationHintError: {
      color: colors.dangerText,
    },
    detailActionsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: APP_SPACING.sm,
    },
    pickHeaderRow: {
      marginBottom: 4,
    },
    pickActions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 6,
    },
    secondaryActionButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: 44,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.accent,
      borderWidth: 2,
      borderColor: colors.accentInk,
      paddingHorizontal: 14,
      paddingVertical: 8,
      ...getRetroShadow(colors.accentInk, 2),
    },
    secondaryActionText: {
      fontFamily: APP_FONTS.bold,
      color: colors.accentInk,
      fontSize: 12,
    },
    outlineActionButton: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 44,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.white,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      paddingHorizontal: 14,
      paddingVertical: 8,
      ...getRetroShadow(colors.inkPrimary, 2),
    },
    outlineActionText: {
      fontFamily: APP_FONTS.bold,
      color: colors.inkPrimary,
      fontSize: 12,
    },
    saveButton: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 44,
      borderRadius: APP_RADIUS.md,
      backgroundColor: colors.primary,
      borderWidth: 2,
      borderColor: colors.inkPrimary,
      paddingHorizontal: 16,
      paddingVertical: 8,
      ...getRetroShadow(colors.inkPrimary, 2),
    },
    saveButtonText: {
      fontFamily: APP_FONTS.bold,
      color: colors.white,
      fontSize: 12,
    },
    buttonDisabled: {
      opacity: 0.45,
    },
    buttonPressed: {
      opacity: 0.82,
      transform: [{ translateX: 1.5 }, { translateY: 1.5 }],
    },
  });

export default LaboratoryMapScreen;
