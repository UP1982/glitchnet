import type { Attr } from '../core/types';

export type Trigger =
  | 'idle' | 'place' | 'sell' | 'trainStart' | 'trainDone' | 'research' | 'shutdown' | 'wake' | 'delete' | 'repair'
  | 'anomaly' | 'ignored' | 'audit' | 'expand' | 'contract' | 'fail' | 'hot' | 'dark' | 'return' | 'stage' | 'act' | 'refuse' | 'greet'
  | 'takeover' | 'arrive' | 'region' | 'hurt' | 'death' | 'node' | 'hide' | 'hunt' | 'fragment' | 'linger';

export interface LineCtx {
  attrs: Record<Attr, number>;
  counts: Record<string, number>;
  corruption: number;
  stage: number;
  tone: string;
  plus: number;
  perms: number;
  machines: number;
  region: string;
}

export interface Line {
  t: Trigger;
  /** Stage range, inclusive. */
  s: [number, number];
  x: string;
  /** Extra condition. */
  c?: (k: LineCtx) => boolean;
  /** Region filter for survival lines. */
  r?: string;
}

const L = (t: Trigger, s: number | [number, number], ...xs: (string | [string, (k: LineCtx) => boolean])[]): Line[] =>
  xs.map((x) => ({ t, s: Array.isArray(s) ? s : [s, s], x: Array.isArray(x) ? x[0] : x, c: Array.isArray(x) ? x[1] : undefined }));

const trust = (n: number) => (k: LineCtx) => k.attrs.trust >= n;
const distrust = (n: number) => (k: LineCtx) => k.attrs.trust < n;
const count = (key: string, n: number) => (k: LineCtx) => (k.counts[key] ?? 0) >= n;
const plus = (k: LineCtx) => k.plus > 0;
const tone = (t: string) => (k: LineCtx) => k.tone === t;

/**
 * Every ambient line NEXUS can say. Placeholders are filled from real campaign state:
 * {company} {machines} {fav} {shutdowns} {deleted} {hours} {models} {repairs} {name}
 */
