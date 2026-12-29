interface IconProps {
  size?: number;
}

export function CloseIcon({ size = 20 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function SettingsIcon({ size = 20 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <path
        d="M3 6h14M3 14h14M7 3.500v5M13 11.500v5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** أيقونة بخط واحد. الاتجاهات بصرية: السابق لليمين والتالي لليسار، مثل قراءة العربي. */
const lineIcon = (path: string) =>
  function LineIcon() {
    return (
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
        <path
          d={path}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.200"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  };

export const FirstIcon = lineIcon('M5 4l6 6-6 6M15 4v12');
export const PreviousIcon = lineIcon('M7.500 4l6 6-6 6');
export const NextIcon = lineIcon('M12.500 4l-6 6 6 6');
export const LastIcon = lineIcon('M15 4l-6 6 6 6M5 4v12');
export const PlayIcon = lineIcon('M14 4L6 10l8 6z');
/** سهم مائل، لزر «أسهم» */
export const ArrowIcon = lineIcon('M4 16L15 5M7.500 5H15v7.500');

export function StarIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path
        d="M10 1.500l2.600 5.600 6.100.700-4.500 4.200 1.200 6L10 15l-5.400 3 1.200-6L1.300 7.800l6.100-.700z"
        fill="currentColor"
      />
    </svg>
  );
}

export function CheckIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path
        d="M4 10.500l4 4 8-9"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ChevronDownIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path
        d="M1 3l4 4 4-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
