const PATHS: Record<string, string> = {
  home: "M3 11l9-8 9 8M5 10v10h14V10",
  queue: "M4 6h16M4 12h16M4 18h10",
  activity: "M3 12h4l3-8 4 16 3-8h4",
  search: "M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  users: "M16 11a4 4 0 10-8 0 4 4 0 008 0zM4 21c0-4 4-6 8-6s8 2 8 6",
  upload: "M12 16V4M7 9l5-5 5 5M4 20h16",
  flask: "M9 3h6M10 3v6l-5 9a2 2 0 002 3h10a2 2 0 002-3l-5-9V3",
  help: "M12 17v.01M9.5 9a2.5 2.5 0 115 0c0 2-2.5 2-2.5 4M12 22a10 10 0 100-20 10 10 0 000 20z",
  plus: "M12 5v14M5 12h14",
  copy: "M9 9h10v12H9zM5 15V3h10",
  check: "M5 13l4 4L19 7",
  moon: "M21 13A9 9 0 1111 3a7 7 0 0010 10z",
  sun: "M12 7a5 5 0 100 10 5 5 0 000-10zM12 1v3M12 20v3M1 12h3M20 12h3M4 4l2 2M18 18l2 2M4 20l2-2M18 6l2-2",
  logout: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10",
  graph: "M5 5a2 2 0 104 0 2 2 0 00-4 0zM15 12a2 2 0 104 0 2 2 0 00-4 0zM7 19a2 2 0 104 0 2 2 0 00-4 0zM8.7 6.4l6.6 4.4M8.9 17.6l6.2-4",
  bell: "M6 17V11a6 6 0 1112 0v6l2 2H4zM10 21h4",
};

export default function Icon({ name, size = 20 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[name] ?? PATHS.help} />
    </svg>
  );
}
