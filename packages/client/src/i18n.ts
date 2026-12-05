import { prefs } from './prefs';

/**
 * Every sentence the player reads, as [Thai, English].
 * The arcade labels on buttons (START, GOAL, PLAYERS…) are English in both languages by design.
 */
const TEXT: Record<string, [string, string]> = {
  tagline: ['ใบ้ด้วยคำ · ทายด้วยสี · เดินหมากเข้าเส้นชัย', 'Clue with words · Guess with colour · Race to the goal'],
  back: ['ย้อนกลับ', 'Back'],
  less: ['ลด', 'Less'],
  more: ['เพิ่ม', 'More'],
  soon: ['เร็ว ๆ นี้', 'Soon'],

  'menu.label': ['เมนูหลัก', 'Main menu'],
  'menu.continue': ['เล่นต่อจากที่ค้างไว้ · รอบที่ {n}', 'Pick up where you stopped · round {n}'],
  'menu.continue.over': ['ดูผลเกมที่เพิ่งจบ', 'See how the last game ended'],
  'menu.link': ['ออนไลน์ · ห้องละ 8 คน', 'Online · 8 per room'],
  'menu.pass': ['เครื่องเดียว ส่งต่อกัน', 'One device, passed around'],
  'menu.how': ['วิธีเล่นใน 1 นาที', 'Learn it in a minute'],
  'menu.options': ['เสียง · ภาษา · มุมกล้อง', 'Sound · Language · View'],
  'hint.ok': ['ตกลง', 'OK'],
  'hint.back': ['ย้อนกลับ', 'Back'],
  'hint.move': ['เลือกเมนู', 'Move'],
  'cart.shades': ['24 x 12 · 288 เฉด', '24 x 12 · 288 shades'],
  language: ['ภาษา', 'Language'],
  sound: ['เสียง', 'Sound'],

  'how.sub': ['วิธีเล่น', 'The rules in a minute'],
  'how.1': ['ผู้ใบ้แอบดูสี 3 ช่อง แล้วเลือก 1 ช่องเป็นเป้าหมาย คนอื่นห้ามเห็น', 'The caller secretly looks at 3 colours and picks 1 as the target.'],
  'how.2': ['ผู้ใบ้ให้คำใบ้แรก 1 คำ ห้ามพูดชื่อสีตรง ๆ และห้ามบอกพิกัด', 'The caller gives a first clue of 1 word. No colour names, no coordinates.'],
  'how.3': ['ผู้ทายทุกคนปักหมากตัวแรก บนช่องที่คิดว่าใช่', 'Every guesser places a first peg on the colour they think it is.'],
  'how.4': ['ผู้ใบ้ใบ้เพิ่มไม่เกิน 2 คำ แล้วผู้ทายปักหมากตัวที่สอง', 'The caller adds a clue of up to 2 words, then everyone places a second peg.'],
  'how.5': ['เฉลย แล้วคิดแต้มตามระยะจากเป้าหมาย หมากเดินบนกระดานแต้ม ใครถึงเส้นชัยก่อนชนะ', 'Reveal and score by distance from the target. First to the goal wins.'],
  'how.points': ['แต้มของหมากแต่ละตัว', 'Points for each peg'],
  'how.bull': ['ตรงเป้า', 'On target'],
  'how.near': ['ติดเป้า 8 ช่องรอบ', 'Next to it'],
  'how.far': ['วงนอก 16 ช่อง', 'One ring out'],
  'how.caller': ['ผู้ใบ้ได้ +{n} ต่อหมากทุกตัวที่ตรงเป้าหรือติดเป้า', 'The caller earns +{n} for every peg on or next to the target.'],
  'how.stack': ['ปักซ้ำช่องกับคนอื่นได้ ได้แต้มเต็มทุกตัว แต่ห้ามซ้ำช่องกับหมากตัวแรกของตัวเอง', 'Pegs may share a cell and each scores in full, but never stack on your own first peg.'],

  'opt.sub': ['ตัวเลือก', 'Sound, language, view'],
  'opt.sound': ['เสียงบี๊บตอนปักหมากและเดินแต้ม', 'Beeps for pegs and scoring'],
  'opt.lang': ['ภาษาของคำอธิบาย', 'Language of the help text'],
  'opt.view': ['มุมมองกระดานตอนเริ่ม สลับได้ระหว่างเล่น', 'Board view at the start; switch any time while playing'],
  'opt.view.label': ['มุมมอง', 'View'],

  'opt.save': ['เกมที่เล่นค้างไว้ในเครื่องนี้', 'The game in progress on this device'],
  'opt.save.label': ['ล้างเกมที่บันทึกไว้', 'Clear the saved game'],
  'opt.save.sure': ['กดอีกครั้งเพื่อลบเกมที่บันทึกไว้', 'Press again to delete the saved game'],
  'opt.save.none': ['ไม่มีเกมที่บันทึกไว้', 'No saved game'],

  'goal.label': ['แต้มเส้นชัย', 'goal score'],
  'goal.presets': ['แต้มเส้นชัยสำเร็จรูป', 'Goal presets'],
  'goal.hint': ['เล่นถึงกี่แต้ม ใครถึงก่อนชนะ', 'How many points to play to. First there wins.'],
  'goal.hint.rules': ['หมากใครถึงก่อน ชนะ', 'The first peg to get there wins'],

  'setup.sub': ['เครื่องเดียว', 'One device'],
  'setup.players': ['3 ถึง 8 คน แตะชื่อเพื่อแก้', '3 to 8 players. Tap a name to change it.'],
  'setup.count': ['จำนวนผู้เล่น', 'number of players'],
  'setup.seats': ['ผู้เล่น', 'Players'],
  'setup.name': ['ชื่อผู้เล่นคนที่ {n}', 'Name of player {n}'],
  'setup.empty': ['ว่าง', 'Free seat'],
  'setup.rules': ['แก้กติกาอื่น', 'More rules'],
  'setup.note': ['ถึง {goal} แต้ม · {n} คน', 'To {goal} points · {n} players'],
  'setup.blank': ['ใส่ชื่อให้ครบทุกคนก่อน', 'Every player needs a name first'],
  'setup.duplicate': ['มีชื่อซ้ำกัน เปลี่ยนให้ไม่ซ้ำก่อน', 'Two players share a name. Change one first.'],
  'setup.replace': ['เริ่มเกมใหม่จะทับเกมที่เล่นค้างไว้', 'A new game replaces the one in progress'],

  'rules.sub': ['กำหนดแต้ม', 'Scoring and rules'],
  'rules.points': ['แต้มของหมากตามระยะจากสีเป้าหมาย', 'Points for a peg by its distance from the target'],
  'rules.bull': ['ตรงเป้า', 'On target'],
  'rules.near': ['ติดเป้า', 'Next to it'],
  'rules.far': ['วงนอก', 'One ring out'],
  'rules.caller': ['แต้มผู้ใบ้ต่อหมากในวง', 'Caller points per peg on or next to the target'],
  'rules.clues': ['คำใบ้ต่อรอบ', 'Clues per round'],
  'rules.place': ['ลำดับปักหมาก', 'Placing order'],
  'rules.place.turns': ['ทีละคน', 'In turn'],
  'rules.place.together': ['พร้อมกัน', 'Together'],
  'rules.stack': ['ปักซ้ำช่องเดียวกัน', 'Pegs sharing a cell'],
  'rules.stack.allow': ['ซ้ำได้', 'Yes'],
  'rules.stack.forbid': ['ห้ามซ้ำ', 'No'],
  'rules.timer': ['จับเวลาต่อตา', 'Seconds per turn'],
  'rules.cart': ['ขนาดกระดาน', 'Board size'],
  'rules.local': ['เล่นเครื่องเดียว ปักทีละคน ซ้ำช่องได้เสมอ', 'On one device: pegs go in turn and may always share a cell'],
  'rules.together': ['ปักพร้อมกัน ซ้ำช่องได้เสมอ', 'Placing together: pegs may always share a cell'],
  'rules.ok': ['ใช้กติกานี้', 'Use these rules'],

  'assist.dpad': ['ปุ่มทิศทาง', 'D-pad'],
  'assist.up': ['ขึ้น', 'Up'],
  'assist.down': ['ลง', 'Down'],
  'assist.left': ['ซ้าย', 'Left'],
  'assist.right': ['ขวา', 'Right'],
  'assist.loupe': ['แว่นขยายช่องที่เล็ง', 'Loupe on the aimed cell'],
  'board.track': ['กระดานแต้ม 0 ถึง {goal}', 'Score track, 0 to {goal}'],
};

/** The text for `key` in the chosen language, with `{name}` placeholders filled in. Unknown keys show as themselves. */
export function t(key: string, vars?: Record<string, string | number>): string {
  const pair = TEXT[key];
  if (!pair) return key;
  const text = pair[prefs.value.lang === 'en' ? 1 : 0];
  return vars ? text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole)) : text;
}
