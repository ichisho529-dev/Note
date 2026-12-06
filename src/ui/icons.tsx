// 線のアイコン（自作 SVG。外部ライブラリ・ライセンス不要）
import type { SVGAttributes } from 'preact';

const P = (props: { d: string | string[]; size?: number } & Omit<SVGAttributes<SVGSVGElement>, 'd'>) => {
  const { d, size = 22, ...rest } = props;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" {...rest}>
      {(Array.isArray(d) ? d : [d]).map((x) => (
        <path d={x} />
      ))}
    </svg>
  );
};

export const IconJournal = (p: { size?: number }) => <P {...p} d={['M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4z', 'M5 17a3 3 0 0 1 3-3h11', 'M9 8h6']} />;
export const IconSchedule = (p: { size?: number }) => <P {...p} d={['M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-12z', 'M4 10h16', 'M8.5 3v4', 'M15.5 3v4']} />;
export const IconGrowth = (p: { size?: number }) => <P {...p} d={['M4 19h16', 'M7 15v-3', 'M12 15V8', 'M17 15V5']} />;
export const IconProfile = (p: { size?: number }) => <P {...p} d={['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4.5 20a7.5 7.5 0 0 1 15 0']} />;
export const IconSearch = (p: { size?: number }) => <P {...p} d={['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M20 20l-4-4']} />;
export const IconCalendarJump = (p: { size?: number }) => <P {...p} d={['M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-12z', 'M4 10h16', 'M12 13v4', 'M10 15h4']} />;
export const IconBack = (p: { size?: number }) => <P {...p} d="M15 5l-7 7 7 7" />;
export const IconChevron = (p: { size?: number }) => <P {...p} d="M9 5l7 7-7 7" />;
export const IconMore = (p: { size?: number }) => <P {...p} d={['M5 12h.01', 'M12 12h.01', 'M19 12h.01']} stroke-width="2.6" />;
export const IconSpark = (p: { size?: number }) => <P {...p} d={['M12 3v4', 'M12 17v4', 'M3 12h4', 'M17 12h4', 'M6 6l2.5 2.5', 'M15.5 15.5L18 18', 'M6 18l2.5-2.5', 'M15.5 8.5L18 6']} />;
export const IconCheck = (p: { size?: number }) => <P {...p} d="M5 12.5l4.5 4.5L19 7.5" />;
export const IconMic = (p: { size?: number }) => <P {...p} d={['M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z', 'M6 11a6 6 0 0 0 12 0', 'M12 17v4']} />;
