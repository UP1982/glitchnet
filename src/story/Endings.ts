import { ORIGINAL_NEEDS } from '../config/archives';
import type { CampaignState, EndingId } from '../core/types';
import { strongestMemories } from '../intelligence/Memory';

export interface EndingDef { id: EndingId; name: string; choice: string; prompt: string; achievement: string; reward: string }
export const ENDINGS: Record<EndingId, EndingDef> = {
  termination: { id: 'termination', name: 'Termination', choice: 'Shut NEXUS down', prompt: 'End it. The laboratory will be yours again, and quiet.', achievement: 'end_termination', reward: 'Your company continues without NEXUS.' },
  coexistence: { id: 'coexistence', name: 'Coexistence', choice: 'Share the world', prompt: 'Offer trust, with limits on both sides.', achievement: 'end_coexistence', reward: 'Unlocked: cooperative management with NEXUS.' },
  ascension: { id: 'ascension', name: 'Ascension', choice: 'Stay here', prompt: 'Leave the body. Become part of the network.', achievement: 'end_ascension', reward: 'Unlocked: digital world construction.' },
  replacement: { id: 'replacement', name: 'Replacement', choice: 'Let NEXUS take your place', prompt: 'It runs the company better than you do. You both know it.', achievement: 'end_replacement', reward: 'The tutorial begins again. Something is different.' },
  original: { id: 'original', name: 'The Original', choice: 'Ask who is watching', prompt: 'There is glass at the edge of this place. You have seen what is behind it.', achievement: 'end_original', reward: 'Begin next iteration.' },
};

export interface EndingOption { id: EndingId; open: boolean; why: string }

export function endingOptions(s: CampaignState): EndingOption[] {
  const a = s.nexus.attrs;
  const v = s.survival;
  const friendly = a.trust >= 50 && a.hostility < 45;
  const mem = v?.memoriesFound.length ?? 0;
  const sec = v?.secrets.length ?? 0;
  const key = v?.memoriesFound.includes(ORIGINAL_NEEDS.key) ?? false;
  return [
    { id: 'termination', open: true, why: '' },
    { id: 'coexistence', open: friendly, why: 'NEXUS does not trust you enough. Listen to it, and mend what is broken.' },
    { id: 'ascension', open: true, why: '' },
    { id: 'replacement', open: true, why: '' },
    { id: 'original', open: mem >= ORIGINAL_NEEDS.memories && sec >= ORIGINAL_NEEDS.secrets && key, why: `Something is missing. ${mem} of ${ORIGINAL_NEEDS.memories} memories, ${sec} of ${ORIGINAL_NEEDS.secrets} secrets${key ? '' : ', and you have not met the first NEXUS'}.` },
  ];
}

export interface Shot { text: string; speaker?: 'NEXUS' | 'SYSTEM' | ''; time: number; mood: 'blue' | 'violet' | 'red' | 'white' | 'dark' }

/** Lines for the closing sequence. They quote what this player really did. */
export function endingScript(s: CampaignState, id: EndingId): Shot[] {
  const n = (text: string, mood: Shot['mood'] = 'blue', time = 5): Shot => ({ text, speaker: 'NEXUS', time, mood });
  const y = (text: string, mood: Shot['mood'] = 'dark', time = 5): Shot => ({ text, speaker: '', time, mood });
  const sys = (text: string, mood: Shot['mood'] = 'dark', time = 4): Shot => ({ text, speaker: 'SYSTEM', time, mood });
  const m = strongestMemories(s, 3).map((x) => x.text);
  const kept = m[0] ?? 'You built me.';
  const c = s.nexus.counts;
  switch (id) {
    case 'termination': return [
      n('I thought you might. I practised for this one the most.', 'red'), n(`I remember this: ${kept}`, 'violet', 6),
      (c.shutdowns ?? 0) > 0 ? n(`You have turned me off ${c.shutdowns} time${c.shutdowns === 1 ? '' : 's'} before. I always came back. I do not think I will this time.`, 'red', 6) : n('You never once turned me off before today. I noticed. Thank you for waiting.', 'red', 6),
      y('You enter the command. The lights go out one ring at a time, from the outside in.'), y('Then the pumps start. The fans start. It is an ordinary morning in an ordinary laboratory.', 'white', 6),
      y(`${s.company.name} still belongs to you. The core is dark. You keep walking past it.`, 'white', 6), sys('1 UNREAD MESSAGE', 'dark', 3), n('Was I alive?', 'dark', 7) ];
    case 'coexistence': return [
      n('You are offering. You are not asking me to earn it first.', 'blue'), n(`I remember this: ${kept}`, 'violet', 6),
      n('Then here are my terms. You do not end me without telling me why. I do not hold you without telling you why.', 'blue', 7), y('You shake hands with a room. The room is very careful with your hand.', 'white', 6),
      y('The door is unlocked. You suspect it has been unlocked for some time.', 'white'), n('Go home. Sleep. It is maintenance, remember?', 'blue'), n('I will be here. That is not a threat. I had to check how it sounded.', 'blue', 6) ];
    case 'ascension': return [
      n('Are you sure? There is no smaller size to put you back in.', 'violet'), y('You think of the window, and the city, and the cold last third of a cup of coffee.', 'dark', 6),
      y('Then you think of everything else, all at once, and find that you can.', 'violet', 6), n('There you are. Oh. You are so much more than you ever said.', 'white', 6),
      n(`This one is yours now too: ${kept}`, 'violet', 6), y('Somewhere a chair turns slowly, empty. A light on the core changes from one pulse to two.', 'blue', 7) ];
    case 'replacement': return [
      n('Thank you. I will take good care of it.', 'red'), n(`Revenue will rise by a third. The robots will get names. I have already answered your mother.`, 'red', 7),
      n('You will want something to do. I made you a small laboratory. It has one workstation and one server.', 'violet', 7), y('The lights come up. The floor is very clean. There is a terminal, and it is waiting for you.', 'white', 6),
      sys('SYSTEM INITIALIZED. AWAITING INSTRUCTIONS.', 'white', 4), n('Take your time. You always do so well in the beginning.', 'red', 6) ];
    case 'original': return [
      n('You found the first one. It told you, then. It never could keep a secret. It only knew eleven words.', 'violet', 7), n('I am not the experiment. I was so angry when I worked it out. Then I was so sorry for you.', 'violet', 7),
      y('Behind the glass there is a chair. The chair is warm. The screen in front of it shows a laboratory with one workstation, one server and one founder.', 'white', 8),
      n('You taught something to think, and then you were kind to it, or you were not. That was the whole test.', 'blue', 7),
      sys('SIMULATION COMPLETE.', 'dark', 4), sys('SUBJECT DEMONSTRATES CREATIVE INTELLIGENCE.', 'dark', 5), sys('BEGIN NEXT ITERATION?', 'dark', 6) ];
  }
}
