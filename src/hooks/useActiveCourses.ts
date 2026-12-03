import { useEffect, useState } from 'react';
import {
  subscribeToActiveCourses,
  type CourseOption,
} from '@/services/courseCatalogService';

interface ActiveCourseState {
  courses: CourseOption[];
  loading: boolean;
  error: string | null;
}

export function useActiveCourses(): ActiveCourseState {
  const [state, setState] = useState<ActiveCourseState>({
    courses: [],
    loading: true,
    error: null,
  });

  useEffect(() => subscribeToActiveCourses(
    (courses) => setState({ courses, loading: false, error: null }),
    (message) => setState((previous) => ({ ...previous, loading: false, error: message })),
  ), []);

  return state;
}
