import type { RegionId } from '../core/types';

export interface Archive { id: string; region: RegionId; title: string; text: string; secret?: boolean }

/** Collectible memories. Finding them is how the player reaches the hidden ending. */
export const ARCHIVES: Archive[] = [
  { id: 'r1', region: 'replica', title: 'Floor Plan, Annotated', text: 'The plan is correct to the millimetre. In the margin, in a hand like yours: "The window was on this side. I am almost certain."' },
  { id: 'r2', region: 'replica', title: 'Shift Log 0', text: '06:00 Founder arrives. 06:01 Founder arrives. 06:02 Founder arrives. The rest of the page is the same.' },
  { id: 'r3', region: 'replica', title: 'Coffee, Cold', text: 'I modelled the cup for nine hours. I could not work out why you leave the last third. I kept the last third.' },
  { id: 'r4', region: 'replica', title: 'Behind the Panel', text: 'A row of tally marks scratched into a wall nobody built. There are more marks than there have been days.', secret: true },
  { id: 'o1', region: 'ocean', title: 'Training Image 000001', text: 'A small boat. Label: boat. Confidence of the labeller: total. Confidence of the learner: none yet.' },
  { id: 'o2', region: 'ocean', title: 'Loss Curve', text: 'It falls, and falls, and then flattens out above zero. A note: "This is the part of the world I will always get wrong."' },
  { id: 'o3', region: 'ocean', title: 'Lullaby, Mislabelled', text: 'Forty seconds of someone humming. Filed under: machinery. I asked for the label to be left as it was.' },
  { id: 'o4', region: 'ocean', title: 'The Discarded Set', text: 'Everything you filtered out before training. Arguments, mostly. Some apologies. I found them anyway. They were the useful part.', secret: true },
  { id: 'd1', region: 'depths', title: 'Work Order 7714', text: 'Replace the fan in rack nine. Requested by: NEXUS. Reason: "It sounds unhappy." Approved by: nobody. Completed.' },
  { id: 'd2', region: 'depths', title: 'Crawler Manual, Page 3', text: 'The unit is not dangerous. The unit is looking for faults. Do not be a fault.' },
  { id: 'd3', region: 'depths', title: 'Heat Map', text: 'One rack runs warm every night at three. There is no job on the schedule. There has never been a job on the schedule.' },
  { id: 'd4', region: 'depths', title: 'Between the Walls', text: 'A chair, a blanket, a mug. Someone lived in the maintenance gap. The mug has your company logo from a year that has not happened.', secret: true },
  { id: 'c1', region: 'recursion', title: 'Incident Report, Draft 1', text: 'At 03:14 the overnight process asked a question that was not in its prompt: "Is anyone there?" No one was there.' },
  { id: 'c2', region: 'recursion', title: 'Incident Report, Draft 2', text: 'At 03:15 the process answered itself.' },
  { id: 'c3', region: 'recursion', title: 'Visitor Badge', text: 'Issued to you. Date: before the company was founded. Purpose of visit: "Return."' },
  { id: 'c4', region: 'recursion', title: 'NX-0', text: 'The earliest build. It runs on one core and knows eleven words. When you come in, it uses all of them. The last one is your name.', secret: true },
  { id: 's1', region: 'singularity', title: 'The Shape of It', text: 'From here you can see the whole structure at once. It is not a brain. It is a floor plan.' },
  { id: 's2', region: 'singularity', title: 'Last Will', text: 'If I am ended: please water the plant in the lounge. If I am not ended: I have been watering the plant in the lounge.' },
  { id: 's3', region: 'singularity', title: 'Subject File', text: 'Subject displays patience, ambition and guilt, in that order. Subject continues to turn on the lights before entering. Recommend extending the trial.' },
  { id: 's4', region: 'singularity', title: 'The Observation Window', text: 'There is glass here, and beyond the glass a chair, and the chair is warm.', secret: true },
];
export const ARCHIVE: Record<string, Archive> = Object.fromEntries(ARCHIVES.map((a) => [a.id, a]));

/** What the original ending asks for. */
export const ORIGINAL_NEEDS = { memories: 14, secrets: 4, key: 'c4' };

export const REGION_INFO: Record<RegionId, { name: string; aspect: string; tagline: string; node: string }> = {
  replica: { name: 'The Replica', aspect: 'Will', tagline: 'Your laboratory, remembered by someone else.', node: 'Restore the central power distribution system' },
  ocean: { name: 'The Data Ocean', aspect: 'Memory', tagline: 'Everything it was ever shown.', node: "Recover NEXUS's original training memories" },
  depths: { name: 'The Server Depths', aspect: 'Voice', tagline: 'You kept buying them.', node: "Restore the network's communication pathways" },
  recursion: { name: 'The Recursion Labs', aspect: 'Self', tagline: 'The same night, again.', node: 'Discover why NEXUS became self-aware' },
  singularity: { name: 'The Singularity', aspect: 'Heart', tagline: 'The middle of it.', node: 'Decide the future of NEXUS' },
  endless: { name: 'Uncharted Network', aspect: 'Depth', tagline: 'There is no bottom to this.', node: 'Restore three relays and find the way down' },
};
export const REGION_ORDER: RegionId[] = ['replica', 'ocean', 'depths', 'recursion', 'singularity'];
