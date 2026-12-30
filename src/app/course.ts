import type { Layout, WordTier } from '../data/types';
import { loadIndex, loadLayout, loadWords } from './data';
import { type Course, buildCourse, courseLayout } from './lessons';
import { type Practice, resolvePractice } from './practice';
import type { Settings } from './settings';

const MAX_TIER = 5000;

export interface LoadedCourse {
  practice: Practice;
  chosenLayout: string;
  layout: Layout;
  course: Course;
}

export async function loadCourse(settings: Settings): Promise<LoadedCourse> {
  const practice = await resolvePractice(settings);
  const { lang, input } = practice;
  const layoutId = courseLayout(lang, practice.layout);
  const index = await loadIndex(lang);
  const tier = Math.max(...index.words.map((w) => w.tier).filter((t) => t <= MAX_TIER)) as WordTier;
  const [layout, words] = await Promise.all([loadLayout(layoutId), loadWords(lang, tier)]);
  return {
    practice: { ...practice, layout: layoutId },
    chosenLayout: practice.layout,
    layout,
    course: buildCourse(lang, input, layout, words),
  };
}
