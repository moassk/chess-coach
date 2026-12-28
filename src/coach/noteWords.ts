import type { Note } from './findings';
import { describeMove } from './moves';
import { yourName, yours } from './pieceText';

/** «عندي» إذا كان المدرب هو خصمك في الكلام، و«خصمك» في شاشة التحليل. */
type Speaker = 'coach' | 'report';

/** القطع نفسها والموقف أضعف: ملاحظة عن شيء تغيّر بنقلتك، ولا نقول إنها السبب. */
export function noteWords(note: Note, speaker: Speaker = 'coach'): string {
  switch (note.kind) {
    case 'no-castling':
      return 'لاحظ: ملكك ما عاد يقدر يبيّت.';
    case 'open-file': {
      const file = note.king.charAt(0);
      return note.walked
        ? `لاحظ: ملكك صار على عمود ${file} المفتوح.`
        : `لاحظ: انفتح عمود ${file} على ملكك.`;
    }
    case 'shield':
      return `لاحظ: بيدق من حماية ملكك تحرّك من ${note.from}.`;
    case 'same-piece': {
      const waiting = note.waiting === 2 ? 'قطعتين' : `${note.waiting} قطع`;
      return `لاحظ: حرّكت ${yourName(note.piece)} مرة ثانية، وعندك ${waiting} في مكانها الأول.`;
    }
    case 'early-queen': {
      const attacks = speaker === 'coach' ? 'وأقدر أهاجمه' : 'وخصمك يقدر يهاجمه';
      return `لاحظ: وزيرك طلع بدري، ${attacks} بأرخص منه: ${describeMove(note.san)}.`;
    }
    case 'lonely-pawn':
      return `لاحظ: ${yours(note.pawn)} صار بلا بيدق جنبه يحميه.`;
    case 'fewer-moves':
      return `لاحظ: نقلات ${yours(note.piece)} قلّت من ${note.before} إلى ${note.after || 'صفر'}.`;
  }
}

/** المربعات التي تتلوّن مع الملاحظة. */
export function noteFocus(note: Note): string[] {
  switch (note.kind) {
    case 'open-file':
      return [note.king];
    case 'same-piece':
    case 'fewer-moves':
      return [note.piece.square];
    case 'early-queen':
      return [note.queen.square];
    case 'lonely-pawn':
      return [note.pawn.square];
    default:
      return [];
  }
}
