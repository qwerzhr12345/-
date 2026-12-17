import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

function baseProps(props: IconProps): IconProps {
  return {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    focusable: false,
    ...props,
  };
}

export function CaneLogo(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <circle cx="12" cy="4.5" r="2" fill="currentColor" stroke="none" />
      <path d="M8.6 21 11 14.6c.4 0 1-1.5 1-3.2 0-1.8-.4-3.2-2-3.2-1.5 0-2 1.4-2 3.2 0 1.7.6 3.2 1 3.2v6.4" />
      <path d="M13 9.4c2.3.8 3.7 3.1 4.4 5.8.4 1.6.8 3.7 1.5 5.8" />
      <path d="M4.1 9.6a10.8 10.8 0 0 0 0 4.8M19.9 9.6a10.8 10.8 0 0 1 0 4.8" opacity=".55" />
    </svg>
  );
}

export function PlayIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M8 5.6v12.8a1 1 0 0 0 1.5.9l10-6.4a1 1 0 0 0 0-1.8l-10-6.4A1 1 0 0 0 8 5.6Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function PauseIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <rect x="6" y="4.5" width="4" height="15" rx="1.4" fill="currentColor" stroke="none" />
      <rect x="14" y="4.5" width="4" height="15" rx="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function CameraIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M4 8.7A2.7 2.7 0 0 1 6.7 6h1.1l1.1-1.6c.3-.4.7-.6 1.2-.6h3.8c.5 0 .9.2 1.2.6L16.2 6h1.1A2.7 2.7 0 0 1 20 8.7v8A2.3 2.3 0 0 1 17.7 19H6.3A2.3 2.3 0 0 1 4 16.7v-8Z" />
      <circle cx="12" cy="12.5" r="3.4" />
    </svg>
  );
}

export function RotateCameraIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M20 8.5A8 8 0 0 0 5.9 5.4L3.5 8" />
      <path d="M3.5 3.8V8h4.2" />
      <path d="M4 15.5a8 8 0 0 0 14.1 3.1l2.4-2.6" />
      <path d="M20.5 20.2V16h-4.2" />
    </svg>
  );
}

export function UploadIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M12 16V4.8" />
      <path d="m7.5 8.8 4.5-4 4.5 4" />
      <path d="M4.5 14.5v3.2A2.3 2.3 0 0 0 6.8 20h10.4a2.3 2.3 0 0 0 2.3-2.3v-3.2" />
    </svg>
  );
}

export function FilmIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <rect x="3" y="5" width="18" height="14" rx="2.4" />
      <path d="M7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4" opacity=".65" />
      <path d="m10.3 9.2 4.2 2.8-4.2 2.8V9.2Z" />
    </svg>
  );
}

export function RulerIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="m4.3 15.9 11.6-11.6a2 2 0 0 1 2.8 0l1 1a2 2 0 0 1 0 2.8L8.1 19.7a2 2 0 0 1-2.8 0l-1-1a2 2 0 0 1 0-2.8Z" />
      <path d="m8 12.2 1.8 1.8M10.9 9.3l1.8 1.8M13.8 6.4l1.8 1.8" opacity=".7" />
    </svg>
  );
}

export function SpeakerIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M4 9.5v5h3l4 3.2V6.3L7 9.5H4Z" />
      <path d="M14.5 9.2a4 4 0 0 1 0 5.6M17.2 6.7a7.6 7.6 0 0 1 0 10.6" />
    </svg>
  );
}

export function SpeakerOffIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M4 9.5v5h3l4 3.2V6.3L7 9.5H4Z" />
      <path d="m15 10 4 4M19 10l-4 4" />
    </svg>
  );
}

export function CpuIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <rect x="6.5" y="6.5" width="11" height="11" rx="2.2" />
      <path d="M9.5 9.5h5v5h-5z" opacity=".7" />
      <path d="M9 3v3.5M15 3v3.5M9 17.5V21M15 17.5V21M3 9h3.5M3 15h3.5M17.5 9H21M17.5 15H21" />
    </svg>
  );
}

export function GaugeIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M4 18a8 8 0 1 1 16 0" />
      <path d="m12 14 4-4" />
      <circle cx="12" cy="14" r="1.6" fill="currentColor" stroke="none" />
      <path d="M5.5 18h-1M19.5 18h-1" opacity=".5" />
    </svg>
  );
}

export function ShieldAlertIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M12 3 5 5.8v5.4c0 4.3 2.8 8.1 7 9.8 4.2-1.7 7-5.5 7-9.8V5.8L12 3Z" />
      <path d="M12 8v4.6" />
      <circle cx="12" cy="15.8" r=".9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function AlertTriangleIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M13.7 4.1 21 17a1.5 1.5 0 0 1-1.3 2.2H4.3A1.5 1.5 0 0 1 3 17L10.3 4.1a2 2 0 0 1 3.4 0Z" />
      <path d="M12 9v4.4" />
      <circle cx="12" cy="16.5" r=".9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="m4.8 12.5 4.4 4.4L19.2 7" />
    </svg>
  );
}

export function LockIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <rect x="5" y="10" width="14" height="10" rx="2.2" />
      <path d="M8.3 10V7.7a3.7 3.7 0 0 1 7.4 0V10" />
      <circle cx="12" cy="15" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M4 7h16M9.5 7V4.8h5V7M6.5 7l.8 12.2A1.8 1.8 0 0 0 9.1 21h5.8a1.8 1.8 0 0 0 1.8-1.8L17.5 7" />
      <path d="M10 11v6M14 11v6" opacity=".6" />
    </svg>
  );
}

export function RefreshIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M20 7v5h-5" />
      <path d="M18.4 16.5A8 8 0 1 1 20 12" />
    </svg>
  );
}

export function EyeIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M2.8 12S6.2 5.8 12 5.8 21.2 12 21.2 12 17.8 18.2 12 18.2 2.8 12 2.8 12Z" />
      <circle cx="12" cy="12" r="3.1" />
    </svg>
  );
}

export function StopCircleIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <circle cx="12" cy="12" r="8.5" />
      <rect x="9" y="9" width="6" height="6" rx="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function MonitorIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <rect x="3" y="4" width="18" height="12.5" rx="2" />
      <path d="M9 20h6M12 16.5V20" />
      <path d="M7.5 8.2h4.2M7.5 11h6.8" opacity=".6" />
    </svg>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <rect x="8" y="8" width="11.5" height="11.5" rx="2" />
      <path d="M15.5 8V6.2A2.2 2.2 0 0 0 13.3 4H6.2A2.2 2.2 0 0 0 4 6.2v7.1a2.2 2.2 0 0 0 2.2 2.2H8" opacity=".65" />
    </svg>
  );
}

export function FullscreenIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M8.5 4H5a1 1 0 0 0-1 1v3.5M15.5 4H19a1 1 0 0 1 1 1v3.5M8.5 20H5a1 1 0 0 1-1-1v-3.5M15.5 20H19a1 1 0 0 0 1-1v-3.5" />
    </svg>
  );
}
