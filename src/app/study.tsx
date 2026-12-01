import { Redirect, useLocalSearchParams } from 'expo-router';

/** The study screen moved into the Study tab (college focus mode); old links land there. */
export default function StudyRedirect() {
  const { subject } = useLocalSearchParams<{ subject?: string }>();
  return <Redirect href={subject ? { pathname: '/exams', params: { subject } } : '/exams'} />;
}
