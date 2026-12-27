import { Activity, AudioLines, ChartNoAxesCombined, Gauge, MessagesSquare, RotateCcw, Sparkles, Target } from 'lucide-react';
import { useSyncExternalStore } from 'react';

export const matchFeatures = [
  { id: 'scoreboard', title: 'Live scoreboard', group: 'Coverage', icon: Gauge, color: 'green', description: 'Follow the total, the chase and the players at the crease.' },
  { id: 'feed', title: 'Ball-by-ball', group: 'Coverage', icon: AudioLines, color: 'blue', description: 'Read each delivery as it happens, with live commentary.' },
  { id: 'charts', title: 'Match analysis', group: 'Coverage', icon: ChartNoAxesCombined, color: 'violet', description: 'Compare runs per over and spot swings in win probability.' },
  { id: 'predict', title: 'Predictions', group: 'Fan zone', icon: Target, color: 'amber', description: 'Call the next over and climb the fan leaderboard.' },
  { id: 'chat', title: 'Fan chat', group: 'Fan zone', icon: MessagesSquare, color: 'blue', description: 'Talk through the big moments with other cricket fans.' },
  { id: 'ask', title: 'Ask AI', group: 'Fan zone', icon: Sparkles, color: 'violet', description: 'Ask a match question and jump to the delivery behind the answer.' },
  { id: 'chase', title: 'Scripted chase', group: 'Match labs', icon: RotateCcw, color: 'amber', description: 'Miss an over, reconnect and see what changed in the chase.' },
  { id: 'engine', title: 'Engine Room', group: 'Match labs', icon: Activity, color: 'green', description: 'Inspect live connection metrics and test replay recovery.' },
] as const;

export type FeatureId = typeof matchFeatures[number]['id'];
function readFeature(): FeatureId | 'home' {
  return matchFeatures.find(feature => '#/' + feature.id === window.location.hash)?.id ?? 'home';
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useFeature() {
  return useSyncExternalStore(subscribe, readFeature);
}
