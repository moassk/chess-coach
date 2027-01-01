import { movesText } from './countText';
import type { Finding, MissedGain, StrongestReply } from './findings';
import { noteWords } from './noteWords';
import { describeMove } from './moves';
import { alsoWorse, by, pawnsText, pieceName, theirs, withPiece, yourName, yours } from './pieceText';

/** صياغة شاشة التحليل: تتكلم عن خصمك بضمير الغائب. */
export function reportWords(finding: Finding): string {
  switch (finding.kind) {
    case 'stalemated':
      return 'خصمك ما بقى له ولا نقلة وهو مو في كش، فصارت جمود وتعادل.';
    case 'allowed-mate':
      return `سمحت لخصمك بكش مات في ${mateText(finding)}.`;
    case 'ignored-mate':
      return `خصمك كان يهدد بكش مات في نقلة، وما وقفته: ${describeMove(finding.threat.san)}.`;
    case 'missed-mate':
      return `كان عندك كش مات في ${mateText(finding)}.`;
    case 'hung-piece': {
      const { lost, taker } = finding;
      const take = by(taker, 'يقدر ياخذ', 'تقدر تاخذ') + by(lost, 'ه', 'ها');
      return `${yours(lost)} ${by(lost, 'مكشوف', 'مكشوفة')}. ${theirs(taker)} ${take}، وما عندك قطعة ترد.`;
    }
    case 'losing-trade': {
      const { lost, taker } = finding;
      const take = by(taker, 'ياخذ', 'تاخذ') + by(lost, 'ه', 'ها');
      return `${yours(lost)} ${take} ${theirs(taker)}. تقدر ترد، لكنك تخسر أكثر مما تاخذ.`;
    }
    case 'ignored-threat': {
      const { lost, attacker } = finding;
      const was = by(lost, 'كان مهدد', 'كانت مهددة');
      return `${yours(lost)} ${was} من ${theirs(attacker)}، وما ${by(lost, 'عالجته', 'عالجتها')}.`;
    }
    case 'allowed-fork': {
      const { san, targets } = finding;
      return `سمحت بشوكة: ${describeMove(san)} على ${yours(targets[0])} و${yours(targets[1])}.`;
    }
    case 'discovered':
      return `هجوم مكشوف: ${describeMove(finding.san)}، وينفتح خط ${theirs(finding.attacker)} على ${yours(finding.target)}.`;
    case 'pinned': {
      const { piece, back, san } = finding;
      return `${yours(piece)} ${by(piece, 'مربوط', 'مربوطة')} ب${yourName(back)}، وخصمك ${by(piece, 'يكسبه', 'يكسبها')}: ${describeMove(san)}.`;
    }
    case 'overloaded': {
      const { guard, first, second } = finding;
      return `${yours(guard)} ${by(guard, 'يحمي', 'تحمي')} ${yours(first)} و${yours(second)}، وما ${by(guard, 'يقدر', 'تقدر')} على الاثنين.`;
    }
    case 'check-wins':
      return `سمحت بكش يكسب ${yours(finding.lost)}: ${describeMove(finding.san)}.`;
    case 'trapped': {
      const { san, lost } = finding;
      return `بعدها ${describeMove(san)}، و${yours(lost)} ${by(lost, 'ما له مهرب: يروح', 'ما لها مهرب: تروح')} مهما رديت.`;
    }
    case 'missed-capture': {
      const { target, taker } = finding;
      return `${theirs(target)} ${by(target, 'كان', 'كانت')} بلا حماية، وتقدر ${by(target, 'تاخذه', 'تاخذها')} ${withPiece(taker)}.`;
    }
    case 'missed-fork': {
      const { piece, targets } = finding;
      return `فاتتك شوكة: ${pieceName(piece)} إلى ${piece.square} ${by(piece, 'يهاجم', 'تهاجم')} ${theirs(targets[0])} و${theirs(targets[1])}.`;
    }
    case 'missed-attack': {
      const { piece, target, wins } = finding;
      const end = wins
        ? `وتكسب${by(target, 'ه', 'ها')}`
        : by(target, 'ويضطر يهرب', 'وتضطر تهرب');
      return `${theirs(target)}. لو نقلت ${pieceName(piece)} إلى ${piece.square}، تهجم ${by(target, 'عليه', 'عليها')} ${end}.`;
    }
    case 'lost-pawn':
      return alsoWorse(
        finding.trade ? 'خسرت بيدق في التبادل' : `خسرت ${pawnsText(finding.pawns)}`,
        finding.partial,
      );
    case 'missed-pawn':
      return alsoWorse(
        finding.trade
          ? 'فاتك بيدق في التبادل'
          : `فاتك بيدق${finding.free ? ' مجاني' : ''} على ${finding.pawn.square}`,
        finding.partial,
      );
    case 'missed-gain':
      return `فاتك مكسب: ${gainText(finding)}.`;
    case 'reply':
      // القطع نفسها: ما تغيّر بنقلتك أوضح من أقوى رد
      return finding.note ? noteWords(finding.note, 'report') : replyText(finding);
  }
}

/** «نقلة وحدة: الوزير إلى f7»، و«نقلتين، وأولها القلعة إلى b2». */
function mateText({ mate, san }: { mate: number; san: string }): string {
  return `${movesText(mate)}${mate === 1 ? ':' : '، وأولها'} ${describeMove(san)}`;
}

function gainText(gain: MissedGain): string {
  switch (gain.how) {
    case 'promotion':
      return `يترقى ${yours(gain.pawn)}`;
    case 'always': {
      const { san, target, free } = gain;
      const take = free ? 'تكسب' : 'تاخذ';
      return `${describeMove(san)}، وبعدها ${take} ${theirs(target)}${moreThanLost(free)}`;
    }
    case 'capture':
      return `تاخذ ${theirs(gain.target)} ${withPiece(gain.taker)}${moreThanLost(gain.free)}`;
    case 'best-reply':
      return `${describeMove(gain.san)}، وأفضل رد له يخسّره ${theirs(gain.target)}`;
  }
}

const moreThanLost = (free: boolean) => (free ? '' : '، وتكسب أكثر مما تخسر');

function replyText({ san, check, capture }: StrongestReply): string {
  const takes = capture && `${by(capture.taker, 'وياخذ', 'وتاخذ')} ${yourName(capture.lost)}`;
  const checks = check && { mate: 'كش مات', check: 'كش' }[check];
  const notes = [checks, takes].filter(Boolean).join(' ') + (capture?.canRetake ? '، وتقدر ترد' : '');
  return `أقوى رد لخصمك: ${describeMove(san)}${notes && `، ${notes}`}.`;
}
