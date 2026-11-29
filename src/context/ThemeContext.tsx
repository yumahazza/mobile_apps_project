import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  APP_COLORS,
  APP_THEME_OPTIONS,
  DEFAULT_APP_THEME_ID,
  getThemeColors,
  isValidAppThemeId,
  type AppThemeId,
  type AppThemeOption,
  type ThemeColors,
} from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import {
  getCachedMemoryUserTheme,
  readFirestoreUserTheme,
  readLocalUserTheme,
  syncFirestoreUserTheme,
  writeLocalUserTheme,
} from '@/services/themeStore';

interface AppThemeContextValue {
  themeId: AppThemeId;
  colors: ThemeColors;
  themeOptions: readonly AppThemeOption[];
  setTheme: (nextThemeId: AppThemeId) => Promise<void>;
  isHydratingTheme: boolean;
}

const DEFAULT_CONTEXT_VALUE: AppThemeContextValue = {
  themeId: DEFAULT_APP_THEME_ID,
  colors: APP_COLORS,
  themeOptions: APP_THEME_OPTIONS,
  setTheme: async () => {},
  isHydratingTheme: false,
};

const ThemeContext = createContext<AppThemeContextValue>(DEFAULT_CONTEXT_VALUE);

export const AppThemeProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { activeUser, isAuthenticated } = useApp();
  const activeUid = isAuthenticated && activeUser?.id ? activeUser.id.trim() : '';

  const [themeState, setThemeState] = useState<{
    uid: string;
    themeId: AppThemeId;
  }>({
    uid: '',
    themeId: DEFAULT_APP_THEME_ID,
  });

  const userSelectionEpochRef = useRef<Record<string, number>>({});

  useEffect(() => {
    if (!activeUid) {
      return undefined;
    }

    let cancelled = false;
    const epochAtStart = userSelectionEpochRef.current[activeUid] ?? 0;

    void (async () => {
      const localTheme = await readLocalUserTheme(activeUid);
      if (cancelled) return;
      if ((userSelectionEpochRef.current[activeUid] ?? 0) !== epochAtStart) {
        return;
      }

      if (localTheme) {
        await writeLocalUserTheme(activeUid, localTheme);
        if (cancelled) return;
        setThemeState({
          uid: activeUid,
          themeId: localTheme,
        });
        return;
      }

      const remoteTheme = await readFirestoreUserTheme(activeUid);
      if (cancelled) return;
      if ((userSelectionEpochRef.current[activeUid] ?? 0) !== epochAtStart) {
        return;
      }

      const resolved = remoteTheme ?? DEFAULT_APP_THEME_ID;
      if (remoteTheme) {
        await writeLocalUserTheme(activeUid, remoteTheme);
      }

      if (!cancelled) {
        setThemeState({
          uid: activeUid,
          themeId: resolved,
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeUid]);

  const resolvedThemeId: AppThemeId = activeUid
    ? themeState.uid === activeUid
      ? themeState.themeId
      : getCachedMemoryUserTheme(activeUid)
    : DEFAULT_APP_THEME_ID;

  const setTheme = useCallback(
    async (nextThemeId: AppThemeId) => {
      if (!isValidAppThemeId(nextThemeId)) return;
      if (!activeUid) return;

      userSelectionEpochRef.current[activeUid] =
        (userSelectionEpochRef.current[activeUid] ?? 0) + 1;

      setThemeState({
        uid: activeUid,
        themeId: nextThemeId,
      });

      await writeLocalUserTheme(activeUid, nextThemeId);
      void syncFirestoreUserTheme(activeUid, nextThemeId);
    },
    [activeUid],
  );

  const colors = useMemo(
    () => getThemeColors(resolvedThemeId),
    [resolvedThemeId],
  );

  const value = useMemo<AppThemeContextValue>(
    () => ({
      themeId: resolvedThemeId,
      colors,
      themeOptions: APP_THEME_OPTIONS,
      setTheme,
      isHydratingTheme: Boolean(activeUid) && themeState.uid !== activeUid,
    }),
    [activeUid, colors, resolvedThemeId, setTheme, themeState.uid],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
};

export function useAppTheme(): AppThemeContextValue {
  return useContext(ThemeContext);
}
