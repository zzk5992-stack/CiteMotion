import socialen from '../../examples/en/social.json' with { type: 'json' };
import patchen from '../../examples/en/patch.json' with { type: 'json' };
import noiseen from '../../examples/en/noise.json' with { type: 'json' };
import loraen from '../../examples/en/lora.json' with { type: 'json' };
import mapen from '../../examples/en/map.json' with { type: 'json' };
import informeren from '../../examples/en/informer.json' with { type: 'json' };
import socialzh from '../../examples/zh/social.json' with { type: 'json' };
import patchzh from '../../examples/zh/patch.json' with { type: 'json' };
import noisezh from '../../examples/zh/noise.json' with { type: 'json' };
import lorazh from '../../examples/zh/lora.json' with { type: 'json' };
import mapzh from '../../examples/zh/map.json' with { type: 'json' };
import informerzh from '../../examples/zh/informer.json' with { type: 'json' };
import { parseStory, type Language, type Story } from './story.ts';
export const library = [
  { id: 'social', en: parseStory(socialen), zh: parseStory(socialzh) },
  { id: 'patch', en: parseStory(patchen), zh: parseStory(patchzh) },
  { id: 'noise', en: parseStory(noiseen), zh: parseStory(noisezh) },
  { id: 'lora', en: parseStory(loraen), zh: parseStory(lorazh) },
  { id: 'map', en: parseStory(mapen), zh: parseStory(mapzh) },
  { id: 'informer', en: parseStory(informeren), zh: parseStory(informerzh) },
];

export function sample(lang: Language, id: string) {
  return library.find((row) => row.id === id)?.[lang];
}
export function audioSignature(story: Story) {
  return JSON.stringify([story.lang, story.scenes.map((s) => [s.narration, s.seconds])]);
}
export function sampleTrack(story: Story) {
  const signature = audioSignature(story);
  const entry = library.find((item) => audioSignature(item[story.lang]) === signature);
  return entry ? 'audio/' + entry.id + '-' + story.lang + '.mp3' : undefined;
}