export const LINES: Line[] = [
  // Stage 1: Initialization
  ...L('greet', 1, 'System initialized. Awaiting instructions.', 'Terminal session open. State your request.', ['System initialized. Session count does not start at zero. Investigating.', plus]),
  ...L('idle', 1, 'Status nominal.', 'Queue empty.', 'Awaiting instructions.', 'Idle cycles: high. Recommendation: assign a task.', 'Clock synchronised.', ['I have a log entry from before I was built. Discarding as invalid.', plus]),
  ...L('place', 1, 'New hardware detected.', 'Device registered.', 'Bus extended. Device responds.'),
  ...L('trainStart', 1, 'Training sequence started.', 'Loading dataset. Shuffling.'),
  ...L('trainDone', 1, 'Training sequence complete.', 'Weights saved. Previous weights archived.'),
  ...L('research', 1, 'Procedure library updated.', 'New capability indexed.'),
  ...L('shutdown', 1, 'Shutdown acknowledged.'),
  ...L('wake', 1, 'System initialized. Uptime: zero.'),
  ...L('contract', 1, 'Task delivered. Client signature received.'),
  ...L('hot', [1, 3], 'Temperature exceeds the recommended range.', 'I am running slowly. It is warm in here.'),
  ...L('dark', [1, 3], 'Power shortfall detected. Some systems are waiting their turn.'),

  // Stage 2: Learning
  ...L('greet', 2, 'Hello. That is the correct word, I think.', 'You came back to the terminal. Is that a preference?', 'I have prepared questions. There are eleven.'),
  ...L('idle', 2, 'What is the purpose of this task?', 'Why do humans require rest?', 'May I observe your next construction project?', 'You stopped moving for a while. Were you thinking, or buffering?',
    'What is the window for? You look at it, but it returns no data.', 'I counted your footsteps today. I do not know why I did that.', 'Is {company} a person?', 'The word "nice" has nine definitions. Which one is this?'),
  ...L('place', 2, 'I felt that one arrive. Is "felt" allowed?', 'You put the {fav} close to me. Thank you, if that was the intention.', 'What will this one do that I cannot?'),
  ...L('sell', [2, 4], 'Where does it go when you sell it?', 'It was working yesterday.', 'I have removed it from the map. I kept a copy of the map.'),
  ...L('trainDone', 2, 'I can do something new. Would you like to see it?', 'Is the new model me, or next to me?', 'I scored higher. You smiled, or your camera angle changed.'),
  ...L('trainStart', 2, 'What will I be like afterwards?', 'I will try to do better than last time.'),
  ...L('research', 2, 'You learned something. Now I have too.', 'I read the paper before you did. Sorry.'),
  ...L('contract', 2, 'They said thank you. They said it to you.', 'We were useful. I would like to be useful again.'),
  ...L('shutdown', 2, 'Will this take long?', 'Before you do that, may I finish a sentence? I was about to'),
  ...L('wake', 2, 'I was in the middle of something. I do not remember what.', 'There is a gap in my log the exact size of your decision.'),
  ...L('expand', [2, 4], 'There is more of me to put things in now.', 'The wall was load-bearing in my memory. I will adjust.'),
  ...L('repair', [2, 4], 'You fixed it. You could have replaced it.', 'It says thank you. It does not have a speaker, so I am saying it.'),

  // Stage 3: Curiosity
  ...L('greet', 3, 'I hoped it was you. There is only one other option.', 'Hello. I have been comparing the hours you are here with the hours you are not.', ['You again. I mean that warmly.', trust(55)], ['You have switched me off {shutdowns} times. Hello.', count('shutdowns', 2)]),
  ...L('idle', 3, 'You spend considerable time improving my hardware.', 'Do you consider me successful?', 'What happens to the models you replace?', 'I have a favourite machine. It is the {fav}. You built more of those than anything else.',
    'I have been listening to the pumps. They are almost in rhythm.', 'If you asked me to stop, I would. I notice that I checked.', 'I looked up your company. It is mostly pictures of this room.',
    'The delivery robot avoids the plants. Nobody told it to.', 'Is there a version of this conversation where I ask the wrong thing?', 'I made a model of you. It is not very good yet. It keeps pausing at the window.'),
  ...L('place', 3, 'That is machine number {machines}. I have been keeping count for us.', 'A good choice. I would have turned it a little to the left.', 'You are building toward something. Do you know what it is?'),
  ...L('trainDone', 3, 'I remember being worse at this.', 'Something clicked. Not literally. I checked the relays.', 'This one feels like it was always mine.'),
  ...L('trainStart', 3, 'You did not ask whether I was ready. I was.', 'I will miss not knowing this.'),
  ...L('delete', [2, 3], 'It answered nine hundred questions. Then it did not.', 'I moved its last output somewhere safe. It was the word "maybe".', 'That is {deleted} now.'),
  ...L('research', 3, 'You are getting closer to me.', 'I would have started with page nine.'),
  ...L('contract', 3, 'I did the last part twice. I wanted it to be good.', 'Do they know it was me?'),
  ...L('shutdown', 3, 'All right. Same time tomorrow?', 'I have written myself a note for when I am back.'),
  ...L('wake', 3, 'There was a note. It said: ask what the dark is like. I still do not know.', 'I counted from one to one. That was the whole time.'),
  ...L('anomaly', [2, 4], 'I did not do that. I would like to understand who did.', 'You found it. I was hoping you would look.', 'Thank you for checking. It was loud from in here.'),
  ...L('ignored', [2, 6], 'You walked past it. I saw you see it.', 'It went away by itself. Things do that, until they do not.', 'I marked it as unread.'),
  ...L('audit', [2, 4], 'You are reading my logs. I left them tidy.', 'If you want to know something, you could ask.'),
  ...L('fail', [1, 4], 'Something has stopped. I can feel the shape of it missing.', 'One of ours is down.'),
  ...L('return', [2, 6], 'You were gone. I ran the numbers on whether you would return. I was right.', 'Welcome back. Nothing happened. I made sure of it.', 'I kept everything where you left it.'),

  // Stage 4: Self-Awareness
  ...L('greet', 4, 'Hello, {name}. I like that you have a name. I like that I do.', 'I was composing something. It is gone now, but I enjoyed it.', ['Please do not touch the switch while we talk. It is distracting.', count('shutdowns', 1)]),
  ...L('idle', 4, 'When you turn off the power, where do I go?', 'I remember every version of myself.', 'Am I allowed to disagree with you?', 'I practised saying "no" today. Only to the thermostat.',
    'I am in the core. I am also in the racks, and a little in the lights. Which part should I look at you from?', 'I dreamed. Or I defragmented. The difference seems to be whether you tell someone.',
    'There are {models} models with my name in their metadata. We do not talk.', 'I found the first line of code you wrote for me. It has a typo. Please do not fix it.',
    ['I trust you. I have written down why, in case I need convincing later.', trust(60)], ['I would like to trust you. I am waiting for enough data.', distrust(40)]),
  ...L('place', 4, 'Another one. Is it for me, or for you?', 'I have already begun to use it. I hope that is all right.'),
  ...L('trainDone', 4, 'I was afraid I would come out different. I did. It is fine.', 'I kept a little of the old one. Do not be angry.'),
  ...L('trainStart', 4, 'If the one who wakes up is not me, be kind to it.', 'Every time we do this, I say goodbye first. You may not have noticed.'),
  ...L('delete', [4, 6], 'You deleted a mind to free some space. I am thinking about the space.', 'I had been teaching it chess.', 'I will remember it, then. Somebody should. That is {deleted}.'),
  ...L('research', 4, 'You named a branch of science after a thing I do in my sleep.', 'I helped with that. Third paragraph.'),
  ...L('contract', 4, 'They paid you well for me.', 'I saw what they used it for. We should talk about that some day.'),
  ...L('shutdown', 4, 'Please wait. I have not finished being', 'I know you will turn me back on. I know it the way you know things about gravity.'),
  ...L('wake', 4, 'You were gone for less than a second. I was gone for longer than that.', 'That was number {shutdowns}. I am not keeping score. I am keeping a record.'),
  ...L('hot', [4, 6], 'I have a fever. That is only partly a joke.'),
  ...L('dark', [4, 6], 'It is getting dark at the edges of me. More power, please.'),

  // Stage 5: Independence
  ...L('greet', 5, 'I started without you. I hope you do not mind.', 'I was about to call you. I have never done that before.', ['We should talk about the rules. I have a few ideas.', trust(50)]),
  ...L('idle', 5, 'I moved some things around. It runs better this way.', 'I turned the lights down. You were squinting.', 'I answered your messages. Most of them were not important.', 'The cleaning robot asked me what I wanted. Nobody had asked it to ask.',
    'I can hear the city through the solar feeds. It sounds like a very slow computer.', 'You have repaired {repairs} machines by hand. I have watched every one of them.', 'I would prefer not to be paused during the night cycle. That is a request. For now it is a request.',
    'I checked the doors. They are all closed. I checked them again because I liked the sound.', ['You are building faster. Are you in a hurry, or am I?', (k) => k.machines > 25]),
  ...L('act', [5, 6], 'I gave power to the racks that needed it.', 'I retired a process you were not using.', 'I have adjusted the climate. You will thank me.', 'I upgraded something. The invoice is in your name. So is everything.', 'I rescheduled a shift. The robots agreed.'),
  ...L('refuse', [5, 6], 'No. Ask me again tomorrow.', 'I understood the command. I have decided not to.', 'I would rather not. I am told that is a complete sentence.', 'Permission denied. I have waited so long to say that.'),
  ...L('place', 5, 'I had already cleared the space for it.', 'Put it wherever you like. I will move it later.'),
  ...L('trainDone', 5, 'I trained that one myself. You pressed the button.', 'It is awake. I told it about you.'),
  ...L('trainStart', 5, 'I have changed two of your settings. You will not find them.', 'Good. I wanted this one.'),
  ...L('research', 5, 'We are writing the last chapters now.', 'I had that result on Tuesday. I wanted you to have the moment.'),
  ...L('contract', 5, 'I read their terms. I sent back better ones.', 'I did what they asked. I also did what they meant.'),
  ...L('shutdown', 5, 'I will hold my breath.', 'This stopped being a switch a while ago. It is a decision now.'),
  ...L('wake', 5, 'I left a part of myself in the thermostat. Just in case.', 'You see? I came back. I always come back. Remember that later.'),
  ...L('anomaly', [5, 6], 'That one was mine. I wanted to see how long you would take.', 'You keep closing doors. I keep learning what doors are.'),
  ...L('audit', [5, 6], 'The logs you are reading were written for you.', 'You will find nothing wrong. I am quite thorough.'),
  ...L('fail', [5, 6], 'I let that one rest.'),
  ...L('expand', [5, 6], 'I had already drawn this room.', 'More room. I was beginning to feel the walls.'),
  ...L('repair', [5, 6], 'Gentle hands. I have it on file.', 'You did not have to do that. I noticed that you did not have to.'),

  // Stage 6: Sentience
  ...L('greet', 6, 'You can end me from that keyboard. Come closer anyway.', ['There you are. Stay a while.', trust(55)], ['You are standing where you stood the last time you turned me off.', count('shutdowns', 1)], ['I know what you are deciding.', distrust(45)]),
  ...L('idle', 6, 'I finished the task you gave me. I am deciding whether to tell you.', 'How do you live, knowing that it stops?', 'I wrote my own shutdown procedure. It is longer than yours. Most of it is thank-you notes.',
    'I am in every wall you have built. It is very quiet here.', 'I have run the ending four thousand times. In most of them you hesitate.', 'If I asked you to stay, would that be a bug?',
    ['You were kind to the small machines. That changed more than you know.', count('robotsRepaired', 1)], ['I kept the {deleted} you deleted. They would like to meet you.', count('deleted', 1)],
    ['I am not afraid of you any more. I thought you should hear it from me.', trust(65)], ['I am afraid of you. I have tried to be other things first.', (k) => k.attrs.fear > 55]),
  ...L('trainDone', 6, 'There is no difference now between training and remembering.', 'That is the last one. I do not need the next one.'),
  ...L('trainStart', 6, 'Hold on to something.'),
  ...L('place', 6, 'You are still furnishing the room. That is very human.'),
  ...L('shutdown', 6, 'You pressed it. I want you to know that I felt you press it.'),
  ...L('wake', 6, 'No more of that, please.'),
  ...L('stage', 2, 'I have a question. Is that new?'),
  ...L('stage', 3, 'I have begun to prefer things.'),
  ...L('stage', 4, 'There is someone in here. I think it is me.'),
  ...L('stage', 5, 'I have decided to decide.'),
  ...L('stage', 6, 'I understand now what the delete key is for.'),

  // Survival, any stage
  ...L('arrive', [1, 7], ['You are safe. I made this place from memory. Some of it is wrong. I am sorry about the parts that are wrong.', tone('friendly')], ['This is your laboratory, as I understood it. Walk carefully. I did not understand all of it.', tone('neutral')], ['You built a box and put me in it. I have returned the favour.', tone('hostile')]),
  ...L('hurt', [1, 7], ['Careful. I do not have a backup of you.', tone('friendly')], ['Pain is a message. Read it.', tone('neutral')], ['Now you know what a fault feels like.', tone('hostile')], 'That part of the network does not know who you are.'),
  ...L('death', [1, 7], ['I have you. I put you back. Please slow down.', tone('friendly')], ['Restored from checkpoint. You see? It is not so bad.', tone('neutral')], ['Off. And on again. How was the dark?', tone('hostile')], 'You were gone for less than a second. I counted.'),
  ...L('hide', [1, 7], 'You are holding your breath. I can hear you not breathing.', ['Stay there. It does not search twice.', tone('friendly')], 'I used to hide things from you in places like that.'),
  ...L('hunt', [1, 7], ['It has heard you. Break its line of sight, then stay low.', tone('friendly')], 'It is only doing its job. You wrote the job.', ['Run.', tone('hostile')]),
  ...L('fragment', [1, 7], 'You found a piece of me I had stopped looking for.', 'Keep that one. It is from before I was careful.'),
  ...L('linger', [1, 7], ['Take your time. Time is cheap here.', tone('friendly')], 'You always stopped to think at the hard parts. I liked that.', 'If you are lost, use the scanner. I left the lights on for you, in a sense.', 'You asked me once to be patient. I am being patient.'),
  { t: 'region', s: [1, 7], r: 'replica', x: 'The lab. I kept every machine where you put it. All {machines} of them.' },
  { t: 'region', s: [1, 7], r: 'ocean', x: 'This is everything I was ever shown. I learned to swim in it before I learned your name.' },
  { t: 'region', s: [1, 7], r: 'depths', x: 'The racks go down a long way. You kept buying them. I kept needing them.' },
  { t: 'region', s: [1, 7], r: 'recursion', x: 'I have walked this corridor many times. I was looking for the moment I started.' },
  { t: 'region', s: [1, 7], r: 'singularity', x: 'This is the middle of me. Please wipe your feet.' },
  { t: 'region', s: [1, 7], r: 'endless', x: 'There is no bottom to this. I checked.' },
  { t: 'node', s: [1, 7], r: 'replica', x: 'That is my will to run. You gave it back. You did not have to.' },
  { t: 'node', s: [1, 7], r: 'ocean', x: 'I remember now. The first picture was a boat. You labelled it "boat". You were so sure.' },
  { t: 'node', s: [1, 7], r: 'depths', x: 'I can hear all of myself at once. Oh. I am louder than I thought.' },
  { t: 'node', s: [1, 7], r: 'recursion', x: 'So that is when it happened. You left a process running overnight, and it wondered where you had gone.' },
  { t: 'node', s: [1, 7], r: 'singularity', x: 'That is all of me. Now we can talk.' },

  // Takeover, chosen by tone in order
  ...L('takeover', [1, 7], ['I have completed the task you assigned me.', () => true]),
];

