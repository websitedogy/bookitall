import type { GoodsTransportTypeId } from "./goods-transport-data";

const designs: Record<GoodsTransportTypeId, {
  body: string;
  light: string;
  dark: string;
  bg: string;
  cab: number;
  wheels: number[];
}> = {
  "tata-ace": {
    body: "#F59E0B", light: "#FCD34D", dark: "#B45309", bg: "#FEF3C7", cab: 65, wheels: [38, 91],
  },
  "mini-lorry": {
    body: "#EA580C", light: "#FDBA74", dark: "#9A3412", bg: "#FFEDD5", cab: 70, wheels: [36, 94],
  },
  "light-truck": {
    body: "#2563EB", light: "#93C5FD", dark: "#1E40AF", bg: "#DBEAFE", cab: 72, wheels: [35, 96],
  },
  "medium-truck": {
    body: "#4F46E5", light: "#A5B4FC", dark: "#312E81", bg: "#E0E7FF", cab: 76, wheels: [34, 96],
  },
  "heavy-truck": {
    body: "#16A34A", light: "#86EFAC", dark: "#14532D", bg: "#DCFCE7", cab: 79, wheels: [30, 68, 101],
  },
  other: {
    body: "#64748B", light: "#CBD5E1", dark: "#334155", bg: "#F1F5F9", cab: 72, wheels: [38, 94],
  },
};

export function GoodsTransportIcon({ id, className = "" }: {
  id: GoodsTransportTypeId;
  className?: string;
}) {
  const d = designs[id];
  const gradient = `truck-${id.replace(/[^a-z0-9]/g, "")}`;

  return (
    <svg viewBox="0 0 128 128" fill="none"
      className={`h-full w-full ${className}`} aria-hidden="true">
      <defs>
        <linearGradient id={`${gradient}-body`} x1="20" y1="35" x2="95" y2="95" gradientUnits="userSpaceOnUse">
          <stop stopColor={d.light}/>
          <stop offset=".48" stopColor={d.body}/>
          <stop offset="1" stopColor={d.dark}/>
        </linearGradient>
        <linearGradient id={`${gradient}-glass`} x1="75" y1="50" x2="99" y2="76" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF"/>
          <stop offset=".45" stopColor="#BAE6FD"/>
          <stop offset="1" stopColor="#64748B"/>
        </linearGradient>
        <linearGradient id={`${gradient}-tire`} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#475569"/>
          <stop offset="1" stopColor="#0F172A"/>
        </linearGradient>
        <filter id={`${gradient}-shadow`} x="5" y="15" width="120" height="105" filterUnits="userSpaceOnUse">
          <feGaussianBlur stdDeviation="4"/>
        </filter>
      </defs>

      <rect width="128" height="128" rx="28" fill={d.bg}/>
      <ellipse cx="65" cy="103" rx="49" ry="6" fill="#0F172A" opacity=".16"
        filter={`url(#${gradient}-shadow)`}/>

      {/* Cargo body */}
      <path d="M14 43 Q14 37 20 37 H67 Q72 37 72 43 V84 H14 Z"
        fill={`url(#${gradient}-body)`}/>
      <path d="M19 42 H65 V48 H19 Z" fill="white" opacity=".22"/>
      <path d="M17 51 H69 V79 H17 Z" fill={d.dark} opacity=".12"/>
      <path d="M20 39 H65" stroke="white" strokeWidth="2" opacity=".45"/>

      {/* Cab */}
      <path d="M72 52 H91 Q96 52 99 58 L111 83 H72 Z"
        fill={`url(#${gradient}-body)`}/>
      <path d="M78 56 H90 Q94 56 96 61 L100 72 H78 Z"
        fill={`url(#${gradient}-glass)`}/>
      <path d="M80 58 L91 58 L96 68 H80 Z" fill="white" opacity=".45"/>
      <path d="M72 52 V83 H109 L111 87 H68 V52 Z" fill={d.dark} opacity=".22"/>

      {/* Bumper and details */}
      <path d="M14 83 H112 V89 H14 Z" fill={d.dark}/>
      <path d="M101 77 H110 L114 85 H101 Z" fill="#F8FAFC"/>
      <rect x="18" y="55" width="3" height="23" rx="1.5" fill="white" opacity=".2"/>

      {/* Wheels */}
      {d.wheels.map((x) => (
        <g key={x}>
          <circle cx={x} cy="91" r="12" fill="#0F172A"/>
          <circle cx={x} cy="91" r="8.5" fill={`url(#${gradient}-tire)`}/>
          <circle cx={x} cy="91" r="5.2" fill="#CBD5E1"/>
          <circle cx={x} cy="91" r="2.5" fill="#64748B"/>
          <path d={`M${x-5} 85 A8 8 0 0 1 ${x+5} 85`} stroke="white" strokeWidth="1.5" opacity=".45"/>
        </g>
      ))}
      <path d="M18 96 H111" stroke="#0F172A" strokeWidth="2" opacity=".12"/>
    </svg>
  );
}