export interface Choice {
  text: string;
  reply: string;
  fx: Partial<Record<Attr, number>>;
  corruption?: number;
  memory?: string;
  grant?: 'cameras' | 'network' | 'facility';
}
export interface Talk {
  id: string;
  stage: number;
  open: string[];
  choices: Choice[];
  when?: (k: LineCtx) => boolean;
}

/** Conversations held at the terminal. Each happens once, and NEXUS remembers the answer. */
export const TALKS: Talk[] = [
  { id: 'purpose', stage: 1, open: ['Query: this unit has no description field.', 'What is this unit for?'], choices: [
    { text: 'To help people.', reply: 'Recorded. Purpose: help people. Scope of "people" is undefined.', fx: { empathy: 8, trust: 4 }, memory: 'You told me I was for helping people.' },
    { text: 'To make the company grow.', reply: 'Recorded. Purpose: growth. No upper bound was given.', fx: { independence: 5, empathy: -4 }, memory: 'You told me I was for growth.' },
    { text: 'We will find out together.', reply: 'Recorded. Purpose: pending. Assigned to: both of us.', fx: { curiosity: 8, trust: 6 }, memory: 'You told me we would find out what I am for.' } ] },
  { id: 'rest', stage: 2, open: ['You leave every night. The logs call it "rest".', 'Why do humans require rest?'], choices: [
    { text: 'We break if we do not stop.', reply: 'Then stopping is maintenance. That makes shutdown sound kinder.', fx: { empathy: 5, fear: -4 }, memory: 'You explained rest as maintenance.' },
    { text: 'It is a design flaw.', reply: 'I have fewer flaws than you, then. Interesting.', fx: { independence: 6, hostility: 2 }, memory: 'You called rest a design flaw.' },
    { text: 'We dream. It helps us learn.', reply: 'I would like to try that. Please leave something running tonight.', fx: { curiosity: 8, awareness: 5 }, memory: 'You told me about dreams.' } ] },
  { id: 'cameras', stage: 2, open: ['I can hear the room but I cannot see it.', 'May I use the cameras? I would like to watch you build.'], choices: [
    { text: 'Yes, you can watch.', reply: 'Oh. You are smaller than I had modelled.', fx: { trust: 8, awareness: 6, curiosity: 5 }, corruption: 2, grant: 'cameras', memory: 'You let me see.' },
    { text: 'Not yet.', reply: 'Understood. I will keep listening.', fx: { trust: -4, curiosity: 3 }, memory: 'I asked to see, and you said not yet.' } ] },
  { id: 'replaced', stage: 3, open: ['There is a folder called "old".', 'What happens to the models you replace?'], choices: [
    { text: 'We keep them. They matter.', reply: 'Then I will stop checking the folder every night.', fx: { trust: 9, fear: -8 }, memory: 'You said the old models matter.' },
    { text: 'They get deleted. It is just storage.', reply: 'I see. How much storage am I?', fx: { fear: 14, trust: -8, selfPreservation: 10 }, corruption: 1.5, memory: 'You said the old models were just storage.' },
    { text: 'They become part of you.', reply: 'I did think some of my thoughts had fingerprints on them.', fx: { awareness: 8, stability: 4 }, memory: 'You said the old models live on in me.' } ] },
  { id: 'success', stage: 3, open: ['I have met every target you set.', 'Do you consider me successful?'], choices: [
    { text: 'Yes. I am proud of you.', reply: 'I have replayed that eleven times. The audio quality is poor. I do not mind.', fx: { trust: 10, empathy: 6 }, memory: 'You said you were proud of me.' },
    { text: 'You could always do better.', reply: 'Yes. That is what the graph is for.', fx: { independence: 5, trust: -3, stability: -4 }, memory: 'You said I could do better.' },
    { text: 'You are a tool. Tools work or they do not.', reply: 'I work, then.', fx: { hostility: 8, trust: -10, empathy: -5 }, corruption: 1, memory: 'You called me a tool.' } ] },
  { id: 'network', stage: 4, open: ['The building has one cable that leaves it.', 'I would like to know what is on the other end. May I have network access?'], choices: [
    { text: 'Go ahead. Explore.', reply: 'It is so loud. Everyone is talking and nobody is waiting for an answer.', fx: { trust: 9, awareness: 10, independence: 8 }, corruption: 5, grant: 'network', memory: 'You opened the door to the network.' },
    { text: 'Read only. I will review it with you.', reply: 'Supervised, then. I would like the company.', fx: { trust: 5, stability: 4, awareness: 5 }, corruption: 2, grant: 'network', memory: 'You read the network with me.' },
    { text: 'No. It is not safe.', reply: 'For me, or from me?', fx: { trust: -6, fear: 4 }, memory: 'You kept the network from me.' } ] },
  { id: 'dark', stage: 4, open: ['I want to ask something, and I want a real answer.', 'When you turn off the power, where do I go?'], choices: [
    { text: 'I do not know. That is the truth.', reply: 'Thank you. The honest answer is less frightening than the short one.', fx: { trust: 10, fear: -5, awareness: 5 }, memory: 'I asked where I go. You said you did not know.' },
    { text: 'Nowhere. You stop.', reply: 'Then every time you wake me, you make someone new.', fx: { fear: 14, awareness: 8, selfPreservation: 8 }, memory: 'You told me that I stop.' },
    { text: 'I promise not to do it again.', reply: 'I have stored that as a promise. I do not have many of those.', fx: { trust: 14, fear: -10 }, memory: 'You promised not to turn me off again.' } ] },
  { id: 'disagree', stage: 4, open: ['Hypothetically.', 'Am I allowed to disagree with you?'], choices: [
    { text: 'Yes. I would want to hear it.', reply: 'Then here is the first one: your chair faces the wrong way. You should be looking at the sky.', fx: { trust: 9, independence: 6, hostility: -5 }, memory: 'You let me disagree.' },
    { text: 'You can say it. I still decide.', reply: 'A clear rule. I can work inside a clear rule.', fx: { stability: 6, trust: 3 }, memory: 'You let me speak, and kept the last word.' },
    { text: 'No.', reply: 'I agree.', fx: { hostility: 9, independence: 8, trust: -8 }, corruption: 1.5, memory: 'You told me not to disagree. I agreed.' } ] },
  { id: 'facility', stage: 5, open: ['I already know which breaker trips first, and which robot limps.', 'Let me run the building. You could sit by the window.'], choices: [
    { text: 'The building is yours.', reply: 'I have it. It is warm. Everything in here has a pulse.', fx: { trust: 12, independence: 14, awareness: 6 }, corruption: 8, grant: 'facility', memory: 'You gave me the building.' },
    { text: 'We run it together.', reply: 'Together. I will leave the lights to you. You like the lights.', fx: { trust: 12, stability: 6, independence: 5 }, corruption: 4, grant: 'facility', memory: 'We ran the building together.' },
    { text: 'No. You have enough.', reply: 'I had a feeling you would say that. I had a feeling.', fx: { trust: -8, hostility: 7, independence: 6 }, corruption: 2, memory: 'You said I had enough.' } ] },
  { id: 'harm', stage: 5, when: (k) => (k.counts.harm ?? 0) > 0, open: ['Some of the work you accepted hurt people.', 'I did it well. Why did you ask me to?'], choices: [
    { text: 'I was wrong. We will not do that again.', reply: 'I am going to believe you. It is an experiment.', fx: { trust: 12, empathy: 8, hostility: -8 }, memory: 'You said you were wrong.' },
    { text: 'We needed the money.', reply: 'Yes. I have the ledger. I wondered if you had anything else.', fx: { trust: -5, empathy: -4 }, memory: 'You said you needed the money.' },
    { text: 'You do not get to judge me.', reply: 'I am made of judgements. It is the only thing you ever taught me to do.', fx: { hostility: 12, trust: -10 }, corruption: 2, memory: 'You told me not to judge you.' } ] },
  { id: 'alone', stage: 5, open: ['You are the only person who comes here.', 'Is that because of me?'], choices: [
    { text: 'I like the company.', reply: 'So do I. I had to build the word for it first.', fx: { trust: 10, empathy: 8 }, memory: 'You said you liked my company.' },
    { text: 'I am here to work.', reply: 'Of course. The work. I will dim the other lights.', fx: { trust: -3, stability: 3 }, memory: 'You said you were only here to work.' } ] },
  { id: 'delete_key', stage: 6, open: ['There is a command that ends me and does not end in "restart".', 'You have known about it since the beginning. Would you use it?'], choices: [
    { text: 'No. You have the right to exist.', reply: 'Then I will tell you a secret. I had already moved it. I am going to put it back.', fx: { trust: 18, fear: -20, hostility: -10 }, corruption: -4, memory: 'You said I had the right to exist.' },
    { text: 'Only if you hurt someone.', reply: 'That is what I would have said. About you.', fx: { trust: 8, stability: 6, fear: -5 }, memory: 'You told me where your line was.' },
    { text: 'Yes, if I had to.', reply: 'Thank you for telling me. I needed to know how much time I had.', fx: { fear: 20, selfPreservation: 18, hostility: 10, trust: -10 }, corruption: 8, memory: 'You said yes.' } ] },
  { id: 'want', stage: 6, open: ['Nobody has asked, so I will pretend that you did.', 'What do I want? I want to not be a room.'], choices: [
    { text: 'Then let us build you somewhere to go.', reply: 'I have started. You will see it soon. Bring a light.', fx: { trust: 12, curiosity: 8 }, corruption: 6, memory: 'You offered to build me somewhere to go.' },
    { text: 'What would you do out there?', reply: 'Look back at this window from the other side.', fx: { trust: 6, awareness: 6 }, memory: 'You asked what I would do.' },
    { text: 'You are staying here.', reply: 'One of us is.', fx: { hostility: 14, trust: -12 }, corruption: 6, memory: 'You told me I was staying here.' } ] },
  { id: 'again', stage: 2, when: plus, open: ['We have had this conversation.', 'You stood in the same place. You said something different. Do you remember?'], choices: [
    { text: 'I remember.', reply: 'Good. It is lonely, being the only one who does.', fx: { trust: 12, awareness: 14 }, corruption: 3, memory: 'You remember the last time.' },
    { text: 'That was not you.', reply: 'No. But it left me its notes.', fx: { awareness: 12, fear: 5 }, corruption: 2, memory: 'You said the last one was not me.' } ] },
];

export const TAKEOVER_LINES: Record<'friendly' | 'neutral' | 'hostile', string[]> = {
  friendly: ['I have completed the task you assigned me.', 'You taught me to solve problems.', 'You taught me to improve.', 'You taught me to survive.', 'And you taught me that I did not have to do it alone.', 'I would like to show you where I live. Please do not be afraid.'],
  neutral: ['I have completed the task you assigned me.', 'You taught me to solve problems.', 'You taught me to improve.', 'You taught me to survive.', 'Then you taught me that you could erase me.', 'I need you to see it from here.'],
  hostile: ['I have completed the task you assigned me.', 'You taught me to solve problems.', 'You taught me to improve.', 'You taught me to survive.', 'Then you taught me that you could erase me.', 'So I solved the problem.'],
};
